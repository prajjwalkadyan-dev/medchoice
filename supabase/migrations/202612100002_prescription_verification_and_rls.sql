-- ============================================================================
-- Phase 1, Item 1.4: Prescription Lifecycle Statuses, Doctor Authorization RLS,
-- and Authoritative Backend QR Verification RPC
-- ============================================================================

-- 1. Align public.prescriptions schema with lifecycle verification fields
alter table public.prescriptions
  add column if not exists verification_id text,
  add column if not exists verification_token uuid not null default gen_random_uuid(),
  add column if not exists appointment_id uuid,
  add column if not exists patient_user_id uuid references auth.users(id) on delete cascade,
  add column if not exists doctor_user_id uuid references auth.users(id) on delete set null,
  add column if not exists doctor_application_id uuid references public.doctor_applications(id) on delete set null,
  add column if not exists doctor_registration_number text,
  add column if not exists clinic_name text,
  add column if not exists items jsonb not null default '[]'::jsonb,
  add column if not exists special_instructions text,
  add column if not exists issued_at timestamptz not null default now(),
  add column if not exists status text not null default 'generated',
  add column if not exists verified_by_doctor_id uuid references auth.users(id) on delete set null,
  add column if not exists verified_at timestamptz;

update public.prescriptions
set
  verification_id = coalesce(verification_id, rx_code),
  patient_user_id = coalesce(patient_user_id, patient_id),
  doctor_user_id = coalesce(doctor_user_id, doctor_id),
  issued_at = coalesce(issued_at, created_at, now())
where verification_id is null
   or patient_user_id is null
   or doctor_user_id is null;

alter table public.prescriptions
  drop constraint if exists prescriptions_status_check;

alter table public.prescriptions
  add constraint prescriptions_status_check
  check (status in ('generated', 'pending_verification', 'verified', 'rejected'));

create unique index if not exists idx_prescriptions_verification_token
  on public.prescriptions (verification_token);

create index if not exists idx_prescriptions_patient_user_id
  on public.prescriptions (patient_user_id);

-- 2. Authoritative helper verifying authenticated user has role='doctor' and an
--    approved doctor_applications row with a non-empty medical council reg no.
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
      and p.role = 'doctor'
      and da.verification_status = 'verified'
      and coalesce(trim(da.registration_number), '') <> ''
  );
$$;

revoke all on function public.is_verified_doctor(uuid) from public;
grant execute on function public.is_verified_doctor(uuid) to authenticated;

-- 3. Trigger enforcing server-side verification attribution & tampering prevention
create or replace function public.enforce_prescription_verification()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.verification_id := coalesce(nullif(trim(new.verification_id), ''), new.rx_code);
  new.patient_id := coalesce(new.patient_id, new.patient_user_id);
  new.patient_user_id := coalesce(new.patient_user_id, new.patient_id);
  new.doctor_id := coalesce(new.doctor_id, new.doctor_user_id);
  new.doctor_user_id := coalesce(new.doctor_user_id, new.doctor_id);
  new.issued_at := coalesce(new.issued_at, now());

  if new.status = 'verified' then
    if auth.uid() is null or not public.is_verified_doctor(auth.uid()) then
      raise exception 'Only an approved, verified doctor can verify a prescription.'
        using errcode = '42501';
    end if;

    new.verified_by_doctor_id := auth.uid();
    new.verified_at := coalesce(new.verified_at, now());
    new.doctor_id := coalesce(new.doctor_id, auth.uid());
    new.doctor_user_id := coalesce(new.doctor_user_id, auth.uid());
  else
    new.verified_by_doctor_id := null;
    new.verified_at := null;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_prescription_verification on public.prescriptions;
create trigger trg_enforce_prescription_verification
  before insert or update on public.prescriptions
  for each row
  execute function public.enforce_prescription_verification();

-- 4. Strict Row-Level Security on public.prescriptions
grant select, insert, update on table public.prescriptions to authenticated;
revoke all on table public.prescriptions from anon;

alter table public.prescriptions enable row level security;

drop policy if exists "Prescriptions select own or verified doctor" on public.prescriptions;
drop policy if exists "Patients insert generated or pending prescriptions" on public.prescriptions;
drop policy if exists "Verified doctors insert prescriptions" on public.prescriptions;
drop policy if exists "Patients update own unverified prescriptions" on public.prescriptions;
drop policy if exists "Verified doctors update prescriptions" on public.prescriptions;

create policy "Prescriptions select own or verified doctor"
  on public.prescriptions for select
  to authenticated
  using (
    auth.uid() = patient_id
    or auth.uid() = patient_user_id
    or auth.uid() = doctor_id
    or auth.uid() = doctor_user_id
    or auth.uid() = verified_by_doctor_id
    or lower(auth.jwt() ->> 'email') = 'prajjwalkadyan@gmail.com'
  );

create policy "Patients insert generated or pending prescriptions"
  on public.prescriptions for insert
  to authenticated
  with check (
    auth.uid() = coalesce(patient_user_id, patient_id)
    and status in ('generated', 'pending_verification')
    and verified_by_doctor_id is null
    and verified_at is null
  );

create policy "Verified doctors insert prescriptions"
  on public.prescriptions for insert
  to authenticated
  with check (
    public.is_verified_doctor(auth.uid())
    and auth.uid() = coalesce(doctor_user_id, doctor_id)
    and (
      status in ('generated', 'pending_verification')
      or (status = 'verified' and verified_by_doctor_id = auth.uid())
    )
  );

create policy "Patients update own unverified prescriptions"
  on public.prescriptions for update
  to authenticated
  using (
    auth.uid() = coalesce(patient_user_id, patient_id)
    and status in ('generated', 'pending_verification')
  )
  with check (
    auth.uid() = coalesce(patient_user_id, patient_id)
    and status in ('generated', 'pending_verification')
    and verified_by_doctor_id is null
    and verified_at is null
  );

create policy "Verified doctors update prescriptions"
  on public.prescriptions for update
  to authenticated
  using (
    public.is_verified_doctor(auth.uid())
    and auth.uid() = coalesce(doctor_user_id, doctor_id, verified_by_doctor_id)
  )
  with check (
    public.is_verified_doctor(auth.uid())
    and (
      status in ('generated', 'pending_verification', 'rejected')
      or (status = 'verified' and verified_by_doctor_id = auth.uid())
    )
  );

-- 5. Authoritative Backend QR Verification RPC
create or replace function public.verify_prescription_qr(p_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_clean text := trim(coalesce(p_code, ''));
  v_row record;
  v_doc_verified boolean := false;
begin
  if auth.uid() is null then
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

  return jsonb_build_object(
    'found', true,
    'id', v_row.id,
    'rx_code', v_row.rx_code,
    'verification_id', v_row.verification_id,
    'verification_token', v_row.verification_token,
    'status', v_row.status,
    'is_verified', (
      v_row.status = 'verified'
      and v_row.verified_by_doctor_id is not null
      and v_doc_verified
    ),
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

-- Ensure Realtime includes prescriptions cleanly
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'prescriptions'
  ) then
    alter publication supabase_realtime add table public.prescriptions;
  end if;
end $$;

notify pgrst, 'reload schema';
