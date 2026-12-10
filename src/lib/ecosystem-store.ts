import { type DoctorApplicationRow } from '../../services/auth-context';
import {
  DOCTOR_CREDENTIALS_BUCKET,
  isSupabaseConfigured,
  supabase,
} from '../../services/supabase';
import {
  loadClinicSetup,
  saveClinicSetup,
} from '@/lib/doctor-portal';
import {
  readJsonStore,
  readScopedJsonStore,
  writeJsonStore,
  writeScopedJsonStore,
} from '@/lib/local-store';

export type AppointmentStatus =
  | 'pending'
  | 'pending_sync'
  | 'confirmed'
  | 'in_consultation'
  | 'completed'
  | 'cancelled';

export interface PatientAppointmentEntry {
  id: string;
  doctorId: string;
  doctorName: string;
  doctorRegNo?: string;
  specialty: string;
  clinicName: string;
  patientName?: string;
  patientUserId?: string;
  appointmentDate: string;
  timeSlot: string;
  visitType: 'clinic' | 'video';
  consultationType?: 'clinic' | 'video';
  videoRoomId?: string | null;
  videoCallStatus?: 'scheduled' | 'doctor_joined' | 'ended';
  reason: string;
  tokenNumber?: number;
  status: AppointmentStatus;
  reminderEnabled: boolean;
  historyAccessGranted: boolean;
  createdAt: string;
}

export interface ClinicTokenState {
  currentlyServingToken: number;
  avgMinutesPerPatient: number;
  updatedAt: string;
}

export interface AppNotification {
  id: string;
  title: string;
  body: string;
  category: 'appointment' | 'report' | 'prescription' | 'security';
  timeLabel: string;
  read: boolean;
}

export interface NotificationPrefs {
  appointmentReminders: boolean;
  labReportsReady: boolean;
  prescriptionAlerts: boolean;
  securityAlerts: boolean;
}

export interface ConsentAuditEntry {
  id: string;
  actor: string;
  action: string;
  expiryLabel: string;
  timestamp: string;
}

export interface HospitalOrgProfile {
  name: string;
  orgType: 'Hospital' | 'Clinic';
  registrationNumber: string;
  city: string;
  address: string;
  phone: string;
  verificationStatus: 'Pending Verification' | 'Verified';
  affiliatedDoctors: {
    id: string;
    name: string;
    specialty: string;
    schedule: string;
    verified: boolean;
  }[];
  staffMembers: {
    id: string;
    name: string;
    role: string;
    permission: string;
  }[];
}

export interface AdminVerificationEntity {
  id: string;
  name: string;
  entityType: 'Doctor' | 'Hospital / Clinic' | 'Diagnostic Lab';
  registrationCode: string;
  city: string;
  verified: boolean;
}

export interface AdminAuditEntry {
  id: string;
  action: string;
  target: string;
  timestamp: string;
}

const PATIENT_APPOINTMENTS_KEY = 'carevault_patient_appointments_v1';
const NOTIFICATIONS_KEY = 'carevault_notifications_v1';
const NOTIFICATION_PREFS_KEY = 'carevault_notification_prefs_v1';
const RECENT_MEDS_KEY = 'carevault_recent_medicines_v1';
const CONSENT_AUDIT_KEY = 'carevault_consent_audit_v1';
const HOSPITAL_ORG_KEY = 'carevault_hospital_org_v1';
const ADMIN_VERIFICATIONS_KEY = 'carevault_admin_verifications_v1';
const ADMIN_AUDIT_KEY = 'carevault_admin_audit_v1';
const CLINIC_TOKEN_STATE_KEY = 'medchoice_clinic_token_state_v1';
const ONBOARDED_PATIENTS_KEY = 'medchoice_onboarded_patients_v1';

export interface MedicalRegistrationLookupResult {
  found: boolean;
  doctorName?: string;
  degrees: string;
  university: string;
  council: string;
  year: string;
  status: 'Active' | 'Not Found';
  note: string;
}

const KNOWN_COUNCIL_REGISTRY: Record<
  string,
  {
    doctorName: string;
    degrees: string;
    university: string;
    council: string;
    year: string;
  }
> = {
  'NMC-2016-44120': {
    doctorName: 'Dr. Meera Nair',
    degrees: 'MBBS, MD (General Medicine)',
    university: 'Bangalore Medical College & Research Institute',
    council: 'Karnataka Medical Council',
    year: '2016',
  },
  'DMC-2018-55102': {
    doctorName: 'Dr. Ananya Verma',
    degrees: 'MBBS, MD (Pediatrics)',
    university: 'Maulana Azad Medical College, New Delhi',
    council: 'Delhi Medical Council',
    year: '2018',
  },
  'UPMC-2019-77412': {
    doctorName: 'Dr. Siddharth Mishra',
    degrees: 'MBBS, MS (General Surgery)',
    university: 'King George’s Medical University, Lucknow',
    council: 'UP Medical Council',
    year: '2019',
  },
  'MMC-2015-30984': {
    doctorName: 'Dr. Rohan Deshmukh',
    degrees: 'MBBS, DM (Cardiology)',
    university: 'Seth GS Medical College & KEM Hospital, Mumbai',
    council: 'Maharashtra Medical Council',
    year: '2015',
  },
};

