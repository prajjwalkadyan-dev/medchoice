import { readScopedJsonStore, writeScopedJsonStore } from '@/lib/local-store';
import { FALLBACK_MEDICINES } from '@/lib/medicines';
import {
  DEFAULT_SIGNED_URL_TTL_SECONDS,
  HEALTH_RECORDS_BUCKET,
  isSupabaseConfigured,
  SUPABASE_URL,
  supabase,
} from '@/lib/supabase';

export interface TimelineMedicinePill {
  name: string;
  medicineId?: string;
}

export interface MedicalHistoryEntry {
  id: string;
  conditionName: string;
  diagnosedDate: string; // YYYY-MM-DD
  medicinesUsed: TimelineMedicinePill[];
  doctorNotes: string;
}

export type DocumentCategory = 'Lab Reports' | 'Prescriptions' | 'Scans';
export type DocumentFilter = 'All' | DocumentCategory;
export type VaultFolder =
  | 'X-Ray'
  | 'Diagnostic Reports'
  | 'Blood Tests'
  | 'Prescriptions'
  | 'Past Hospital Visits';
export type VaultSpecialty =
  | 'All'
  | 'General'
  | 'Cardiology'
  | 'Gastroenterology'
  | 'Dental';
export type VerificationSource =
  | 'diagnostic_lab'
  | 'verified_doctor'
  | 'user_upload';

export type PrescriptionVerificationStatus =
  | 'draft'
  | 'issued'
  | 'generated'
  | 'pending_verification'
  | 'verified'
  | 'rejected'
  | 'cancelled'
  | 'amended';

export interface BackendPrescriptionQrCheck {
  found: boolean;
  verified: boolean;
  offlineOrError: boolean;
  status: PrescriptionVerificationStatus | 'not_found' | 'unverified_offline';
  rxCode: string;
  verificationId?: string | null;
  verificationToken?: string | null;
  doctorName?: string | null;
  doctorRegNo?: string | null;
  clinicName?: string | null;
  verifiedByDoctorId?: string | null;
  verifiedAt?: string | null;
  issuedAt?: string | null;
  message: string;
}

export interface PatientVitals {
  heartRate: string;
  bloodPressure: string;
  bodyTemp: string;
  spo2: string;
  bloodSugar: string;
  bmi: string;
  recordedAt: string;
}

export interface HealthDocument {
  id: string;
  title: string;
  category: DocumentCategory;
  folder?: VaultFolder;
  specialty?: Exclude<VaultSpecialty, 'All'>;
  issuerName: string;
  documentDate: string;
  sourceType: VerificationSource;
  fileUrl: string | null;
  mimeType: string;
  summaryText: string;
  verificationId?: string;
  verificationToken?: string | null;
  prescriptionStatus?: PrescriptionVerificationStatus;
  verifiedByDoctorId?: string | null;
  verifiedAt?: string | null;
  doctorName?: string;
  doctorRegNumber?: string;
  diagnosisText?: string;
  prescribedItems?: { name: string; dosage: string }[];
  adviceText?: string;
  pdfUrl?: string | null;
  jpgUrl?: string | null;
}

export function isDocumentVerifiedDoctorRx(
  doc: Pick<HealthDocument, 'prescriptionStatus' | 'verifiedByDoctorId'>
): boolean {
  return (
    doc.prescriptionStatus === 'verified' &&
    Boolean(doc.verifiedByDoctorId && doc.verifiedByDoctorId.trim())
  );
}

export function normalizePrescriptionStatus(
  raw: unknown
): PrescriptionVerificationStatus {
  if (
    raw === 'draft' ||
    raw === 'issued' ||
    raw === 'generated' ||
    raw === 'pending_verification' ||
    raw === 'verified' ||
    raw === 'rejected' ||
    raw === 'cancelled' ||
    raw === 'amended'
  ) {
    return raw;
  }
  return 'generated';
}

export interface BookedDoctorAccess {
  id: string;
  doctorName: string;
  specialty: string;
  clinicName: string;
  appointmentLabel: string;
  hasAccess: boolean;
}

export interface PatientProfileData {
  name: string;
  phone: string;
  bloodGroup: string;
  emergencyContact: string;
  allergies: string[];
}

const PROFILE_SCOPE = 'profile';
const DOCTOR_ACCESS_SCOPE = 'doctor_access';
const MEDICAL_HISTORY_SCOPE = 'history';
const HEALTH_DOCUMENTS_SCOPE = 'records';
const LOCKER_PIN_SCOPE = 'locker_pin';
const PATIENT_VITALS_SCOPE = 'vitals';

function resolveMemberScope(memberId?: string | null): string {
  return memberId?.trim() || 'self';
}

const MEMBER_DEFAULT_PROFILES: Record<string, PatientProfileData> = {};

const MEMBER_DEFAULT_HISTORY: Record<string, MedicalHistoryEntry[]> = {};

const MEMBER_DEFAULT_DOCS: Record<string, HealthDocument[]> = {};

const MEMBER_DEFAULT_VITALS: Record<string, PatientVitals> = {};

export const VAULT_FOLDERS: VaultFolder[] = [
  'X-Ray',
  'Diagnostic Reports',
  'Blood Tests',
  'Prescriptions',
  'Past Hospital Visits',
];

export const VAULT_SPECIALTIES: VaultSpecialty[] = [
  'All',
  'General',
  'Cardiology',
  'Gastroenterology',
  'Dental',
];

export const EMPTY_PATIENT_VITALS: PatientVitals = {
  heartRate: '--',
  bloodPressure: '--',
  bodyTemp: '--',
  spo2: '--',
  bloodSugar: '--',
  bmi: '--',
  recordedAt: 'Not recorded yet',
};

export const DEFAULT_PATIENT_VITALS: PatientVitals = EMPTY_PATIENT_VITALS;

export function inferDocumentFolder(doc: HealthDocument): VaultFolder {
  if (doc.folder) return doc.folder;
  const t = doc.title.toLowerCase();
  if (t.includes('x-ray') || t.includes('xray') || doc.category === 'Scans') {
    return 'X-Ray';
  }
  if (doc.category === 'Prescriptions' || t.includes('rx')) {
    return 'Prescriptions';
  }
  if (
    t.includes('blood') ||
    t.includes('cbc') ||
    t.includes('thyroid') ||
    t.includes('hba1c')
  ) {
    return 'Blood Tests';
  }
  if (t.includes('discharge') || t.includes('hospital') || t.includes('visit')) {
    return 'Past Hospital Visits';
  }
  return 'Diagnostic Reports';
}

export function inferDocumentSpecialty(
  doc: HealthDocument
): Exclude<VaultSpecialty, 'All'> {
  if (doc.specialty) return doc.specialty;
  const hay = `${doc.title} ${doc.issuerName} ${doc.summaryText}`.toLowerCase();
  if (hay.includes('heart') || hay.includes('ecg') || hay.includes('chest') || hay.includes('cardio')) {
    return 'Cardiology';
  }
  if (hay.includes('gastro') || hay.includes('acidity') || hay.includes('pan-d') || hay.includes('digest')) {
    return 'Gastroenterology';
  }
  if (hay.includes('dental') || hay.includes('tooth') || hay.includes('gum')) {
    return 'Dental';
  }
  return 'General';
}

