-- ============================================================================
-- Phase 2: Authentication, Authorization, RLS, Consent, PINs & Audit Hardening
-- ============================================================================

-- 1. Server-side admin check (zero hardcoded emails)
create or replace function public.is_admin(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select (
    exists (
      select 1
      from public.profiles p
      where p.id = uid
        and p.role = 'admin'
    )
    or coalesce((auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin'
  );
$$;

revoke all on function public.is_admin(uuid) from public;
grant execute on function public.is_admin(uuid) to authenticated;

-- 2. Verified Doctor & Partner checks on backend
create or replace function public.is_verified_doctor(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    join public.doctor_applications da on da.user_id = p.id
    where p.id = uid
      and p.role in ('doctor', 'clinic')
      and da.verification_status = 'verified'
      and coalesce(trim(da.registration_number), '') <> ''
  );
$$;

revoke all on function public.is_verified_doctor(uuid) from public;
grant execute on function public.is_verified_doctor(uuid) to authenticated;

-- 3. Immutable Audit Logs hardening
alter table public.audit_logs enable row level security;
revoke update, delete on table public.audit_logs from authenticated, anon;
grant select, insert on table public.audit_logs to authenticated;

create or replace function public.prevent_audit_log_mutation()
returns trigger
language plpgsql
as $$
begin
  -- Allow only auth.users deletion FK ON DELETE SET NULL cascade (keeping payload intact)
  if tg_op = 'UPDATE'
     and new.action = old.action
     and new.record_id is not distinct from old.record_id
     and new.metadata = old.metadata
     and new.created_at = old.created_at
     and current_user in ('supabase_auth_admin', 'postgres', 'supabase_admin') then
    return new;
  end if;

  raise exception 'Audit logs are immutable and cannot be updated or deleted.'
    using errcode = '42501';
end;
$$;

drop trigger if exists trg_immutable_audit_logs on public.audit_logs;
create trigger trg_immutable_audit_logs
  before update or delete on public.audit_logs
  for each row
  execute function public.prevent_audit_log_mutation();

drop policy if exists "Users read and insert own audit logs" on public.audit_logs;
drop policy if exists "Users read own or admin reads audit logs" on public.audit_logs;
drop policy if exists "Authenticated users append own audit logs" on public.audit_logs;

create policy "Users read own or admin reads audit logs"
  on public.audit_logs for select
  to authenticated
  using (
    auth.uid() = user_id
    or auth.uid() = actor_id
    or auth.uid() = target_patient_id
    or auth.uid() = actor_user_id
    or public.is_admin(auth.uid())
  );

create policy "Authenticated users append own audit logs"
  on public.audit_logs for insert
  to authenticated
  with check (
    auth.uid() is not null
    and auth.uid() = coalesce(actor_id, actor_user_id, user_id)
  );

-- 4. Prevent client-side privilege escalation on public.profiles
create or replace function public.protect_profile_role()
returns trigger
language plpgsql
as $$
begin
  -- Allow server/service_role/postgres or approved admins
  if current_user in ('service_role', 'postgres', 'supabase_admin')
     or current_setting('role', true) = 'service_role'
     or public.is_admin(auth.uid()) then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.role := 'patient';
  elsif tg_op = 'UPDATE' then
    new.role := old.role;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_profile_role on public.profiles;
create trigger trg_protect_profile_role
  before insert or update on public.profiles
  for each row
  execute function public.protect_profile_role();

drop policy if exists "Users can view own profile" on public.profiles;
drop policy if exists "Users can insert own profile" on public.profiles;
drop policy if exists "Users can update own profile" on public.profiles;

create policy "Users can view own profile"
  on public.profiles for select
  to authenticated
  using (auth.uid() = id or public.is_admin(auth.uid()));

create policy "Users can insert own profile"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id and role = 'patient');

create policy "Users can update own profile"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id or public.is_admin(auth.uid()))
  with check (auth.uid() = id or public.is_admin(auth.uid()));

-- 5. Lock down doctor_applications & automate server-side role elevation upon admin approval
create or replace function public.protect_doctor_application_verification()
returns trigger
language plpgsql
as $$
begin
  if current_user in ('service_role', 'postgres', 'supabase_admin')
     or current_setting('role', true) = 'service_role'
     or public.is_admin(auth.uid()) then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.verification_status := 'pending';
    new.reviewed_at := null;
  elsif tg_op = 'UPDATE' then
    -- Resubmitting rejected application moves back to pending; never verified client-side
    if old.verification_status = 'rejected' and new.verification_status = 'pending' then
      new.verification_status := 'pending';
      new.reviewed_at := null;
    else
      new.verification_status := old.verification_status;
      new.reviewed_at := old.reviewed_at;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_doctor_application_verification on public.doctor_applications;
create trigger trg_protect_doctor_application_verification
  before insert or update on public.doctor_applications
  for each row
  execute function public.protect_doctor_application_verification();

create or replace function public.elevate_verified_doctor_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_target_role text;
begin
  if new.verification_status = 'verified'
     and old.verification_status is distinct from 'verified' then
    v_target_role := case
      when lower(coalesce(new.entity_type, 'doctor')) = 'clinic' then 'clinic'
      else 'doctor'
    end;

    update public.profiles
    set
      role = v_target_role,
      full_name = coalesce(nullif(trim(full_name), ''), new.full_name),
      updated_at = now()
    where id = new.user_id
      and role <> 'admin';

    insert into public.audit_logs (user_id, record_id, action, actor_id, actor_user_id, metadata)
    values (
      new.user_id,
      new.id::text,
      'doctor_application_verified',
      auth.uid(),
      auth.uid(),
      jsonb_build_object(
        'targetRole', v_target_role,
        'registrationNumber', new.registration_number
      )
    );
  elsif old.verification_status = 'verified'
        and new.verification_status in ('rejected', 'pending') then
    update public.profiles
    set role = 'patient', updated_at = now()
    where id = new.user_id
      and role in ('doctor', 'clinic');
  end if;

  return new;
end;
$$;

drop trigger if exists trg_elevate_verified_doctor_role on public.doctor_applications;
create trigger trg_elevate_verified_doctor_role
  after update of verification_status on public.doctor_applications
  for each row
  execute function public.elevate_verified_doctor_role();

alter table public.doctor_applications enable row level security;
grant select, insert, update on table public.doctor_applications to authenticated;
revoke all on table public.doctor_applications from anon;
drop policy if exists "Doctors insert own application" on public.doctor_applications;
drop policy if exists "Doctors update own or admin updates any" on public.doctor_applications;
drop policy if exists "Read verified or own or admin doctor profiles" on public.doctor_applications;

create policy "Read verified or own or admin doctor profiles"
  on public.doctor_applications for select
  to authenticated
  using (
    verification_status = 'verified'
    or auth.uid() = user_id
    or public.is_admin(auth.uid())
  );

create policy "Doctors insert own application"
  on public.doctor_applications for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and verification_status = 'pending'
  );

