-- ============================================================================
-- Phase 1, Item 1.5: Per-User Family Members Isolation, Consent Flags & RLS
-- ============================================================================

create table if not exists public.family_members (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  member_slug text not null,
  label text not null,
  full_name text not null default '',
  relation text not null default 'Self',
  age integer,
  blood_group text,
  emergency_contact_name text,
  emergency_phone text,
  chronic_conditions jsonb not null default '[]'::jsonb,
  allergies jsonb not null default '[]'::jsonb,
  is_emergency_verified boolean not null default false,
  emergency_verified_at timestamptz,
  consent_granted boolean not null default false,
  consent_granted_at timestamptz,
  shared_with_doctors boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, member_slug)
);

alter table public.profiles
  add column if not exists consent_granted boolean not null default false,
  add column if not exists consent_granted_at timestamptz,
  add column if not exists shared_with_doctors boolean not null default false;

grant select, insert, update, delete on table public.family_members to authenticated;
revoke all on table public.family_members from anon;

alter table public.family_members enable row level security;

drop policy if exists "Users manage own family members" on public.family_members;
create policy "Users manage own family members"
  on public.family_members for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

notify pgrst, 'reload schema';