export async function loadPatientVitals(
  memberId?: string | null,
  patientId?: string | null
): Promise<PatientVitals> {
  if (!patientId?.trim()) return EMPTY_PATIENT_VITALS;
  const memberScope = resolveMemberScope(memberId);
  const stored = await readScopedJsonStore<PatientVitals | null>(
    patientId,
    PATIENT_VITALS_SCOPE,
    null,
    memberScope
  );
  if (stored && stored.recordedAt) return stored;

  if (isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from('patient_vitals')
        .select('*')
        .eq('patient_id', patientId)
        .eq('family_member_slug', memberScope)
        .order('recorded_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!error && data) {
        const remote: PatientVitals = {
          heartRate: String(data.heart_rate || '--'),
          bloodPressure: String(data.blood_pressure || '--'),
          bodyTemp: String(data.body_temp || '--'),
          spo2: String(data.spo2 || '--'),
          bloodSugar: String(data.blood_sugar || '--'),
          bmi: String(data.bmi || '--'),
          recordedAt: String(
            data.recorded_label ||
              (data.recorded_at
                ? formatReadableDate(String(data.recorded_at).split('T')[0])
                : 'Just now')
          ),
        };
        await writeScopedJsonStore(
          patientId,
          PATIENT_VITALS_SCOPE,
          remote,
          memberScope
        );
        return remote;
      }
    } catch {
      // Optional table; fall back to clean empty vitals state.
    }
  }

  return EMPTY_PATIENT_VITALS;
}

export async function savePatientVitals(
  vitals: PatientVitals,
  memberId?: string | null,
  patientId?: string | null
): Promise<void> {
  if (!patientId?.trim()) return;
  const memberScope = resolveMemberScope(memberId);
  await writeScopedJsonStore(
    patientId,
    PATIENT_VITALS_SCOPE,
    vitals,
    memberScope
  );

  if (isSupabaseConfigured) {
    try {
      await supabase.from('patient_vitals').upsert(
        {
          patient_id: patientId,
          family_member_slug: memberScope,
          heart_rate: vitals.heartRate,
          blood_pressure: vitals.bloodPressure,
          body_temp: vitals.bodyTemp,
          spo2: vitals.spo2,
          blood_sugar: vitals.bloodSugar,
          bmi: vitals.bmi,
          recorded_label: vitals.recordedAt,
          recorded_at: new Date().toISOString(),
        },
        { onConflict: 'patient_id,family_member_slug' }
      );
    } catch {
      // Saved locally in AsyncStorage
    }
  }
}

export function resolveMedicineId(name: string): string | undefined {
  const lower = name.trim().toLowerCase();
  const match = FALLBACK_MEDICINES.find(
    (m) =>
      lower.includes(m.brandName.toLowerCase()) ||
      m.brandName.toLowerCase().includes(lower) ||
      lower.includes(m.genericSalt.toLowerCase().split(' ')[0])
  );
  return match?.id;
}

export const SAMPLE_MEDICAL_HISTORY: MedicalHistoryEntry[] = [];

export const SAMPLE_HEALTH_DOCUMENTS: HealthDocument[] = [];

export const DEFAULT_BOOKED_DOCTORS: BookedDoctorAccess[] = [];

export const DEFAULT_PATIENT_PROFILE: PatientProfileData = {
  name: '',
  phone: '',
  bloodGroup: '',
  emergencyContact: '',
  allergies: [],
};