/**
 * Queries known State Medical Council / NMC records (simulated HPR/NMC lookup in demo mode).
 */
export async function verifyMedicalRegistration(
  regNumber: string,
  stateCouncil: string,
  yearOfRegistration: string
): Promise<MedicalRegistrationLookupResult> {
  const normalized = regNumber.trim().toUpperCase();
  if (!normalized || normalized.length < 5) {
    return {
      found: false,
      degrees: '',
      university: '',
      council: stateCouncil,
      year: yearOfRegistration,
      status: 'Not Found',
      note: 'Enter a valid Medical Council Registration Number (at least 5 characters).',
    };
  }

  const exact = KNOWN_COUNCIL_REGISTRY[normalized];
  if (exact) {
    return {
      found: true,
      doctorName: exact.doctorName,
      degrees: exact.degrees,
      university: exact.university,
      council: exact.council,
      year: exact.year,
      status: 'Active',
      note: 'Matched simulated NMC / State Medical Council registry record.',
    };
  }

  // Simulated NMC/HPR lookup for valid-format custom IDs in demo mode
  if (/^[A-Z0-9-]{6,}$/.test(normalized)) {
    return {
      found: true,
      degrees: 'MBBS, MD',
      university: `${stateCouncil} Accredited Medical University`,
      council: stateCouncil,
      year: yearOfRegistration || '2020',
      status: 'Active',
      note: 'Demo Mode: Simulated NMC / HPR council match — final Super-Admin document review required.',
    };
  }

  return {
    found: false,
    degrees: '',
    university: '',
    council: stateCouncil,
    year: yearOfRegistration,
    status: 'Not Found',
    note: 'Registration ID not recognized. Try NMC-2016-44120 or DMC-2018-55102.',
  };
}

export async function isPatientOnboarded(identifier: string): Promise<boolean> {
  const clean = identifier.trim().toLowerCase();
  if (!clean) return false;
  const list = await readJsonStore<string[]>(ONBOARDED_PATIENTS_KEY, []);
  return list.includes(clean);
}

export async function markPatientOnboarded(identifier: string): Promise<void> {
  const clean = identifier.trim().toLowerCase();
  if (!clean) return;
  const list = await readJsonStore<string[]>(ONBOARDED_PATIENTS_KEY, []);
  if (!list.includes(clean)) {
    await writeJsonStore(ONBOARDED_PATIENTS_KEY, [...list, clean]);
  }
}

const DEFAULT_CLINIC_TOKEN_STATE: ClinicTokenState = {
  currentlyServingToken: 11,
  avgMinutesPerPatient: 8,
  updatedAt: new Date().toISOString(),
};

const DEFAULT_PATIENT_APPOINTMENTS: PatientAppointmentEntry[] = [
  {
    id: 'apt-sample-1',
    doctorId: 'doc-meera-nair',
    doctorName: 'Dr. Meera Nair',
    specialty: 'General Medicine',
    clinicName: 'Sunrise Care Polyclinic',
    appointmentDate: new Date().toISOString().split('T')[0],
    timeSlot: '10:30 AM',
    visitType: 'clinic',
    reason: 'Routine BP & Fever Follow-up',
    tokenNumber: 14,
    status: 'confirmed',
    reminderEnabled: true,
    historyAccessGranted: true,
    createdAt: new Date().toISOString(),
  },
];

const DEFAULT_NOTIFICATIONS: AppNotification[] = [
  {
    id: 'notif-1',
    title: 'Appointment Confirmed',
    body: 'Dr. Meera Nair confirmed your clinic slot at 10:30 AM.',
    category: 'appointment',
    timeLabel: '10m ago',
    read: false,
  },
  {
    id: 'notif-2',
    title: 'Diagnostic Report Ready',
    body: 'Metropolis Diagnostic Lab synced your CBC & HbA1c report to Health Vault.',
    category: 'report',
    timeLabel: '2h ago',
    read: false,
  },
  {
    id: 'notif-3',
    title: 'Security & Consent Notice',
    body: 'Dr. Meera Nair has active view access for your scheduled consultation.',
    category: 'security',
    timeLabel: 'Yesterday',
    read: true,
  },
];

const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  appointmentReminders: true,
  labReportsReady: true,
  prescriptionAlerts: true,
  securityAlerts: true,
};

const DEFAULT_CONSENT_AUDIT: ConsentAuditEntry[] = [
  {
    id: 'aud-1',
    actor: 'Dr. Meera Nair (Sunrise Care Polyclinic)',
    action: 'Access granted for scheduled consultation',
    expiryLabel: 'Expires in 24 hours',
    timestamp: 'Today, 09:15 AM',
  },
  {
    id: 'aud-2',
    actor: 'Metropolis Diagnostic Lab',
    action: 'CBC & HbA1c report synced with patient identity verification',
    expiryLabel: 'Single upload event',
    timestamp: '26 Nov 2026',
  },
];