create policy "Doctors update own or admin updates any"
  on public.doctor_applications for update
  to authenticated
  using (auth.uid() = user_id or public.is_admin(auth.uid()))
  with check (auth.uid() = user_id or public.is_admin(auth.uid()));

-- 6. Expiring, single-doctor-scoped, instantly revocable Doctor PINs & Consent Grants
alter table public.doctor_pin_sessions
  add column if not exists scoped_doctor_id uuid references auth.users(id) on delete set null,
  add column if not exists revoked_at timestamptz;

alter table public.consent_permissions
  add column if not exists revoked_at timestamptz;

alter table public.doctor_pin_sessions enable row level security;
alter table public.consent_permissions enable row level security;
grant select, insert, update, delete on table public.doctor_pin_sessions to authenticated;
grant select, insert, update, delete on table public.consent_permissions to authenticated;

drop policy if exists "Patients manage own pin sessions and doctors redeem valid pin" on public.doctor_pin_sessions;
drop policy if exists "Patients manage own pin sessions" on public.doctor_pin_sessions;
drop policy if exists "Doctors view claimed pin sessions" on public.doctor_pin_sessions;

create policy "Patients manage own pin sessions"
  on public.doctor_pin_sessions for all
  to authenticated
  using (auth.uid() = patient_id)
  with check (auth.uid() = patient_id);

create policy "Doctors view claimed pin sessions"
  on public.doctor_pin_sessions for select
  to authenticated
  using (
    auth.uid() = doctor_user_id
    and revoked_at is null
    and expires_at > now()
  );

