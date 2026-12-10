import {
  readJsonStore,
  readScopedJsonStore,
  writeJsonStore,
  writeScopedJsonStore,
} from '@/lib/local-store';

export interface DoctorQueueAppointment {
  id: string;
  patientUserId?: string | null;
  familyMemberSlug?: string;
  patientName: string;
  age: number;
  gender: 'Male' | 'Female' | 'Other';
  bloodGroup: string;
  timeSlot: string;
  tokenNumber: number;
  queueStatus: 'Waiting' | 'In Consultation' | 'Completed';
  reason: string;
  historyShared: boolean;
  isPrimaryDemoPatient?: boolean;
  allergiesOverride?: string[];
}

export interface ClinicSetupProfile {
  doctorName: string;
  partnerRole: 'doctor' | 'hospital';
  registrationNumber: string;
  stateMedicalCouncil: string;
  yearOfRegistration: string;
  university: string;
  verificationStatus: 'pending' | 'verified' | 'rejected';
  rejectionReason?: string | null;
  degreeCertName?: string;
  govIdName?: string;
  clinicName: string;
  degrees: string;
  specialty: string;
  famousFor: string[];
  consultationFee: string;
  phone: string;
  timings: string;
  address: string;
  acceptingBookings: boolean;
}

const DOCTOR_QUEUE_STORAGE_KEY = 'carevault_doctor_queue_v1';
const CLINIC_SETUP_STORAGE_KEY = 'carevault_clinic_setup_v1';
const SELECTED_PATIENT_STORAGE_KEY = 'carevault_selected_patient_v1';

export const DEFAULT_DOCTOR_QUEUE: DoctorQueueAppointment[] = [
  {
    id: 'q-walkin',
    patientName: 'Walk-in Patient',
    age: 0,
    gender: 'Other',
    bloodGroup: 'Not provided',
    timeSlot: 'Next Available',
    tokenNumber: 1,
    queueStatus: 'Waiting',
    reason: 'General Consultation',
    historyShared: false,
    allergiesOverride: [],
  },
];

export const DEFAULT_CLINIC_SETUP: ClinicSetupProfile = {
  doctorName: '',
  partnerRole: 'doctor',
  registrationNumber: '',
  stateMedicalCouncil: '',
  yearOfRegistration: '',
  university: '',
  verificationStatus: 'pending',
  degreeCertName: '',
  govIdName: '',
  clinicName: '',
  degrees: '',
  specialty: '',
  famousFor: [],
  consultationFee: '500',
  phone: '',
  timings: '',
  address: '',
  acceptingBookings: true,
};

export async function loadDoctorQueue(): Promise<DoctorQueueAppointment[]> {
  const stored = await readJsonStore<DoctorQueueAppointment[] | null>(
    DOCTOR_QUEUE_STORAGE_KEY,
    null
  );
  if (Array.isArray(stored) && stored.length > 0) return stored;
  return DEFAULT_DOCTOR_QUEUE;
}

export async function saveDoctorQueue(
  queue: DoctorQueueAppointment[]
): Promise<void> {
  await writeJsonStore(DOCTOR_QUEUE_STORAGE_KEY, queue);
}

export async function loadClinicSetup(
  fallbackDoctorName?: string | null,
  userId?: string | null
): Promise<ClinicSetupProfile> {
  const stored = userId?.trim()
    ? await readScopedJsonStore<Partial<ClinicSetupProfile> | null>(
        userId,
        'clinic_setup',
        null
      )
    : await readJsonStore<Partial<ClinicSetupProfile> | null>(
        CLINIC_SETUP_STORAGE_KEY,
        null
      );
  if (stored) {
    return {
      ...DEFAULT_CLINIC_SETUP,
      ...stored,
      verificationStatus:
        stored.verificationStatus === 'verified'
          ? 'verified'
          : stored.verificationStatus === 'rejected'
            ? 'rejected'
            : 'pending',
    };
  }
  return {
    ...DEFAULT_CLINIC_SETUP,
    doctorName: fallbackDoctorName?.trim() || '',
  };
}

export async function saveClinicSetup(
  profile: ClinicSetupProfile,
  userId?: string | null
): Promise<void> {
  if (userId?.trim()) {
    await writeScopedJsonStore(userId, 'clinic_setup', profile);
    return;
  }
  await writeJsonStore(CLINIC_SETUP_STORAGE_KEY, profile);
}

export async function setActiveQueuePatientId(patientQueueId: string): Promise<void> {
  await writeJsonStore(SELECTED_PATIENT_STORAGE_KEY, patientQueueId);
}

export async function getActiveQueuePatientId(): Promise<string> {
  return readJsonStore<string>(
    SELECTED_PATIENT_STORAGE_KEY,
    DEFAULT_DOCTOR_QUEUE[0].id
  );
}
