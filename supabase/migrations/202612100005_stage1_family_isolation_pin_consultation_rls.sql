-- ============================================================================
-- Stage 1: Critical Security Hardening
-- 1. Family-member medical record isolation across DB, RPCs, Storage & Audit
-- 2. Hashed, rate-limited, single-use, member-bound Doctor PIN sessions
-- 3. Authorized Video Consultation access RPC
-- 4. Fixed is_verified_doctor(), storage UUID guard, & prescription-files scoping
-- 5. Server-side AI rate limiting table & RPC
-- ============================================================================

create extension if not exists pgcrypto with schema extensions;

-- ----------------------------------------------------------------------------
-- 1. Fix is_verified_doctor() to match live doctor_applications.registration_number
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- 2. Add backward-compatible family_member_slug to all clinical & consent tables
-- ----------------------------------------------------------------------------
alter table public.patient_vitals
  add column if not exists family_member_slug text not null default 'self';

alter table public.patient_vitals
  drop constraint if exists patient_vitals_patient_id_key;

create unique index if not exists idx_patient_vitals_patient_member
  on public.patient_vitals (patient_id, family_member_slug);

alter table public.medical_history
  add column if not exists family_member_slug text not null default 'self';

create index if not exists idx_medical_history_patient_member
  on public.medical_history (patient_id, family_member_slug, diagnosed_date desc);

alter table public.health_documents
  add column if not exists family_member_slug text not null default 'self';

create index if not exists idx_health_documents_patient_member
  on public.health_documents (patient_id, family_member_slug, document_date desc);

alter table public.prescriptions
  add column if not exists family_member_slug text not null default 'self';

create index if not exists idx_prescriptions_patient_member
  on public.prescriptions (patient_id, family_member_slug);

-- Preserve historical patient prescriptions even if a doctor deletes their account
alter table public.prescriptions
  drop constraint if exists prescriptions_doctor_id_fkey;
alter table public.prescriptions
  add constraint prescriptions_doctor_id_fkey
  foreign key (doctor_id) references public.doctor_applications(user_id)
  on delete set null;

alter table public.appointments
  add column if not exists family_member_slug text not null default 'self';

alter table public.doctor_pin_sessions
  add column if not exists family_member_slug text not null default 'self',
  add column if not exists pin_hash text,
  add column if not exists pin_salt text,
  add column if not exists claimed_at timestamptz;

alter table public.doctor_pin_sessions
  alter column pin_code drop not null;

-- Scrub any legacy plaintext PIN codes into one-way salted SHA-256 hashes
update public.doctor_pin_sessions
set
  pin_salt = coalesce(pin_salt, id::text),
  pin_hash = coalesce(
    pin_hash,
    encode(
      extensions.digest(
        coalesce(pin_salt, id::text) || ':' || coalesce(pin_code, ''),
        'sha256'
      ),
      'hex'
    )
  ),
  pin_code = null
where pin_code is not null
   or pin_hash is null;

alter table public.consent_permissions
  add column if not exists family_member_slug text not null default 'self';

alter table public.consent_permissions
  drop constraint if exists consent_permissions_patient_id_doctor_id_key;

create unique index if not exists idx_consent_permissions_member_doctor
  on public.consent_permissions (patient_id, family_member_slug, doctor_id);

alter table public.audit_logs
  add column if not exists family_member_slug text;

-- ----------------------------------------------------------------------------
-- 3. Brute-force tracking & hashed single-use member-bound Doctor PIN RPCs
-- ----------------------------------------------------------------------------
create table if not exists public.pin_redemption_attempts (
  id uuid primary key default gen_random_uuid(),
  doctor_user_id uuid not null references auth.users(id) on delete cascade,
  attempted_at timestamptz not null default now(),
  success boolean not null default false
);

create index if not exists idx_pin_attempts_doctor_time
  on public.pin_redemption_attempts (doctor_user_id, attempted_at desc);

alter table public.pin_redemption_attempts enable row level security;
revoke all on table public.pin_redemption_attempts from authenticated, anon;

