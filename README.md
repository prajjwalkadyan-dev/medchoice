# MEDCHOICE

**Smarter Healthcare. Better Choices.**

MEDCHOICE is a mobile-first healthcare platform built with Expo, React Native, TypeScript, and Supabase. It empowers patients and families to understand medicines safely, discover verified doctors and clinics, manage longitudinal health records, and participate in 1-on-1 video consultations with verified digital prescriptions.

---

## Portals & Core Capabilities

- **Patient Portal (`app/(patient)/`)**
  - **Home Dashboard (`home.tsx`):** Unified search, prominent Emergency Medical Card (offline-cached per family member), Upcoming Appointment & Pill Reminders summary, and Recent Activity Timeline.
  - **Medicine Explorer & Interaction Checker (`medicines.tsx`):** Separated Brand Name, Active Generic Salt, Strength, Rx/OTC status, allergy warnings, generic vs. branded alternatives, bilingual English/Hindi read-aloud (`expo-speech`), deterministic severity-graded drug interaction engine (`Severe`, `Moderate`, `Mild`), and Label Scanner with unreadable-image safety fallback.
  - **Doctor & Clinic Discovery (`doctors.tsx`, `doctor/[id].tsx`):** Verified doctors list & interactive clinic map view, specialty/distance/availability/gender filters, 1-tap Google Maps directions, clinic queue token tracking, and 1-on-1 Video Call or In-Clinic booking.
  - **Health Locker (`locker.tsx`, `records.tsx`):** Reports Vault, Chronological Medical Timeline uniting vitals, illnesses, reports, and prescriptions, side-by-side **Lab Report Comparison** across dates, non-diagnostic lab value & reference-range explanations, authoritative backend QR prescription verification, and time-limited Doctor PIN consent controls.
  - **Family Profiles & Accessibility (`profile.tsx`):** Scoped profiles for family members (`Self`, parents, elders), Senior Mode (20px scaled text, high-contrast surfaces, 56px targets), consent controls, and full account deletion.
- **Doctor Portal (`app/(doctor)/`)**
  - Registration gated by verified Medical Council credentials (`doctor_applications`), live clinic fee & schedule updates (`clinic-setup.tsx`, `profile.tsx`), patient queue token controls (`appointments.tsx`), and consented digital Rx generation (`.pdf` + `.jpg` + QR stamp).
- **Clinic / Hospital Portal (`app/(hospital)/`)**
  - Clinic/hospital registration (`clinic-signup.tsx`) and clinic oversight dashboard.
- **Super-Admin Portal (`app/(admin)/`)**
  - Strict role-guarded verification console (`dashboard.tsx`) to review uploaded medical council degrees, government IDs, and clinic map coordinates before approving doctors.
- **Encrypted 1-on-1 Video Consultation (`app/consultation/[appointmentId].tsx`)**
  - Real-time WebRTC consultation view with integrated patient allergy banner and verified digital prescription drawer.

---

## Tech Stack

- **Mobile App:** Expo SDK 58, React Native (`0.88.x`), TypeScript (strict mode)
- **Routing:** Expo Router (file-based routing under root `app/`)
- **Styling & Design System:** NativeWind v4 (Tailwind CSS) + shared primitives in `components/ui/` (`AppCard`, `StatusBadge`, `SectionHeader`, `EmptyState`, `WarningBanner`)
- **Backend:** Supabase (6-digit Email OTP Auth, PostgreSQL with Row Level Security, Private Storage Buckets, Realtime subscriptions, Deno Edge Functions)

---

## Architecture & Security Highlights

- **Server-Side AI Gateway (`supabase/functions/medchoice-ai/`):** All medicine lookups, camera label scans, lab report extractions, and prescription explanations run through the authenticated `medchoice-ai` Supabase Edge Function (`GEMINI_API_KEY` stays strictly server-side in Supabase Secrets and is never bundled in client `.env`).
- **Scoped Non-Diagnostic Report Analysis:** Lab report explanations separate extracted test values, reference-range comparisons (`High`/`Low`/`Normal`), and plain-language terminology definitions without generating diagnoses or prescriptions.
- **Private Health Record Storage & Short-Lived Signed URLs:** Uploaded documents, `.pdf`/`.jpg` prescriptions, and doctor credentials are stored in private Supabase Storage buckets under `{userId}/...` paths governed by RLS and accessed via 15-minute signed URLs (`createSignedUrl`), with actions written to `audit_logs`.
- **Database Row Level Security & Verification:** Migrations in `supabase/migrations/` enforce RLS across user, family member, appointment, prescription, consent PIN (`doctor_pin_sessions`), and audit tables. Only admin-approved verified doctors can issue prescriptions marked `'verified'`, and QR codes validate live against backend records.
- **Device Isolation & Account Erasure:** Local cache keys are strictly namespaced by authenticated `userId` and active `familyMemberId`, wiped cleanly on logout, and permanently erasable via `supabase/functions/delete-account/`.

---

## Project Structure

```text
app/                    # Active Expo Router screens & layouts ((auth), (patient), (doctor), (hospital), (admin), consultation)
components/ui/          # Shared MEDCHOICE design system primitives (AppCard, StatusBadge, SectionHeader, EmptyState, WarningBanner)
src/
  components/           # Screen-specific modals, cards, maps, QR prescription views
  context/              # AuthProvider & FamilyProvider (Senior Mode, active member scoping)
  lib/                  # Health Locker client, Medicine compatibility engine, Lab explainer, Doctor & Clinic APIs
services/               # Realtime medicine engine, Edge Function client, PDF/JPG slip generator, Supabase client
supabase/
  functions/            # Edge Functions (medchoice-ai, delete-account)
  migrations/           # SQL migrations & RLS security policies
```

---

## Local Setup

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Configure client environment variables (`.env`)**

   Copy `.env.example` to `.env` and set your public Supabase client keys:

   ```env
   EXPO_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
   EXPO_PUBLIC_SUPABASE_ANON_KEY=your-supabase-publishable-or-anon-key
   ```

   > **Security Note:** Never add private service keys or `GEMINI_API_KEY` to `.env`. Configure `GEMINI_API_KEY` exclusively on your Supabase backend:
   > ```bash
   > npx supabase secrets set GEMINI_API_KEY=your-gemini-api-key
   > npx supabase functions deploy medchoice-ai
   > npx supabase functions deploy delete-account
   > ```

3. **Run checks & start Expo**

   ```bash
   npx tsc --noEmit
   npx expo-doctor
   npx expo start --clear
   ```
