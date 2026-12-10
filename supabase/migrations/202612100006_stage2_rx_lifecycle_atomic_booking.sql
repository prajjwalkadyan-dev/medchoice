-- ============================================================================
-- STAGE 2: PRESCRIPTION LIFECYCLE / IMMUTABILITY & ATOMIC APPOINTMENT BOOKING
-- ============================================================================

-- 1. Prescription status lifecycle & revision audit
ALTER TABLE public.prescriptions
  DROP CONSTRAINT IF EXISTS prescriptions_status_check;

ALTER TABLE public.prescriptions
  ADD CONSTRAINT prescriptions_status_check
  CHECK (
    status IN (
      'draft',
      'issued',
      'generated',
      'pending_verification',
      'verified',
      'rejected',
      'cancelled',
      'amended'
    )
  );

ALTER TABLE public.prescriptions
  ADD COLUMN IF NOT EXISTS superseded_by_id UUID REFERENCES public.prescriptions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS amendment_reason TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

CREATE TABLE IF NOT EXISTS public.prescription_revisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prescription_id UUID NOT NULL REFERENCES public.prescriptions(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  previous_status TEXT,
  new_status TEXT NOT NULL,
  actor_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  reason TEXT,
  snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_prescription_revisions_rx_id
  ON public.prescription_revisions (prescription_id, created_at DESC);

ALTER TABLE public.prescription_revisions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Prescription participants can view revisions" ON public.prescription_revisions;
CREATE POLICY "Prescription participants can view revisions"
  ON public.prescription_revisions
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.prescriptions p
      WHERE p.id = prescription_revisions.prescription_id
        AND (
          p.patient_user_id = auth.uid()
          OR p.patient_id = auth.uid()
          OR p.doctor_user_id = auth.uid()
          OR p.verified_by_doctor_id = auth.uid()
          OR public.has_active_doctor_consent(
            COALESCE(p.patient_user_id, p.patient_id),
            auth.uid(),
            COALESCE(p.family_member_slug, 'self')
          )
        )
    )
  );

CREATE OR REPLACE FUNCTION public.enforce_prescription_verification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clinical_unchanged boolean;
  v_initial_file_attach boolean := false;