create or replace function public.hash_doctor_pin(p_salt text, p_pin text)
returns text
language sql
immutable
as $$
  select encode(
    extensions.digest(
      coalesce(p_salt, '') || ':' || trim(coalesce(p_pin, '')),
      'sha256'
    ),
    'hex'
  );
$$;

revoke all on function public.hash_doctor_pin(text, text) from public;

-- Drop earlier overload before creating member-scoped functions
drop function if exists public.has_active_doctor_consent(uuid, uuid) cascade;
drop function if exists public.doctor_get_consented_patient_records(uuid) cascade;
drop function if exists public.revoke_doctor_pin_and_consent(uuid) cascade;

create or replace function public.is_member_sharing_enabled(
  p_patient_id uuid,
  p_member_slug text default 'self'
)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_slug text := coalesce(nullif(trim(p_member_slug), ''), 'self');
  v_member record;
  v_profile record;
begin
  select consent_granted, shared_with_doctors
  into v_member
  from public.family_members
  where user_id = p_patient_id
    and member_slug = v_slug
  limit 1;

  if found then
    return coalesce(v_member.consent_granted, false)
      and coalesce(v_member.shared_with_doctors, false);
  end if;

  if v_slug = 'self' then
    select consent_granted, shared_with_doctors
    into v_profile
    from public.profiles
    where id = p_patient_id
    limit 1;

    if found then
      return coalesce(v_profile.consent_granted, false)
        and coalesce(v_profile.shared_with_doctors, false);
    end if;
  end if;

  return false;
end;
$$;

revoke all on function public.is_member_sharing_enabled(uuid, text) from public;