const DEFAULT_HOSPITAL_ORG: HospitalOrgProfile = {
  name: 'Sunrise Care Multi-Specialty Hospital',
  orgType: 'Hospital',
  registrationNumber: 'KA-HOSP-2026-9914',
  city: 'Bengaluru',
  address: '14 Green Park Main Road, Sector 4, Bengaluru 560034',
  phone: '+91 80 4123 7890',
  verificationStatus: 'Pending Verification',
  affiliatedDoctors: [
    {
      id: 'hd-1',
      name: 'Dr. Meera Nair',
      specialty: 'General Medicine',
      schedule: 'Mon–Sat • 9:30 AM – 1:30 PM',
      verified: true,
    },
    {
      id: 'hd-2',
      name: 'Dr. Rohan Deshmukh',
      specialty: 'Cardiology',
      schedule: 'Mon–Fri • 4:00 PM – 8:00 PM',
      verified: true,
    },
  ],
  staffMembers: [
    {
      id: 'st-1',
      name: 'Sneha Kulkarni',
      role: 'Front Desk Coordinator',
      permission: 'Appointment Queue & PIN Check-in',
    },
    {
      id: 'st-2',
      name: 'Rakesh Nair',
      role: 'Diagnostic Lab Technician',
      permission: 'Upload Lab Reports Only',
    },
  ],
};

const DEFAULT_ADMIN_VERIFICATIONS: AdminVerificationEntity[] = [
  {
    id: 'ver-1',
    name: 'Dr. Meera Nair (MBBS, MD)',
    entityType: 'Doctor',
    registrationCode: 'NMC-2016-44120',
    city: 'Bengaluru',
    verified: true,
  },
  {
    id: 'ver-2',
    name: 'Sunrise Care Multi-Specialty Hospital',
    entityType: 'Hospital / Clinic',
    registrationCode: 'KA-HOSP-2026-9914',
    city: 'Bengaluru',
    verified: false,
  },
  {
    id: 'ver-3',
    name: 'Metropolis Partner Diagnostics',
    entityType: 'Diagnostic Lab',
    registrationCode: 'NABL-LAB-77210',
    city: 'Bengaluru',
    verified: true,
  },
];

const DEFAULT_ADMIN_AUDIT: AdminAuditEntry[] = [
  {
    id: 'adm-1',
    action: 'Verified Medical Registration',
    target: 'Dr. Meera Nair (NMC-2016-44120)',
    timestamp: '08 Dec 2026, 04:10 PM',
  },
  {
    id: 'adm-2',
    action: 'Verified NABL Lab Accreditation',
    target: 'Metropolis Partner Diagnostics',
    timestamp: '06 Dec 2026, 11:30 AM',
  },
];

/* ------------------------- Patient Appointments ------------------------- */

export async function loadPatientAppointments(
  patientUserId?: string | null
): Promise<PatientAppointmentEntry[]> {
  if (isSupabaseConfigured && patientUserId) {
    try {
      const { data, error } = await supabase
        .from('appointments')
        .select('*')
        .eq('patient_user_id', patientUserId)
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        const mapped: PatientAppointmentEntry[] = data.map((row) => ({
          id: String(row.id),
          doctorId: String(row.doctor_application_id || row.doctor_id || ''),
          doctorName: String(row.doctor_name || 'Verified Doctor'),
          doctorRegNo: row.doctor_reg_no ? String(row.doctor_reg_no) : undefined,
          specialty: String(row.specialty || 'General Medicine'),
          clinicName: String(row.clinic_name || 'MEDCHOICE Clinic'),
          patientName: row.patient_name ? String(row.patient_name) : undefined,
          patientUserId: row.patient_user_id
            ? String(row.patient_user_id)
            : undefined,
          appointmentDate: String(row.appointment_date || ''),
          timeSlot: String(row.time_slot || ''),
          visitType:
            row.consultation_type === 'video' || row.visit_type === 'video'
              ? 'video'
              : 'clinic',
          consultationType:
            row.consultation_type === 'video' || row.visit_type === 'video'
              ? 'video'
              : 'clinic',
          videoRoomId: row.video_room_id ? String(row.video_room_id) : null,
          videoCallStatus:
            row.video_call_status === 'doctor_joined' ||
            row.video_call_status === 'ended'
              ? row.video_call_status
              : 'scheduled',
          reason: String(row.reason || 'Consultation'),
          tokenNumber:
            typeof row.token_number === 'number' ? row.token_number : undefined,
          status:
            row.status === 'pending' ||
            row.status === 'confirmed' ||
            row.status === 'in_consultation' ||
            row.status === 'completed' ||
            row.status === 'cancelled'
              ? row.status
              : 'confirmed',
          reminderEnabled: true,
          historyAccessGranted: Boolean(row.history_access_granted),
          createdAt: String(row.created_at || new Date().toISOString()),
        }));
        await writeScopedJsonStore(patientUserId, 'appointments', mapped);
        return mapped;
      }
    } catch {
      // Fall back to user-scoped AsyncStorage records for offline access
    }
  }

  if (!patientUserId?.trim()) return [];
  const stored = await readScopedJsonStore<PatientAppointmentEntry[] | null>(
    patientUserId,
    'appointments',
    null
  );
  return Array.isArray(stored) ? stored : [];
}

