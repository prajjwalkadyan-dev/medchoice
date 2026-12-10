import { loadClinicSetup } from '@/lib/doctor-portal';
import { loadAdminVerifications } from '@/lib/ecosystem-store';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';

export type DoctorGender = 'Male' | 'Female';
export type DoctorAvailability = 'ASAP' | 'Flexible';
export type TimeOfDaySlot = 'Morning' | 'Afternoon' | 'Evening';

export interface DoctorReview {
  id: string;
  patientName: string;
  rating: number;
  date: string;
  comment: string;
}

export interface DoctorProfile {
  id: string;
  name: string;
  degrees: string;
  specialty: string;
  gender: DoctorGender;
  availability: DoctorAvailability;
  timeOfDay: TimeOfDaySlot[];
  distanceKm: number;
  supportsVideoVisit: boolean;
  registrationNumber: string;
  experienceYears: number;
  verificationStatus?: 'verified' | 'pending';
  knownFor: string[];
  clinicName: string;
  clinicAddress: string;
  city?: string;
  phone: string;
  latitude: number;
  longitude: number;
  hasGpsCoordinates?: boolean;
  googleMapsUrl?: string | null;
  rating: number;
  reviewCount: number;
  consultationFee: number;
  timings: string;
  distanceLabel: string;
  reviews: DoctorReview[];
}

export interface CreateAppointmentInput {
  doctorId: string;
  doctorName?: string;
  specialty?: string;
  clinicName?: string;
  doctorRegNo?: string;
  patientId?: string | null;
  patientEmail?: string | null;
  patientName?: string | null;
  familyMemberSlug?: string | null;
  appointmentDate: string;
  timeSlot: string;
  visitType: 'clinic' | 'video';
  reason?: string;
  historyAccessGranted: boolean;
}

export interface AppointmentRecord {
  id: string;
  doctorId: string;
  appointmentDate: string;
  timeSlot: string;
  visitType: 'clinic' | 'video';
  consultationType: 'clinic' | 'video';
  videoRoomId?: string | null;
  videoCallStatus?: 'scheduled' | 'doctor_joined' | 'ended';
  historyAccessGranted: boolean;
  tokenNumber?: number;
  status: 'confirmed' | 'pending_sync' | 'rejected';
  syncedToSupabase: boolean;
  conflict?: boolean;
  error?: string;
}