create or replace function public.has_active_doctor_consent(
  p_patient_id uuid,
  p_doctor_id uuid,
  p_member_slug text default 'self'
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select (
    p_patient_id is not null
    and p_doctor_id is not null
    and (public.is_verified_doctor(p_doctor_id) or public.is_admin(p_doctor_id))
    and (
      public.is_admin(p_doctor_id)
      or (
        public.is_member_sharing_enabled(
          p_patient_id,
          coalesce(nullif(trim(p_member_slug), ''), 'self')
        )
        and exists (
          select 1
          from public.consent_permissions cp
          where cp.patient_id = p_patient_id
            and cp.doctor_id = p_doctor_id
            and cp.family_member_slug = coalesce(nullif(trim(p_member_slug), ''), 'self')
            and cp.granted = true
            and cp.revoked_at is null
            and (cp.expires_at is null or cp.expires_at > now())
        )
      )
    )
  );
$$;

revoke all on function public.has_active_doctor_consent(uuid, uuid, text) from public;
grant execute on function public.has_active_doctor_consent(uuid, uuid, text) to authenticated;

create or replace function public.create_doctor_pin_session(
  p_family_member_slug text default 'self',
  p_scoped_doctor_id uuid default null,
  p_pin_code text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_slug text := coalesce(nullif(trim(p_family_member_slug), ''), 'self');
  v_pin text := trim(coalesce(p_pin_code, ''));
  v_salt text;
  v_hash text;
  v_expires_at timestamptz := now() + interval '2 hours';
  v_session_id uuid;
  v_rand_bytes bytea;
  v_num bigint;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if v_slug <> 'self' and not exists (
    select 1
    from public.family_members fm
    where fm.user_id = v_uid
      and fm.member_slug = v_slug
  ) then
    return jsonb_build_object(
      'ok', false,
      'error', 'Family member profile not found on your account.'
    );
  end if;

  if not public.is_member_sharing_enabled(v_uid, v_slug) then
    return jsonb_build_object(
      'ok', false,
      'error', 'Doctor sharing consent is currently disabled for this family member.'
    );
  end if;

  if v_pin = '' then
    v_rand_bytes := extensions.gen_random_bytes(4);
    v_num := ((get_byte(v_rand_bytes, 0) & 127)::bigint << 24)
           | (get_byte(v_rand_bytes, 1)::bigint << 16)
           | (get_byte(v_rand_bytes, 2)::bigint << 8)
           | get_byte(v_rand_bytes, 3)::bigint;
    v_pin := lpad(((v_num % 900000) + 100000)::text, 6, '0');
  elsif v_pin !~ '^\d{6}$' then
    return jsonb_build_object('ok', false, 'error', 'PIN must be exactly 6 digits.');
  end if;

  -- Invalidate all earlier active PINs for this exact family member
  update public.doctor_pin_sessions
  set revoked_at = now()
  where patient_id = v_uid
    and family_member_slug = v_slug
    and revoked_at is null;

  v_salt := encode(extensions.gen_random_bytes(16), 'hex');
  v_hash := public.hash_doctor_pin(v_salt, v_pin);

  insert into public.doctor_pin_sessions (
    patient_id,
    family_member_slug,
    pin_code,
    pin_hash,
    pin_salt,
    scoped_doctor_id,
    expires_at,
    revoked_at,
    claimed_at
  )
  values (
    v_uid,
    v_slug,
    null,
    v_hash,
    v_salt,
    p_scoped_doctor_id,
    v_expires_at,
    null,
    null
  )
  returning id into v_session_id;

  insert into public.audit_logs (
    user_id, record_id, action, actor_id, actor_user_id, target_patient_id, family_member_slug, metadata
  )
  values (
    v_uid,
    v_session_id::text,
    'doctor_pin_share',
    v_uid,
    v_uid,
    v_uid,
    v_slug,
    jsonb_build_object(
      'familyMemberSlug', v_slug,
      'scopedDoctorId', p_scoped_doctor_id,
      'expiresAt', v_expires_at
    )
  );

  return jsonb_build_object(
    'ok', true,
    'session_id', v_session_id,
    'pin', v_pin,
    'family_member_slug', v_slug,
    'expires_at', v_expires_at
  );
end;
$$;

revoke all on function public.create_doctor_pin_session(text, uuid, text) from public;
grant execute on function public.create_doctor_pin_session(text, uuid, text) to authenticated;

create or replace function public.redeem_doctor_pin(p_pin_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_doctor_uid uuid := auth.uid();
  v_clean_pin text := trim(coalesce(p_pin_code, ''));
  v_failed_recent integer := 0;
  v_pin_row record;
  v_member record;
  v_profile record;
  v_name text;
  v_age integer;
  v_blood text;
  v_allergies text[];
begin
  if v_doctor_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if not (public.is_verified_doctor(v_doctor_uid) or public.is_admin(v_doctor_uid)) then
    raise exception 'Only verified doctors can redeem a patient Health Locker PIN.'
      using errcode = '42501';
  end if;

  select count(*)
  into v_failed_recent
  from public.pin_redemption_attempts
  where doctor_user_id = v_doctor_uid
    and success = false
    and attempted_at > now() - interval '15 minutes';

  if v_failed_recent >= 5 then
    return jsonb_build_object(
      'ok', false,
      'error', 'Too many invalid PIN attempts. Wait 15 minutes before trying again.'
    );
  end if;

  if v_clean_pin !~ '^\d{6}$' then
    insert into public.pin_redemption_attempts (doctor_user_id, success)
    values (v_doctor_uid, false);
    return jsonb_build_object('ok', false, 'error', 'Enter a valid 6-digit PIN.');
  end if;

  -- Lock candidate row with FOR UPDATE SKIP LOCKED to enforce strict single-use claim
  select *
  into v_pin_row
  from public.doctor_pin_sessions dps
  where dps.pin_hash is not null
    and dps.pin_salt is not null
    and dps.pin_hash = public.hash_doctor_pin(dps.pin_salt, v_clean_pin)
    and dps.revoked_at is null
    and dps.claimed_at is null
    and dps.doctor_user_id is null
    and dps.expires_at > now()
    and (dps.scoped_doctor_id is null or dps.scoped_doctor_id = v_doctor_uid)
  order by dps.created_at desc
  limit 1
  for update skip locked;

  if not found then
    insert into public.pin_redemption_attempts (doctor_user_id, success)
    values (v_doctor_uid, false);
    return jsonb_build_object(
      'ok', false,
      'error', 'Invalid, expired, revoked, or already-used PIN.'
    );
  end if;

  if not public.is_member_sharing_enabled(v_pin_row.patient_id, v_pin_row.family_member_slug) then
    insert into public.pin_redemption_attempts (doctor_user_id, success)
    values (v_doctor_uid, false);
    return jsonb_build_object(
      'ok', false,
      'error', 'Patient sharing consent for this family member has been turned off.'
    );
  end if;

  update public.doctor_pin_sessions
  set
    doctor_user_id = v_doctor_uid,
    scoped_doctor_id = coalesce(scoped_doctor_id, v_doctor_uid),
    claimed_at = now()
  where id = v_pin_row.id;

  insert into public.consent_permissions (
    patient_id, family_member_slug, doctor_id, granted, expires_at, revoked_at, updated_at
  )
  values (
    v_pin_row.patient_id,
    v_pin_row.family_member_slug,
    v_doctor_uid,
    true,
    v_pin_row.expires_at,
    null,
    now()
  )
  on conflict (patient_id, family_member_slug, doctor_id) do update
  set
    granted = true,
    expires_at = excluded.expires_at,
    revoked_at = null,
    updated_at = now();

  insert into public.pin_redemption_attempts (doctor_user_id, success)
  values (v_doctor_uid, true);

  insert into public.audit_logs (
    user_id, record_id, action, actor_id, actor_user_id, target_patient_id, family_member_slug, metadata
  )
  values (
    v_pin_row.patient_id,
    v_pin_row.id::text,
    'doctor_pin_redeem',
    v_doctor_uid,
    v_doctor_uid,
    v_pin_row.patient_id,
    v_pin_row.family_member_slug,
    jsonb_build_object(
      'familyMemberSlug', v_pin_row.family_member_slug,
      'expiresAt', v_pin_row.expires_at
    )
  );

  if v_pin_row.family_member_slug <> 'self' then
    select full_name, label, age, blood_group, allergies
    into v_member
    from public.family_members
    where user_id = v_pin_row.patient_id
      and member_slug = v_pin_row.family_member_slug
    limit 1;

    v_name := coalesce(nullif(trim(v_member.full_name), ''), v_member.label, 'Family Member');
    v_age := v_member.age;
    v_blood := v_member.blood_group;
    v_allergies := coalesce(
      (select array_agg(elem) from jsonb_array_elements_text(coalesce(v_member.allergies, '[]'::jsonb)) as elem),
      array[]::text[]
    );
  else
    select full_name, age, blood_group, allergies
    into v_profile
    from public.profiles
    where id = v_pin_row.patient_id;

    v_name := coalesce(nullif(trim(v_profile.full_name), ''), 'Patient');
    v_age := v_profile.age;
    v_blood := v_profile.blood_group;
    v_allergies := coalesce(v_profile.allergies, array[]::text[]);
  end if;

  return jsonb_build_object(
    'ok', true,
    'patient_id', v_pin_row.patient_id,
    'family_member_slug', v_pin_row.family_member_slug,
    'expires_at', v_pin_row.expires_at,
    'patient_name', v_name,
    'age', v_age,
    'blood_group', v_blood,
    'allergies', v_allergies
  );
end;
$$;

revoke all on function public.redeem_doctor_pin(text) from public;
grant execute on function public.redeem_doctor_pin(text) to authenticated;

create or replace function public.revoke_doctor_pin_and_consent(
  p_doctor_id uuid default null,
  p_family_member_slug text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_slug text := nullif(trim(coalesce(p_family_member_slug, '')), '');
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  update public.doctor_pin_sessions
  set revoked_at = now()
  where patient_id = v_uid
    and revoked_at is null
    and (v_slug is null or family_member_slug = v_slug)
    and (p_doctor_id is null or doctor_user_id = p_doctor_id or scoped_doctor_id = p_doctor_id);

  update public.consent_permissions
  set granted = false, revoked_at = now(), updated_at = now()
  where patient_id = v_uid
    and (v_slug is null or family_member_slug = v_slug)
    and (p_doctor_id is null or doctor_id = p_doctor_id);

  insert into public.audit_logs (
    user_id, record_id, action, actor_id, actor_user_id, target_patient_id, family_member_slug, metadata
  )
  values (
    v_uid,
    'consent-revocation',
    'doctor_pin_revoke',
    v_uid,
    v_uid,
    v_uid,
    v_slug,
    jsonb_build_object('doctorId', p_doctor_id, 'familyMemberSlug', v_slug)
  );
end;
$$;

revoke all on function public.revoke_doctor_pin_and_consent(uuid, text) from public;
grant execute on function public.revoke_doctor_pin_and_consent(uuid, text) to authenticated;

-- ----------------------------------------------------------------------------
-- 4. Re-create Member-Scoped RLS & Consented Doctor Lookup RPC
-- ----------------------------------------------------------------------------
drop policy if exists "Consented verified doctors read patient vitals" on public.patient_vitals;
create policy "Consented verified doctors read patient vitals"
  on public.patient_vitals for select
  to authenticated
  using (public.has_active_doctor_consent(patient_id, auth.uid(), family_member_slug));

drop policy if exists "Consented verified doctors read medical history" on public.medical_history;
create policy "Consented verified doctors read medical history"
  on public.medical_history for select
  to authenticated
  using (public.has_active_doctor_consent(patient_id, auth.uid(), family_member_slug));

drop policy if exists "Consented verified doctors read health documents" on public.health_documents;
create policy "Consented verified doctors read health documents"
  on public.health_documents for select
  to authenticated
  using (public.has_active_doctor_consent(patient_id, auth.uid(), family_member_slug));

-- Safe storage RLS with UUID format check & strict segment [2] member-slug binding
drop policy if exists "Patients and authorized doctors select medical records" on storage.objects;
create policy "Patients and authorized doctors select medical records"
  on storage.objects for select
  to authenticated
  using (
    bucket_id in ('medical-records', 'health-records')
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin(auth.uid())
      or (
        (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and public.has_active_doctor_consent(
          ((storage.foldername(name))[1])::uuid,
          auth.uid(),
          coalesce(nullif((storage.foldername(name))[2], ''), 'self')
        )
      )
    )
  );

-- Scope prescription-files INSERT to patient owner OR verified doctor treating that patient
drop policy if exists "Verified doctors or patients insert prescription files" on storage.objects;
create policy "Verified doctors or patients insert prescription files"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'prescription-files'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or (
        public.is_verified_doctor(auth.uid())
        and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and (
          exists (
            select 1
            from public.appointments a
            join public.doctor_applications da on da.user_id = auth.uid()
            where coalesce(a.patient_user_id, a.patient_id) = ((storage.foldername(name))[1])::uuid
              and a.status <> 'cancelled'
              and (a.doctor_id = auth.uid() or a.doctor_application_id = da.id)
          )
          or public.has_active_doctor_consent(
            ((storage.foldername(name))[1])::uuid,
            auth.uid(),
            coalesce(nullif((storage.foldername(name))[2], ''), 'self')
          )
        )
      )
    )
  );

drop policy if exists "Patients delete own prescription files" on storage.objects;
create policy "Patients delete own prescription files"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'prescription-files'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin(auth.uid())
    )
  );