export function formatReadableDate(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function generateOneTimePin(): string {
  const cryptoApi = (
    globalThis as { crypto?: { getRandomValues?: (arr: Uint32Array) => Uint32Array } }
  ).crypto;
  if (cryptoApi?.getRandomValues) {
    const arr = new Uint32Array(1);
    cryptoApi.getRandomValues(arr);
    return String(100000 + (arr[0] % 900000));
  }
  // Never invent weak PINs when CSPRNG is absent; let server-side CSPRNG create_doctor_pin_session mint it.
  return '';
}

export interface LockerPinDetails {
  pin: string;
  hasActivePin: boolean;
  expiresAt: string | null;
}

const LOCKER_PIN_META_SCOPE = 'locker_pin_meta_v2';

export async function loadLockerPinDetails(
  memberId?: string | null,
  patientId?: string | null
): Promise<LockerPinDetails> {
  if (!patientId?.trim()) return { pin: '', hasActivePin: false, expiresAt: null };
  const memberScope = resolveMemberScope(memberId);
  const meta = await readScopedJsonStore<{
    hasActivePin?: boolean;
    expiresAt?: string | null;
  } | null>(patientId, LOCKER_PIN_META_SCOPE, null, memberScope);

  if (
    meta?.hasActivePin &&
    meta.expiresAt &&
    new Date(meta.expiresAt).getTime() > Date.now()
  ) {
    return { pin: '', hasActivePin: true, expiresAt: meta.expiresAt };
  }
  return { pin: '', hasActivePin: false, expiresAt: null };
}

/**
 * Deprecated plaintext reader retained solely as a safe empty shim.
 * Plaintext PINs are never persisted locally or remotely.
 */
export async function loadOrCreateLockerPin(
  _memberId?: string | null,
  _patientId?: string | null
): Promise<string> {
  return '';
}

export interface CreateDoctorPinResult {
  ok: boolean;
  pin: string;
  expiresAt: string | null;
  familyMemberSlug: string;
  error?: string;
}

export async function createMemberDoctorPin(
  memberId?: string | null,
  patientId?: string | null,
  scopedDoctorId?: string | null
): Promise<CreateDoctorPinResult> {
  const memberScope = resolveMemberScope(memberId);
  if (!patientId?.trim()) {
    return {
      ok: false,
      pin: '',
      expiresAt: null,
      familyMemberSlug: memberScope,
      error: 'Authentication required to create a Health Locker PIN.',
    };
  }

  if (!isSupabaseConfigured) {
    return {
      ok: false,
      pin: '',
      expiresAt: null,
      familyMemberSlug: memberScope,
      error: 'Backend connection required to create a Doctor PIN.',
    };
  }

  try {
    const clientPin = generateOneTimePin();
    const { data, error } = await supabase.rpc('create_doctor_pin_session', {
      p_family_member_slug: memberScope,
      p_scoped_doctor_id: scopedDoctorId ?? null,
      p_pin_code: clientPin || null,
    });

    if (error || !data) {
      return {
        ok: false,
        pin: '',
        expiresAt: null,
        familyMemberSlug: memberScope,
        error: error?.message || 'Unable to generate Doctor PIN right now.',
      };
    }

    const row = data as Record<string, unknown>;
    if (!row.ok || !row.pin) {
      return {
        ok: false,
        pin: '',
        expiresAt: null,
        familyMemberSlug: memberScope,
        error: String(row.error || 'Could not enable Doctor PIN sharing.'),
      };
    }

    const expiresAt = row.expires_at ? String(row.expires_at) : null;
    await writeScopedJsonStore(
      patientId,
      LOCKER_PIN_META_SCOPE,
      { hasActivePin: true, expiresAt },
      memberScope
    );
    // Purge any legacy plaintext PIN storage key
    await writeScopedJsonStore(patientId, LOCKER_PIN_SCOPE, '', memberScope);

    return {
      ok: true,
      pin: String(row.pin),
      expiresAt,
      familyMemberSlug: String(row.family_member_slug || memberScope),
    };
  } catch (err) {
    return {
      ok: false,
      pin: '',
      expiresAt: null,
      familyMemberSlug: memberScope,
      error:
        err instanceof Error ? err.message : 'Unable to create Doctor PIN.',
    };
  }
}

export async function saveLockerPin(
  pin: string,
  memberId?: string | null,
  patientId?: string | null,
  scopedDoctorId?: string | null
): Promise<string | null> {
  if (!patientId?.trim()) return null;
  const memberScope = resolveMemberScope(memberId);
  if (!isSupabaseConfigured || !/^\d{6}$/.test(pin.trim())) return null;
  try {
    const { data, error } = await supabase.rpc('create_doctor_pin_session', {
      p_family_member_slug: memberScope,
      p_scoped_doctor_id: scopedDoctorId ?? null,
      p_pin_code: pin.trim(),
    });
    if (!error && data && (data as Record<string, unknown>).ok) {
      const expiresAt = (data as Record<string, unknown>).expires_at
        ? String((data as Record<string, unknown>).expires_at)
        : null;
      await writeScopedJsonStore(
        patientId,
        LOCKER_PIN_META_SCOPE,
        { hasActivePin: true, expiresAt },
        memberScope
      );
      await writeScopedJsonStore(patientId, LOCKER_PIN_SCOPE, '', memberScope);
      return expiresAt;
    }
  } catch {
    // Non-fatal
  }
  return null;
}

export interface RedeemPinResult {
  ok: boolean;
  patientId: string | null;
  familyMemberSlug?: string;
  patientName?: string;
  bloodGroup?: string | null;
  age?: number | null;
  allergies?: string[];
  expiresAt?: string;
  error?: string;
}

export async function redeemDoctorPinSession(
  pin: string,
  doctorUserId?: string | null
): Promise<RedeemPinResult> {
  if (!isSupabaseConfigured || !doctorUserId || !/^\d{6}$/.test(pin.trim())) {
    return {
      ok: false,
      patientId: null,
      error: 'Valid 6-digit PIN and signed-in verified doctor account required.',
    };
  }
  try {
    const { data, error } = await supabase.rpc('redeem_doctor_pin', {
      p_pin_code: pin.trim(),
    });

    if (error || !data) {
      return {
        ok: false,
        patientId: null,
        error:
          error?.message ||
          'PIN verification rejected by backend authorization policy.',
      };
    }

    const row = data as Record<string, unknown>;
    if (!row.ok || !row.patient_id) {
      return {
        ok: false,
        patientId: null,
        error: String(
          row.error || 'Invalid, expired, revoked, or already-claimed PIN.'
        ),
      };
    }

    return {
      ok: true,
      patientId: String(row.patient_id),
      familyMemberSlug: row.family_member_slug
        ? String(row.family_member_slug)
        : 'self',
      patientName: row.patient_name ? String(row.patient_name) : 'Patient',
      bloodGroup: row.blood_group ? String(row.blood_group) : null,
      age: typeof row.age === 'number' ? row.age : null,
      allergies: Array.isArray(row.allergies)
        ? row.allergies.map(String)
        : [],
      expiresAt: row.expires_at ? String(row.expires_at) : undefined,
    };
  } catch (err) {
    return {
      ok: false,
      patientId: null,
      error:
        err instanceof Error
          ? err.message
          : 'Network error while verifying Doctor PIN.',
    };
  }
}

export async function revokeDoctorPinAndConsent(
  patientId?: string | null,
  memberId?: string | null,
  doctorId?: string | null
): Promise<void> {
  if (!patientId?.trim()) return;
  const memberScope = resolveMemberScope(memberId);
  await Promise.all([
    writeScopedJsonStore(patientId, LOCKER_PIN_SCOPE, '', memberScope),
    writeScopedJsonStore(
      patientId,
      LOCKER_PIN_META_SCOPE,
      { hasActivePin: false, expiresAt: null },
      memberScope
    ),
  ]);
  if (isSupabaseConfigured) {
    try {
      await supabase.rpc('revoke_doctor_pin_and_consent', {
        p_doctor_id: doctorId ?? null,
        p_family_member_slug: memberScope,
      });
    } catch {
      // Cleared locally
    }
  }
}

export async function doctorFetchConsentedRecords(
  patientId: string,
  memberId?: string | null
): Promise<{
  ok: boolean;
  error?: string;
  familyMemberSlug?: string;
  patientName?: string;
  age?: number | null;
  bloodGroup?: string | null;
  allergies?: string[];
  vitals?: PatientVitals;
  history: MedicalHistoryEntry[];
  documents: HealthDocument[];
}> {
  if (!isSupabaseConfigured || !patientId.trim()) {
    return { ok: false, error: 'Backend connection required.', history: [], documents: [] };
  }
  const memberScope = resolveMemberScope(memberId);
  try {
    const { data, error } = await supabase.rpc(
      'doctor_get_consented_patient_records',
      { p_patient_id: patientId, p_member_slug: memberScope }
    );
    if (error || !data) {
      return {
        ok: false,
        error: error?.message || 'Active patient consent or valid Doctor PIN required.',
        history: [],
        documents: [],
      };
    }
    const payload = data as Record<string, unknown>;
    const prof = (payload.profile ?? {}) as Record<string, unknown>;
    const rawVitals = (payload.vitals ?? null) as Record<string, unknown> | null;
    const rawHistory = Array.isArray(payload.medical_history)
      ? payload.medical_history
      : [];
    const rawDocs = Array.isArray(payload.health_documents)
      ? payload.health_documents
      : [];

    const vitals: PatientVitals | undefined = rawVitals
      ? {
          heartRate: String(rawVitals.heart_rate || '--'),
          bloodPressure: String(rawVitals.blood_pressure || '--'),
          bodyTemp: String(rawVitals.body_temp || '--'),
          spo2: String(rawVitals.spo2 || '--'),
          bloodSugar: String(rawVitals.blood_sugar || '--'),
          bmi: String(rawVitals.bmi || '--'),
          recordedAt: String(rawVitals.recorded_label || 'Recorded'),
        }
      : undefined;

    return {
      ok: true,
      familyMemberSlug: payload.family_member_slug
        ? String(payload.family_member_slug)
        : memberScope,
      patientName: String(prof.full_name || 'Patient'),
      age: typeof prof.age === 'number' ? prof.age : null,
      bloodGroup: prof.blood_group ? String(prof.blood_group) : null,
      allergies: Array.isArray(prof.allergies) ? prof.allergies.map(String) : [],
      vitals,
      history: rawHistory.map((r) => normalizeHistoryRow(r as Record<string, unknown>)),
      documents: rawDocs.map((d) => normalizeDocumentRow(d as Record<string, unknown>)),
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to fetch consented records.',
      history: [],
      documents: [],
    };
  }
}

function normalizeHistoryRow(row: Record<string, unknown>): MedicalHistoryEntry {
  const rawMeds = Array.isArray(row.medicines_used)
    ? row.medicines_used
    : typeof row.medicines_used === 'string'
      ? row.medicines_used.split(',').map((s) => s.trim())
      : [];

  return {
    id: String(row.id ?? `hist-${Date.now()}`),
    conditionName: String(row.condition_name ?? row.disease_name ?? 'Past Condition'),
    diagnosedDate: String(row.diagnosed_date ?? new Date().toISOString().split('T')[0]),
    medicinesUsed: rawMeds
      .map((item) => String(item).trim())
      .filter(Boolean)
      .map((name) => ({ name, medicineId: resolveMedicineId(name) })),
    doctorNotes: String(row.doctor_notes ?? row.notes ?? 'Self-recorded entry.'),
  };
}

function normalizeDocumentRow(row: Record<string, unknown>): HealthDocument {
  const categoryRaw = String(row.category ?? 'Lab Reports');
  const category: DocumentCategory =
    categoryRaw === 'Prescriptions' || categoryRaw === 'Scans'
      ? categoryRaw
      : 'Lab Reports';

  const sourceRaw = String(row.source_type ?? 'user_upload');
  // Patient-uploaded health_documents rows are never authoritatively verified doctor Rx
  const sourceType: VerificationSource =
    category !== 'Prescriptions' && sourceRaw === 'diagnostic_lab'
      ? 'diagnostic_lab'
      : 'user_upload';

  return {
    id: String(row.id ?? `doc-${Date.now()}`),
    title: String(row.title ?? 'Medical Record'),
    category,
    issuerName: String(row.issuer_name ?? row.lab_name ?? 'Uploaded by You'),
    documentDate: String(row.document_date ?? new Date().toISOString().split('T')[0]),
    sourceType,
    prescriptionStatus: category === 'Prescriptions' ? 'generated' : undefined,
    verifiedByDoctorId: null,
    fileUrl: typeof row.file_url === 'string' ? row.file_url : null,
    mimeType: String(row.mime_type ?? 'application/pdf'),
    summaryText: String(
      row.summary_text ??
        'Document stored safely in your private MEDCHOICE Health Locker.'
    ),
  };
}

export async function fetchMedicalHistory(
  patientId?: string | null,
  memberId?: string | null
): Promise<MedicalHistoryEntry[]> {
  if (!patientId?.trim()) return [];
  const memberScope = resolveMemberScope(memberId);

  if (isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from('medical_history')
        .select('*')
        .eq('patient_id', patientId)
        .eq('family_member_slug', memberScope)
        .order('diagnosed_date', { ascending: false });

      if (!error && data && data.length > 0) {
        const remote = data.map((row) =>
          normalizeHistoryRow(row as Record<string, unknown>)
        );
        await writeScopedJsonStore(
          patientId,
          MEDICAL_HISTORY_SCOPE,
          remote,
          memberScope
        );
        return remote;
      }
    } catch {
      // Fallback to user-scoped AsyncStorage timeline.
    }
  }

  const stored = await readScopedJsonStore<MedicalHistoryEntry[] | null>(
    patientId,
    MEDICAL_HISTORY_SCOPE,
    null,
    memberScope
  );
  const baseList = Array.isArray(stored) ? stored : [];

  return [...baseList].sort((a, b) =>
    b.diagnosedDate.localeCompare(a.diagnosedDate)
  );
}

