-- ============================================================================
-- Phase 1, Item 1.2: Private Health Record Storage, Signed URLs & Audit Logs
-- ============================================================================

-- 1. Ensure medical-records, prescription-files, doctor-credentials (and legacy health-records)
--    buckets exist and are strictly PRIVATE (public = false).
insert into storage.buckets (id, name, public)
values ('medical-records', 'medical-records', false)
on conflict (id) do update set public = false;

insert into storage.buckets (id, name, public)
values ('prescription-files', 'prescription-files', false)
on conflict (id) do update set public = false;

insert into storage.buckets (id, name, public)
values ('doctor-credentials', 'doctor-credentials', false)
on conflict (id) do update set public = false;

update storage.buckets
set public = false
where id in ('medical-records', 'health-records', 'prescription-files', 'doctor-credentials');

-- 2. Ensure public.health_documents, public.consent_permissions, public.audit_logs,
--    and public.doctor_pin_sessions exist with proper grants & RLS.
create table if not exists public.health_documents (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  category text not null check (category in ('Lab Reports', 'Prescriptions', 'Scans')),
  specialty text default 'General',
  issuer_name text not null,
  document_date date not null default current_date,
  source_type text not null check (source_type in ('diagnostic_lab', 'verified_doctor', 'user_upload')),
  file_url text,
  mime_type text,
  summary_text text,
  created_at timestamptz not null default now()
);

grant select, insert, update, delete on table public.health_documents to authenticated;
alter table public.health_documents enable row level security;

drop policy if exists "Patients manage own health documents" on public.health_documents;
create policy "Patients manage own health documents"
  on public.health_documents for all
  to authenticated
  using (auth.uid() = patient_id)
  with check (auth.uid() = patient_id);

create table if not exists public.consent_permissions (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references auth.users(id) on delete cascade,
  doctor_id uuid not null references auth.users(id) on delete cascade,
  granted boolean not null default false,
  expires_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (patient_id, doctor_id)
);

grant select, insert, update, delete on table public.consent_permissions to authenticated;
alter table public.consent_permissions enable row level security;