export async function isSlotAlreadyBooked(
  doctorId: string,
  appointmentDate: string,
  timeSlot: string,
  patientUserId?: string | null
): Promise<boolean> {
  if (isSupabaseConfigured && /^[0-9a-f-]{36}$/i.test(doctorId)) {
    try {
      const { data, error } = await supabase.rpc('get_doctor_booked_slots', {
        p_doctor_application_id: doctorId,
        p_appointment_date: appointmentDate,
      });
      if (!error && Array.isArray(data)) {
        if (data.some((s) => String(s) === timeSlot)) {
          return true;
        }
      }
    } catch {
      // Check user's scoped cache below
    }
  }

  const list = await loadPatientAppointments(patientUserId);
  return list.some(
    (item) =>
      item.doctorId === doctorId &&
      item.appointmentDate === appointmentDate &&
      item.timeSlot === timeSlot &&
      item.status !== 'cancelled'
  );
}

export async function loadClinicTokenState(
  doctorApplicationId?: string | null
): Promise<ClinicTokenState> {
  if (isSupabaseConfigured && doctorApplicationId) {
    try {
      const { data } = await supabase
        .from('doctor_applications')
        .select('current_serving_token')
        .eq('id', doctorApplicationId)
        .maybeSingle();

      if (data && typeof data.current_serving_token === 'number') {
        const synced: ClinicTokenState = {
          currentlyServingToken: data.current_serving_token,
          avgMinutesPerPatient: 8,
          updatedAt: new Date().toISOString(),
        };
        await writeJsonStore(CLINIC_TOKEN_STATE_KEY, synced);
        return synced;
      }
    } catch {
      // Fallback to cached queue token state
    }
  }

  return readJsonStore<ClinicTokenState>(
    CLINIC_TOKEN_STATE_KEY,
    DEFAULT_CLINIC_TOKEN_STATE
  );
}

export async function advanceClinicTokenState(
  doctorApplicationId?: string | null
): Promise<ClinicTokenState> {
  const current = await loadClinicTokenState(doctorApplicationId);
  let nextToken = current.currentlyServingToken + 1;

  if (isSupabaseConfigured && doctorApplicationId) {
    try {
      const { data, error } = await supabase.rpc('advance_clinic_serving_token', {
        p_doctor_application_id: doctorApplicationId,
      });
      const res = (data ?? {}) as Record<string, unknown>;
      if (!error && res.ok === true && typeof res.current_serving_token === 'number') {
        nextToken = res.current_serving_token;
      }
    } catch {
      // Keep local queue fallback only when offline
    }
  }

  const next: ClinicTokenState = {
    ...current,
    currentlyServingToken: nextToken,
    updatedAt: new Date().toISOString(),
  };
  await writeJsonStore(CLINIC_TOKEN_STATE_KEY, next);
  return next;
}

export async function loadDoctorAppointmentsFromSupabase(
  doctorApplicationId?: string | null
): Promise<PatientAppointmentEntry[]> {
  if (!isSupabaseConfigured || !doctorApplicationId) return [];
  try {
    const { data, error } = await supabase
      .from('appointments')
      .select('*')
      .eq('doctor_application_id', doctorApplicationId)
      .order('created_at', { ascending: false });

    if (error || !Array.isArray(data)) return [];
    return data.map((row) => ({
      id: String(row.id),
      doctorId: String(row.doctor_application_id || ''),
      doctorName: String(row.doctor_name || 'Verified Doctor'),
      doctorRegNo: row.doctor_reg_no ? String(row.doctor_reg_no) : undefined,
      specialty: String(row.specialty || 'General Medicine'),
      clinicName: String(row.clinic_name || 'MEDCHOICE Clinic'),
      patientName: String(row.patient_name || 'Patient'),
      patientUserId: row.patient_user_id
        ? String(row.patient_user_id)
        : undefined,
      appointmentDate: String(row.appointment_date || ''),
      timeSlot: String(row.time_slot || ''),
      visitType:
        row.consultation_type === 'video' || row.visit_type === 'video'
          ? 'video'
          : 'clinic',
      consultationType:
        row.consultation_type === 'video' || row.visit_type === 'video'
          ? 'video'
          : 'clinic',
      videoRoomId: row.video_room_id ? String(row.video_room_id) : null,
      videoCallStatus:
        row.video_call_status === 'doctor_joined' ||
        row.video_call_status === 'ended'
          ? row.video_call_status
          : 'scheduled',
      reason: String(row.reason || 'Consultation'),
      tokenNumber:
        typeof row.token_number === 'number' ? row.token_number : undefined,
      status:
        row.status === 'pending' ||
        row.status === 'confirmed' ||
        row.status === 'in_consultation' ||
        row.status === 'completed' ||
        row.status === 'cancelled'
          ? row.status
          : 'confirmed',
      reminderEnabled: true,
      historyAccessGranted: Boolean(row.history_access_granted),
      createdAt: String(row.created_at || new Date().toISOString()),
    }));
  } catch {
    return [];
  }
}