export async function addMedicalHistoryEntry(
  input: {
    conditionName: string;
    diagnosedDate: string;
    medicinesText: string;
    doctorNotes: string;
  },
  patientId?: string | null,
  memberId?: string | null
): Promise<MedicalHistoryEntry> {
  const medicineNames = input.medicinesText
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean);

  const localEntry: MedicalHistoryEntry = {
    id: `hist-${Date.now()}`,
    conditionName: input.conditionName.trim(),
    diagnosedDate:
      input.diagnosedDate.trim() || new Date().toISOString().split('T')[0],
    medicinesUsed: medicineNames.map((name) => ({
      name,
      medicineId: resolveMedicineId(name),
    })),
    doctorNotes:
      input.doctorNotes.trim() || 'Added by patient to personal timeline.',
  };

  if (!patientId?.trim()) {
    return localEntry;
  }

  const memberScope = resolveMemberScope(memberId);
  let savedEntry = localEntry;

  if (isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from('medical_history')
        .insert({
          patient_id: patientId,
          family_member_slug: memberScope,
          condition_name: localEntry.conditionName,
          diagnosed_date: localEntry.diagnosedDate,
          medicines_used: medicineNames,
          doctor_notes: localEntry.doctorNotes,
        })
        .select('*')
        .maybeSingle();

      if (!error && data) {
        savedEntry = normalizeHistoryRow(data as Record<string, unknown>);
      }
    } catch {
      // Continue saving into user-scoped AsyncStorage.
    }
  }

  const stored = await readScopedJsonStore<MedicalHistoryEntry[] | null>(
    patientId,
    MEDICAL_HISTORY_SCOPE,
    null,
    memberScope
  );
  const current = Array.isArray(stored) ? stored : [];
  const next = [savedEntry, ...current].sort((a, b) =>
    b.diagnosedDate.localeCompare(a.diagnosedDate)
  );
  await writeScopedJsonStore(
    patientId,
    MEDICAL_HISTORY_SCOPE,
    next,
    memberScope
  );
  return savedEntry;
}

export async function fetchHealthDocuments(
  patientId?: string | null,
  memberId?: string | null
): Promise<HealthDocument[]> {
  if (!patientId?.trim()) return [];
  const memberScope = resolveMemberScope(memberId);
  const stored = await readScopedJsonStore<HealthDocument[] | null>(
    patientId,
    HEALTH_DOCUMENTS_SCOPE,
    null,
    memberScope
  );
  const localDocs = Array.isArray(stored) ? stored : [];

  if (isSupabaseConfigured) {
    try {
      const [docsRes, rxRes] = await Promise.all([
        supabase
          .from('health_documents')
          .select('*')
          .eq('patient_id', patientId)
          .eq('family_member_slug', memberScope)
          .order('document_date', { ascending: false }),
        supabase
          .from('prescriptions')
          .select('*')
          .or(`patient_user_id.eq.${patientId},patient_id.eq.${patientId}`)
          .eq('family_member_slug', memberScope)
          .order('issued_at', { ascending: false }),
      ]);

      const remoteDocs: HealthDocument[] = (docsRes.data ?? []).map((row) =>
        normalizeDocumentRow(row as Record<string, unknown>)
      );

      const remoteRxDocs: HealthDocument[] = (rxRes.data ?? []).map((row) => {
        const rawItems = Array.isArray(row.medicines) && row.medicines.length > 0
          ? row.medicines
          : row.items;
        const items = Array.isArray(rawItems)
          ? (rawItems as { name: string; dosage: string }[])
          : [];
        const rxLines = items
          .map((m, idx) => `${idx + 1}) ${m.name} — ${m.dosage}`)
          .join('\n');
        const issuedDate = String(
          row.issued_at || row.created_at || new Date().toISOString()
        ).split('T')[0];
        const verificationId = String(
          row.rx_code || row.verification_id || row.id
        );
        const doctorName = String(row.doctor_name || 'Doctor');
        const diagnosis = String(row.diagnosis || 'Consultation');
        const advice = String(
          row.special_instructions ||
            'Take medicines on time and follow up if symptoms persist.'
        );
        const pdfUrl = row.pdf_url ? String(row.pdf_url) : null;
        const jpgUrl = row.jpg_url ? String(row.jpg_url) : null;
        const prescriptionStatus = normalizePrescriptionStatus(row.status);
        const verifiedByDoctorId = row.verified_by_doctor_id
          ? String(row.verified_by_doctor_id)
          : null;
        const verifiedAt = row.verified_at ? String(row.verified_at) : null;
        const verificationToken = row.verification_token
          ? String(row.verification_token)
          : null;
        const backendVerified =
          prescriptionStatus === 'verified' && Boolean(verifiedByDoctorId);

        return {
          id: String(row.id),
          title: `${doctorName} Rx — ${diagnosis}`,
          category: 'Prescriptions',
          issuerName: String(row.clinic_name || 'MEDCHOICE Clinic'),
          documentDate: issuedDate,
          sourceType: backendVerified ? 'verified_doctor' : 'user_upload',
          prescriptionStatus,
          verifiedByDoctorId,
          verifiedAt,
          verificationToken,
          fileUrl: pdfUrl || jpgUrl,
          pdfUrl,
          jpgUrl,
          mimeType: pdfUrl ? 'application/pdf' : jpgUrl ? 'image/jpeg' : 'application/pdf',
          verificationId,
          doctorName,
          doctorRegNumber: String(
            row.doctor_reg_no || row.doctor_registration_number || ''
          ),
          diagnosisText: diagnosis,
          prescribedItems: items,
          adviceText: advice,
          summaryText: `Verification ID: ${verificationId}\nStatus: ${prescriptionStatus}\nDiagnosis: ${diagnosis}\n\nPrescribed Medicines:\n${rxLines}\n\nAdvice: ${advice}`,
        };
      });

      const merged = [...remoteRxDocs, ...remoteDocs, ...localDocs];
      const seen = new Set<string>();
      const unique = merged.filter((item) => {
        const key = item.verificationId || item.id;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });

      const sorted = unique.sort((a, b) =>
        b.documentDate.localeCompare(a.documentDate)
      );
      await writeScopedJsonStore(
        patientId,
        HEALTH_DOCUMENTS_SCOPE,
        sorted,
        memberScope
      );
      return sorted;
    } catch {
      // Fallback to cached AsyncStorage documents when offline.
    }
  }

  return [...localDocs].sort((a, b) =>
    b.documentDate.localeCompare(a.documentDate)
  );
}

