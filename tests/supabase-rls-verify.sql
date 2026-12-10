-- Transactional Stage 1 Security Verification (rolled back at end; leaves zero test data)
begin;

do $$
declare
  v_pat1 uuid := '11111111-1111-4111-8111-111111111111';
  v_pat2 uuid := '22222222-2222-4222-8222-222222222222';
  v_doc1 uuid := '33333333-3333-4333-8333-333333333333';
  v_doc_app uuid := '44444444-4444-4444-8444-444444444444';
  v_apt_active uuid := '55555555-5555-4555-8555-555555555555';
  v_apt_cancelled uuid := '66666666-6666-4666-8666-666666666666';
  v_pin_res jsonb;
  v_pin text;
  v_pin_res2 jsonb;
  v_pin2 text;
  v_redeem jsonb;
  v_records jsonb;
  v_count integer;
  v_stored_pin_code text;
  v_stored_pin_hash text;
  v_consult jsonb;
  v_rate jsonb;
  v_i integer;
begin
  -- Seed ephemeral auth users
  insert into auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
    (v_pat1, 'stage1-pat1@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb, now(), now()),
    (v_pat2, 'stage1-pat2@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb, now(), now()),
    (v_doc1, 'stage1-doc1@example.test', 'authenticated', 'authenticated', '{}'::jsonb, '{}'::jsonb, now(), now());

  -- Seed profiles directly (triggers guard non-admin client updates; superuser/postgres setup)
  insert into public.profiles (id, email, full_name, role, consent_granted, shared_with_doctors)
  values
    (v_pat1, 'stage1-pat1@example.test', 'Patient One', 'patient', false, false),
    (v_pat2, 'stage1-pat2@example.test', 'Patient Two', 'patient', false, false),
    (v_doc1, 'stage1-doc1@example.test', 'Dr Verified Test', 'doctor', false, false);

  insert into public.doctor_applications (
    id, user_id, full_name, email, entity_type, specialty,
    registration_number, medical_council, registration_year, verification_status
  )
  values (
    v_doc_app, v_doc1, 'Dr Verified Test', 'stage1-doc1@example.test',
    'doctor', 'General Medicine', 'NMC-TEST-9911', 'NMC', '2018', 'verified'
  );

  assert public.is_verified_doctor(v_doc1) = true, 'is_verified_doctor must be true for verified doctor';

  -- Seed family members: Mom has consent ON, Dad has consent OFF
  insert into public.family_members (user_id, member_slug, label, full_name, relation, blood_group, consent_granted, shared_with_doctors)
  values
    (v_pat1, 'mom', 'Mom', 'Mom One', 'Mother', 'B+', true, true),
    (v_pat1, 'dad', 'Dad', 'Dad One', 'Father', 'A+', false, false);

  -- Seed isolated records for pat1 ('mom', 'dad') and pat2 ('self')
  insert into public.health_documents (patient_id, family_member_slug, title, category, issuer_name, source_type)
  values
    (v_pat1, 'mom', 'Mom Blood Report', 'Lab Reports', 'Lab A', 'user_upload'),
    (v_pat1, 'dad', 'Dad Cardiology Report', 'Lab Reports', 'Lab B', 'user_upload'),
    (v_pat2, 'self', 'Patient2 Private Report', 'Lab Reports', 'Lab C', 'user_upload');

  insert into public.appointments (
    id, patient_id, patient_user_id, patient_name, family_member_slug, doctor_id, doctor_application_id,
    doctor_name, appointment_date, time_slot, status, consultation_type, visit_type,
    token_number, current_serving_token, history_access_granted, video_room_id, video_call_status
  )
  values
    (v_apt_active, v_pat1, v_pat1, 'Mom One', 'mom', v_doc1, v_doc_app, 'Dr Verified Test', current_date::text, '10:00 AM', 'confirmed', 'video', 'video', 1, 1, true, 'medchoice-consult-test-room-1', 'scheduled'),
    (v_apt_cancelled, v_pat1, v_pat1, 'Mom One', 'mom', v_doc1, v_doc_app, 'Dr Verified Test', current_date::text, '11:00 AM', 'cancelled', 'video', 'video', 2, 1, true, 'medchoice-consult-test-room-2', 'scheduled');

  -- Simulate Patient 1 authenticated session
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_pat1::text, 'role', 'authenticated')::text, true);

  -- Patient 1 cannot read Patient 2 records
  select count(*) into v_count from public.health_documents where patient_id = v_pat2;
  assert v_count = 0, 'Cross-family read must return 0 rows';

  -- Generating PIN for unconsented member Dad must be rejected
  v_pin_res := public.create_doctor_pin_session('dad', null, null);
  assert (v_pin_res ->> 'ok')::boolean = false, 'PIN creation without consent must fail';

  -- Generating PIN for consented Mom succeeds; refreshing invalidates older PIN; plaintext not stored
  v_pin_res := public.create_doctor_pin_session('mom', null, null);
  assert (v_pin_res ->> 'ok')::boolean = true, 'PIN creation for consented Mom must succeed';
  v_pin := v_pin_res ->> 'pin';

  v_pin_res2 := public.create_doctor_pin_session('mom', null, null);
  assert (v_pin_res2 ->> 'ok')::boolean = true, 'Refresh PIN must succeed';
  v_pin2 := v_pin_res2 ->> 'pin';

  -- Switch to postgres role briefly only to inspect raw stored columns for plaintext check
  perform set_config('role', 'postgres', true);
  select pin_code, pin_hash into v_stored_pin_code, v_stored_pin_hash
  from public.doctor_pin_sessions
  where id = (v_pin_res2 ->> 'session_id')::uuid;
  assert v_stored_pin_code is null, 'Plaintext pin_code must be NULL in DB';
  assert length(v_stored_pin_hash) = 64, 'SHA-256 pin_hash must be stored';

  -- Switch to Verified Doctor session
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_doc1::text, 'role', 'authenticated')::text, true);

  -- Refresh invalidated v_pin
  v_redeem := public.redeem_doctor_pin(v_pin);
  assert (v_redeem ->> 'ok')::boolean = false, 'Refreshed old PIN must be rejected';

  -- Valid v_pin2 redeems for Mom ONLY
  v_redeem := public.redeem_doctor_pin(v_pin2);
  assert (v_redeem ->> 'ok')::boolean = true, 'Active PIN must redeem';
  assert (v_redeem ->> 'family_member_slug') = 'mom', 'PIN must bind strictly to mom';

  -- Replay of already-used single-use PIN must fail
  v_redeem := public.redeem_doctor_pin(v_pin2);
  assert (v_redeem ->> 'ok')::boolean = false, 'Single-use PIN must not replay';

  -- Doctor CAN access Mom via RLS & RPC
  assert public.has_active_doctor_consent(v_pat1, v_doc1, 'mom') = true;
  select count(*) into v_count from public.health_documents where patient_id = v_pat1 and family_member_slug = 'mom';
  assert v_count = 1, 'Doctor authorized for Mom must see Mom documents';

  v_records := public.doctor_get_consented_patient_records(v_pat1, 'mom');
  assert jsonb_array_length(v_records -> 'health_documents') = 1, 'Consented RPC returns Mom records';

  -- Member isolation test: Doctor authorized for Mom CANNOT access Dad or Patient 2
  assert public.has_active_doctor_consent(v_pat1, v_doc1, 'dad') = false, 'Doctor authorized for Mom must NOT have consent for Dad';
  assert public.has_active_doctor_consent(v_pat2, v_doc1, 'self') = false, 'Doctor must NOT have consent for Patient 2';
  select count(*) into v_count from public.health_documents where patient_id = v_pat1 and family_member_slug = 'dad';
  assert v_count = 0, 'RLS must block Dad documents from Mom-authorized doctor';

  begin
    perform public.doctor_get_consented_patient_records(v_pat1, 'dad');
    assert false, 'Expected exception when accessing unconsented Dad';
  exception when insufficient_privilege then
    -- expected 42501
  end;

  -- Consultation authorization: Pat2 denied, cancelled denied, Pat1/Doc1 allowed
  v_consult := public.get_authorized_consultation_session(v_apt_cancelled);
  assert (v_consult ->> 'authorized')::boolean = false, 'Cancelled appointment room must be denied';

  v_consult := public.get_authorized_consultation_session(v_apt_active);
  assert (v_consult ->> 'authorized')::boolean = true, 'Assigned verified doctor allowed into active consultation';

  -- Switch to Patient 2: unauthorized participant must be denied consultation
  perform set_config('request.jwt.claims', json_build_object('sub', v_pat2::text, 'role', 'authenticated')::text, true);
  v_consult := public.get_authorized_consultation_session(v_apt_active);
  assert (v_consult ->> 'authorized')::boolean = false, 'Other patient must be denied consultation access';

  -- Patient 1 revokes consent -> Doctor immediately blocked
  perform set_config('request.jwt.claims', json_build_object('sub', v_pat1::text, 'role', 'authenticated')::text, true);
  perform public.revoke_doctor_pin_and_consent(v_doc1, 'mom');

  perform set_config('request.jwt.claims', json_build_object('sub', v_doc1::text, 'role', 'authenticated')::text, true);
  assert public.has_active_doctor_consent(v_pat1, v_doc1, 'mom') = false, 'Revocation must block immediately';

  -- Session expiry test: restore grant then expire it
  perform set_config('role', 'postgres', true);
  update public.consent_permissions
  set granted = true, revoked_at = null, expires_at = now() - interval '5 minutes'
  where patient_id = v_pat1 and family_member_slug = 'mom' and doctor_id = v_doc1;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_doc1::text, 'role', 'authenticated')::text, true);
  assert public.has_active_doctor_consent(v_pat1, v_doc1, 'mom') = false, 'Expired session must deny access';

  -- Brute-force lockout test: 5 bad PINs trigger lockout
  for v_i in 1..6 loop
    v_redeem := public.redeem_doctor_pin('000001');
  end loop;
  assert (v_redeem ->> 'error') ilike '%Too many invalid PIN attempts%', 'Brute-force lockout must trigger after 5 bad attempts';

  -- AI rate-limit check
  for v_i in 1..3 loop
    v_rate := public.consume_ai_rate_limit('test_action', 2, 600);
  end loop;
  assert (v_rate ->> 'allowed')::boolean = false, 'AI rate limiter must block after exceeding quota';

  raise notice 'ALL_STAGE1_POSTGRES_ASSERTIONS_PASSED';
end $$;

select 'ALL_STAGE1_POSTGRES_ASSERTIONS_PASSED' as verification_status;

rollback;