export async function savePatientAppointmentEntry(
  entry: PatientAppointmentEntry,
  patientMeta?: {
    userId?: string | null;
    email?: string | null;
    fullName?: string | null;
    skipRemoteInsert?: boolean;
  }
): Promise<PatientAppointmentEntry[]> {
  let assignedToken = entry.tokenNumber;

  let syncedRemotely = Boolean(patientMeta?.skipRemoteInsert && entry.status === 'confirmed');

  if (
    isSupabaseConfigured &&
    patientMeta?.userId &&
    !patientMeta.skipRemoteInsert
  ) {
    try {
      const consultType = entry.visitType === 'video' ? 'video' : 'in_clinic';
      const { data: inserted, error } = await supabase
        .from('appointments')
        .insert({
          patient_id: patientMeta.userId,
          patient_user_id: patientMeta.userId,
          patient_email: patientMeta.email ?? null,
          patient_name: patientMeta.fullName ?? 'Patient',
          doctor_application_id: /^[0-9a-f-]{36}$/i.test(entry.doctorId)
            ? entry.doctorId
            : null,
          doctor_name: entry.doctorName,
          doctor_reg_no: entry.doctorRegNo ?? null,
          specialty: entry.specialty,
          clinic_name: entry.clinicName,
          appointment_date: entry.appointmentDate,
          time_slot: entry.timeSlot,
          visit_type: entry.visitType,
          consultation_type: consultType,
          video_room_id: entry.videoRoomId ?? null,
          video_call_status: entry.videoCallStatus ?? 'scheduled',
          reason: entry.reason,
          token_number: entry.visitType === 'clinic' ? (assignedToken ?? 1) : 0,
          history_access_granted: entry.historyAccessGranted,
          status: 'confirmed',
        })
        .select('id, token_number, video_room_id, video_call_status')
        .maybeSingle();

      if (!error && inserted?.id) {
        syncedRemotely = true;
        entry = {
          ...entry,
          id: String(inserted.id),
          videoRoomId: inserted.video_room_id ?? entry.videoRoomId,
          videoCallStatus:
            (inserted.video_call_status as
              | 'scheduled'
              | 'doctor_joined'
              | 'ended') ?? entry.videoCallStatus,
          tokenNumber:
            typeof inserted.token_number === 'number' && entry.visitType === 'clinic'
              ? inserted.token_number
              : assignedToken,
          status: 'confirmed',
        };
      }
    } catch {
      syncedRemotely = false;
    }
  }

  const current = await loadPatientAppointments(patientMeta?.userId);
  const enriched: PatientAppointmentEntry = {
    ...entry,
    status: syncedRemotely ? entry.status : entry.status === 'cancelled' ? 'cancelled' : 'pending_sync',
    tokenNumber: entry.visitType === 'clinic' ? assignedToken : undefined,
  };
  const next = [enriched, ...current.filter((c) => c.id !== enriched.id)];
  if (patientMeta?.userId?.trim()) {
    await writeScopedJsonStore(patientMeta.userId, 'appointments', next);
  }
  return next;
}

export async function updatePatientAppointmentStatus(
  appointmentId: string,
  status: AppointmentStatus,
  patientUserId?: string | null
): Promise<PatientAppointmentEntry[]> {
  if (isSupabaseConfigured && /^[0-9a-f-]{36}$/i.test(appointmentId)) {
    const { error } = await supabase
      .from('appointments')
      .update({ status })
      .eq('id', appointmentId);
    if (error) {
      throw new Error(error.message || 'Unable to update appointment status on server.');
    }
  }

  const current = await loadPatientAppointments(patientUserId);
  const next = current.map((item) =>
    item.id === appointmentId ? { ...item, status } : item
  );
  if (patientUserId?.trim()) {
    await writeScopedJsonStore(patientUserId, 'appointments', next);
  }
  return next;
}

export async function toggleAppointmentReminder(
  appointmentId: string
): Promise<PatientAppointmentEntry[]> {
  const current = await loadPatientAppointments();
  const next = current.map((item) =>
    item.id === appointmentId
      ? { ...item, reminderEnabled: !item.reminderEnabled }
      : item
  );
  await writeJsonStore(PATIENT_APPOINTMENTS_KEY, next);
  return next;
}

/* ----------------------------- Notifications ---------------------------- */

export async function loadNotifications(): Promise<AppNotification[]> {
  const stored = await readJsonStore<AppNotification[] | null>(
    NOTIFICATIONS_KEY,
    null
  );
  if (Array.isArray(stored) && stored.length > 0) return stored;
  return DEFAULT_NOTIFICATIONS;
}