export type AuditLogAction =
  | 'file_upload'
  | 'signed_url_view'
  | 'record_view'
  | 'prescription_qr_verify'
  | 'doctor_pin_share'
  | 'doctor_pin_redeem'
  | 'doctor_pin_revoke'
  | 'doctor_access_toggled'
  | 'profile_update'
  | 'record_delete';

export async function recordSupabaseAuditLog(input: {
  userId?: string | null;
  recordId?: string | null;
  action: AuditLogAction;
  actorId?: string | null;
  familyMemberSlug?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  if (!isSupabaseConfigured || (!input.userId && !input.actorId)) return;
  try {
    await supabase.from('audit_logs').insert({
      user_id: input.userId ?? input.actorId ?? null,
      record_id: input.recordId ?? null,
      action: input.action,
      actor_id: input.actorId ?? input.userId ?? null,
      actor_user_id: input.actorId ?? input.userId ?? null,
      target_patient_id: input.userId ?? null,
      family_member_slug: input.familyMemberSlug ?? null,
      metadata: input.metadata ?? {},
      created_at: new Date().toISOString(),
    });
  } catch {
    // Audit logging is best-effort when offline
  }
}

function isAllowedRemoteStorageUrl(candidate: string): boolean {
  if (!SUPABASE_URL) return false;
  try {
    const parsedCandidate = new URL(candidate);
    const parsedSupabase = new URL(SUPABASE_URL);
    return (
      parsedCandidate.protocol === 'https:' &&
      parsedCandidate.hostname === parsedSupabase.hostname
    );
  } catch {
    return false;
  }
}

function parseStorageReference(
  pathOrUrl: string,
  defaultBucket: string
): { bucket: string; storagePath: string } | null {
  const trimmed = pathOrUrl.trim();
  if (!trimmed) return null;

  if (
    trimmed.startsWith('file://') ||
    trimmed.startsWith('content://') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:')
  ) {
    return null;
  }

  // Handle any legacy Supabase Storage public or signed URLs cleanly
  const match = trimmed.match(
    /\/storage\/v1\/object\/(?:public|sign)\/([^/]+)\/([^?]+)/
  );
  if (match) {
    return {
      bucket: decodeURIComponent(match[1]),
      storagePath: decodeURIComponent(match[2]),
    };
  }

  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return null;
  }

  return {
    bucket: defaultBucket,
    storagePath: trimmed.replace(/^\/+/, ''),
  };
}

export async function resolveSignedStorageUrl(
  pathOrUrl: string | null | undefined,
  options?: {
    bucket?: string;
    recordId?: string | null;
    patientId?: string | null;
    actorId?: string | null;
    logView?: boolean;
    ttlSeconds?: number;
  }
): Promise<string | null> {
  if (!pathOrUrl) return null;
  const trimmed = pathOrUrl.trim();
  if (!trimmed) return null;

  const ref = parseStorageReference(
    trimmed,
    options?.bucket ?? HEALTH_RECORDS_BUCKET
  );

  if (!ref) {
    const isLocalFile =
      trimmed.startsWith('file://') ||
      trimmed.startsWith('content://');
    if (isLocalFile) {
      return trimmed;
    }
    if (isAllowedRemoteStorageUrl(trimmed)) {
      if (options?.logView && (options.patientId || options.actorId)) {
        void recordSupabaseAuditLog({
          userId: options.patientId,
          recordId: options.recordId ?? null,
          action: 'signed_url_view',
          actorId: options.actorId ?? options.patientId,
        });
      }
      return trimmed;
    }
    return null;
  }

  if (!isSupabaseConfigured) {
    return trimmed;
  }

  const ttl = options?.ttlSeconds ?? DEFAULT_SIGNED_URL_TTL_SECONDS;
  try {
    const { data, error } = await supabase.storage
      .from(ref.bucket)
      .createSignedUrl(ref.storagePath, ttl);

    if (error || !data?.signedUrl) {
      return null;
    }

    if (options?.logView) {
      void recordSupabaseAuditLog({
        userId: options.patientId,
        recordId: options.recordId ?? ref.storagePath,
        action: 'signed_url_view',
        actorId: options.actorId ?? options.patientId,
        metadata: {
          bucket: ref.bucket,
          storagePath: ref.storagePath,
          ttlSeconds: ttl,
        },
      });
    }

    return data.signedUrl;
  } catch {
    return null;
  }
}

export async function uploadHealthDocument(input: {
  title: string;
  category: DocumentCategory;
  issuerName: string;
  uri: string;
  fileName: string;
  mimeType: string;
  patientId?: string | null;
  memberId?: string | null;
}): Promise<{ document: HealthDocument; syncedToSupabase: boolean }> {
  const todayIso = new Date().toISOString().split('T')[0];
  let storedPathOrUri: string | null = input.uri;
  let syncedToSupabase = false;

  let createdDoc: HealthDocument = {
    id: `doc-${Date.now()}`,
    title: input.title.trim() || input.fileName,
    category: input.category,
    issuerName: input.issuerName.trim() || 'Uploaded by You',
    documentDate: todayIso,
    sourceType: 'user_upload',
    prescriptionStatus:
      input.category === 'Prescriptions' ? 'pending_verification' : undefined,
    verifiedByDoctorId: null,
    fileUrl: storedPathOrUri,
    mimeType: input.mimeType,
    summaryText: `File "${input.fileName}" added to your MEDCHOICE Health Locker.`,
  };

  const memberScope = resolveMemberScope(input.memberId);
  if (isSupabaseConfigured && input.patientId && input.uri?.trim()) {
    try {
      const response = await fetch(input.uri);
      const arrayBuffer = await response.arrayBuffer();
      const safeMemberId = memberScope.replace(/[^a-zA-Z0-9_-]/g, '_');
      const safeFileName = input.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
      const storagePath = `${input.patientId}/${safeMemberId}/${Date.now()}_${safeFileName}`;

      const { error: uploadError } = await supabase.storage
        .from(HEALTH_RECORDS_BUCKET)
        .upload(storagePath, arrayBuffer, {
          contentType: input.mimeType || 'application/octet-stream',
          upsert: false,
        });

      if (!uploadError) {
        // Persist relative storage path (never a permanent public URL)
        storedPathOrUri = storagePath;

        const { data: docRow, error: insertError } = await supabase
          .from('health_documents')
          .insert({
            patient_id: input.patientId,
            family_member_slug: memberScope,
            title: input.title.trim(),
            category: input.category,
            issuer_name: input.issuerName.trim() || 'Uploaded by You',
            document_date: todayIso,
            source_type: 'user_upload',
            file_url: storagePath,
            mime_type: input.mimeType,
          })
          .select('*')
          .maybeSingle();

        if (!insertError && docRow) {
          syncedToSupabase = true;
          createdDoc = normalizeDocumentRow(docRow as Record<string, unknown>);
        } else {
          createdDoc = { ...createdDoc, fileUrl: storagePath };
        }

        void recordSupabaseAuditLog({
          userId: input.patientId,
          recordId: createdDoc.id,
          action: 'file_upload',
          actorId: input.patientId,
          familyMemberSlug: memberScope,
          metadata: {
            bucket: HEALTH_RECORDS_BUCKET,
            storagePath,
            category: input.category,
            familyMemberSlug: memberScope,
          },
        });
      }
    } catch {
      // Keep local document if Storage bucket or RLS is not yet configured.
    }
  }

  if (input.patientId?.trim()) {
    const memberScope = resolveMemberScope(input.memberId);
    const storedDocs = await readScopedJsonStore<HealthDocument[] | null>(
      input.patientId,
      HEALTH_DOCUMENTS_SCOPE,
      null,
      memberScope
    );
    const current = Array.isArray(storedDocs) ? storedDocs : [];
    await writeScopedJsonStore(
      input.patientId,
      HEALTH_DOCUMENTS_SCOPE,
      [createdDoc, ...current],
      memberScope
    );
  }
  return { document: createdDoc, syncedToSupabase };
}

