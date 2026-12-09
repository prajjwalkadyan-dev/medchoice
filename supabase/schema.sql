-- MEDCHOICE Healthcare Ecosystem — PostgreSQL & Supabase Schema
-- Covers Patients, Doctors, Clinics, Hospitals, Diagnostic Labs, Medicines,
-- Diseases, Allergies, Appointments, Prescriptions, Health Vault, Consent, Notifications & Audit Logs.

create extension if not exists "pgcrypto";

-- 1. Core Users / Role Profile
create table if not exists public.user_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('patient', 'doctor', 'hospital_admin', 'super_admin')),
  full_name text not null,
  phone text,
  email text,
  created_at timestamptz not null default now()
);

-- 2. Patients
create table if not exists public.patients (
  id uuid primary key references public.user_profiles(id) on delete cascade,
  date_of_birth date,
  gender text,
  blood_group text,
  emergency_contact text,
  city text,
  created_at timestamptz not null default now()
);

-- 3. Clinics & Hospitals
create table if not exists public.hospitals (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid references public.user_profiles(id) on delete set null,
  name text not null,
  org_type text not null check (org_type in ('clinic', 'hospital')),
  registration_number text not null,
  address text not null,
  city text,
  latitude double precision,
  longitude double precision,
  phone text,
  verification_status text not null default 'pending' check (verification_status in ('pending', 'verified', 'rejected')),
  created_at timestamptz not null default now()
);

create table if not exists public.clinics (
  id uuid primary key default gen_random_uuid(),
  hospital_id uuid references public.hospitals(id) on delete cascade,
  name text not null,
  address text not null,
  timings text,
  phone text,
  latitude double precision,
  longitude double precision,
  created_at timestamptz not null default now()
);

-- 4. Diagnostic Laboratories
create table if not exists public.laboratories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  accreditation_number text,
  city text,
  phone text,
  verification_status text not null default 'pending' check (verification_status in ('pending', 'verified', 'rejected')),
  created_at timestamptz not null default now()
);

-- 5. Doctor Profiles (admin-verified before displaying verified badge)
create table if not exists public.doctor_profiles (
  id uuid primary key references public.user_profiles(id) on delete cascade,
  hospital_id uuid references public.hospitals(id) on delete set null,
  full_name text not null,
  medical_registration_number text not null unique,
  degrees text not null,
  specialty text not null,
  experience_years integer not null default 0,
  known_for text[] not null default '{}',
  clinic_name text,
  clinic_address text,
  phone text,
  consultation_fee integer not null default 500,
  timings text,
  supports_video_visit boolean not null default true,
  latitude double precision,
  longitude double precision,
  rating numeric(2,1) not null default 4.8,
  review_count integer not null default 0,
  verification_status text not null default 'pending' check (verification_status in ('pending', 'verified', 'rejected')),
  created_at timestamptz not null default now()
);

-- 6. Medicine Knowledge Base
create table if not exists public.medicines (
  id text primary key,
  brand_name text not null,
  generic_salt text not null,
  dosage_form text not null,
  manufacturer text,
  category text not null,
  prescription_type text not null check (prescription_type in ('OTC', 'Rx Required')),
  purpose_summary text not null,
  what_it_cures text[] not null default '{}',
  how_it_works text[] not null default '{}',
  who_cannot_consume text[] not null default '{}',
  common_side_effects text[] not null default '{}',
  serious_side_effects text[] not null default '{}',
  drug_interactions text[] not null default '{}',
  precautions text[] not null default '{}',
  verified_source text,
  updated_at timestamptz not null default now()
);

create table if not exists public.medicine_ingredients (
  id uuid primary key default gen_random_uuid(),
  medicine_id text not null references public.medicines(id) on delete cascade,
  ingredient_name text not null,
  strength text,
  role text
);

-- 7. Diseases & Medicine-Disease Relationships
create table if not exists public.diseases (
  id text primary key,
  name text not null,
  overview text not null,
  symptoms text[] not null default '{}',
  causes_and_risks text[] not null default '{}',
  diagnostics text[] not null default '{}',
  treatments text[] not null default '{}',
  specializations text[] not null default '{}',
  red_flags text[] not null default '{}'
);