export function generateVideoRoomSlug(): string {
  const maybeCrypto = globalThis.crypto as
    | { randomUUID?: () => string; getRandomValues?: (arr: Uint8Array) => Uint8Array }
    | undefined;
  if (maybeCrypto?.randomUUID) {
    return `medchoice-consult-${maybeCrypto.randomUUID()}`;
  }
  if (maybeCrypto?.getRandomValues) {
    const bytes = new Uint8Array(16);
    maybeCrypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `medchoice-consult-${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  throw new Error('Cryptographic generator unavailable for creating consultation room ID.');
}

export const FALLBACK_DOCTORS: DoctorProfile[] = [
  {
    id: 'doc-meera-nair',
    name: 'Dr. Meera Nair',
    degrees: 'MBBS, MD',
    specialty: 'General Medicine',
    gender: 'Female',
    availability: 'ASAP',
    timeOfDay: ['Morning', 'Afternoon'],
    distanceKm: 0.8,
    supportsVideoVisit: true,
    registrationNumber: 'NMC-2016-44120',
    experienceYears: 12,
    knownFor: ['Fever', 'Viral Flu', 'Child Care', 'Infection'],
    clinicName: 'Sunrise Care Polyclinic',
    clinicAddress: '14 Green Park Main Road, Sector 4, Bengaluru 560034',
    phone: '+919845012345',
    latitude: 12.9352,
    longitude: 77.6245,
    rating: 4.9,
    reviewCount: 255,
    consultationFee: 500,
    timings: '9:30 AM – 1:30 PM',
    distanceLabel: '0.8 km away',
    reviews: [
      {
        id: 'rev-1',
        patientName: 'Suresh Verma',
        rating: 5,
        date: '2 days ago',
        comment:
          'Very calm and listens patiently. Explained every tablet clearly to my parents.',
      },
      {
        id: 'rev-2',
        patientName: 'Neha Joshi',
        rating: 5,
        date: 'Last week',
        comment:
          'Minimal waiting time and accurate diagnosis for high fever.',
      },
    ],
  },
  {
    id: 'doc-arvind-kulkarni',
    name: 'Dr. Arvind Kulkarni',
    degrees: 'MBBS, MD, DM (Gastro)',
    specialty: 'Gastroenterology',
    gender: 'Male',
    availability: 'ASAP',
    timeOfDay: ['Morning', 'Evening'],
    distanceKm: 4.2,
    supportsVideoVisit: true,
    registrationNumber: 'NMC-2013-30984',
    experienceYears: 15,
    knownFor: ['Acidity', 'Gas & Bloating', 'GERD', 'Stomach Pain'],
    clinicName: 'DigestCare Specialty Clinic',
    clinicAddress: '28 Indiranagar 100 Feet Road, Bengaluru 560038',
    phone: '+919845067890',
    latitude: 12.9716,
    longitude: 77.6412,
    rating: 4.8,
    reviewCount: 178,
    consultationFee: 700,
    timings: '10:30 AM – 2:00 PM',
    distanceLabel: '4.2 km away',
    reviews: [
      {
        id: 'rev-3',
        patientName: 'Ramesh Iyer',
        rating: 5,
        date: '4 days ago',
        comment:
          'Fixed my chronic acidity within two weeks with simple diet changes.',
      },
      {
        id: 'rev-4',
        patientName: 'Pooja Bhat',
        rating: 4.5,
        date: '2 weeks ago',
        comment: 'Thorough checkup and avoids unnecessary tests.',
      },
    ],
  },
  {
    id: 'doc-priya-menon',
    name: 'Dr. Priya Menon',
    degrees: 'MBBS, MD (Dermatology)',
    specialty: 'Dermatology',
    gender: 'Female',
    availability: 'Flexible',
    timeOfDay: ['Afternoon', 'Evening'],
    distanceKm: 7.5,
    supportsVideoVisit: true,
    registrationNumber: 'NMC-2018-55201',
    experienceYears: 9,
    knownFor: ['Skin Allergy', 'Eczema', 'Rashes', 'Allergy'],
    clinicName: 'PureSkin & Allergy Studio',
    clinicAddress: '72 Jayanagar 4th Block, Bengaluru 560011',
    phone: '+919845022334',
    latitude: 12.925,
    longitude: 77.5938,
    rating: 4.9,
    reviewCount: 162,
    consultationFee: 650,
    timings: '11:00 AM – 6:30 PM',
    distanceLabel: '7.5 km away',
    reviews: [
      {
        id: 'rev-5',
        patientName: 'Divya Krishnan',
        rating: 5,
        date: '3 days ago',
        comment:
          'Gentle treatment for recurring skin allergy without heavy steroids.',
      },
    ],
  },
  {
    id: 'doc-kavita-rao',
    name: 'Dr. Kavita Rao',
    degrees: 'MBBS, MS (ENT)',
    specialty: 'ENT',
    gender: 'Female',
    availability: 'ASAP',
    timeOfDay: ['Morning'],
    distanceKm: 11.4,
    supportsVideoVisit: false,
    registrationNumber: 'NMC-2015-41902',
    experienceYears: 11,
    knownFor: ['Cold & Sinus', 'Allergy', 'Ear Infection', 'Throat Pain'],
    clinicName: 'ClearBreath ENT Center',
    clinicAddress: '9 Richmond Circle, Residency Road, Bengaluru 560025',
    phone: '+919845088776',
    latitude: 12.9668,
    longitude: 77.5993,
    rating: 4.7,
    reviewCount: 139,
    consultationFee: 600,
    timings: '10:00 AM – 1:00 PM',
    distanceLabel: '11.4 km away',
    reviews: [
      {
        id: 'rev-6',
        patientName: 'Kiran Shetty',
        rating: 5,
        date: '5 days ago',
        comment:
          'Very reassuring with elderly patients and clear nasal spray instructions.',
      },
    ],
  },
  {
    id: 'doc-rohan-deshmukh',
    name: 'Dr. Rohan Deshmukh',
    degrees: 'MBBS, DM (Cardiology)',
    specialty: 'Cardiology',
    gender: 'Male',
    availability: 'Flexible',
    timeOfDay: ['Evening'],
    distanceKm: 18.2,
    supportsVideoVisit: true,
    registrationNumber: 'NMC-2011-21455',
    experienceYears: 17,
    knownFor: ['Heart', 'High BP', 'Chest Care', 'Bone Health'],
    clinicName: 'Metro Heart & Health Center',
    clinicAddress: '105 Koramangala 6th Block, Bengaluru 560095',
    phone: '+919845099112',
    latitude: 12.9389,
    longitude: 77.6192,
    rating: 4.9,
    reviewCount: 286,
    consultationFee: 850,
    timings: '4:00 PM – 8:00 PM',
    distanceLabel: '18.2 km away',
    reviews: [
      {
        id: 'rev-7',
        patientName: 'Mohan Rao',
        rating: 5,
        date: 'Yesterday',
        comment:
          'Explained my ECG and blood pressure chart in simple words I could understand.',
      },
    ],
  },
];

function normalizeKnownFor(value: unknown): string[] {
  if (Array.isArray(value)) {
    const items = value
      .map((item) => (typeof item === 'string' ? item.trim() : ''))
      .filter(Boolean);
    if (items.length > 0) return items;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    return value
      .split(/,|;|\|/)
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return ['General Consultation'];
}

function normalizeDoctorRow(row: Record<string, unknown>, idx: number): DoctorProfile {
  const fallback = FALLBACK_DOCTORS[idx % FALLBACK_DOCTORS.length];
  return {
    id: String(row.id ?? fallback.id),
    name: String(row.full_name ?? row.name ?? fallback.name),
    degrees: String(row.degrees ?? fallback.degrees),
    specialty: String(row.specialty ?? fallback.specialty),
    gender: row.gender === 'Male' || row.gender === 'Female' ? row.gender : fallback.gender,
    availability:
      row.availability === 'ASAP' || row.availability === 'Flexible'
        ? row.availability
        : fallback.availability,
    timeOfDay: fallback.timeOfDay,
    distanceKm: Number(row.distance_km ?? fallback.distanceKm),
    supportsVideoVisit:
      typeof row.supports_video_visit === 'boolean'
        ? row.supports_video_visit
        : fallback.supportsVideoVisit,
    registrationNumber: String(
      row.medical_registration_number ??
        row.registration_number ??
        fallback.registrationNumber
    ),
    experienceYears: Number(row.experience_years ?? fallback.experienceYears),
    verificationStatus:
      row.verification_status === 'pending' ? 'pending' : 'verified',
    knownFor: normalizeKnownFor(row.known_for ?? row.famous_for ?? fallback.knownFor),
    clinicName: String(row.clinic_name ?? fallback.clinicName),
    clinicAddress: String(row.clinic_address ?? row.address ?? fallback.clinicAddress),
    city: String(row.city ?? 'India'),
    phone: String(row.phone ?? fallback.phone),
    latitude: Number(row.latitude ?? fallback.latitude),
    longitude: Number(row.longitude ?? fallback.longitude),
    rating: Number(row.rating ?? fallback.rating),
    reviewCount: Number(row.review_count ?? fallback.reviewCount),
    consultationFee: Number(row.consultation_fee ?? fallback.consultationFee),
    timings: String(row.timings ?? fallback.timings),
    distanceLabel: String(row.distance_label ?? fallback.distanceLabel),
    reviews: fallback.reviews,
  };
}

export function buildGoogleMapsDirectionsUrl(input: {
  googleMapsUrl?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  clinicName?: string | null;
  clinicAddress?: string | null;
  city?: string | null;
}): string {
  const customUrl = (input.googleMapsUrl ?? '').trim();
  if (customUrl && /^https?:\/\//i.test(customUrl)) {
    return customUrl;
  }

  if (
    typeof input.latitude === 'number' &&
    typeof input.longitude === 'number' &&
    Number.isFinite(input.latitude) &&
    Number.isFinite(input.longitude)
  ) {
    return `https://www.google.com/maps/search/?api=1&query=${input.latitude},${input.longitude}`;
  }

  const queryText = [
    input.clinicName ?? '',
    input.clinicAddress ?? '',
    input.city ?? '',
  ]
    .map((s) => s.trim())
    .filter(Boolean)
    .join(' ');

  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    queryText || 'Clinic'
  )}`;
}

function normalizeDoctorApplicationRow(
  row: Record<string, unknown>,
  idx: number
): DoctorProfile {
  const fallback = FALLBACK_DOCTORS[idx % FALLBACK_DOCTORS.length];
  const parsedLat =
    typeof row.latitude === 'number' && Number.isFinite(row.latitude)
      ? row.latitude
      : null;
  const parsedLng =
    typeof row.longitude === 'number' && Number.isFinite(row.longitude)
      ? row.longitude
      : null;
  const cityLabel = String(row.city || 'India').trim();
  const addressLabel = String(
    row.clinic_address || cityLabel || fallback.clinicAddress
  ).trim();

  return {
    id: String(row.id),
    name: String(row.full_name ?? fallback.name),
    degrees: String(row.degrees ?? fallback.degrees),
    specialty: String(row.specialty ?? fallback.specialty),
    gender: fallback.gender,
    availability: row.accepting_bookings === false ? 'Flexible' : 'ASAP',
    timeOfDay: fallback.timeOfDay,
    distanceKm: fallback.distanceKm,
    supportsVideoVisit: true,
    registrationNumber: String(
      row.registration_number ??
        row.medical_reg_number ??
        fallback.registrationNumber
    ),
    experienceYears: fallback.experienceYears,
    verificationStatus:
      row.verification_status === 'verified' ? 'verified' : 'pending',
    knownFor: normalizeKnownFor(
      Array.isArray(row.known_for) && row.known_for.length > 0
        ? row.known_for
        : [String(row.specialty ?? 'General Consultation')]
    ),
    clinicName: String(row.clinic_name ?? fallback.clinicName),
    clinicAddress: addressLabel,
    city: cityLabel,
    phone: String(row.phone || fallback.phone),
    latitude: parsedLat ?? fallback.latitude,
    longitude: parsedLng ?? fallback.longitude,
    hasGpsCoordinates: parsedLat !== null && parsedLng !== null,
    googleMapsUrl:
      typeof row.google_maps_url === 'string' && row.google_maps_url.trim()
        ? row.google_maps_url.trim()
        : null,
    rating: fallback.rating,
    reviewCount: fallback.reviewCount,
    consultationFee: Number(row.consultation_fee ?? fallback.consultationFee),
    timings: String(row.timings || fallback.timings),
    distanceLabel: cityLabel || fallback.distanceLabel,
    reviews: fallback.reviews,
  };
}

export async function fetchDoctorProfiles(): Promise<{
  doctors: DoctorProfile[];
  source: 'supabase' | 'fallback';
}> {
  if (!isSupabaseConfigured) {
    return { doctors: [], source: 'fallback' };
  }

  try {
    const { data, error } = await supabase
      .from('doctor_applications')
      .select('*')
      .eq('verification_status', 'verified')
      .order('reviewed_at', { ascending: false });

    if (error) {
      return { doctors: [], source: 'supabase' };
    }

    const normalized = (data ?? [])
      .map((row, idx) =>
        normalizeDoctorApplicationRow(row as Record<string, unknown>, idx)
      )
      .filter((doc) => doc.verificationStatus === 'verified');

    return {
      doctors: normalized,
      source: 'supabase',
    };
  } catch {
    return { doctors: [], source: 'supabase' };
  }
}

export async function fetchDoctorById(id: string): Promise<DoctorProfile | null> {
  if (!isSupabaseConfigured || !id) {
    return null;
  }

  try {
    const { data, error } = await supabase
      .from('doctor_applications')
      .select('*')
      .eq('id', id)
      .eq('verification_status', 'verified')
      .maybeSingle();

    if (!error && data) {
      return normalizeDoctorApplicationRow(data as Record<string, unknown>, 0);
    }
  } catch {
    // Verified doctor lookup failed
  }

  return null;
}

export async function fetchBookedSlotsForDoctorDate(
  doctorId: string,
  appointmentDate: string
): Promise<string[]> {
  if (!isSupabaseConfigured || !/^[0-9a-f-]{36}$/i.test(doctorId) || !appointmentDate) {
    return [];
  }
  try {
    const { data, error } = await supabase.rpc('get_doctor_booked_slots', {
      p_doctor_application_id: doctorId,
      p_appointment_date: appointmentDate,
    });
    if (!error && Array.isArray(data)) {
      return data.map((s) => String(s));
    }
  } catch {
    // Network error checking slot availability
  }
  return [];
}

export async function createAppointment(
  input: CreateAppointmentInput
): Promise<AppointmentRecord> {
  if (
    isSupabaseConfigured &&
    input.patientId &&
    /^[0-9a-f-]{36}$/i.test(input.doctorId)
  ) {
    try {
      const { data, error } = await supabase.rpc('book_appointment_atomic', {
        p_doctor_application_id: input.doctorId,
        p_appointment_date: input.appointmentDate,
        p_time_slot: input.timeSlot,
        p_visit_type: input.visitType,
        p_reason: input.reason?.trim() || 'Consultation',
        p_history_access_granted: input.historyAccessGranted,
        p_family_member_slug: input.familyMemberSlug?.trim() || 'self',
        p_patient_name: input.patientName ?? 'Patient',
        p_patient_email: input.patientEmail ?? null,
      });

      const rpcRes = (data ?? {}) as Record<string, unknown>;
      if (!error && rpcRes.ok === true && rpcRes.id) {
        return {
          id: String(rpcRes.id),
          doctorId: input.doctorId,
          appointmentDate: input.appointmentDate,
          timeSlot: input.timeSlot,
          visitType: input.visitType,
          consultationType: input.visitType,
          videoRoomId: rpcRes.video_room_id
            ? String(rpcRes.video_room_id)
            : null,
          videoCallStatus:
            (rpcRes.video_call_status as
              | 'scheduled'
              | 'doctor_joined'
              | 'ended') ?? undefined,
          historyAccessGranted: input.historyAccessGranted,
          tokenNumber:
            typeof rpcRes.token_number === 'number'
              ? rpcRes.token_number
              : undefined,
          status: 'confirmed',
          syncedToSupabase: true,
        };
      }

      if (rpcRes.conflict === true) {
        return {
          id: '',
          doctorId: input.doctorId,
          appointmentDate: input.appointmentDate,
          timeSlot: input.timeSlot,
          visitType: input.visitType,
          consultationType: input.visitType,
          historyAccessGranted: input.historyAccessGranted,
          status: 'rejected',
          syncedToSupabase: false,
          conflict: true,
          error:
            typeof rpcRes.error === 'string'
              ? rpcRes.error
              : 'Selected slot is already booked.',
        };
      }

      return {
        id: `apt-local-${Date.now()}`,
        doctorId: input.doctorId,
        appointmentDate: input.appointmentDate,
        timeSlot: input.timeSlot,
        visitType: input.visitType,
        consultationType: input.visitType,
        videoRoomId: null,
        historyAccessGranted: input.historyAccessGranted,
        status: 'pending_sync',
        syncedToSupabase: false,
        error:
          error?.message ||
          (typeof rpcRes.error === 'string'
            ? rpcRes.error
            : 'Unable to confirm booking with server right now.'),
      };
    } catch (err) {
      return {
        id: `apt-local-${Date.now()}`,
        doctorId: input.doctorId,
        appointmentDate: input.appointmentDate,
        timeSlot: input.timeSlot,
        visitType: input.visitType,
        consultationType: input.visitType,
        videoRoomId: null,
        historyAccessGranted: input.historyAccessGranted,
        status: 'pending_sync',
        syncedToSupabase: false,
        error:
          err instanceof Error
            ? err.message
            : 'Network error while booking appointment.',
      };
    }
  }

  return {
    id: `apt-local-${Date.now()}`,
    doctorId: input.doctorId,
    appointmentDate: input.appointmentDate,
    timeSlot: input.timeSlot,
    visitType: input.visitType,
    consultationType: input.visitType,
    videoRoomId: null,
    historyAccessGranted: input.historyAccessGranted,
    status: 'pending_sync',
    syncedToSupabase: false,
    error: 'Offline or invalid clinic identifier — appointment not synced to server yet.',
  };
}
