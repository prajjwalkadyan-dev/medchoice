import { readJsonStore, writeJsonStore } from '@/lib/local-store';
import { FALLBACK_MEDICINES } from '@/lib/medicines';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';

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
  doctorName?: string;
  doctorRegNumber?: string;
  diagnosisText?: string;
  prescribedItems?: { name: string; dosage: string }[];
  adviceText?: string;
  pdfUrl?: string | null;
  jpgUrl?: string | null;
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

const PROFILE_STORAGE_KEY = 'carevault_patient_profile_v1';
const DOCTOR_ACCESS_STORAGE_KEY = 'carevault_doctor_access_v1';
const MEDICAL_HISTORY_STORAGE_KEY = 'carevault_medical_history_v1';
const HEALTH_DOCUMENTS_STORAGE_KEY = 'carevault_health_documents_v1';
const LOCKER_PIN_STORAGE_KEY = 'carevault_locker_pin_v1';
const PATIENT_VITALS_STORAGE_KEY = 'carevault_patient_vitals_v1';

function scopedKey(base: string, memberId?: string | null): string {
  if (!memberId || memberId === 'self') return base;
  return `${base}_${memberId}`;
}

const MEMBER_DEFAULT_PROFILES: Record<string, PatientProfileData> = {
  mom: {
    name: 'Sunita Sharma',
    phone: '+91 98765 11102',
    bloodGroup: 'B+',
    emergencyContact: 'Aarav Sharma (Son) • +91 98765 43210',
    allergies: ['Ibuprofen', 'Aspirin'],
  },
  dad: {
    name: 'Rajesh Sharma',
    phone: '+91 98765 11103',
    bloodGroup: 'A+',
    emergencyContact: 'Aarav Sharma (Son) • +91 98765 43210',
    allergies: ['Sulfa drugs'],
  },
  grandmother: {
    name: 'Kamala Devi',
    phone: '+91 98765 11104',
    bloodGroup: 'O+',
    emergencyContact: 'Aarav Sharma (Grandson) • +91 98765 43210',
    allergies: ['Penicillin', 'Shellfish'],
  },
};

const MEMBER_DEFAULT_HISTORY: Record<string, MedicalHistoryEntry[]> = {
  mom: [
    {
      id: 'mom-hist-1',
      conditionName: 'Type 2 Diabetes & Bone Density Review',
      diagnosedDate: '2026-11-18',
      medicinesUsed: [{ name: 'Shelcal 500', medicineId: 'shelcal-500' }],
      doctorNotes:
        'Dr. Meera Nair: Morning fasting sugar stable at 108 mg/dL. Continue daily Calcium + Vitamin D3 after lunch.',
    },
  ],
  dad: [
    {
      id: 'dad-hist-1',
      conditionName: 'Acid Reflux & Evening Heartburn',
      diagnosedDate: '2026-11-10',
      medicinesUsed: [{ name: 'Pan-D', medicineId: 'pan-d' }],
      doctorNotes:
        'Dr. Arvind Kulkarni: Take Pan-D before breakfast. Keep dinner light before 8 PM.',
    },
  ],
  grandmother: [
    {
      id: 'gm-hist-1',
      conditionName: 'Seasonal Dust Allergy & Joint Stiffness',
      diagnosedDate: '2026-11-24',
      medicinesUsed: [
        { name: 'Cetirizine 10mg', medicineId: 'cetirizine-10' },
        { name: 'Dolo 650', medicineId: 'dolo-650' },
      ],
      doctorNotes:
        'Dr. Meera Nair: Cetirizine 10 mg at bedtime for sneezing; Dolo 650 only when knee pain flares.',
    },
  ],
};