drop policy if exists "Patients manage own consent permissions" on public.consent_permissions;
create policy "Patients manage own consent permissions"
  on public.consent_permissions for all
  to authenticated
  using (auth.uid() = patient_id or auth.uid() = doctor_id)
  with check (auth.uid() = patient_id);

create or replace function public.has_active_doctor_consent(
  p_patient_id uuid,
  p_doctor_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select (
    (public.is_verified_doctor(p_doctor_id) or public.is_admin(p_doctor_id))
    and (
      exists (
        select 1
        from public.consent_permissions cp
        where cp.patient_id = p_patient_id
          and cp.doctor_id = p_doctor_id
          and cp.granted = true
          and cp.revoked_at is null
          and (cp.expires_at is null or cp.expires_at > now())
      )
      or exists (
        select 1
        from public.doctor_pin_sessions dps
        where dps.patient_id = p_patient_id
          and dps.doctor_user_id = p_doctor_id
          and dps.revoked_at is null
          and dps.expires_at > now()
      )
    )
  );
$$;

revoke all on function public.has_active_doctor_consent(uuid, uuid) from public;
grant execute on function public.has_active_doctor_consent(uuid, uuid) to authenticated;

create or replace function public.redeem_doctor_pin(p_pin_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_doctor_uid uuid := auth.uid();
  v_clean_pin text := trim(coalesce(p_pin_code, ''));
  v_pin_row record;
  v_patient record;
begin
  if v_doctor_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if not (public.is_verified_doctor(v_doctor_uid) or public.is_admin(v_doctor_uid)) then
    raise exception 'Only verified doctors can redeem a patient Health Locker PIN.'
      using errcode = '42501';
  end if;

  if v_clean_pin !~ '^\d{6}$' then
    return jsonb_build_object('ok', false, 'error', 'Enter a valid 6-digit PIN.');
  end if;

  select *
  into v_pin_row
  from public.doctor_pin_sessions
  where pin_code = v_clean_pin
    and revoked_at is null
    and expires_at > now()
    and (scoped_doctor_id is null or scoped_doctor_id = v_doctor_uid)
    and (doctor_user_id is null or doctor_user_id = v_doctor_uid)
  order by created_at desc
  limit 1;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', 'Invalid, expired, revoked, or already-claimed PIN.'
    );
  end if;

  update public.doctor_pin_sessions
  set
    doctor_user_id = v_doctor_uid,
    scoped_doctor_id = coalesce(scoped_doctor_id, v_doctor_uid)
  where id = v_pin_row.id;

  insert into public.consent_permissions (
    patient_id, doctor_id, granted, expires_at, revoked_at, updated_at
  )
  values (
    v_pin_row.patient_id, v_doctor_uid, true, v_pin_row.expires_at, null, now()
  )
  on conflict (patient_id, doctor_id) do update
  set
    granted = true,
    expires_at = excluded.expires_at,
    revoked_at = null,
    updated_at = now();

  insert into public.audit_logs (
    user_id, record_id, action, actor_id, actor_user_id, target_patient_id, metadata
  )
  values (
    v_pin_row.patient_id,
    v_pin_row.id::text,
    'doctor_pin_redeem',
    v_doctor_uid,
    v_doctor_uid,
    v_pin_row.patient_id,
    jsonb_build_object('expiresAt', v_pin_row.expires_at)
  );

  select full_name, age, blood_group, allergies
  into v_patient
  from public.profiles
  where id = v_pin_row.patient_id;

  return jsonb_build_object(
    'ok', true,
    'patient_id', v_pin_row.patient_id,
    'expires_at', v_pin_row.expires_at,
    'patient_name', coalesce(v_patient.full_name, 'Patient'),
    'age', v_patient.age,
    'blood_group', v_patient.blood_group,
    'allergies', coalesce(v_patient.allergies, array[]::text[])
  );
end;
$$;

revoke all on function public.redeem_doctor_pin(text) from public;
grant execute on function public.redeem_doctor_pin(text) to authenticated;

create or replace function public.revoke_doctor_pin_and_consent(
  p_doctor_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  update public.doctor_pin_sessions
  set revoked_at = now()
  where patient_id = v_uid
    and revoked_at is null
    and (p_doctor_id is null or doctor_user_id = p_doctor_id or scoped_doctor_id = p_doctor_id);

  update public.consent_permissions
  set granted = false, revoked_at = now(), updated_at = now()
  where patient_id = v_uid
    and (p_doctor_id is null or doctor_id = p_doctor_id);

  insert into public.audit_logs (
    user_id, record_id, action, actor_id, actor_user_id, target_patient_id, metadata
  )
  values (
    v_uid,
    'consent-revocation',
    'doctor_pin_revoke',
    v_uid,
    v_uid,
    v_uid,
    jsonb_build_object('doctorId', p_doctor_id)
  );
end;
$$;

revoke all on function public.revoke_doctor_pin_and_consent(uuid) from public;
grant execute on function public.revoke_doctor_pin_and_consent(uuid) to authenticated;

-- 7. Appointments schema & strict RLS
alter table public.appointments
  add column if not exists patient_user_id uuid references auth.users(id) on delete cascade,
  add column if not exists patient_email text,
  add column if not exists doctor_application_id uuid references public.doctor_applications(id) on delete set null,
  add column if not exists doctor_reg_no text,
  add column if not exists specialty text,
  add column if not exists clinic_name text,
  add column if not exists visit_type text default 'clinic',
  add column if not exists reason text,
  add column if not exists history_access_granted boolean not null default true;

create or replace function public.sync_appointment_user_columns()
returns trigger
language plpgsql
as $$
begin
  new.patient_id := coalesce(new.patient_id, new.patient_user_id);
  new.patient_user_id := coalesce(new.patient_user_id, new.patient_id);
  return new;
end;
$$;

drop trigger if exists trg_sync_appointment_user_columns on public.appointments;
create trigger trg_sync_appointment_user_columns
  before insert or update on public.appointments
  for each row
  execute function public.sync_appointment_user_columns();

grant select, insert, update on table public.appointments to authenticated;
alter table public.appointments enable row level security;

drop policy if exists "Patients and assigned verified doctors select appointments" on public.appointments;
drop policy if exists "Patients insert own appointments" on public.appointments;
drop policy if exists "Patients or assigned verified doctors update appointments" on public.appointments;

create policy "Patients and assigned verified doctors select appointments"
  on public.appointments for select
  to authenticated
  using (
    auth.uid() = coalesce(patient_user_id, patient_id)
    or exists (
      select 1
      from public.doctor_applications da
      where da.user_id = auth.uid()
        and da.verification_status = 'verified'
        and (doctor_id = auth.uid() or doctor_application_id = da.id)
    )
    or public.is_admin(auth.uid())
  );

create policy "Patients insert own appointments"
  on public.appointments for insert
  to authenticated
  with check (
    auth.uid() = coalesce(patient_user_id, patient_id)
  );

create policy "Patients or assigned verified doctors update appointments"
  on public.appointments for update
  to authenticated
  using (
    auth.uid() = coalesce(patient_user_id, patient_id)
    or exists (
      select 1
      from public.doctor_applications da
      where da.user_id = auth.uid()
        and da.verification_status = 'verified'
        and (doctor_id = auth.uid() or doctor_application_id = da.id)
    )
    or public.is_admin(auth.uid())
  )
  with check (
    auth.uid() = coalesce(patient_user_id, patient_id)
    or exists (
      select 1
      from public.doctor_applications da
      where da.user_id = auth.uid()
        and da.verification_status = 'verified'
        and (doctor_id = auth.uid() or doctor_application_id = da.id)
    )
    or public.is_admin(auth.uid())
  );

-- 8. Patient Vitals, Medical History & Health Documents strict RLS (Own OR Active Doctor Consent)
create table if not exists public.patient_vitals (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid unique not null references auth.users(id) on delete cascade,
  heart_rate text,
  blood_pressure text,
  body_temp text,
  spo2 text,
  blood_sugar text,
  bmi text,
  recorded_label text,
  recorded_at timestamptz not null default now()
);

grant select, insert, update, delete on table public.patient_vitals to authenticated;
alter table public.patient_vitals enable row level security;

drop policy if exists "Patients manage own vitals" on public.patient_vitals;
drop policy if exists "Consented verified doctors read patient vitals" on public.patient_vitals;

create policy "Patients manage own vitals"
  on public.patient_vitals for all
  to authenticated
  using (auth.uid() = patient_id)
  with check (auth.uid() = patient_id);

create policy "Consented verified doctors read patient vitals"
  on public.patient_vitals for select
  to authenticated
  using (public.has_active_doctor_consent(patient_id, auth.uid()));

create table if not exists public.medical_history (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references auth.users(id) on delete cascade,
  condition_name text not null,
  diagnosed_date date not null default current_date,
  medicines_used jsonb not null default '[]'::jsonb,
  doctor_notes text,
  created_at timestamptz not null default now()
);

grant select, insert, update, delete on table public.medical_history to authenticated;
alter table public.medical_history enable row level security;

drop policy if exists "Patients manage own medical history" on public.medical_history;
drop policy if exists "Consented verified doctors read medical history" on public.medical_history;

create policy "Patients manage own medical history"
  on public.medical_history for all
  to authenticated
  using (auth.uid() = patient_id)
  with check (auth.uid() = patient_id);

create policy "Consented verified doctors read medical history"
  on public.medical_history for select
  to authenticated
  using (public.has_active_doctor_consent(patient_id, auth.uid()));

alter table public.health_documents enable row level security;
drop policy if exists "Patients manage own health documents" on public.health_documents;
drop policy if exists "Consented verified doctors read health documents" on public.health_documents;

create policy "Patients manage own health documents"
  on public.health_documents for all
  to authenticated
  using (auth.uid() = patient_id)
  with check (auth.uid() = patient_id);

create policy "Consented verified doctors read health documents"
  on public.health_documents for select
  to authenticated
  using (public.has_active_doctor_consent(patient_id, auth.uid()));

-- 9. Update prescriptions SELECT & storage policies to use is_admin() and active consent/PIN checks
drop policy if exists "Prescriptions select own or verified doctor" on public.prescriptions;
create policy "Prescriptions select own or verified doctor"
  on public.prescriptions for select
  to authenticated
  using (
    auth.uid() = patient_id
    or auth.uid() = patient_user_id
    or auth.uid() = doctor_id
    or auth.uid() = doctor_user_id
    or auth.uid() = verified_by_doctor_id
    or public.is_admin(auth.uid())
  );

drop policy if exists "Patients and authorized doctors select medical records" on storage.objects;
create policy "Patients and authorized doctors select medical records"
  on storage.objects for select
  to authenticated
  using (
    bucket_id in ('medical-records', 'health-records')
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.has_active_doctor_consent(((storage.foldername(name))[1])::uuid, auth.uid())
      or public.is_admin(auth.uid())
    )
  );

drop policy if exists "Patients and issuing doctors select prescription files" on storage.objects;
create policy "Patients and issuing doctors select prescription files"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'prescription-files'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (
        select 1 from public.prescriptions p
        where (p.pdf_url = name or p.jpg_url = name)
          and (p.patient_id = auth.uid() or p.patient_user_id = auth.uid() or p.doctor_id = auth.uid() or p.doctor_user_id = auth.uid())
      )
      or public.is_admin(auth.uid())
    )
  );

