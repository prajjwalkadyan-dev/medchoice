import { readJsonStore, writeJsonStore } from '@/lib/local-store';

export interface DoctorQueueAppointment {
  id: string;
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
    id: 'q-1',
    patientName: 'Aarav Sharma',
    age: 58,
    gender: 'Male',
    bloodGroup: 'O+',
    timeSlot: '10:30 AM',
    tokenNumber: 14,
    queueStatus: 'Waiting',
    reason: 'Routine BP & Fever Follow-up',
    historyShared: true,
    isPrimaryDemoPatient: true,
  },
  {
    id: 'q-2',
    patientName: 'Kamala Devi',
    age: 64,
    gender: 'Female',
    bloodGroup: 'B+',
    timeSlot: '11:15 AM',
    tokenNumber: 15,
    queueStatus: 'Waiting',
    reason: 'Seasonal Cough & Acidity',
    historyShared: true,
    allergiesOverride: ['Aspirin', 'Dust'],
  },
  {
    id: 'q-3',
    patientName: 'Vikram Patel',
    age: 41,
    gender: 'Male',
    bloodGroup: 'A+',
    timeSlot: '12:00 PM',
    tokenNumber: 16,
    queueStatus: 'Waiting',
    reason: 'Skin Allergy & Mild Fever',
    historyShared: false,
    allergiesOverride: ['Penicillin'],
  },
];

export const DEFAULT_CLINIC_SETUP: ClinicSetupProfile = {
  doctorName: 'Dr. Meera Nair',
  partnerRole: 'doctor',
  registrationNumber: 'NMC-2016-44120',
  stateMedicalCouncil: 'Karnataka Medical Council',
  yearOfRegistration: '2016',
  university: 'Bangalore Medical College & Research Institute',
  verificationStatus: 'verified',
  degreeCertName: 'MBBS_MD_Certificate.pdf',
  govIdName: 'Medical_Council_ID.jpg',
  clinicName: 'Sunrise Care Polyclinic',
  degrees: 'MBBS, MD',
  specialty: 'General Medicine',
  famousFor: ['Fever', 'Viral Flu', 'Child Care', 'Acidity'],
  consultationFee: '500',
  phone: '+91 98450 12345',
  timings: 'Mon – Sat, 9:30 AM – 1:30 PM',
  address: '14 Green Park Main Road, Sector 4, Bengaluru 560034',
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
  fallbackDoctorName?: string | null
): Promise<ClinicSetupProfile> {
  const stored = await readJsonStore<Partial<ClinicSetupProfile> | null>(
    CLINIC_SETUP_STORAGE_KEY,
    null
  );
  if (stored) {
    return {
      ...DEFAULT_CLINIC_SETUP,
      ...stored,
      verificationStatus:
        stored.verificationStatus === 'pending'
          ? 'pending'
          : stored.verificationStatus === 'rejected'
            ? 'rejected'
            : 'verified',
    };
  }
  return {
    ...DEFAULT_CLINIC_SETUP,
    doctorName: fallbackDoctorName?.trim() || DEFAULT_CLINIC_SETUP.doctorName,
  };
}

export async function saveClinicSetup(
  profile: ClinicSetupProfile
): Promise<void> {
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