BEGIN
  NEW.verification_id := COALESCE(NULLIF(TRIM(NEW.verification_id), ''), NEW.rx_code);
  NEW.patient_id := COALESCE(NEW.patient_id, NEW.patient_user_id);
  NEW.patient_user_id := COALESCE(NEW.patient_user_id, NEW.patient_id);
  NEW.doctor_id := COALESCE(NEW.doctor_id, NEW.doctor_user_id);
  NEW.doctor_user_id := COALESCE(NEW.doctor_user_id, NEW.doctor_id);
  NEW.issued_at := COALESCE(NEW.issued_at, now());
  NEW.updated_at := now();

  IF TG_OP = 'UPDATE' AND OLD.status IN ('verified', 'cancelled', 'amended') THEN
    v_clinical_unchanged :=
      NEW.rx_code = OLD.rx_code
      AND NEW.verification_id = OLD.verification_id
      AND NEW.verification_token = OLD.verification_token
      AND NEW.patient_id IS NOT DISTINCT FROM OLD.patient_id
      AND NEW.patient_user_id IS NOT DISTINCT FROM OLD.patient_user_id
      AND COALESCE(NEW.family_member_slug, 'self') = COALESCE(OLD.family_member_slug, 'self')
      AND NEW.doctor_id IS NOT DISTINCT FROM OLD.doctor_id
      AND NEW.doctor_user_id IS NOT DISTINCT FROM OLD.doctor_user_id
      AND NEW.doctor_name IS NOT DISTINCT FROM OLD.doctor_name
      AND NEW.doctor_reg_no IS NOT DISTINCT FROM OLD.doctor_reg_no
      AND NEW.doctor_registration_number IS NOT DISTINCT FROM OLD.doctor_registration_number
      AND NEW.diagnosis IS NOT DISTINCT FROM OLD.diagnosis
      AND NEW.medicines::text IS NOT DISTINCT FROM OLD.medicines::text
      AND NEW.items::text IS NOT DISTINCT FROM OLD.items::text
      AND NEW.verified_by_doctor_id IS NOT DISTINCT FROM OLD.verified_by_doctor_id
      AND NEW.verified_at IS NOT DISTINCT FROM OLD.verified_at;

    v_initial_file_attach :=
      OLD.status = 'verified'
      AND NEW.status = 'verified'
      AND OLD.pdf_url IS NULL
      AND OLD.jpg_url IS NULL
      AND (NEW.pdf_url IS NOT NULL OR NEW.jpg_url IS NOT NULL);

    -- Allow initial storage path attachment once right after atomic insert OR official cancel/amend by issuing verified doctor
    IF v_initial_file_attach AND v_clinical_unchanged THEN
      IF auth.uid() IS NULL
         OR (auth.uid() <> OLD.verified_by_doctor_id AND auth.uid() <> OLD.doctor_user_id)
         OR NOT public.is_verified_doctor(auth.uid()) THEN
        RAISE EXCEPTION 'Only the issuing verified doctor can attach prescription files.'
          USING ERRCODE = '42501';
      END IF;
      RETURN NEW;
    END IF;

    IF OLD.status = 'verified'
       AND NEW.status IN ('cancelled', 'amended')
       AND v_clinical_unchanged THEN
      IF current_user IN ('postgres', 'supabase_admin') THEN
        RETURN NEW;
      END IF;
      IF auth.uid() IS NULL
         OR (auth.uid() <> OLD.verified_by_doctor_id AND NOT public.is_admin_user(auth.uid()))
         OR (auth.uid() = OLD.verified_by_doctor_id AND NOT public.is_verified_doctor(auth.uid())) THEN
        RAISE EXCEPTION 'Only the issuing verified doctor or admin can cancel/amend a verified prescription.'
          USING ERRCODE = '42501';
      END IF;
      RETURN NEW;
    END IF;

    -- Allow account deletion anonymization strictly via service_role / postgres
    IF current_user IN ('postgres', 'supabase_admin')
       AND NEW.doctor_name = 'Deleted Doctor Account' THEN
      RETURN NEW;
    END IF;

    RAISE EXCEPTION 'Verified or closed prescriptions are immutable. Create a new amended prescription via the revision workflow.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.status = 'verified' THEN
    IF auth.uid() IS NULL OR NOT public.is_verified_doctor(auth.uid()) THEN
      RAISE EXCEPTION 'Only an approved, verified doctor can verify a prescription.'
        USING ERRCODE = '42501';
    END IF;

    NEW.verified_by_doctor_id := COALESCE(NEW.verified_by_doctor_id, auth.uid());
    NEW.verified_at := COALESCE(NEW.verified_at, now());
    NEW.doctor_id := COALESCE(NEW.doctor_id, auth.uid());
    NEW.doctor_user_id := COALESCE(NEW.doctor_user_id, auth.uid());
  ELSIF NEW.status IN ('draft', 'issued', 'generated', 'pending_verification', 'rejected') THEN
    NEW.verified_by_doctor_id := NULL;
    NEW.verified_at := NULL;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.log_prescription_revision()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_action text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_action := CASE WHEN NEW.status = 'verified' THEN 'issued_verified' ELSE 'created_' || NEW.status END;
    INSERT INTO public.prescription_revisions (
      prescription_id, action, previous_status, new_status, actor_id, reason, snapshot
    )
    VALUES (
      NEW.id,
      v_action,
      NULL,
      NEW.status,
      COALESCE(auth.uid(), NEW.verified_by_doctor_id, NEW.doctor_user_id),
      NEW.amendment_reason,
      jsonb_build_object(
        'rx_code', NEW.rx_code,
        'diagnosis', NEW.diagnosis,
        'doctor_reg_no', NEW.doctor_reg_no
      )
    );
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    v_action := 'status_' || NEW.status;
    INSERT INTO public.prescription_revisions (
      prescription_id, action, previous_status, new_status, actor_id, reason, snapshot
    )
    VALUES (
      NEW.id,
      v_action,
      OLD.status,
      NEW.status,
      COALESCE(auth.uid(), NEW.verified_by_doctor_id, NEW.doctor_user_id),
      NEW.amendment_reason,
      jsonb_build_object(
        'rx_code', NEW.rx_code,
        'superseded_by_id', NEW.superseded_by_id
      )
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_log_prescription_revision ON public.prescriptions;
CREATE TRIGGER trg_log_prescription_revision
  AFTER INSERT OR UPDATE ON public.prescriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.log_prescription_revision();

CREATE OR REPLACE FUNCTION public.attach_prescription_files(
  p_prescription_id uuid,
  p_pdf_url text DEFAULT NULL,
  p_jpg_url text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row record;
BEGIN
  IF v_uid IS NULL OR NOT public.is_verified_doctor(v_uid) THEN
    RAISE EXCEPTION 'Only an approved verified doctor can attach prescription files.'
      USING ERRCODE = '42501';
  END IF;

  SELECT id, verified_by_doctor_id, doctor_user_id, status, pdf_url, jpg_url
  INTO v_row
  FROM public.prescriptions
  WHERE id = p_prescription_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Prescription not found');
  END IF;

  IF v_row.verified_by_doctor_id <> v_uid AND v_row.doctor_user_id <> v_uid THEN
    RAISE EXCEPTION 'Cannot modify another doctor prescription.'
      USING ERRCODE = '42501';
  END IF;

  IF v_row.pdf_url IS NOT NULL OR v_row.jpg_url IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Prescription files are already permanently attached.');
  END IF;

  UPDATE public.prescriptions
  SET
    pdf_url = NULLIF(TRIM(COALESCE(p_pdf_url, '')), ''),
    jpg_url = NULLIF(TRIM(COALESCE(p_jpg_url, '')), '')
  WHERE id = p_prescription_id;

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.attach_prescription_files(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.attach_prescription_files(uuid, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.amend_or_cancel_prescription(
  p_prescription_id uuid,
  p_action text,
  p_reason text DEFAULT NULL,
  p_superseded_by_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row record;
  v_action text := LOWER(TRIM(COALESCE(p_action, '')));
BEGIN
  IF v_uid IS NULL OR NOT public.is_verified_doctor(v_uid) THEN
    RAISE EXCEPTION 'Only an approved verified doctor can cancel or amend prescriptions.'
      USING ERRCODE = '42501';
  END IF;

  IF v_action NOT IN ('cancelled', 'amended') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Action must be cancelled or amended.');
  END IF;

  SELECT * INTO v_row
  FROM public.prescriptions
  WHERE id = p_prescription_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Prescription not found.');
  END IF;

  IF v_row.verified_by_doctor_id <> v_uid THEN
    RAISE EXCEPTION 'Only the issuing doctor can cancel or amend this prescription.'
      USING ERRCODE = '42501';
  END IF;

  IF v_row.status <> 'verified' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Only currently verified prescriptions can be cancelled or amended.');
  END IF;

  UPDATE public.prescriptions
  SET
    status = v_action,
    amendment_reason = COALESCE(NULLIF(TRIM(p_reason), ''), CASE WHEN v_action = 'cancelled' THEN 'Cancelled by issuing doctor' ELSE 'Amended by issuing doctor' END),
    superseded_by_id = CASE WHEN v_action = 'amended' THEN p_superseded_by_id ELSE NULL END
  WHERE id = p_prescription_id;

  INSERT INTO public.audit_logs (user_id, record_id, action, actor_id, actor_user_id, target_patient_id, metadata)
  VALUES (
    COALESCE(v_row.patient_user_id, v_row.patient_id, v_uid),
    v_row.id::text,
    'prescription_' || v_action,
    v_uid,
    v_uid,
    COALESCE(v_row.patient_user_id, v_row.patient_id),
    jsonb_build_object('rxCode', v_row.rx_code, 'reason', p_reason, 'supersededById', p_superseded_by_id)
  );

  RETURN jsonb_build_object('ok', true, 'status', v_action);
END;
$$;

REVOKE ALL ON FUNCTION public.amend_or_cancel_prescription(uuid, text, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.amend_or_cancel_prescription(uuid, text, text, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.verify_prescription_qr(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_raw text := TRIM(COALESCE(p_code, ''));
  v_clean text := v_raw;
  v_token_part text := NULL;
  v_row record;
  v_doc_verified boolean := false;
  v_token_matches boolean := true;
  v_is_verified boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to verify prescriptions'
      USING ERRCODE = '42501';
  END IF;

  IF v_clean = '' THEN
    RETURN jsonb_build_object(
      'found', false,
      'is_verified', false,
      'status', 'not_found'
    );
  END IF;

  IF POSITION('|' IN v_raw) > 0 THEN
    v_clean := TRIM(SPLIT_PART(v_raw, '|', 1));
    v_token_part := NULLIF(TRIM(SPLIT_PART(v_raw, '|', 2)), '');
  END IF;

  SELECT
    p.id,
    p.patient_id,
    p.rx_code,
    p.verification_id,
    p.verification_token,
    p.status,
    p.doctor_name,
    COALESCE(NULLIF(p.doctor_reg_no, ''), p.doctor_registration_number) AS doctor_reg_no,
    p.clinic_name,
    p.verified_by_doctor_id,
    p.verified_at,
    p.issued_at,
    p.created_at,
    p.superseded_by_id,
    p.amendment_reason
  INTO v_row
  FROM public.prescriptions p
  WHERE p.rx_code = v_clean
     OR p.verification_id = v_clean
     OR p.id::text = v_clean
     OR p.verification_token::text = v_clean
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'found', false,
      'is_verified', false,
      'status', 'not_found',
      'queried_code', v_clean
    );
  END IF;

  IF v_token_part IS NOT NULL THEN
    v_token_matches := (v_row.verification_token::text = v_token_part);
  END IF;

  IF v_row.verified_by_doctor_id IS NOT NULL THEN
    v_doc_verified := public.is_verified_doctor(v_row.verified_by_doctor_id);
  END IF;

  v_is_verified := (
    v_row.status = 'verified'
    AND v_row.verified_by_doctor_id IS NOT NULL
    AND v_doc_verified
    AND v_token_matches
  );

  INSERT INTO public.audit_logs (
    user_id, record_id, action, actor_id, actor_user_id, target_patient_id, metadata
  )
  VALUES (
    COALESCE(v_row.patient_id, v_uid),
    v_row.id::text,
    'prescription_qr_verify',
    v_uid,
    v_uid,
    v_row.patient_id,
    jsonb_build_object(
      'rxCode', v_row.rx_code,
      'isVerified', v_is_verified,
      'status', v_row.status,
      'tokenMatched', v_token_matches
    )
  );

  RETURN jsonb_build_object(
    'found', true,
    'id', v_row.id,
    'rx_code', v_row.rx_code,
    'verification_id', v_row.verification_id,
    'verification_token', v_row.verification_token,
    'token_matched', v_token_matches,
    'status', v_row.status,
    'is_verified', v_is_verified,
    'doctor_name', v_row.doctor_name,
    'doctor_reg_no', v_row.doctor_reg_no,
    'clinic_name', v_row.clinic_name,
    'verified_by_doctor_id', v_row.verified_by_doctor_id,
    'verified_at', v_row.verified_at,
    'issued_at', COALESCE(v_row.issued_at, v_row.created_at),
    'superseded_by_id', v_row.superseded_by_id,
    'amendment_reason', v_row.amendment_reason
  );
END;
$$;

-- 2. Doctor queue & clinic booking columns + Atomic appointment slot uniqueness
ALTER TABLE public.doctor_applications
  ADD COLUMN IF NOT EXISTS current_serving_token INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS accepting_bookings BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS known_for TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS timings TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_appointments_unique_active_slot
  ON public.appointments (doctor_application_id, appointment_date, time_slot)
  WHERE doctor_application_id IS NOT NULL
    AND status IN ('confirmed', 'in_consultation');

CREATE OR REPLACE FUNCTION public.get_doctor_booked_slots(
  p_doctor_application_id uuid,
  p_appointment_date text
)
RETURNS text[]
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(ARRAY_AGG(time_slot ORDER BY created_at ASC), ARRAY[]::text[])
  FROM public.appointments
  WHERE doctor_application_id = p_doctor_application_id
    AND appointment_date = p_appointment_date
    AND status IN ('confirmed', 'in_consultation');
$$;

REVOKE ALL ON FUNCTION public.get_doctor_booked_slots(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_doctor_booked_slots(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.book_appointment_atomic(
  p_doctor_application_id uuid,
  p_appointment_date text,
  p_time_slot text,
  p_visit_type text,
  p_reason text DEFAULT 'Consultation',
  p_history_access_granted boolean DEFAULT true,
  p_family_member_slug text DEFAULT 'self',
  p_patient_name text DEFAULT 'Patient',
  p_patient_email text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_doc record;
  v_conflict_id uuid;
  v_consult_type text;
  v_visit text;
  v_next_token integer := 0;
  v_video_room text := NULL;
  v_inserted record;
  v_member text := COALESCE(NULLIF(LOWER(TRIM(p_family_member_slug)), ''), 'self');
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to book appointments.'
      USING ERRCODE = '42501';
  END IF;

  IF p_doctor_application_id IS NULL OR NULLIF(TRIM(p_appointment_date), '') IS NULL OR NULLIF(TRIM(p_time_slot), '') IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Doctor, date, and time slot are required.');
  END IF;

  SELECT
    da.id,
    da.user_id,
    da.full_name,
    da.specialty,
    da.clinic_name,
    da.registration_number,
    da.verification_status,
    da.accepting_bookings
  INTO v_doc
  FROM public.doctor_applications da
  WHERE da.id = p_doctor_application_id;

  IF NOT FOUND OR v_doc.verification_status <> 'verified' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Only verified doctors can accept bookings.');
  END IF;

  IF COALESCE(v_doc.accepting_bookings, true) = false THEN
    RETURN jsonb_build_object('ok', false, 'error', 'This clinic is currently paused for new bookings.');
  END IF;

  -- Serialize concurrent bookings for the same doctor and date
  PERFORM pg_advisory_xact_lock(HASHTEXT(p_doctor_application_id::text || '|' || TRIM(p_appointment_date)));

  SELECT id INTO v_conflict_id
  FROM public.appointments
  WHERE doctor_application_id = p_doctor_application_id
    AND appointment_date = TRIM(p_appointment_date)
    AND time_slot = TRIM(p_time_slot)
    AND status IN ('confirmed', 'in_consultation')
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'ok', false,
      'conflict', true,
      'error', 'Selected time slot is already booked. Please choose another available slot.'
    );
  END IF;

  v_visit := CASE WHEN LOWER(TRIM(COALESCE(p_visit_type, 'clinic'))) = 'video' THEN 'video' ELSE 'clinic' END;
  v_consult_type := CASE WHEN v_visit = 'video' THEN 'video' ELSE 'in_clinic' END;

  IF v_consult_type = 'in_clinic' THEN
    SELECT COALESCE(MAX(token_number), 0) + 1
    INTO v_next_token
    FROM public.appointments
    WHERE doctor_application_id = p_doctor_application_id
      AND appointment_date = TRIM(p_appointment_date);
  ELSE
    v_next_token := 0;
    v_video_room := 'medchoice-consult-' || gen_random_uuid()::text;
  END IF;

  INSERT INTO public.appointments (
    patient_id,
    patient_user_id,
    patient_email,
    patient_name,
    family_member_slug,
    doctor_id,
    doctor_application_id,
    doctor_name,
    specialty,
    clinic_name,
    doctor_reg_no,
    appointment_date,
    time_slot,
    visit_type,
    consultation_type,
    video_room_id,
    video_call_status,
    reason,
    token_number,
    current_serving_token,
    history_access_granted,
    status
  )
  VALUES (
    v_uid,
    v_uid,
    p_patient_email,
    COALESCE(NULLIF(TRIM(p_patient_name), ''), 'Patient'),
    v_member,
    v_doc.user_id,
    v_doc.id,
    v_doc.full_name,
    v_doc.specialty,
    v_doc.clinic_name,
    v_doc.registration_number,
    TRIM(p_appointment_date),
    TRIM(p_time_slot),
    v_visit,
    v_consult_type,
    v_video_room,
    'scheduled',
    COALESCE(NULLIF(TRIM(p_reason), ''), 'Consultation'),
    v_next_token,
    1,
    COALESCE(p_history_access_granted, true),
    'confirmed'
  )
  RETURNING id, token_number, video_room_id, video_call_status, status, consultation_type
  INTO v_inserted;

  INSERT INTO public.audit_logs (
    user_id, record_id, action, actor_id, actor_user_id, target_patient_id, metadata
  )
  VALUES (
    v_uid,
    v_inserted.id::text,
    'appointment_booked',
    v_uid,
    v_uid,
    v_uid,
    jsonb_build_object(
      'doctorApplicationId', v_doc.id,
      'familyMemberSlug', v_member,
      'consultationType', v_consult_type,
      'tokenNumber', v_inserted.token_number,
      'historyAccessGranted', COALESCE(p_history_access_granted, true)
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'id', v_inserted.id,
    'token_number', CASE WHEN v_consult_type = 'in_clinic' THEN v_inserted.token_number ELSE NULL END,
    'video_room_id', v_inserted.video_room_id,
    'video_call_status', v_inserted.video_call_status,
    'status', v_inserted.status,
    'consultation_type', v_inserted.consultation_type
  );
END;
$$;

REVOKE ALL ON FUNCTION public.book_appointment_atomic(uuid, text, text, text, text, boolean, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.book_appointment_atomic(uuid, text, text, text, text, boolean, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.advance_clinic_serving_token(
  p_doctor_application_id uuid,
  p_appointment_date text DEFAULT CURRENT_DATE::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_app record;
  v_next_token integer;
  v_date text := COALESCE(NULLIF(TRIM(p_appointment_date), ''), CURRENT_DATE::text);
BEGIN
  IF v_uid IS NULL OR NOT public.is_verified_doctor(v_uid) THEN
    RAISE EXCEPTION 'Only an approved verified doctor can advance the clinic queue.'
      USING ERRCODE = '42501';
  END IF;

  SELECT id, user_id, current_serving_token
  INTO v_app
  FROM public.doctor_applications
  WHERE id = p_doctor_application_id
  FOR UPDATE;

  IF NOT FOUND OR v_app.user_id <> v_uid THEN
    RAISE EXCEPTION 'Not authorized for this clinic queue.'
      USING ERRCODE = '42501';
  END IF;

  v_next_token := COALESCE(v_app.current_serving_token, 0) + 1;

  UPDATE public.doctor_applications
  SET current_serving_token = v_next_token
  WHERE id = p_doctor_application_id;

  UPDATE public.appointments
  SET status = 'completed'
  WHERE doctor_application_id = p_doctor_application_id
    AND appointment_date = v_date
    AND status = 'in_consultation'
    AND token_number < v_next_token;

  UPDATE public.appointments
  SET status = 'in_consultation'
  WHERE doctor_application_id = p_doctor_application_id
    AND appointment_date = v_date
    AND status = 'confirmed'
    AND token_number = v_next_token;

  RETURN jsonb_build_object(
    'ok', true,
    'current_serving_token', v_next_token
  );
END;
$$;

REVOKE ALL ON FUNCTION public.advance_clinic_serving_token(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.advance_clinic_serving_token(uuid, text) TO authenticated;
