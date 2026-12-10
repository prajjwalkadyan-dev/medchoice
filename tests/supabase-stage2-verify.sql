-- Transactional Stage 2 Verification (rolled back at end; leaves zero test data)
begin;

do $$
declare
  v_pat1 uuid := '11111111-1111-4111-8111-111111111112';
  v_pat2 uuid := '22222222-2222-4222-8222-222222222223';
  v_doc1 uuid := '33333333-3333-4333-8333-333333333334';
  v_doc2 uuid := '33333333-3333-4333-8333-333333333335';
  v_doc_app uuid := '44444444-4444-4444-8444-444444444445';
  v_doc_app2 uuid := '44444444-4444-4444-8444-444444444446';
  v_book1 jsonb;
  v_book2 jsonb;
  v_book3 jsonb;
  v_slots text[];
  v_token_res jsonb;
  v_rx_id uuid;
  v_rx_token text;
  v_attach jsonb;
  v_qr jsonb;
  v_amend jsonb;
  v_rev_count integer;
begin
  insert into auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
    (v_pat1, 'stage2-pat1@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb, now(), now()),
    (v_pat2, 'stage2-pat2@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb, now(), now()),
    (v_doc1, 'stage2-doc1@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb, now(), now()),
    (v_doc2, 'stage2-doc2@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb, now(), now());

  insert into public.profiles (id, email, full_name, role)
  values
    (v_pat1, 'stage2-pat1@example.test', 'Patient Alpha', 'patient'),
    (v_pat2, 'stage2-pat2@example.test', 'Patient Beta', 'patient'),
    (v_doc1, 'stage2-doc1@example.test', 'Dr Test One', 'doctor'),
    (v_doc2, 'stage2-doc2@example.test', 'Dr Test Two', 'doctor');

  insert into public.doctor_applications (
    id, user_id, full_name, email, entity_type, specialty,
    registration_number, medical_council, registration_year, verification_status, current_serving_token, accepting_bookings
  )
  values
    (v_doc_app, v_doc1, 'Dr Test One', 'stage2-doc1@example.test', 'doctor', 'General Medicine', 'NMC-STAGE2-101', 'NMC', '2019', 'verified', 0, true),
    (v_doc_app2, v_doc2, 'Dr Test Two', 'stage2-doc2@example.test', 'doctor', 'Cardiology', 'NMC-STAGE2-102', 'NMC', '2020', 'verified', 0, true);

  -- 1. Atomic booking & conflict protection
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_pat1::text, 'role', 'authenticated')::text, true);

  v_book1 := public.book_appointment_atomic(v_doc_app, current_date::text, '10:00 AM', 'clinic', 'Fever', true, 'self', 'Patient Alpha', 'stage2-pat1@example.test');
  assert (v_book1 ->> 'ok')::boolean = true, 'First clinic booking must succeed';
  assert (v_book1 ->> 'token_number')::integer = 1, 'First clinic token must be 1';

  -- Patient 2 attempts double-booking the exact same slot -> must fail with conflict=true
  perform set_config('request.jwt.claims', json_build_object('sub', v_pat2::text, 'role', 'authenticated')::text, true);
  v_book2 := public.book_appointment_atomic(v_doc_app, current_date::text, '10:00 AM', 'clinic', 'Cold', true, 'self', 'Patient Beta', 'stage2-pat2@example.test');
  assert (v_book2 ->> 'ok')::boolean = false, 'Duplicate slot must fail';
  assert (v_book2 ->> 'conflict')::boolean = true, 'Duplicate slot must set conflict=true';

  -- Patient 2 books next slot -> gets token 2
  v_book3 := public.book_appointment_atomic(v_doc_app, current_date::text, '11:30 AM', 'clinic', 'Cold', true, 'self', 'Patient Beta', 'stage2-pat2@example.test');
  assert (v_book3 ->> 'ok')::boolean = true, 'Second slot must succeed';
  assert (v_book3 ->> 'token_number')::integer = 2, 'Second clinic token must be 2';

  -- Privacy-safe slot query returns occupied slots
  v_slots := public.get_doctor_booked_slots(v_doc_app, current_date::text);
  assert array_length(v_slots, 1) = 2, 'Booked slots list must contain 2 slots';

  -- Non-owner doctor cannot advance another clinic token
  perform set_config('request.jwt.claims', json_build_object('sub', v_doc2::text, 'role', 'authenticated')::text, true);
  begin
    perform public.advance_clinic_serving_token(v_doc_app, current_date::text);
    assert false, 'Other doctor must not advance this clinic token';
  exception when insufficient_privilege then
    -- expected 42501
  end;

  -- Owning verified doctor advances serving token cleanly
  perform set_config('request.jwt.claims', json_build_object('sub', v_doc1::text, 'role', 'authenticated')::text, true);
  v_token_res := public.advance_clinic_serving_token(v_doc_app, current_date::text);
  assert (v_token_res ->> 'ok')::boolean = true;
  assert (v_token_res ->> 'current_serving_token')::integer = 1;

  -- 2. Prescription immutability, initial file attach, QR verification, and cancel lifecycle
  insert into public.prescriptions (
    rx_code, verification_id, patient_id, patient_user_id, family_member_slug,
    patient_name, doctor_id, doctor_user_id, doctor_application_id, doctor_name,
    doctor_reg_no, doctor_registration_number, clinic_name, diagnosis, medicines, items, status
  )
  values (
    'MC-RX-STAGE2-001', 'MC-RX-STAGE2-001', v_pat1, v_pat1, 'self',
    'Patient Alpha', v_doc1, v_doc1, v_doc_app, 'Dr Test One',
    'NMC-STAGE2-101', 'NMC-STAGE2-101', 'Test Clinic', 'Viral Fever',
    '[{"name":"Paracetamol 650","dosage":"1-0-1"}]'::jsonb,
    '[{"name":"Paracetamol 650","dosage":"1-0-1"}]'::jsonb,
    'verified'
  )
  returning id, verification_token::text into v_rx_id, v_rx_token;

  -- Initial file attachment works once
  v_attach := public.attach_prescription_files(v_rx_id, v_pat1::text || '/MC-RX-STAGE2-001.pdf', v_pat1::text || '/MC-RX-STAGE2-001.jpg');
  assert (v_attach ->> 'ok')::boolean = true, 'Initial file attachment must succeed';

  -- Direct mutation of clinical diagnosis after verification MUST be blocked
  begin
    update public.prescriptions set diagnosis = 'Tampered Diagnosis' where id = v_rx_id;
    assert false, 'Verified prescription diagnosis update must raise 42501';
  exception when insufficient_privilege then
    -- expected 42501
  end;

  -- QR check with real rx_code|verification_token passes
  perform set_config('request.jwt.claims', json_build_object('sub', v_pat1::text, 'role', 'authenticated')::text, true);
  v_qr := public.verify_prescription_qr('MC-RX-STAGE2-001|' || v_rx_token);
  assert (v_qr ->> 'is_verified')::boolean = true, 'Exact QR token payload must verify';

  -- QR check with wrong token portion must fail verification
  v_qr := public.verify_prescription_qr('MC-RX-STAGE2-001|00000000-0000-0000-0000-000000000000');
  assert (v_qr ->> 'is_verified')::boolean = false, 'Mismatched verification token must fail';

  -- Other doctor cannot cancel Dr1's prescription
  perform set_config('request.jwt.claims', json_build_object('sub', v_doc2::text, 'role', 'authenticated')::text, true);
  begin
    perform public.amend_or_cancel_prescription(v_rx_id, 'cancelled', 'Unauthorized attempt');
    assert false, 'Other doctor must not cancel prescription';
  exception when insufficient_privilege then
    -- expected 42501
  end;

  -- Issuing doctor cancels cleanly -> audit revision logged -> QR marks invalidated
  perform set_config('request.jwt.claims', json_build_object('sub', v_doc1::text, 'role', 'authenticated')::text, true);
  v_amend := public.amend_or_cancel_prescription(v_rx_id, 'cancelled', 'Patient allergic reaction');
  assert (v_amend ->> 'ok')::boolean = true;

  v_qr := public.verify_prescription_qr('MC-RX-STAGE2-001|' || v_rx_token);
  assert (v_qr ->> 'is_verified')::boolean = false, 'Cancelled prescription must no longer verify as active';
  assert (v_qr ->> 'status') = 'cancelled';

  perform set_config('role', 'postgres', true);
  select count(*) into v_rev_count from public.prescription_revisions where prescription_id = v_rx_id;
  assert v_rev_count >= 2, 'Creation and cancellation revisions must be logged';
end $$;

select 'ALL_STAGE2_POSTGRES_ASSERTIONS_PASSED' as verification_status;

rollback;