export async function pushNotification(
  notif: Omit<AppNotification, 'id' | 'read' | 'timeLabel'>
): Promise<void> {
  const current = await loadNotifications();
  const created: AppNotification = {
    ...notif,
    id: `notif-${Date.now()}`,
    timeLabel: 'Just now',
    read: false,
  };
  await writeJsonStore(NOTIFICATIONS_KEY, [created, ...current].slice(0, 20));
}

export async function markAllNotificationsRead(): Promise<AppNotification[]> {
  const current = await loadNotifications();
  const next = current.map((n) => ({ ...n, read: true }));
  await writeJsonStore(NOTIFICATIONS_KEY, next);
  return next;
}

export async function loadNotificationPrefs(): Promise<NotificationPrefs> {
  return readJsonStore<NotificationPrefs>(
    NOTIFICATION_PREFS_KEY,
    DEFAULT_NOTIFICATION_PREFS
  );
}

export async function saveNotificationPrefs(
  prefs: NotificationPrefs
): Promise<void> {
  await writeJsonStore(NOTIFICATION_PREFS_KEY, prefs);
}

/* ------------------------ Recently Viewed Meds -------------------------- */

export async function loadRecentMedicineIds(): Promise<string[]> {
  const stored = await readJsonStore<string[] | null>(RECENT_MEDS_KEY, null);
  if (Array.isArray(stored) && stored.length > 0) return stored;
  return ['dolo-650', 'pan-d', 'cetirizine-10'];
}

export async function recordRecentMedicine(medicineId: string): Promise<void> {
  const current = await loadRecentMedicineIds();
  const next = [medicineId, ...current.filter((id) => id !== medicineId)].slice(
    0,
    6
  );
  await writeJsonStore(RECENT_MEDS_KEY, next);
}

/* --------------------------- Consent Audit Logs ------------------------- */

export async function loadConsentAuditLogs(
  patientUserId?: string | null
): Promise<ConsentAuditEntry[]> {
  if (!patientUserId?.trim()) return [];
  const stored = await readScopedJsonStore<ConsentAuditEntry[] | null>(
    patientUserId,
    'consent_audit',
    null
  );
  const localLogs = Array.isArray(stored) ? stored : [];

  if (isSupabaseConfigured && patientUserId) {
    try {
      const [docsRes, rxRes, aptsRes] = await Promise.all([
        supabase
          .from('health_documents')
          .select('id, title, issuer_name, document_date, source_type, created_at')
          .eq('patient_id', patientUserId)
          .order('created_at', { ascending: false })
          .limit(5),
        supabase
          .from('prescriptions')
          .select(
            'id, doctor_name, clinic_name, rx_code, issued_at, status, verified_by_doctor_id'
          )
          .or(`patient_user_id.eq.${patientUserId},patient_id.eq.${patientUserId}`)
          .order('issued_at', { ascending: false })
          .limit(5),
        supabase
          .from('appointments')
          .select(
            'id, doctor_name, clinic_name, history_access_granted, appointment_date, created_at'
          )
          .eq('patient_user_id', patientUserId)
          .eq('history_access_granted', true)
          .order('created_at', { ascending: false })
          .limit(5),
      ]);

      const remoteLogs: ConsentAuditEntry[] = [];

      for (const doc of docsRes.data ?? []) {
        remoteLogs.push({
          id: `rem-doc-${doc.id}`,
          actor: String(doc.issuer_name || 'Your Health Vault'),
          action: `${String(doc.title || 'Medical document')} saved to Health Vault`,
          expiryLabel:
            doc.source_type === 'diagnostic_lab'
              ? 'Verified Lab Sync'
              : 'Private Vault Record',
          timestamp: String(doc.document_date || '').slice(0, 10) || 'Recent',
        });
      }

      for (const rx of rxRes.data ?? []) {
        const isVerifiedRx =
          rx.status === 'verified' && Boolean(rx.verified_by_doctor_id);
        remoteLogs.push({
          id: `rem-rx-${rx.id}`,
          actor: `${String(rx.doctor_name || 'Doctor')} (${String(
            rx.clinic_name || 'Clinic'
          )})`,
          action: isVerifiedRx
            ? `Issued verified digital prescription (${String(rx.rx_code || 'Rx')})`
            : `Prescription recorded (${String(rx.rx_code || 'Rx')} • ${String(
                rx.status || 'generated'
              )})`,
          expiryLabel: isVerifiedRx
            ? 'Verified in Health Vault'
            : 'Unverified / Pending',
          timestamp: String(rx.issued_at || '').slice(0, 10) || 'Recent',
        });
      }

      for (const apt of aptsRes.data ?? []) {
        remoteLogs.push({
          id: `rem-apt-${apt.id}`,
          actor: `${String(apt.doctor_name || 'Doctor')} (${String(
            apt.clinic_name || 'Clinic'
          )})`,
          action: 'History & medicines access granted for consultation',
          expiryLabel: 'Active visit consent',
          timestamp: String(apt.appointment_date || '').slice(0, 10) || 'Recent',
        });
      }

      const merged = [...localLogs, ...remoteLogs];
      return merged.slice(0, 20);
    } catch {
      return localLogs;
    }
  }

  return localLogs;
}