export async function deleteHealthDocument(
  documentId: string,
  patientId?: string | null,
  memberId?: string | null
): Promise<HealthDocument[]> {
  if (!patientId?.trim()) return [];
  const memberScope = resolveMemberScope(memberId);

  if (isSupabaseConfigured) {
    try {
      const { data: row } = await supabase
        .from('health_documents')
        .select('id, file_url')
        .eq('id', documentId)
        .eq('patient_id', patientId)
        .eq('family_member_slug', memberScope)
        .maybeSingle();

      if (row?.file_url) {
        const ref = parseStorageReference(
          String(row.file_url),
          HEALTH_RECORDS_BUCKET
        );
        if (ref) {
          await supabase.storage.from(ref.bucket).remove([ref.storagePath]);
        }
      }

      await supabase
        .from('health_documents')
        .delete()
        .eq('id', documentId)
        .eq('patient_id', patientId)
        .eq('family_member_slug', memberScope);

      void recordSupabaseAuditLog({
        userId: patientId,
        recordId: documentId,
        action: 'record_delete',
        actorId: patientId,
        familyMemberSlug: memberScope,
        metadata: { familyMemberSlug: memberScope },
      });
    } catch {
      // Continue deleting from user-scoped AsyncStorage store.
    }
  }

  const storedDocs = await readScopedJsonStore<HealthDocument[] | null>(
    patientId,
    HEALTH_DOCUMENTS_SCOPE,
    null,
    memberScope
  );
  const current = Array.isArray(storedDocs) ? storedDocs : [];
  const next = current.filter((doc) => doc.id !== documentId);
  await writeScopedJsonStore(
    patientId,
    HEALTH_DOCUMENTS_SCOPE,
    next,
    memberScope
  );
  return next;
}

/**
 * Called by the Doctor Portal when saving a digital prescription.
 * Writes both a new Illness & Medicine History entry AND a Verified Doctor Rx document
 * into the shared AsyncStorage Health Locker so it appears immediately in Patient View.
 */
export function generatePrescriptionVerificationId(): string {
  const code = Math.floor(1000 + Math.random() * 9000);
  return `MC-RX-2026-${code}`;
}

export async function verifyPrescriptionByQrCode(
  rawQrPayload: string
): Promise<BackendPrescriptionQrCheck> {
  const cleanPayload = rawQrPayload.trim();
  const extractedCode = cleanPayload.includes('|')
    ? cleanPayload.split('|')[0].trim()
    : cleanPayload;

  if (!extractedCode) {
    return {
      found: false,
      verified: false,
      offlineOrError: false,
      status: 'not_found',
      rxCode: '',
      message: 'Please enter or scan a valid Prescription ID / QR token.',
    };
  }

  if (!isSupabaseConfigured) {
    return {
      found: false,
      verified: false,
      offlineOrError: true,
      status: 'unverified_offline',
      rxCode: extractedCode,
      message:
        'Backend verification unavailable. Offline prescriptions cannot be marked verified.',
    };
  }

  try {
    const { data, error } = await supabase.rpc('verify_prescription_qr', {
      p_code: cleanPayload,
    });

    if (error || !data) {
      return {
        found: false,
        verified: false,
        offlineOrError: true,
        status: 'unverified_offline',
        rxCode: extractedCode,
        message:
          error?.message ||
          'Unable to reach backend prescription registry. Verification could not be confirmed.',
      };
    }

    const row = data as Record<string, unknown>;
    const found = Boolean(row.found);
    if (!found) {
      return {
        found: false,
        verified: false,
        offlineOrError: false,
        status: 'not_found',
        rxCode: extractedCode,
        message: `No prescription matching "${extractedCode}" was found in the MEDCHOICE registry.`,
      };
    }

    const status = normalizePrescriptionStatus(row.status);
    const verifiedByDoctorId = row.verified_by_doctor_id
      ? String(row.verified_by_doctor_id)
      : null;
    const tokenMatched =
      typeof row.token_matched === 'boolean' ? row.token_matched : true;
    const isAuthoritativeVerified =
      Boolean(row.is_verified) &&
      status === 'verified' &&
      Boolean(verifiedByDoctorId) &&
      tokenMatched;

    return {
      found: true,
      verified: isAuthoritativeVerified,
      offlineOrError: false,
      status,
      rxCode: String(row.rx_code || extractedCode),
      verificationId: row.verification_id ? String(row.verification_id) : null,
      verificationToken: row.verification_token
        ? String(row.verification_token)
        : null,
      doctorName: row.doctor_name ? String(row.doctor_name) : null,
      doctorRegNo: row.doctor_reg_no ? String(row.doctor_reg_no) : null,
      clinicName: row.clinic_name ? String(row.clinic_name) : null,
      verifiedByDoctorId,
      verifiedAt: row.verified_at ? String(row.verified_at) : null,
      issuedAt: row.issued_at ? String(row.issued_at) : null,
      message: isAuthoritativeVerified
        ? `Authentic prescription verified by ${String(
            row.doctor_name || 'Registered Doctor'
          )} (${String(row.doctor_reg_no || 'NMC Verified')}).`
        : !tokenMatched
          ? 'Verification token inside QR code did not match the MEDCHOICE registry record.'
          : status === 'cancelled'
            ? `This prescription was cancelled by the issuing doctor${
                row.amendment_reason ? ` (${String(row.amendment_reason)})` : ''
              }. Do not dispense.`
            : status === 'amended'
              ? `This prescription was amended and superseded by a newer revision${
                  row.amendment_reason ? ` (${String(row.amendment_reason)})` : ''
                }.`
              : status === 'rejected'
                ? 'This prescription was rejected and is not valid.'
                : status === 'pending_verification'
                  ? 'This prescription is pending backend doctor verification.'
                  : 'This prescription was locally generated and has not been verified by an authorized doctor.',
    };
  } catch {
    return {
      found: false,
      verified: false,
      offlineOrError: true,
      status: 'unverified_offline',
      rxCode: extractedCode,
      message:
        'Network error while checking backend prescription registry. Offline data is not treated as verified.',
    };
  }
}