drop policy if exists "Doctors and admin select credentials" on storage.objects;
create policy "Doctors and admin select credentials"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'doctor-credentials'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin(auth.uid())
    )
  );

-- 10. Verified doctor consented patient lookup RPC (logs record_view in audit_logs)
create or replace function public.doctor_get_consented_patient_records(
  p_patient_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_doc_uid uuid := auth.uid();
  v_profile record;
  v_vitals jsonb;
  v_history jsonb;
  v_docs jsonb;
begin
  if v_doc_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if not public.has_active_doctor_consent(p_patient_id, v_doc_uid) then
    raise exception 'Active patient consent or valid non-expired Doctor PIN is required.'
      using errcode = '42501';
  end if;

  select full_name, age, blood_group, allergies
  into v_profile
  from public.profiles
  where id = p_patient_id;

  select to_jsonb(pv)
  into v_vitals
  from public.patient_vitals pv
  where pv.patient_id = p_patient_id
  limit 1;

  select coalesce(jsonb_agg(to_jsonb(mh) order by mh.diagnosed_date desc), '[]'::jsonb)
  into v_history
  from public.medical_history mh
  where mh.patient_id = p_patient_id;

  select coalesce(jsonb_agg(to_jsonb(hd) order by hd.document_date desc), '[]'::jsonb)
  into v_docs
  from public.health_documents hd
  where hd.patient_id = p_patient_id;

  insert into public.audit_logs (
    user_id, record_id, action, actor_id, actor_user_id, target_patient_id, metadata
  )
  values (
    p_patient_id,
    'consented-patient-records',
    'record_view',
    v_doc_uid,
    v_doc_uid,
    p_patient_id,
    jsonb_build_object('source', 'doctor_get_consented_patient_records')
  );

  return jsonb_build_object(
    'profile', jsonb_build_object(
      'full_name', coalesce(v_profile.full_name, 'Patient'),
      'age', v_profile.age,
      'blood_group', v_profile.blood_group,
      'allergies', coalesce(v_profile.allergies, array[]::text[])
    ),
    'vitals', v_vitals,
    'medical_history', v_history,
    'health_documents', v_docs
  );
end;
$$;

revoke all on function public.doctor_get_consented_patient_records(uuid) from public;
grant execute on function public.doctor_get_consented_patient_records(uuid) to authenticated;

-- Also update verify_prescription_qr to log authoritative QR verification in audit_logs
create or replace function public.verify_prescription_qr(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_clean text := trim(coalesce(p_code, ''));
  v_row record;
  v_doc_verified boolean := false;
  v_is_verified boolean := false;
begin
  if v_uid is null then
    raise exception 'Authentication required to verify prescriptions'
      using errcode = '42501';
  end if;

  if v_clean = '' then
    return jsonb_build_object(
      'found', false,
      'is_verified', false,
      'status', 'not_found'
    );
  end if;

  if position('|' in v_clean) > 0 then
    v_clean := trim(split_part(v_clean, '|', 1));
  end if;

  select
    p.id,
    p.patient_id,
    p.rx_code,
    p.verification_id,
    p.verification_token,
    p.status,
    p.doctor_name,
    coalesce(nullif(p.doctor_reg_no, ''), p.doctor_registration_number) as doctor_reg_no,
    p.clinic_name,
    p.verified_by_doctor_id,
    p.verified_at,
    p.issued_at,
    p.created_at
  into v_row
  from public.prescriptions p
  where p.rx_code = v_clean
     or p.verification_id = v_clean
     or p.id::text = v_clean
     or p.verification_token::text = v_clean
  limit 1;

  if not found then
    return jsonb_build_object(
      'found', false,
      'is_verified', false,
      'status', 'not_found',
      'queried_code', v_clean
    );
  end if;

  if v_row.verified_by_doctor_id is not null then
    v_doc_verified := public.is_verified_doctor(v_row.verified_by_doctor_id);
  end if;

  v_is_verified := (
    v_row.status = 'verified'
    and v_row.verified_by_doctor_id is not null
    and v_doc_verified
  );

  insert into public.audit_logs (
    user_id, record_id, action, actor_id, actor_user_id, target_patient_id, metadata
  )
  values (
    coalesce(v_row.patient_id, v_uid),
    v_row.id::text,
    'prescription_qr_verify',
    v_uid,
    v_uid,
    v_row.patient_id,
    jsonb_build_object(
      'rxCode', v_row.rx_code,
      'isVerified', v_is_verified,
      'status', v_row.status
    )
  );

  return jsonb_build_object(
    'found', true,
    'id', v_row.id,
    'rx_code', v_row.rx_code,
    'verification_id', v_row.verification_id,
    'verification_token', v_row.verification_token,
    'status', v_row.status,
    'is_verified', v_is_verified,
    'doctor_name', v_row.doctor_name,
    'doctor_reg_no', v_row.doctor_reg_no,
    'clinic_name', v_row.clinic_name,
    'verified_by_doctor_id', v_row.verified_by_doctor_id,
    'verified_at', v_row.verified_at,
    'issued_at', coalesce(v_row.issued_at, v_row.created_at)
  );
end;
$$;

revoke all on function public.verify_prescription_qr(text) from public;
grant execute on function public.verify_prescription_qr(text) to authenticated;

notify pgrst, 'reload schema';