export async function appendConsentAuditLog(
  entry: Omit<ConsentAuditEntry, 'id' | 'timestamp'>,
  patientUserId?: string | null
): Promise<ConsentAuditEntry[]> {
  if (!patientUserId?.trim()) return [];
  const stored = await readScopedJsonStore<ConsentAuditEntry[] | null>(
    patientUserId,
    'consent_audit',
    null
  );
  const current = Array.isArray(stored) ? stored : [];
  const created: ConsentAuditEntry = {
    ...entry,
    id: `aud-${Date.now()}`,
    timestamp: new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    }),
  };
  const next = [created, ...current].slice(0, 25);
  await writeScopedJsonStore(patientUserId, 'consent_audit', next);
  return next;
}

/* --------------------------- Hospital / Admin --------------------------- */

export async function loadHospitalOrg(): Promise<HospitalOrgProfile> {
  return readJsonStore<HospitalOrgProfile>(
    HOSPITAL_ORG_KEY,
    DEFAULT_HOSPITAL_ORG
  );
}

export async function saveHospitalOrg(org: HospitalOrgProfile): Promise<void> {
  await writeJsonStore(HOSPITAL_ORG_KEY, org);
}

export async function loadAdminVerifications(): Promise<
  AdminVerificationEntity[]
> {
  const stored = await readJsonStore<AdminVerificationEntity[] | null>(
    ADMIN_VERIFICATIONS_KEY,
    null
  );
  if (Array.isArray(stored) && stored.length > 0) return stored;
  return DEFAULT_ADMIN_VERIFICATIONS;
}

export async function loadAdminAuditLogs(): Promise<AdminAuditEntry[]> {
  const stored = await readJsonStore<AdminAuditEntry[] | null>(
    ADMIN_AUDIT_KEY,
    null
  );
  if (Array.isArray(stored) && stored.length > 0) return stored;
  return DEFAULT_ADMIN_AUDIT;
}

export async function registerDoctorForAdminReview(input: {
  name: string;
  entityType: 'Doctor' | 'Hospital / Clinic';
  registrationCode: string;
  city?: string;
}): Promise<void> {
  const [entities, logs] = await Promise.all([
    loadAdminVerifications(),
    loadAdminAuditLogs(),
  ]);

  const filtered = entities.filter(
    (e) =>
      e.registrationCode.toUpperCase() !==
      input.registrationCode.trim().toUpperCase()
  );

  const newEntity: AdminVerificationEntity = {
    id: `ver-${Date.now()}`,
    name: input.name,
    entityType: input.entityType,
    registrationCode: input.registrationCode.trim().toUpperCase(),
    city: input.city || 'India',
    verified: false,
  };

  const newLog: AdminAuditEntry = {
    id: `adm-${Date.now()}`,
    action: 'Submitted Partner Verification Request',
    target: `${input.name} (${newEntity.registrationCode})`,
    timestamp: new Date().toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }),
  };

  await Promise.all([
    writeJsonStore(ADMIN_VERIFICATIONS_KEY, [newEntity, ...filtered]),
    writeJsonStore(ADMIN_AUDIT_KEY, [newLog, ...logs].slice(0, 30)),
  ]);
}

export async function uploadDoctorCredentialFile(
  userId: string,
  kind: 'degree' | 'gov_id',
  file: { uri: string; name: string; mimeType?: string }
): Promise<{ ok: boolean; publicUrl: string | null; error: string | null }> {
  if (!isSupabaseConfigured) {
    return {
      ok: false,
      publicUrl: null,
      error:
        'Supabase Storage is not configured. Add your real EXPO_PUBLIC_SUPABASE_ANON_KEY in .env.',
    };
  }

  try {
    const ext = file.name.split('.').pop() || 'jpg';
    const path = `${userId}/${kind}-${Date.now()}.${ext}`;
    const response = await fetch(file.uri);
    const arrayBuffer = await response.arrayBuffer();

    const { error: uploadError } = await supabase.storage
      .from(DOCTOR_CREDENTIALS_BUCKET)
      .upload(path, arrayBuffer, {
        contentType: file.mimeType || 'image/jpeg',
        upsert: true,
      });

    if (uploadError) {
      return { ok: false, publicUrl: null, error: uploadError.message };
    }

    // Store relative path in DB instead of a permanent public URL
    return { ok: true, publicUrl: path, error: null };
  } catch (err) {
    return {
      ok: false,
      publicUrl: null,
      error:
        err instanceof Error
          ? err.message
          : 'Failed to upload credential to Supabase Storage.',
    };
  }
}