export async function saveDoctorPrescriptionToLocker(input: {
  rxCode?: string;
  doctorName: string;
  doctorRegNumber?: string;
  doctorUserId?: string | null;
  doctorApplicationId?: string | null;
  patientUserId?: string | null;
  patientName?: string | null;
  appointmentId?: string | null;
  clinicName: string;
  diagnosis: string;
  prescribedMedicines: { name: string; dosage: string; medicineId?: string }[];
  adviceNotes: string;
  pdfUrl?: string | null;
  jpgUrl?: string | null;
  skipRemoteInsert?: boolean;
  backendConfirmation?: {
    status?: PrescriptionVerificationStatus;
    verifiedByDoctorId?: string | null;
    verifiedAt?: string | null;
    verificationToken?: string | null;
  };
  memberId?: string | null;
}): Promise<{
  historyEntry: MedicalHistoryEntry;
  rxDocument: HealthDocument;
  syncedToSupabase: boolean;
  prescriptionStatus: PrescriptionVerificationStatus;
  prescriptionRowId: string | null;
  verificationToken: string | null;
  verifiedByDoctorId: string | null;
  verifiedAt: string | null;
}> {
  const todayIso = new Date().toISOString().split('T')[0];
  const verificationId = input.rxCode || generatePrescriptionVerificationId();
  const regNum = input.doctorRegNumber || 'Unverified';
  let syncedToSupabase = Boolean(input.skipRemoteInsert);
  let prescriptionRowId: string | null = null;
  let prescriptionStatus: PrescriptionVerificationStatus =
    input.skipRemoteInsert &&
    input.backendConfirmation?.status === 'verified' &&
    input.backendConfirmation?.verifiedByDoctorId
      ? 'verified'
      : 'generated';
  let verifiedByDoctorId: string | null =
    prescriptionStatus === 'verified'
      ? input.backendConfirmation?.verifiedByDoctorId ?? null
      : null;
  let verifiedAt: string | null =
    prescriptionStatus === 'verified'
      ? input.backendConfirmation?.verifiedAt ?? null
      : null;
  let verificationToken: string | null =
    input.backendConfirmation?.verificationToken ?? null;

  if (isSupabaseConfigured && input.doctorUserId && !input.skipRemoteInsert) {
    try {
      const { data: insertedRow, error } = await supabase
        .from('prescriptions')
        .insert({
          verification_id: verificationId,
          rx_code: verificationId,
          appointment_id:
            input.appointmentId && /^[0-9a-f-]{36}$/i.test(input.appointmentId)
              ? input.appointmentId
              : null,
          patient_id: input.patientUserId ?? null,
          patient_user_id: input.patientUserId ?? null,
          family_member_slug: resolveMemberScope(input.memberId),
          patient_name: input.patientName ?? 'Patient',
          doctor_id: input.doctorUserId,
          doctor_user_id: input.doctorUserId,
          doctor_application_id:
            input.doctorApplicationId &&
            /^[0-9a-f-]{36}$/i.test(input.doctorApplicationId)
              ? input.doctorApplicationId
              : null,
          doctor_name: input.doctorName,
          doctor_reg_no: regNum,
          doctor_registration_number: regNum,
          clinic_name: input.clinicName,
          diagnosis: input.diagnosis.trim(),
          medicines: input.prescribedMedicines.map((m) => ({
            name: m.name,
            dosage: m.dosage,
          })),
          items: input.prescribedMedicines.map((m) => ({
            name: m.name,
            dosage: m.dosage,
          })),
          pdf_url: input.pdfUrl ?? null,
          jpg_url: input.jpgUrl ?? null,
          status: 'verified',
          special_instructions:
            input.adviceNotes.trim() ||
            'Take medicines on time and stay hydrated.',
        })
        .select(
          'id, status, verified_by_doctor_id, verified_at, verification_token'
        )
        .maybeSingle();

      if (!error && insertedRow) {
        syncedToSupabase = true;
        prescriptionRowId = insertedRow.id ? String(insertedRow.id) : null;
        prescriptionStatus = normalizePrescriptionStatus(insertedRow.status);
        verifiedByDoctorId = insertedRow.verified_by_doctor_id
          ? String(insertedRow.verified_by_doctor_id)
          : null;
        verifiedAt = insertedRow.verified_at
          ? String(insertedRow.verified_at)
          : null;
        verificationToken = insertedRow.verification_token
          ? String(insertedRow.verification_token)
          : null;
        if (prescriptionStatus !== 'verified' || !verifiedByDoctorId) {
          verifiedByDoctorId = null;
          verifiedAt = null;
          if (prescriptionStatus === 'verified') {
            prescriptionStatus = 'pending_verification';
          }
        }
      } else {
        prescriptionStatus = 'pending_verification';
        verifiedByDoctorId = null;
        verifiedAt = null;
      }
    } catch {
      prescriptionStatus = 'pending_verification';
      verifiedByDoctorId = null;
      verifiedAt = null;
    }
  }

  const isVerifiedRx =
    prescriptionStatus === 'verified' && Boolean(verifiedByDoctorId);

  const historyEntry: MedicalHistoryEntry = {
    id: `hist-${Date.now()}`,
    conditionName: input.diagnosis.trim(),
    diagnosedDate: todayIso,
    medicinesUsed: input.prescribedMedicines.map((m) => ({
      name: m.name,
      medicineId: m.medicineId ?? resolveMedicineId(m.name),
    })),
    doctorNotes: `${input.doctorName} (${input.clinicName}) [${verificationId}]: ${
      input.adviceNotes.trim() || 'Follow prescribed dosage after meals.'
    }`,
  };

  const rxLines = input.prescribedMedicines
    .map((m, i) => `${i + 1}) ${m.name} — ${m.dosage}`)
    .join('\n');

  const rxDocument: HealthDocument = {
    id: `doc-rx-${Date.now()}`,
    title: `${input.doctorName} Rx — ${input.diagnosis.trim()}`,
    category: 'Prescriptions',
    issuerName: input.clinicName,
    documentDate: todayIso,
    sourceType: isVerifiedRx ? 'verified_doctor' : 'user_upload',
    prescriptionStatus,
    verifiedByDoctorId,
    verifiedAt,
    verificationToken,
    fileUrl: input.pdfUrl || input.jpgUrl || null,
    pdfUrl: input.pdfUrl ?? null,
    jpgUrl: input.jpgUrl ?? null,
    mimeType: input.pdfUrl ? 'application/pdf' : 'image/jpeg',
    verificationId,
    doctorName: input.doctorName,
    doctorRegNumber: regNum,
    diagnosisText: input.diagnosis.trim(),
    prescribedItems: input.prescribedMedicines.map((m) => ({
      name: m.name,
      dosage: m.dosage,
    })),
    adviceText:
      input.adviceNotes.trim() || 'Take medicines on time and stay hydrated.',
    summaryText: `Verification ID: ${verificationId}\nStatus: ${prescriptionStatus}\nDiagnosis: ${input.diagnosis.trim()}\n\nPrescribed Medicines:\n${rxLines}\n\nAdvice: ${
      input.adviceNotes.trim() || 'Take medicines on time and stay hydrated.'
    }`,
  };

  const ownerScope = input.patientUserId?.trim() || input.doctorUserId?.trim() || null;
  if (ownerScope) {
    const memberScope = resolveMemberScope(input.memberId);
    const [currentHistoryRaw, currentDocsRaw] = await Promise.all([
      readScopedJsonStore<MedicalHistoryEntry[] | null>(
        ownerScope,
        MEDICAL_HISTORY_SCOPE,
        null,
        memberScope
      ),
      readScopedJsonStore<HealthDocument[] | null>(
        ownerScope,
        HEALTH_DOCUMENTS_SCOPE,
        null,
        memberScope
      ),
    ]);
    const currentHistory = Array.isArray(currentHistoryRaw)
      ? currentHistoryRaw
      : [];
    const currentDocs = Array.isArray(currentDocsRaw) ? currentDocsRaw : [];

    await Promise.all([
      writeScopedJsonStore(
        ownerScope,
        MEDICAL_HISTORY_SCOPE,
        [historyEntry, ...currentHistory],
        memberScope
      ),
      writeScopedJsonStore(
        ownerScope,
        HEALTH_DOCUMENTS_SCOPE,
        [rxDocument, ...currentDocs],
        memberScope
      ),
    ]);
  }

  return {
    historyEntry,
    rxDocument,
    syncedToSupabase,
    prescriptionStatus,
    prescriptionRowId,
    verificationToken,
    verifiedByDoctorId,
    verifiedAt,
  };
}