const MEMBER_DEFAULT_DOCS: Record<string, HealthDocument[]> = {
  mom: [
    {
      id: 'mom-doc-1',
      title: 'Fasting Blood Sugar & HbA1c Report',
      category: 'Lab Reports',
      issuerName: 'Metropolis Diagnostic Lab',
      documentDate: '2026-11-18',
      sourceType: 'diagnostic_lab',
      fileUrl: null,
      mimeType: 'application/pdf',
      summaryText:
        'Fasting Glucose: 108 mg/dL • HbA1c: 6.4% • Vitamin D: 34 ng/mL (Normal).',
    },
  ],
  dad: [
    {
      id: 'dad-doc-1',
      title: 'Cardiology ECG & Lipid Panel',
      category: 'Lab Reports',
      issuerName: 'Metro Heart & Health Center',
      documentDate: '2026-11-08',
      sourceType: 'diagnostic_lab',
      fileUrl: null,
      mimeType: 'application/pdf',
      summaryText:
        'Normal sinus rhythm on ECG. Total Cholesterol: 178 mg/dL • LDL: 96 mg/dL.',
    },
  ],
  grandmother: [
    {
      id: 'gm-doc-1',
      title: 'Knee X-Ray & Geriatric Prescription',
      category: 'Scans',
      issuerName: 'Sunrise Care Polyclinic',
      documentDate: '2026-11-24',
      sourceType: 'verified_doctor',
      fileUrl: null,
      mimeType: 'application/pdf',
      summaryText:
        'Mild age-related knee joint changes. Advised warm compress and gentle morning walks.',
    },
  ],
};