create or replace function public.doctor_get_consented_patient_records(
  p_patient_id uuid,
  p_member_slug text default 'self'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_doc_uid uuid := auth.uid();
  v_slug text := coalesce(nullif(trim(p_member_slug), ''), 'self');
  v_profile record;
  v_member record;
  v_name text;
  v_age integer;
  v_blood text;
  v_allergies text[];
  v_vitals jsonb;
  v_history jsonb;
  v_docs jsonb;
begin
  if v_doc_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if not public.has_active_doctor_consent(p_patient_id, v_doc_uid, v_slug) then
    raise exception 'Active patient consent or valid non-expired Doctor PIN for this family member is required.'
      using errcode = '42501';
  end if;

  if v_slug <> 'self' then
    select full_name, label, age, blood_group, allergies
    into v_member
    from public.family_members
    where user_id = p_patient_id
      and member_slug = v_slug
    limit 1;

    v_name := coalesce(nullif(trim(v_member.full_name), ''), v_member.label, 'Family Member');
    v_age := v_member.age;
    v_blood := v_member.blood_group;
    v_allergies := coalesce(
      (select array_agg(elem) from jsonb_array_elements_text(coalesce(v_member.allergies, '[]'::jsonb)) as elem),
      array[]::text[]
    );
  else
    select full_name, age, blood_group, allergies
    into v_profile
    from public.profiles
    where id = p_patient_id;

    v_name := coalesce(nullif(trim(v_profile.full_name), ''), 'Patient');
    v_age := v_profile.age;
    v_blood := v_profile.blood_group;
    v_allergies := coalesce(v_profile.allergies, array[]::text[]);
  end if;

  select to_jsonb(pv)
  into v_vitals
  from public.patient_vitals pv
  where pv.patient_id = p_patient_id
    and pv.family_member_slug = v_slug
  limit 1;

  select coalesce(jsonb_agg(to_jsonb(mh) order by mh.diagnosed_date desc), '[]'::jsonb)
  into v_history
  from public.medical_history mh
  where mh.patient_id = p_patient_id
    and mh.family_member_slug = v_slug;

  select coalesce(jsonb_agg(to_jsonb(hd) order by hd.document_date desc), '[]'::jsonb)
  into v_docs
  from public.health_documents hd
  where hd.patient_id = p_patient_id
    and hd.family_member_slug = v_slug;

  insert into public.audit_logs (
    user_id, record_id, action, actor_id, actor_user_id, target_patient_id, family_member_slug, metadata
  )
  values (
    p_patient_id,
    'consented-patient-records',
    'record_view',
    v_doc_uid,
    v_doc_uid,
    p_patient_id,
    v_slug,
    jsonb_build_object(
      'source', 'doctor_get_consented_patient_records',
      'familyMemberSlug', v_slug
    )
  );

  return jsonb_build_object(
    'family_member_slug', v_slug,
    'profile', jsonb_build_object(
      'full_name', v_name,
      'age', v_age,
      'blood_group', v_blood,
      'allergies', v_allergies
    ),
    'vitals', v_vitals,
    'medical_history', v_history,
    'health_documents', v_docs
  );
end;
$$;

revoke all on function public.doctor_get_consented_patient_records(uuid, text) from public;
grant execute on function public.doctor_get_consented_patient_records(uuid, text) to authenticated;

-- ----------------------------------------------------------------------------
-- 5. Authorized Video Consultation Session & State Control RPCs
-- ----------------------------------------------------------------------------
create or replace function public.get_authorized_consultation_session(
  p_appointment_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_apt record;
  v_doc_app record;
  v_is_patient boolean := false;
  v_is_assigned_doctor boolean := false;
  v_slug text;
  v_member record;
  v_profile record;
  v_patient_name text;
  v_patient_age integer;
  v_patient_blood text;
  v_patient_allergies text[];
begin
  if v_uid is null then
    return jsonb_build_object('authorized', false, 'error', 'Authentication required.');
  end if;

  select *
  into v_apt
  from public.appointments
  where id = p_appointment_id
  limit 1;

  if not found then
    return jsonb_build_object('authorized', false, 'error', 'Appointment not found.');
  end if;

  v_is_patient := (coalesce(v_apt.patient_user_id, v_apt.patient_id) = v_uid);

  if public.is_verified_doctor(v_uid) then
    select *
    into v_doc_app
    from public.doctor_applications
    where user_id = v_uid
      and verification_status = 'verified'
    limit 1;

    if found and (v_apt.doctor_id = v_uid or v_apt.doctor_application_id = v_doc_app.id) then
      v_is_assigned_doctor := true;
    end if;
  end if;

  if not (v_is_patient or v_is_assigned_doctor or public.is_admin(v_uid)) then
    return jsonb_build_object(
      'authorized', false,
      'error', 'You are not an authorized participant for this consultation.'
    );
  end if;

  if coalesce(v_apt.consultation_type, v_apt.visit_type, 'clinic') <> 'video' then
    return jsonb_build_object(
      'authorized', false,
      'error', 'This appointment is an in-clinic visit and has no video consultation room.'
    );
  end if;

  if v_apt.status in ('cancelled', 'completed') then
    return jsonb_build_object(
      'authorized', false,
      'error', format('This consultation is %s and the room is closed.', v_apt.status)
    );
  end if;

  if v_apt.video_call_status = 'ended' then
    return jsonb_build_object(
      'authorized', false,
      'error', 'This video consultation has already ended.'
    );
  end if;

  if coalesce(trim(v_apt.video_room_id), '') = '' then
    return jsonb_build_object(
      'authorized', false,
      'error', 'No consultation room has been provisioned for this appointment.'
    );
  end if;

  -- Mark doctor joined only for verified assigned doctor on active call
  if v_is_assigned_doctor and v_apt.video_call_status = 'scheduled' then
    update public.appointments
    set video_call_status = 'doctor_joined'
    where id = p_appointment_id
      and status in ('pending', 'confirmed')
      and video_call_status = 'scheduled';
    v_apt.video_call_status := 'doctor_joined';
  end if;

  v_slug := coalesce(nullif(trim(v_apt.family_member_slug), ''), 'self');

  if v_apt.patient_user_id is not null then
    if v_slug <> 'self' then
      select full_name, label, age, blood_group, allergies
      into v_member
      from public.family_members
      where user_id = coalesce(v_apt.patient_user_id, v_apt.patient_id)
        and member_slug = v_slug
      limit 1;

      v_patient_name := coalesce(nullif(trim(v_member.full_name), ''), v_member.label, v_apt.patient_name, 'Patient');
      v_patient_age := v_member.age;
      v_patient_blood := v_member.blood_group;
      v_patient_allergies := coalesce(
        (select array_agg(elem) from jsonb_array_elements_text(coalesce(v_member.allergies, '[]'::jsonb)) as elem),
        array[]::text[]
      );
    else
      select full_name, age, blood_group, allergies
      into v_profile
      from public.profiles
      where id = coalesce(v_apt.patient_user_id, v_apt.patient_id)
      limit 1;

      v_patient_name := coalesce(nullif(trim(v_profile.full_name), ''), v_apt.patient_name, 'Patient');
      v_patient_age := v_profile.age;
      v_patient_blood := v_profile.blood_group;
      v_patient_allergies := coalesce(v_profile.allergies, array[]::text[]);
    end if;
  else
    v_patient_name := coalesce(v_apt.patient_name, 'Patient');
    v_patient_age := null;
    v_patient_blood := null;
    v_patient_allergies := array[]::text[];
  end if;

  insert into public.audit_logs (
    user_id, record_id, action, actor_id, actor_user_id, target_patient_id, family_member_slug, metadata
  )
  values (
    coalesce(v_apt.patient_user_id, v_apt.patient_id, v_uid),
    v_apt.id::text,
    'consultation_room_access',
    v_uid,
    v_uid,
    coalesce(v_apt.patient_user_id, v_apt.patient_id),
    v_slug,
    jsonb_build_object('role', case when v_is_assigned_doctor then 'doctor' else 'patient' end)
  );

  return jsonb_build_object(
    'authorized', true,
    'role', case when v_is_assigned_doctor then 'doctor' else 'patient' end,
    'appointment', jsonb_build_object(
      'id', v_apt.id,
      'status', v_apt.status,
      'family_member_slug', v_slug,
      'doctor_name', v_apt.doctor_name,
      'doctor_reg_no', v_apt.doctor_reg_no,
      'clinic_name', v_apt.clinic_name,
      'specialty', v_apt.specialty,
      'doctor_application_id', v_apt.doctor_application_id,
      'patient_user_id', coalesce(v_apt.patient_user_id, v_apt.patient_id),
      'patient_name', v_patient_name,
      'patient_age', v_patient_age,
      'patient_blood_group', v_patient_blood,
      'patient_allergies', v_patient_allergies,
      'video_room_id', v_apt.video_room_id,
      'video_call_status', v_apt.video_call_status
    )
  );
end;
$$;

revoke all on function public.get_authorized_consultation_session(uuid) from public;
grant execute on function public.get_authorized_consultation_session(uuid) to authenticated;

create or replace function public.end_consultation_call(p_appointment_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_apt record;
  v_is_participant boolean := false;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Authentication required.');
  end if;

  select *
  into v_apt
  from public.appointments
  where id = p_appointment_id
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Appointment not found.');
  end if;

  v_is_participant := (
    coalesce(v_apt.patient_user_id, v_apt.patient_id) = v_uid
    or public.is_admin(v_uid)
    or exists (
      select 1
      from public.doctor_applications da
      where da.user_id = v_uid
        and da.verification_status = 'verified'
        and (v_apt.doctor_id = v_uid or v_apt.doctor_application_id = da.id)
    )
  );

  if not v_is_participant then
    return jsonb_build_object('ok', false, 'error', 'Unauthorized.');
  end if;

  update public.appointments
  set video_call_status = 'ended'
  where id = p_appointment_id;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.end_consultation_call(uuid) from public;
grant execute on function public.end_consultation_call(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- 6. Server-side AI Rate Limiting Table & RPC
-- ----------------------------------------------------------------------------
create table if not exists public.ai_rate_limits (
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null,
  window_started_at timestamptz not null default now(),
  request_count integer not null default 0,
  primary key (user_id, action)
);

alter table public.ai_rate_limits enable row level security;
revoke all on table public.ai_rate_limits from authenticated, anon;

create or replace function public.consume_ai_rate_limit(
  p_action text,
  p_limit integer default 30,
  p_window_seconds integer default 600
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_action text := left(coalesce(nullif(trim(p_action), ''), 'default'), 64);
  v_row record;
  v_now timestamptz := now();
begin
  if v_uid is null then
    return jsonb_build_object('allowed', false, 'remaining', 0);
  end if;

  insert into public.ai_rate_limits (user_id, action, window_started_at, request_count)
  values (v_uid, v_action, v_now, 0)
  on conflict (user_id, action) do nothing;

  select *
  into v_row
  from public.ai_rate_limits
  where user_id = v_uid
    and action = v_action
  for update;

  if v_row.window_started_at < v_now - make_interval(secs => greatest(p_window_seconds, 1)) then
    update public.ai_rate_limits
    set window_started_at = v_now,
        request_count = 1
    where user_id = v_uid and action = v_action;
    return jsonb_build_object('allowed', true, 'remaining', greatest(p_limit - 1, 0));
  end if;

  if v_row.request_count >= greatest(p_limit, 1) then
    return jsonb_build_object(
      'allowed', false,
      'remaining', 0,
      'retry_after_seconds',
      greatest(extract(epoch from (v_row.window_started_at + make_interval(secs => p_window_seconds) - v_now))::integer, 1)
    );
  end if;

  update public.ai_rate_limits
  set request_count = v_row.request_count + 1
  where user_id = v_uid and action = v_action;

  return jsonb_build_object(
    'allowed', true,
    'remaining', greatest(p_limit - (v_row.request_count + 1), 0)
  );
end;
$$;

revoke all on function public.consume_ai_rate_limit(text, integer, integer) from public;
grant execute on function public.consume_ai_rate_limit(text, integer, integer) to authenticated;

notify pgrst, 'reload schema';