create table if not exists public.medicine_diseases (
  medicine_id text not null references public.medicines(id) on delete cascade,
  disease_id text not null references public.diseases(id) on delete cascade,
  evidence_note text,
  primary key (medicine_id, disease_id)
);

-- 8. Patient Allergies
create table if not exists public.patient_allergies (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete cascade,
  allergen text not null,
  severity text not null default 'moderate' check (severity in ('mild', 'moderate', 'severe')),
  created_at timestamptz not null default now()
);

-- 9. Appointments (with unique slot constraint to prevent double booking)
create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete cascade,
  doctor_id uuid not null references public.doctor_profiles(id) on delete cascade,
  clinic_id uuid references public.clinics(id) on delete set null,
  appointment_date date not null,
  time_slot text not null,
  visit_type text not null default 'clinic' check (visit_type in ('clinic', 'video')),
  reason text,
  history_access_granted boolean not null default true,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'completed', 'cancelled')),
  created_at timestamptz not null default now()
);

create unique index if not exists appointments_unique_active_slot
  on public.appointments (doctor_id, appointment_date, time_slot)
  where status in ('pending', 'confirmed');

-- 10. Medical Timeline, Diagnostic Reports & Prescriptions
create table if not exists public.medical_history (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete cascade,
  condition_name text not null,
  diagnosed_date date not null,
  medicines_used text[] not null default '{}',
  doctor_notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.health_documents (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete cascade,
  lab_id uuid references public.laboratories(id) on delete set null,
  title text not null,
  category text not null check (category in ('Lab Reports', 'Prescriptions', 'Scans')),
  specialty text default 'General',
  issuer_name text not null,
  document_date date not null,
  source_type text not null check (source_type in ('diagnostic_lab', 'verified_doctor', 'user_upload')),
  file_url text,
  mime_type text,
  summary_text text,
  created_at timestamptz not null default now()
);

create table if not exists public.prescriptions (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid references public.appointments(id) on delete set null,
  patient_id uuid not null references public.patients(id) on delete cascade,
  doctor_id uuid not null references public.doctor_profiles(id) on delete cascade,
  diagnosis text not null,
  items jsonb not null default '[]'::jsonb,
  special_instructions text,
  doctor_registration_number text not null,
  issued_at timestamptz not null default now()
);

-- 11. Consent Permissions, Reviews, Notifications & Audit Logs
create table if not exists public.consent_permissions (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete cascade,
  doctor_id uuid not null references public.doctor_profiles(id) on delete cascade,
  granted boolean not null default false,
  expires_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (patient_id, doctor_id)
);

create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete cascade,
  doctor_id uuid not null references public.doctor_profiles(id) on delete cascade,
  rating numeric(2,1) not null check (rating >= 1 and rating <= 5),
  comment text,
  created_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.user_profiles(id) on delete cascade,
  kind text not null,
  title text not null,
  body text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references public.user_profiles(id) on delete set null,
  target_patient_id uuid references public.patients(id) on delete set null,
  action text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 12. Row Level Security (RLS)
alter table public.patients enable row level security;
alter table public.patient_allergies enable row level security;
alter table public.appointments enable row level security;
alter table public.medical_history enable row level security;
alter table public.health_documents enable row level security;
alter table public.prescriptions enable row level security;
alter table public.consent_permissions enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;

create policy "Patients manage own medical history"
  on public.medical_history for all
  using (auth.uid() = patient_id)
  with check (auth.uid() = patient_id);

create policy "Doctors view consented medical history"
  on public.medical_history for select
  using (
    exists (
      select 1 from public.consent_permissions cp
      where cp.patient_id = medical_history.patient_id
        and cp.doctor_id = auth.uid()
        and cp.granted = true
        and (cp.expires_at is null or cp.expires_at > now())
    )
  );

create policy "Patients manage own health documents"
  on public.health_documents for all
  using (auth.uid() = patient_id)
  with check (auth.uid() = patient_id);

create policy "Doctors view consented health documents"
  on public.health_documents for select
  using (
    exists (
      select 1 from public.consent_permissions cp
      where cp.patient_id = health_documents.patient_id
        and cp.doctor_id = auth.uid()
        and cp.granted = true
        and (cp.expires_at is null or cp.expires_at > now())
    )
  );

create policy "Patients manage own consent permissions"
  on public.consent_permissions for all
  using (auth.uid() = patient_id)
  with check (auth.uid() = patient_id);

create policy "Users view own notifications"
  on public.notifications for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ============================================================================
-- 13. LIVE PRODUCTION AUTH, PARTNER APPROVAL & QUEUE TABLES
-- ============================================================================

-- Unified user profiles synced after Supabase Email 6-Digit OTP login
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique not null,
  full_name text not null default '',
  role text not null default 'patient' check (role in ('patient', 'doctor', 'clinic', 'admin')),
  age integer,
  blood_group text default 'O+',
  allergies text[] not null default '{}',
  chronic_conditions text[] not null default '{}',
  emergency_contact text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Doctor / Clinic onboarding applications & live credential verification queue
create table if not exists public.doctor_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users(id) on delete cascade,
  email text,
  full_name text not null,
  partner_role text not null default 'doctor' check (partner_role in ('doctor', 'clinic')),
  medical_reg_number text not null,
  state_medical_council text not null,
  year_of_registration text,
  university text,
  degrees text not null,
  specialty text not null,
  clinic_name text not null,
  clinic_address text default '',
  city text default 'India',
  latitude double precision,
  longitude double precision,
  google_maps_url text,
  phone text default '',
  consultation_fee integer not null default 500,
  timings text default 'Mon – Sat, 9:30 AM – 1:30 PM',
  known_for text[] not null default '{}',
  degree_cert_url text,
  gov_id_url text,
  verification_status text not null default 'pending' check (verification_status in ('pending', 'verified', 'rejected')),
  rejection_reason text,
  current_serving_token integer not null default 1,
  accepting_bookings boolean not null default true,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

alter table public.doctor_applications add column if not exists latitude double precision;
alter table public.doctor_applications add column if not exists longitude double precision;
alter table public.doctor_applications add column if not exists google_maps_url text;

-- Extend appointments for production OTP users, automatic incremental tokens & doctor_applications linkage
alter table public.appointments drop constraint if exists appointments_patient_id_fkey;
alter table public.appointments drop constraint if exists appointments_doctor_id_fkey;
alter table public.appointments add column if not exists patient_user_id uuid references auth.users(id) on delete cascade;
alter table public.appointments add column if not exists patient_email text;
alter table public.appointments add column if not exists patient_name text;
alter table public.appointments add column if not exists doctor_application_id uuid references public.doctor_applications(id) on delete set null;
alter table public.appointments add column if not exists doctor_name text;
alter table public.appointments add column if not exists specialty text;
alter table public.appointments add column if not exists clinic_name text;
alter table public.appointments add column if not exists token_number integer;
alter table public.appointments add column if not exists consultation_type text not null default 'clinic' check (consultation_type in ('clinic', 'video'));
alter table public.appointments add column if not exists video_room_id text;
alter table public.appointments add column if not exists video_call_status text not null default 'scheduled' check (video_call_status in ('scheduled', 'doctor_joined', 'ended'));
alter table public.appointments add column if not exists doctor_reg_no text;
alter table public.appointments alter column patient_id drop not null;
alter table public.appointments alter column doctor_id drop not null;

-- Extend prescriptions for QR verification IDs & live doctor->patient Health Locker sync
alter table public.prescriptions drop constraint if exists prescriptions_patient_id_fkey;
alter table public.prescriptions drop constraint if exists prescriptions_doctor_id_fkey;
alter table public.prescriptions add column if not exists verification_id text unique;
alter table public.prescriptions add column if not exists rx_code text unique;
alter table public.prescriptions add column if not exists patient_user_id uuid references auth.users(id) on delete set null;
alter table public.prescriptions add column if not exists patient_name text;
alter table public.prescriptions add column if not exists doctor_user_id uuid references auth.users(id) on delete set null;
alter table public.prescriptions add column if not exists doctor_application_id uuid references public.doctor_applications(id) on delete set null;
alter table public.prescriptions add column if not exists doctor_name text;
alter table public.prescriptions add column if not exists doctor_reg_no text;
alter table public.prescriptions add column if not exists clinic_name text;
alter table public.prescriptions add column if not exists medicines jsonb not null default '[]'::jsonb;
alter table public.prescriptions add column if not exists follow_up_days integer;
alter table public.prescriptions add column if not exists pdf_url text;
alter table public.prescriptions add column if not exists jpg_url text;
alter table public.prescriptions alter column patient_id drop not null;
alter table public.prescriptions alter column doctor_id drop not null;

-- RLS Policies for Production Tables
alter table public.profiles enable row level security;
alter table public.doctor_applications enable row level security;

drop policy if exists "Users read and update own profile" on public.profiles;
create policy "Users read and update own profile"
  on public.profiles for all
  using (auth.uid() = id or lower(auth.jwt() ->> 'email') = 'prajjwalkadyan@gmail.com')
  with check (auth.uid() = id or lower(auth.jwt() ->> 'email') = 'prajjwalkadyan@gmail.com');

drop policy if exists "Anyone reads verified doctors or own application or admin" on public.doctor_applications;
create policy "Anyone reads verified doctors or own application or admin"
  on public.doctor_applications for select
  using (
    verification_status = 'verified'
    or auth.uid() = user_id
    or lower(auth.jwt() ->> 'email') = 'prajjwalkadyan@gmail.com'
  );

drop policy if exists "Authenticated doctors insert or update own application" on public.doctor_applications;
create policy "Authenticated doctors insert or update own application"
  on public.doctor_applications for insert
  with check (auth.uid() = user_id);

drop policy if exists "Owners or super admin update doctor applications" on public.doctor_applications;
create policy "Owners or super admin update doctor applications"
  on public.doctor_applications for update
  using (
    auth.uid() = user_id
    or lower(auth.jwt() ->> 'email') = 'prajjwalkadyan@gmail.com'
  );

drop policy if exists "Patients and doctors manage relevant appointments" on public.appointments;
create policy "Patients and doctors manage relevant appointments"
  on public.appointments for all
  using (
    auth.uid() = patient_user_id
    or auth.uid() = doctor_id
    or exists (
      select 1 from public.doctor_applications da
      where da.id = appointments.doctor_application_id and da.user_id = auth.uid()
    )
    or lower(auth.jwt() ->> 'email') = 'prajjwalkadyan@gmail.com'
  )
  with check (
    auth.uid() = patient_user_id
    or auth.uid() = doctor_id
    or exists (
      select 1 from public.doctor_applications da
      where da.id = appointments.doctor_application_id and da.user_id = auth.uid()
    )
    or lower(auth.jwt() ->> 'email') = 'prajjwalkadyan@gmail.com'
  );

drop policy if exists "Doctors issue prescriptions and patients read own" on public.prescriptions;
create policy "Doctors issue prescriptions and patients read own"
  on public.prescriptions for all
  using (
    auth.uid() = patient_user_id
    or auth.uid() = doctor_user_id
    or lower(auth.jwt() ->> 'email') = 'prajjwalkadyan@gmail.com'
  )
  with check (
    auth.uid() = doctor_user_id
    or lower(auth.jwt() ->> 'email') = 'prajjwalkadyan@gmail.com'
  );

-- Storage bucket for doctor credential uploads (Degree Certificate & Gov ID)
insert into storage.buckets (id, name, public)
values ('doctor-credentials', 'doctor-credentials', true)
on conflict (id) do nothing;

drop policy if exists "Authenticated upload doctor credentials" on storage.objects;
create policy "Authenticated upload doctor credentials"
  on storage.objects for insert
  with check (bucket_id = 'doctor-credentials' and auth.role() = 'authenticated');

drop policy if exists "Authenticated read doctor credentials" on storage.objects;
create policy "Authenticated read doctor credentials"
  on storage.objects for select
  using (bucket_id = 'doctor-credentials');

-- Storage bucket for generated Prescription PDF & JPG files
insert into storage.buckets (id, name, public)
values ('prescription-files', 'prescription-files', true)
on conflict (id) do nothing;

drop policy if exists "Authenticated upload prescription files" on storage.objects;
create policy "Authenticated upload prescription files"
  on storage.objects for insert
  with check (bucket_id = 'prescription-files' and auth.role() = 'authenticated');

drop policy if exists "Public read prescription files" on storage.objects;
create policy "Public read prescription files"
  on storage.objects for select
  using (bucket_id = 'prescription-files');

-- Enable Supabase Realtime on doctor_applications, appointments, and prescriptions
do $$
begin
  alter publication supabase_realtime add table public.doctor_applications;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.appointments;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.prescriptions;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;