drop policy if exists "Patients manage own consent permissions" on public.consent_permissions;
create policy "Patients manage own consent permissions"
  on public.consent_permissions for all
  to authenticated
  using (auth.uid() = patient_id or auth.uid() = doctor_id)
  with check (auth.uid() = patient_id);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  record_id text,
  action text not null,
  actor_id uuid references auth.users(id) on delete set null,
  actor_user_id uuid references auth.users(id) on delete set null,
  target_patient_id uuid references auth.users(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.audit_logs add column if not exists user_id uuid references auth.users(id) on delete set null;
alter table public.audit_logs add column if not exists record_id text;
alter table public.audit_logs add column if not exists actor_id uuid references auth.users(id) on delete set null;
alter table public.audit_logs add column if not exists actor_user_id uuid references auth.users(id) on delete set null;
alter table public.audit_logs add column if not exists target_patient_id uuid references auth.users(id) on delete set null;
alter table public.audit_logs add column if not exists metadata jsonb not null default '{}'::jsonb;

grant select, insert on table public.audit_logs to authenticated;
alter table public.audit_logs enable row level security;

drop policy if exists "Users read and insert own audit logs" on public.audit_logs;
create policy "Users read and insert own audit logs"
  on public.audit_logs for all
  to authenticated
  using (
    auth.uid() = user_id
    or auth.uid() = actor_id
    or auth.uid() = target_patient_id
    or auth.uid() = actor_user_id
    or lower(auth.jwt() ->> 'email') = 'prajjwalkadyan@gmail.com'
  )
  with check (
    auth.uid() = user_id
    or auth.uid() = actor_id
    or auth.uid() = actor_user_id
    or lower(auth.jwt() ->> 'email') = 'prajjwalkadyan@gmail.com'
  );

create table if not exists public.doctor_pin_sessions (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references auth.users(id) on delete cascade,
  pin_code text not null,
  doctor_user_id uuid references auth.users(id) on delete set null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

grant select, insert, update, delete on table public.doctor_pin_sessions to authenticated;
alter table public.doctor_pin_sessions enable row level security;

drop policy if exists "Patients manage own pin sessions and doctors redeem valid pin" on public.doctor_pin_sessions;
create policy "Patients manage own pin sessions and doctors redeem valid pin"
  on public.doctor_pin_sessions for all
  to authenticated
  using (
    auth.uid() = patient_id
    or auth.uid() = doctor_user_id
    or (doctor_user_id is null and expires_at > now())
  )
  with check (
    auth.uid() = patient_id
    or auth.uid() = doctor_user_id
  );

-- 3. Remove public read policies on private medical buckets
drop policy if exists "Allow authenticated uploads" on storage.objects;
drop policy if exists "Allow public read credentials" on storage.objects;
drop policy if exists "Anyone with link reads prescription files" on storage.objects;
drop policy if exists "Doctors upload prescription files" on storage.objects;
drop policy if exists "Authenticated upload doctor credentials" on storage.objects;
drop policy if exists "Authenticated read doctor credentials" on storage.objects;
drop policy if exists "Authenticated upload prescription files" on storage.objects;
drop policy if exists "Public read prescription files" on storage.objects;
drop policy if exists "Patients insert own medical records" on storage.objects;
drop policy if exists "Patients and authorized doctors select medical records" on storage.objects;
drop policy if exists "Patients delete own medical records" on storage.objects;

-- 4. Strict folder-scoped RLS policies for medical-records (and health-records):
--    Files live under {userId}/{familyMemberId}/{timestamp}_{filename}.
--    Only the owning user ((storage.foldername(name))[1] = auth.uid()::text) can INSERT / DELETE.
--    SELECT is restricted to the owning user, or an authorized verified doctor with active consent/booking/PIN.
create policy "Patients insert own medical records"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id in ('medical-records', 'health-records')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "Patients and authorized doctors select medical records"
  on storage.objects for select
  to authenticated
  using (
    bucket_id in ('medical-records', 'health-records')
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (
        select 1
        from public.appointments a
        join public.doctor_applications da
          on da.user_id = auth.uid()
         and (a.doctor_id = auth.uid() or a.doctor_id = da.id)
        where a.patient_id::text = (storage.foldername(name))[1]
          and a.status <> 'cancelled'
          and da.verification_status = 'verified'
      )
      or exists (
        select 1
        from public.consent_permissions cp
        where cp.patient_id::text = (storage.foldername(name))[1]
          and cp.doctor_id = auth.uid()
          and cp.granted = true
          and (cp.expires_at is null or cp.expires_at > now())
      )
      or exists (
        select 1
        from public.doctor_pin_sessions dps
        where dps.patient_id::text = (storage.foldername(name))[1]
          and dps.doctor_user_id = auth.uid()
          and dps.expires_at > now()
      )
      or lower(auth.jwt() ->> 'email') = 'prajjwalkadyan@gmail.com'
    )
  );

create policy "Patients delete own medical records"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id in ('medical-records', 'health-records')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- 5. Folder-scoped RLS policies for private prescription-files
drop policy if exists "Verified doctors or patients insert prescription files" on storage.objects;
drop policy if exists "Patients and issuing doctors select prescription files" on storage.objects;

create policy "Verified doctors or patients insert prescription files"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'prescription-files'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (
        select 1 from public.doctor_applications da
        where da.user_id = auth.uid() and da.verification_status = 'verified'
      )
    )
  );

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
          and (p.patient_id = auth.uid() or p.doctor_id = auth.uid())
      )
      or lower(auth.jwt() ->> 'email') = 'prajjwalkadyan@gmail.com'
    )
  );

-- 6. Folder-scoped RLS policies for doctor-credentials (doctor owner + Super-Admin only)
drop policy if exists "Doctors insert own credentials" on storage.objects;
drop policy if exists "Doctors and admin select credentials" on storage.objects;

create policy "Doctors insert own credentials"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'doctor-credentials'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "Doctors and admin select credentials"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'doctor-credentials'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or lower(auth.jwt() ->> 'email') = 'prajjwalkadyan@gmail.com'
    )
  );

notify pgrst, 'reload schema';