export async function attachPrescriptionFiles(input: {
  prescriptionRowId?: string | null;
  patientUserId?: string | null;
  memberId?: string | null;
  documentId?: string | null;
  pdfUrl?: string | null;
  jpgUrl?: string | null;
}): Promise<{ ok: boolean; error?: string }> {
  if (
    isSupabaseConfigured &&
    input.prescriptionRowId &&
    (input.pdfUrl || input.jpgUrl)
  ) {
    try {
      const { data, error } = await supabase.rpc('attach_prescription_files', {
        p_prescription_id: input.prescriptionRowId,
        p_pdf_url: input.pdfUrl ?? null,
        p_jpg_url: input.jpgUrl ?? null,
      });
      const res = (data ?? {}) as Record<string, unknown>;
      if (error || res.ok === false) {
        return {
          ok: false,
          error:
            error?.message ||
            (typeof res.error === 'string'
              ? res.error
              : 'Failed to attach prescription files.'),
        };
      }
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Network error attaching files.',
      };
    }
  }

  if (input.patientUserId?.trim() && input.documentId && (input.pdfUrl || input.jpgUrl)) {
    const memberScope = resolveMemberScope(input.memberId);
    const docs = await readScopedJsonStore<HealthDocument[] | null>(
      input.patientUserId,
      HEALTH_DOCUMENTS_SCOPE,
      null,
      memberScope
    );
    if (Array.isArray(docs)) {
      const updated = docs.map((d) =>
        d.id === input.documentId
          ? {
              ...d,
              pdfUrl: input.pdfUrl ?? d.pdfUrl ?? null,
              jpgUrl: input.jpgUrl ?? d.jpgUrl ?? null,
              fileUrl: input.pdfUrl || input.jpgUrl || d.fileUrl,
              mimeType: input.pdfUrl ? 'application/pdf' : d.mimeType,
            }
          : d
      );
      await writeScopedJsonStore(
        input.patientUserId,
        HEALTH_DOCUMENTS_SCOPE,
        updated,
        memberScope
      );
    }
  }

  return { ok: true };
}

export async function amendOrCancelPrescription(input: {
  prescriptionRowId: string;
  action: 'cancelled' | 'amended';
  reason?: string;
  supersededById?: string | null;
}): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured || !input.prescriptionRowId) {
    return { ok: false, error: 'Backend connection required.' };
  }
  const { data, error } = await supabase.rpc('amend_or_cancel_prescription', {
    p_prescription_id: input.prescriptionRowId,
    p_action: input.action,
    p_reason: input.reason ?? null,
    p_superseded_by_id: input.supersededById ?? null,
  });
  const res = (data ?? {}) as Record<string, unknown>;
  if (error || res.ok === false) {
    return {
      ok: false,
      error:
        error?.message ||
        (typeof res.error === 'string' ? res.error : 'Failed to update prescription.'),
    };
  }
  return { ok: true };
}

export async function loadBookedDoctorAccess(
  patientUserId?: string | null
): Promise<BookedDoctorAccess[]> {
  if (!patientUserId?.trim()) return [];
  const stored = await readScopedJsonStore<BookedDoctorAccess[] | null>(
    patientUserId,
    DOCTOR_ACCESS_SCOPE,
    null
  );

  if (isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from('appointments')
        .select(
          'id, doctor_application_id, doctor_name, specialty, clinic_name, appointment_date, time_slot, history_access_granted, status'
        )
        .eq('patient_user_id', patientUserId)
        .neq('status', 'cancelled')
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        const byDoctor = new Map<string, BookedDoctorAccess>();
        for (const row of data) {
          const doctorName = String(row.doctor_name || '').trim();
          if (!doctorName) continue;
          const docKey = String(
            row.doctor_application_id || doctorName.toLowerCase()
          );
          if (byDoctor.has(docKey)) continue;

          const localMatch = Array.isArray(stored)
            ? stored.find(
                (s) => s.id === docKey || s.id === String(row.id)
              )
            : undefined;

          byDoctor.set(docKey, {
            id: String(row.doctor_application_id || row.id),
            doctorName,
            specialty: String(row.specialty || 'Specialist'),
            clinicName: String(row.clinic_name || 'Verified Clinic'),
            appointmentLabel: `${formatReadableDate(
              String(row.appointment_date || '').slice(0, 10)
            )} • ${String(row.time_slot || 'Visit')}`,
            hasAccess:
              localMatch !== undefined
                ? localMatch.hasAccess
                : Boolean(row.history_access_granted),
          });
        }

        const list = Array.from(byDoctor.values());
        await writeScopedJsonStore(patientUserId, DOCTOR_ACCESS_SCOPE, list);
        return list;
      }
    } catch {
      // Fallback to user-scoped AsyncStorage permissions if offline
    }
  }

  return Array.isArray(stored) ? stored : [];
}

export async function saveBookedDoctorAccess(
  list: BookedDoctorAccess[],
  patientUserId?: string | null
): Promise<void> {
  if (!patientUserId?.trim()) return;
  await writeScopedJsonStore(patientUserId, DOCTOR_ACCESS_SCOPE, list);
}

export async function updateBookedDoctorAccessPreference(
  doctorOrAppId: string,
  hasAccess: boolean,
  patientUserId?: string | null
): Promise<void> {
  if (!isSupabaseConfigured || !patientUserId) return;
  try {
    await supabase
      .from('appointments')
      .update({ history_access_granted: hasAccess })
      .eq('patient_user_id', patientUserId)
      .or(`doctor_application_id.eq.${doctorOrAppId},id.eq.${doctorOrAppId}`);

    void recordSupabaseAuditLog({
      userId: patientUserId,
      recordId: doctorOrAppId,
      action: 'doctor_access_toggled',
      actorId: patientUserId,
      metadata: { hasAccess },
    });
  } catch {
    // Saved locally in user-scoped AsyncStorage
  }
}

export async function loadPatientProfile(
  fallbackName?: string | null,
  memberId?: string | null,
  patientId?: string | null
): Promise<PatientProfileData> {
  if (!patientId?.trim()) {
    return {
      ...DEFAULT_PATIENT_PROFILE,
      name: fallbackName?.trim() || '',
    };
  }
  const memberScope = resolveMemberScope(memberId);
  const stored = await readScopedJsonStore<PatientProfileData | null>(
    patientId,
    PROFILE_SCOPE,
    null,
    memberScope
  );
  if (stored && Array.isArray(stored.allergies)) return stored;
  return {
    ...DEFAULT_PATIENT_PROFILE,
    name: fallbackName?.trim() || '',
  };
}

export async function savePatientProfile(
  profile: PatientProfileData,
  memberId?: string | null,
  patientId?: string | null
): Promise<void> {
  if (!patientId?.trim()) return;
  const memberScope = resolveMemberScope(memberId);
  await writeScopedJsonStore(patientId, PROFILE_SCOPE, profile, memberScope);
}
