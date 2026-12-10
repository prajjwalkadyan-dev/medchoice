-- ============================================================================
-- STAGE 3: CONSENTED HOSPITAL / CLINIC PARTNER DIAGNOSTIC REPORT UPLOAD RLS
-- ============================================================================

DROP POLICY IF EXISTS "Authorized doctors can insert diagnostic reports" ON public.health_documents;
CREATE POLICY "Authorized doctors can insert diagnostic reports"
  ON public.health_documents
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_verified_doctor(auth.uid())
    AND public.has_active_doctor_consent(
      patient_id,
      auth.uid(),
      COALESCE(family_member_slug, 'self')
    )
  );

DROP POLICY IF EXISTS "Authorized partners can upload consented diagnostic files" ON storage.objects;
CREATE POLICY "Authorized partners can upload consented diagnostic files"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'medical-records'
    AND array_length(storage.foldername(name), 1) >= 2
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    AND public.is_verified_doctor(auth.uid())
    AND public.has_active_doctor_consent(
      ((storage.foldername(name))[1])::uuid,
      auth.uid(),
      (storage.foldername(name))[2]
    )
  );