const MEMBER_DEFAULT_VITALS: Record<string, PatientVitals> = {
  mom: {
    heartRate: '76 bpm',
    bloodPressure: '126/80',
    bodyTemp: '98.2 °F',
    spo2: '98%',
    bloodSugar: '108 mg/dL',
    bmi: '24.6',
    recordedAt: '18 Nov 2026',
  },
  dad: {
    heartRate: '71 bpm',
    bloodPressure: '134/84',
    bodyTemp: '98.5 °F',
    spo2: '98%',
    bloodSugar: '102 mg/dL',
    bmi: '25.1',
    recordedAt: '10 Nov 2026',
  },
  grandmother: {
    heartRate: '78 bpm',
    bloodPressure: '130/82',
    bodyTemp: '98.1 °F',
    spo2: '97%',
    bloodSugar: '112 mg/dL',
    bmi: '22.8',
    recordedAt: '24 Nov 2026',
  },
};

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
  const userScope = patientId && (!memberId || memberId === 'self')
    ? `${patientId}_${memberId || 'self'}`
    : memberId;
  const stored = await readJsonStore<PatientVitals | null>(
    scopedKey(PATIENT_VITALS_STORAGE_KEY, userScope),
    null
  );
  if (stored && stored.recordedAt) return stored;

  if (isSupabaseConfigured && patientId && (!memberId || memberId === 'self')) {
    try {
      const { data, error } = await supabase
        .from('patient_vitals')
        .select('*')
        .eq('patient_id', patientId)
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
        await writeJsonStore(
          scopedKey(PATIENT_VITALS_STORAGE_KEY, userScope),
          remote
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
  const userScope = patientId && (!memberId || memberId === 'self')
    ? `${patientId}_${memberId || 'self'}`
    : memberId;
  await writeJsonStore(scopedKey(PATIENT_VITALS_STORAGE_KEY, userScope), vitals);

  if (isSupabaseConfigured && patientId && (!memberId || memberId === 'self')) {
    try {
      await supabase.from('patient_vitals').upsert(
        {
          patient_id: patientId,
          heart_rate: vitals.heartRate,
          blood_pressure: vitals.bloodPressure,
          body_temp: vitals.bodyTemp,
          spo2: vitals.spo2,
          blood_sugar: vitals.bloodSugar,
          bmi: vitals.bmi,
          recorded_label: vitals.recordedAt,
          recorded_at: new Date().toISOString(),
        },
        { onConflict: 'patient_id' }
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

export const SAMPLE_MEDICAL_HISTORY: MedicalHistoryEntry[] = [
  {
    id: 'hist-1',
    conditionName: 'Seasonal Viral Fever & Throat Soreness',
    diagnosedDate: '2026-11-28',
    medicinesUsed: [
      { name: 'Dolo 650', medicineId: 'dolo-650' },
      { name: 'Cetirizine 10mg', medicineId: 'cetirizine-10' },
    ],
    doctorNotes:
      'Dr. Meera Nair (Sunrise Care Polyclinic): Rest for 3 days, drink warm fluids, and take Dolo 650 only when temperature crosses 100°F.',
  },
  {
    id: 'hist-2',
    conditionName: 'Acid Reflux & Morning Bloating (GERD)',
    diagnosedDate: '2026-10-14',
    medicinesUsed: [{ name: 'Pan-D', medicineId: 'pan-d' }],
    doctorNotes:
      'Dr. Arvind Kulkarni (DigestCare Clinic): Take 1 capsule 30 minutes before breakfast for 14 days. Avoid spicy late-night dinners.',
  },
  {
    id: 'hist-3',
    conditionName: 'Bacterial Sinus & Ear Infection',
    diagnosedDate: '2026-08-22',
    medicinesUsed: [
      { name: 'Augmentin 625', medicineId: 'augmentin-625' },
      { name: 'Dolo 650', medicineId: 'dolo-650' },
    ],
    doctorNotes:
      'Dr. Kavita Rao (ClearBreath ENT): Completed full 5-day antibiotic course after meals. Symptoms resolved completely.',
  },
  {
    id: 'hist-4',
    conditionName: 'Vitamin D3 & Calcium Deficiency Check',
    diagnosedDate: '2026-06-05',
    medicinesUsed: [{ name: 'Shelcal 500', medicineId: 'shelcal-500' }],
    doctorNotes:
      'Routine annual wellness checkup. Advised 1 tablet daily after lunch with 15 minutes of morning sunlight.',
  },
];

export const SAMPLE_HEALTH_DOCUMENTS: HealthDocument[] = [
  {
    id: 'doc-cbc-1',
    title: 'Complete Blood Count (CBC) & HbA1c',
    category: 'Lab Reports',
    issuerName: 'Metropolis Diagnostic Lab',
    documentDate: '2026-11-26',
    sourceType: 'diagnostic_lab',
    fileUrl: null,
    mimeType: 'application/pdf',
    summaryText:
      'Hemoglobin: 13.8 g/dL (Normal) • WBC: 7,200 /µL • Platelets: 2.4 Lakh/µL • HbA1c: 5.9% (Good glycemic control).',
  },
  {
    id: 'doc-rx-2',
    title: 'Dr. Meera Nair Digital Prescription',
    category: 'Prescriptions',
    issuerName: 'Sunrise Care Polyclinic',
    documentDate: '2026-11-28',
    sourceType: 'verified_doctor',
    fileUrl: null,
    mimeType: 'application/pdf',
    verificationId: 'MC-RX-2026-4821',
    doctorName: 'Dr. Meera Nair',
    doctorRegNumber: 'NMC-2016-44120',
    diagnosisText: 'Seasonal Viral Fever & Throat Soreness',
    prescribedItems: [
      { name: 'Dolo 650', dosage: '1-0-1 After Food (max 3/day for fever)' },
      { name: 'Cetirizine 10mg', dosage: '0-0-1 At Bedtime for 5 Days' },
    ],
    adviceText: 'Warm fluids and rest. Follow-up after 5 days if fever persists.',
    summaryText:
      '1) Dolo 650 mg — SOS for fever after meals (max 3/day)\n2) Cetirizine 10 mg — 1 tablet at bedtime for 5 days\nFollow-up after 5 days if fever persists.',
  },
  {
    id: 'doc-scan-3',
    title: 'Chest X-Ray (PA View) Scan',
    category: 'Scans',
    issuerName: 'Apollo Diagnostics & Imaging',
    documentDate: '2026-09-12',
    sourceType: 'diagnostic_lab',
    fileUrl: null,
    mimeType: 'application/pdf',
    summaryText:
      'Clear lung fields bilaterally. Normal cardiac silhouette and costophrenic angles. No active pulmonary consolidation seen.',
  },
  {
    id: 'doc-thyroid-4',
    title: 'Thyroid Profile (TSH, T3, T4)',
    category: 'Lab Reports',
    issuerName: 'Uploaded by Patient',
    documentDate: '2026-07-03',
    sourceType: 'user_upload',
    fileUrl: null,
    mimeType: 'application/pdf',
    summaryText:
      'TSH: 2.8 mIU/L (Normal range 0.4 – 4.2) • Free T4: 1.2 ng/dL • Free T3: 3.1 pg/mL.',
  },
];

export const DEFAULT_BOOKED_DOCTORS: BookedDoctorAccess[] = [
  {
    id: 'doc-meera-nair',
    doctorName: 'Dr. Meera Nair',
    specialty: 'General Medicine',
    clinicName: 'Sunrise Care Polyclinic',
    appointmentLabel: 'Today, 10:30 AM',
    hasAccess: true,
  },
  {
    id: 'doc-arvind-kulkarni',
    doctorName: 'Dr. Arvind Kulkarni',
    specialty: 'Gastroenterology',
    clinicName: 'DigestCare Specialty Clinic',
    appointmentLabel: 'Upcoming Visit',
    hasAccess: true,
  },
  {
    id: 'doc-rohan-deshmukh',
    doctorName: 'Dr. Rohan Deshmukh',
    specialty: 'Cardiology',
    clinicName: 'Metro Heart & Health Center',
    appointmentLabel: 'Past Visit',
    hasAccess: false,
  },
];

export const DEFAULT_PATIENT_PROFILE: PatientProfileData = {
  name: 'Aarav Sharma',
  phone: '+91 98765 43210',
  bloodGroup: 'O+',
  emergencyContact: 'Ananya Sharma (Daughter) • +91 98200 11223',
  allergies: ['Penicillin', 'Sulfa drugs', 'Peanuts'],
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
  return String(Math.floor(100000 + Math.random() * 900000));
}

export async function loadOrCreateLockerPin(
  memberId?: string | null
): Promise<string> {
  const key = scopedKey(LOCKER_PIN_STORAGE_KEY, memberId);
  const existing = await readJsonStore<string | null>(key, null);
  if (existing && /^\d{6}$/.test(existing)) {
    return existing;
  }
  const fresh = generateOneTimePin();
  await writeJsonStore(key, fresh);
  return fresh;
}

export async function saveLockerPin(
  pin: string,
  memberId?: string | null
): Promise<void> {
  await writeJsonStore(scopedKey(LOCKER_PIN_STORAGE_KEY, memberId), pin);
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
  const sourceType: VerificationSource =
    sourceRaw === 'diagnostic_lab' || sourceRaw === 'verified_doctor'
      ? sourceRaw
      : 'user_upload';

  return {
    id: String(row.id ?? `doc-${Date.now()}`),
    title: String(row.title ?? 'Medical Record'),
    category,
    issuerName: String(row.issuer_name ?? row.lab_name ?? 'Uploaded by You'),
    documentDate: String(row.document_date ?? new Date().toISOString().split('T')[0]),
    sourceType,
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
  if (isSupabaseConfigured && patientId && (!memberId || memberId === 'self')) {
    try {
      const { data, error } = await supabase
        .from('medical_history')
        .select('*')
        .eq('patient_id', patientId)
        .order('diagnosed_date', { ascending: false });

      if (!error && data && data.length > 0) {
        return data.map((row) =>
          normalizeHistoryRow(row as Record<string, unknown>)
        );
      }
    } catch {
      // Fallback to shared AsyncStorage timeline.
    }
  }

  const stored = await readJsonStore<MedicalHistoryEntry[] | null>(
    scopedKey(MEDICAL_HISTORY_STORAGE_KEY, memberId),
    null
  );
  const defaultList =
    memberId && memberId !== 'self'
      ? MEMBER_DEFAULT_HISTORY[memberId] ?? []
      : isSupabaseConfigured
        ? []
        : SAMPLE_MEDICAL_HISTORY;

  const baseList = Array.isArray(stored) ? stored : defaultList;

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

  let savedEntry = localEntry;

  if (isSupabaseConfigured && patientId && (!memberId || memberId === 'self')) {
    try {
      const { data, error } = await supabase
        .from('medical_history')
        .insert({
          patient_id: patientId,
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
      // Continue saving into shared AsyncStorage.
    }
  }

  const current = await fetchMedicalHistory(null, memberId);
  const next = [savedEntry, ...current].sort((a, b) =>
    b.diagnosedDate.localeCompare(a.diagnosedDate)
  );
  await writeJsonStore(scopedKey(MEDICAL_HISTORY_STORAGE_KEY, memberId), next);
  return savedEntry;
}

export async function fetchHealthDocuments(
  patientId?: string | null,
  memberId?: string | null
): Promise<HealthDocument[]> {
  const stored = await readJsonStore<HealthDocument[] | null>(
    scopedKey(HEALTH_DOCUMENTS_STORAGE_KEY, memberId),
    null
  );
  const localDocs = Array.isArray(stored)
    ? stored
    : memberId && memberId !== 'self'
      ? MEMBER_DEFAULT_DOCS[memberId] ?? []
      : isSupabaseConfigured
        ? []
        : SAMPLE_HEALTH_DOCUMENTS;

  if (isSupabaseConfigured && patientId && (!memberId || memberId === 'self')) {
    try {
      const [docsRes, rxRes] = await Promise.all([
        supabase
          .from('health_documents')
          .select('*')
          .eq('patient_id', patientId)
          .order('document_date', { ascending: false }),
        supabase
          .from('prescriptions')
          .select('*')
          .eq('patient_user_id', patientId)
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
          row.issued_at || new Date().toISOString()
        ).split('T')[0];
        const verificationId = String(
          row.rx_code || row.verification_id || row.id
        );
        const doctorName = String(row.doctor_name || 'Verified Doctor');
        const diagnosis = String(row.diagnosis || 'Consultation');
        const advice = String(
          row.special_instructions ||
            'Take medicines on time and follow up if symptoms persist.'
        );
        const pdfUrl = row.pdf_url ? String(row.pdf_url) : null;
        const jpgUrl = row.jpg_url ? String(row.jpg_url) : null;

        return {
          id: String(row.id),
          title: `${doctorName} Rx — ${diagnosis}`,
          category: 'Prescriptions',
          issuerName: String(row.clinic_name || 'MEDCHOICE Verified Clinic'),
          documentDate: issuedDate,
          sourceType: 'verified_doctor',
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
          summaryText: `Verification ID: ${verificationId}\nDiagnosis: ${diagnosis}\n\nPrescribed Medicines:\n${rxLines}\n\nAdvice: ${advice}`,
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
      await writeJsonStore(
        scopedKey(HEALTH_DOCUMENTS_STORAGE_KEY, memberId),
        sorted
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
  let uploadedUrl: string | null = input.uri;
  let syncedToSupabase = false;

  let createdDoc: HealthDocument = {
    id: `doc-${Date.now()}`,
    title: input.title.trim() || input.fileName,
    category: input.category,
    issuerName: input.issuerName.trim() || 'Uploaded by You',
    documentDate: todayIso,
    sourceType: 'user_upload',
    fileUrl: uploadedUrl,
    mimeType: input.mimeType,
    summaryText: `File "${input.fileName}" added to your MEDCHOICE Health Locker.`,
  };

  if (
    isSupabaseConfigured &&
    input.patientId &&
    (!input.memberId || input.memberId === 'self')
  ) {
    try {
      const response = await fetch(input.uri);
      const arrayBuffer = await response.arrayBuffer();
      const safeFileName = input.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
      const storagePath = `${input.patientId}/${Date.now()}_${safeFileName}`;

      const { error: uploadError } = await supabase.storage
        .from('health-records')
        .upload(storagePath, arrayBuffer, {
          contentType: input.mimeType || 'application/octet-stream',
          upsert: false,
        });

      if (!uploadError) {
        const { data: urlData } = supabase.storage
          .from('health-records')
          .getPublicUrl(storagePath);
        uploadedUrl = urlData.publicUrl || input.uri;

        const { data: docRow, error: insertError } = await supabase
          .from('health_documents')
          .insert({
            patient_id: input.patientId,
            title: input.title.trim(),
            category: input.category,
            issuer_name: input.issuerName.trim() || 'Uploaded by You',
            document_date: todayIso,
            source_type: 'user_upload',
            file_url: uploadedUrl,
            mime_type: input.mimeType,
          })
          .select('*')
          .maybeSingle();

        if (!insertError && docRow) {
          syncedToSupabase = true;
          createdDoc = normalizeDocumentRow(docRow as Record<string, unknown>);
        }
      }
    } catch {
      // Keep local document if Storage bucket or RLS is not yet configured.
    }
  }

  const current = await fetchHealthDocuments(null, input.memberId);
  await writeJsonStore(
    scopedKey(HEALTH_DOCUMENTS_STORAGE_KEY, input.memberId),
    [createdDoc, ...current]
  );
  return { document: createdDoc, syncedToSupabase };
}

export async function deleteHealthDocument(
  documentId: string,
  patientId?: string | null,
  memberId?: string | null
): Promise<HealthDocument[]> {
  if (isSupabaseConfigured && patientId && (!memberId || memberId === 'self')) {
    try {
      await supabase
        .from('health_documents')
        .delete()
        .eq('id', documentId)
        .eq('patient_id', patientId);
    } catch {
      // Continue deleting from local AsyncStorage store.
    }
  }

  const current = await fetchHealthDocuments(null, memberId);
  const next = current.filter((doc) => doc.id !== documentId);
  await writeJsonStore(
    scopedKey(HEALTH_DOCUMENTS_STORAGE_KEY, memberId),
    next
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
  memberId?: string | null;
}): Promise<{
  historyEntry: MedicalHistoryEntry;
  rxDocument: HealthDocument;
  syncedToSupabase: boolean;
}> {
  const todayIso = new Date().toISOString().split('T')[0];
  const verificationId = input.rxCode || generatePrescriptionVerificationId();
  const regNum = input.doctorRegNumber || 'NMC-Verified';
  let syncedToSupabase = Boolean(input.skipRemoteInsert);

  if (isSupabaseConfigured && input.doctorUserId && !input.skipRemoteInsert) {
    try {
      const { error } = await supabase.from('prescriptions').insert({
        verification_id: verificationId,
        rx_code: verificationId,
        appointment_id:
          input.appointmentId && /^[0-9a-f-]{36}$/i.test(input.appointmentId)
            ? input.appointmentId
            : null,
        patient_user_id: input.patientUserId ?? null,
        patient_name: input.patientName ?? 'Patient',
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
        special_instructions:
          input.adviceNotes.trim() ||
          'Take medicines on time and stay hydrated.',
      });

      if (!error) {
        syncedToSupabase = true;
      }
    } catch {
      // Offline / network error fallback: cached in AsyncStorage below
    }
  }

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
    sourceType: 'verified_doctor',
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
    summaryText: `Verification ID: ${verificationId}\nDiagnosis: ${input.diagnosis.trim()}\n\nPrescribed Medicines:\n${rxLines}\n\nAdvice: ${
      input.adviceNotes.trim() || 'Take medicines on time and stay hydrated.'
    }`,
  };

  const [currentHistory, currentDocs] = await Promise.all([
    fetchMedicalHistory(null, input.memberId),
    fetchHealthDocuments(null, input.memberId),
  ]);

  await Promise.all([
    writeJsonStore(scopedKey(MEDICAL_HISTORY_STORAGE_KEY, input.memberId), [
      historyEntry,
      ...currentHistory,
    ]),
    writeJsonStore(scopedKey(HEALTH_DOCUMENTS_STORAGE_KEY, input.memberId), [
      rxDocument,
      ...currentDocs,
    ]),
  ]);

  return { historyEntry, rxDocument, syncedToSupabase };
}

export async function loadBookedDoctorAccess(
  patientUserId?: string | null
): Promise<BookedDoctorAccess[]> {
  const scopedAccessKey = patientUserId
    ? `${DOCTOR_ACCESS_STORAGE_KEY}_${patientUserId}`
    : DOCTOR_ACCESS_STORAGE_KEY;

  const stored = await readJsonStore<BookedDoctorAccess[] | null>(
    scopedAccessKey,
    null
  );

  if (isSupabaseConfigured && patientUserId) {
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
        await writeJsonStore(scopedAccessKey, list);
        return list;
      }
    } catch {
      // Fallback to cached AsyncStorage permissions if offline
    }
  }

  return Array.isArray(stored) ? stored : [];
}

export async function saveBookedDoctorAccess(
  list: BookedDoctorAccess[],
  patientUserId?: string | null
): Promise<void> {
  const scopedAccessKey = patientUserId
    ? `${DOCTOR_ACCESS_STORAGE_KEY}_${patientUserId}`
    : DOCTOR_ACCESS_STORAGE_KEY;
  await writeJsonStore(scopedAccessKey, list);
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
  } catch {
    // Saved locally in AsyncStorage
  }
}

export async function loadPatientProfile(
  fallbackName?: string | null,
  memberId?: string | null
): Promise<PatientProfileData> {
  const stored = await readJsonStore<PatientProfileData | null>(
    scopedKey(PROFILE_STORAGE_KEY, memberId),
    null
  );
  if (stored && Array.isArray(stored.allergies)) return stored;
  if (memberId && MEMBER_DEFAULT_PROFILES[memberId]) {
    return MEMBER_DEFAULT_PROFILES[memberId];
  }
  return {
    ...DEFAULT_PATIENT_PROFILE,
    name: fallbackName?.trim() || DEFAULT_PATIENT_PROFILE.name,
  };
}

export async function savePatientProfile(
  profile: PatientProfileData,
  memberId?: string | null
): Promise<void> {
  await writeJsonStore(scopedKey(PROFILE_STORAGE_KEY, memberId), profile);
}