export async function submitDoctorApplicationToSupabase(input: {
  userId: string;
  email: string;
  fullName: string;
  partnerRole: 'doctor' | 'clinic';
  medicalRegNumber: string;
  stateMedicalCouncil: string;
  yearOfRegistration: string;
  university: string;
  degrees: string;
  specialty: string;
  clinicName: string;
  clinicAddress?: string;
  city?: string;
  latitude?: number | null;
  longitude?: number | null;
  googleMapsUrl?: string | null;
  phone?: string;
  degreeCertUrl: string;
  govIdUrl: string;
}): Promise<{ ok: boolean; error: string | null }> {
  if (!isSupabaseConfigured) {
    return {
      ok: false,
      error: 'Live Supabase connection required to submit partner application.',
    };
  }

  const { error } = await supabase.from('doctor_applications').upsert(
    {
      user_id: input.userId,
      email: input.email.trim().toLowerCase(),
      full_name: input.fullName.trim(),
      partner_role: input.partnerRole,
      medical_reg_number: input.medicalRegNumber.trim().toUpperCase(),
      state_medical_council: input.stateMedicalCouncil,
      year_of_registration: input.yearOfRegistration.trim(),
      university: input.university.trim(),
      degrees: input.degrees.trim(),
      specialty: input.specialty.trim(),
      clinic_name: input.clinicName.trim(),
      clinic_address: input.clinicAddress?.trim() || '',
      city: input.city?.trim() || 'India',
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
      google_maps_url: input.googleMapsUrl?.trim() || null,
      phone: input.phone?.trim() || '',
      degree_cert_url: input.degreeCertUrl,
      gov_id_url: input.govIdUrl,
      verification_status: 'pending',
      rejection_reason: null,
    },
    { onConflict: 'user_id' }
  );

  if (error) {
    return { ok: false, error: error.message };
  }

  await supabase
    .from('profiles')
    .update({
      full_name: input.fullName.trim(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', input.userId);

  return { ok: true, error: null };
}

export async function fetchAllDoctorApplications(): Promise<{
  applications: DoctorApplicationRow[];
  error: string | null;
}> {
  if (!isSupabaseConfigured) {
    return {
      applications: [],
      error: 'Supabase is not configured in .env.',
    };
  }

  const { data, error } = await supabase
    .from('doctor_applications')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    return { applications: [], error: error.message };
  }

  return {
    applications: (data as DoctorApplicationRow[]) ?? [],
    error: null,
  };
}

export async function reviewDoctorApplication(
  applicationId: string,
  status: 'verified' | 'rejected',
  rejectionReason?: string
): Promise<{ ok: boolean; error: string | null }> {
  if (!isSupabaseConfigured) {
    return { ok: false, error: 'Supabase is not configured.' };
  }

  const { error } = await supabase
    .from('doctor_applications')
    .update({
      verification_status: status,
      reviewed_at: new Date().toISOString(),
      rejection_reason: status === 'rejected' ? rejectionReason ?? 'Credentials could not be verified' : null,
    })
    .eq('id', applicationId);

  if (error) {
    return { ok: false, error: error.message };
  }

  return { ok: true, error: null };
}

export async function toggleAdminVerification(
  entityId: string
): Promise<{
  entities: AdminVerificationEntity[];
  logs: AdminAuditEntry[];
}> {
  const [entities, logs] = await Promise.all([
    loadAdminVerifications(),
    loadAdminAuditLogs(),
  ]);

  let targetName = 'Entity';
  let targetReg = '';
  let nextStatus = false;

  const updatedEntities = entities.map((item) => {
    if (item.id === entityId) {
      targetName = item.name;
      targetReg = item.registrationCode;
      nextStatus = !item.verified;
      return { ...item, verified: nextStatus };
    }
    return item;
  });

  const newLog: AdminAuditEntry = {
    id: `adm-${Date.now()}`,
    action: nextStatus ? 'Approved Verification' : 'Revoked Verification',
    target: targetName,
    timestamp: new Date().toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }),
  };

  const updatedLogs = [newLog, ...logs].slice(0, 30);

  await Promise.all([
    writeJsonStore(ADMIN_VERIFICATIONS_KEY, updatedEntities),
    writeJsonStore(ADMIN_AUDIT_KEY, updatedLogs),
  ]);

  // Sync Hospital & Doctor Partner verification states
  const [org, clinic] = await Promise.all([
    loadHospitalOrg(),
    loadClinicSetup(),
  ]);
  if (
    targetName.includes('Sunrise Care') ||
    targetReg === org.registrationNumber.toUpperCase()
  ) {
    await saveHospitalOrg({
      ...org,
      verificationStatus: nextStatus ? 'Verified' : 'Pending Verification',
    });
  }
  if (
    targetReg === clinic.registrationNumber.trim().toUpperCase() ||
    targetName.includes(clinic.doctorName)
  ) {
    await saveClinicSetup({
      ...clinic,
      verificationStatus: nextStatus ? 'verified' : 'pending',
    });
  }

  return { entities: updatedEntities, logs: updatedLogs };
}
