import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  AlertTriangle,
  BadgeCheck,
  CheckCircle2,
  ClipboardPlus,
  Clock,
  PhoneOff,
  Plus,
  Trash2,
  UserRound,
  Video,
  X,
} from 'lucide-react-native';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';

import {
  FormField,
  PrimaryButton,
  SurfaceCard,
  THEME_COLORS,
} from '@/components/carevault-ui';
import { useAuth } from '@/context/auth-context';
import { loadPatientAppointments } from '@/lib/ecosystem-store';
import {
  generatePrescriptionVerificationId,
  saveDoctorPrescriptionToLocker,
} from '@/lib/health-locker';
import {
  generateAndUploadPrescriptionFiles,
  PrescriptionDocumentView,
  type PrescriptionSlipData,
} from '../../services/prescription-generator';
import { isSupabaseConfigured, supabase } from '../../services/supabase';

interface ConsultationDetails {
  id: string;
  doctorName: string;
  doctorRegNo: string;
  clinicName: string;
  specialty: string;
  doctorUserId: string | null;
  doctorApplicationId: string | null;
  patientUserId: string | null;
  patientName: string;
  patientAge: number | null;
  patientBloodGroup: string;
  patientAllergies: string[];
  videoRoomId: string;
  videoCallStatus: 'scheduled' | 'doctor_joined' | 'ended';
}

interface RxMedicineEntry {
  id: string;
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
}

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60)
    .toString()
    .padStart(2, '0');
  const s = (seconds % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

export default function VideoConsultationRoomScreen() {
  const router = useRouter();
  const { appointmentId } = useLocalSearchParams<{ appointmentId?: string }>();
  const { user, profile, effectiveRole, doctorApplication, displayName } =
    useAuth();

  const cleanAppointmentId =
    typeof appointmentId === 'string' ? appointmentId : 'room';
  const isDoctor =
    effectiveRole === 'doctor' || effectiveRole === 'clinic';

  const [loading, setLoading] = useState(true);
  const [details, setDetails] = useState<ConsultationDetails>({
    id: cleanAppointmentId,
    doctorName: doctorApplication?.full_name || 'Verified MEDCHOICE Doctor',
    doctorRegNo: doctorApplication?.medical_reg_number || 'NMC-Verified',
    clinicName: doctorApplication?.clinic_name || 'MEDCHOICE Video Clinic',
    specialty: doctorApplication?.specialty || 'General Medicine',
    doctorUserId: doctorApplication?.user_id ?? null,
    doctorApplicationId: doctorApplication?.id ?? null,
    patientUserId: null,
    patientName: 'Patient',
    patientAge: null,
    patientBloodGroup: 'Not provided',
    patientAllergies: [],
    videoRoomId: `medchoice-consult-${cleanAppointmentId}`,
    videoCallStatus: 'scheduled',
  });
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  // Doctor In-Call Prescription Drawer State
  const [rxModalVisible, setRxModalVisible] = useState(false);
  const [diagnosis, setDiagnosis] = useState('');
  const [medName, setMedName] = useState('');
  const [medDosage, setMedDosage] = useState('500 mg');
  const [medFrequency, setMedFrequency] = useState('1-0-1 After Food');
  const [medDuration, setMedDuration] = useState('5 Days');
  const [followUpDays, setFollowUpDays] = useState('5');
  const [medicinesList, setMedicinesList] = useState<RxMedicineEntry[]>([]);
  const [sendingRx, setSendingRx] = useState(false);
  const [rxSentCode, setRxSentCode] = useState<string | null>(null);
  const [draftRxCode, setDraftRxCode] = useState(() =>
    generatePrescriptionVerificationId()
  );
  const slipViewRef = useRef<React.ComponentRef<typeof View> | null>(null);

  useEffect(() => {
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;

    async function bootstrapRoom() {
      try {
        if (
          isSupabaseConfigured &&
          /^[0-9a-f-]{36}$/i.test(cleanAppointmentId)
        ) {
          const { data: apt } = await supabase
            .from('appointments')
            .select('*')
            .eq('id', cleanAppointmentId)
            .maybeSingle();

          if (apt && active) {
            let pAge: number | null = null;
            let pBlood = 'Not provided';
            let pAllergies: string[] = [];
            let pName = String(apt.patient_name || 'Patient');

            if (apt.patient_user_id) {
              const { data: patProfile } = await supabase
                .from('profiles')
                .select('*')
                .eq('id', apt.patient_user_id)
                .maybeSingle();

              if (patProfile) {
                pName = patProfile.full_name || pName;
                pAge =
                  typeof patProfile.age === 'number' ? patProfile.age : null;
                pBlood = patProfile.blood_group || 'Not provided';
                pAllergies = Array.isArray(patProfile.allergies)
                  ? patProfile.allergies.map(String)
                  : [];
              }
            }

            const resolvedRoomId =
              apt.video_room_id || `medchoice-consult-${cleanAppointmentId}`;

            setDetails({
              id: String(apt.id),
              doctorName: String(
                apt.doctor_name ||
                  doctorApplication?.full_name ||
                  'Verified Doctor'
              ),
              doctorRegNo: String(
                apt.doctor_reg_no ||
                  doctorApplication?.medical_reg_number ||
                  'NMC-Verified'
              ),
              clinicName: String(
                apt.clinic_name ||
                  doctorApplication?.clinic_name ||
                  'MEDCHOICE Clinic'
              ),
              specialty: String(
                apt.specialty ||
                  doctorApplication?.specialty ||
                  'General Medicine'
              ),
              doctorUserId: doctorApplication?.user_id ?? null,
              doctorApplicationId: apt.doctor_application_id
                ? String(apt.doctor_application_id)
                : null,
              patientUserId: apt.patient_user_id
                ? String(apt.patient_user_id)
                : null,
              patientName: pName,
              patientAge: pAge,
              patientBloodGroup: pBlood,
              patientAllergies: pAllergies,
              videoRoomId: String(resolvedRoomId),
              videoCallStatus:
                apt.video_call_status === 'doctor_joined' ||
                apt.video_call_status === 'ended'
                  ? apt.video_call_status
                  : 'scheduled',
            });

            if (isDoctor && apt.video_call_status !== 'doctor_joined') {
              await supabase
                .from('appointments')
                .update({ video_call_status: 'doctor_joined' })
                .eq('id', cleanAppointmentId);
            }
            setLoading(false);
            return;
          }
        }

        // Local cache fallback
        const localApts = await loadPatientAppointments(user?.id ?? null);
        const match = localApts.find((a) => a.id === cleanAppointmentId);
        if (match && active) {
          setDetails((prev) => ({
            ...prev,
            doctorName: match.doctorName,
            doctorRegNo: match.doctorRegNo || prev.doctorRegNo,
            clinicName: match.clinicName,
            specialty: match.specialty,
            patientName: match.patientName || prev.patientName,
            videoRoomId:
              match.videoRoomId || `medchoice-consult-${cleanAppointmentId}`,
            videoCallStatus: match.videoCallStatus || 'scheduled',
          }));
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void bootstrapRoom();

    if (
      !isSupabaseConfigured ||
      !/^[0-9a-f-]{36}$/i.test(cleanAppointmentId)
    ) {
      return undefined;
    }

    const channel = supabase
      .channel(`consultation:${cleanAppointmentId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'appointments',
          filter: `id=eq.${cleanAppointmentId}`,
        },
        (payload) => {
          const nextStatus = payload.new?.video_call_status;
          if (
            nextStatus === 'scheduled' ||
            nextStatus === 'doctor_joined' ||
            nextStatus === 'ended'
          ) {
            setDetails((prev) => ({ ...prev, videoCallStatus: nextStatus }));
          }
        }
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [
    cleanAppointmentId,
    doctorApplication?.clinic_name,
    doctorApplication?.full_name,
    doctorApplication?.id,
    doctorApplication?.medical_reg_number,
    doctorApplication?.specialty,
    doctorApplication?.user_id,
    isDoctor,
    user?.id,
  ]);

  const jitsiUrl = useMemo(() => {
    const userName =
      profile?.full_name?.trim() ||
      displayName ||
      (isDoctor ? details.doctorName : 'MEDCHOICE Patient');

    return `https://meet.jit.si/${encodeURIComponent(
      details.videoRoomId
    )}#config.prejoinPageEnabled=false&config.startWithAudioMuted=false&userInfo.displayName="${encodeURIComponent(
      userName
    )}"`;
  }, [details.doctorName, details.videoRoomId, displayName, isDoctor, profile?.full_name]);

  function handleAddMedicine() {
    if (!medName.trim()) return;
    setMedicinesList((prev) => [
      ...prev,
      {
        id: `med-${Date.now()}`,
        name: medName.trim(),
        dosage: medDosage.trim() || 'As directed',
        frequency: medFrequency.trim() || '1-0-1',
        duration: medDuration.trim() || '5 Days',
      },
    ]);
    setMedName('');
  }

  async function handleSignAndSendRx() {
    if (!diagnosis.trim()) {
      Alert.alert(
        'Diagnosis Required',
        'Please enter the clinical diagnosis before signing.'
      );
      return;
    }

    const itemsToSave =
      medicinesList.length > 0
        ? medicinesList
        : medName.trim()
          ? [
              {
                id: 'single',
                name: medName.trim(),
                dosage: medDosage.trim() || 'Standard dose',
                frequency: medFrequency.trim() || '1-0-1',
                duration: medDuration.trim() || '5 Days',
              },
            ]
          : [];

    if (itemsToSave.length === 0) {
      Alert.alert('Add Medicine', 'Add at least one prescribed medicine.');
      return;
    }

    setSendingRx(true);
    try {
      const rxCode = draftRxCode;
      const parsedFollowUp = Number.parseInt(followUpDays.trim(), 10);
      const safeFollowUp = Number.isFinite(parsedFollowUp) ? parsedFollowUp : 5;
      const formattedItems = itemsToSave.map((item) => ({
        name: item.name,
        dosage: `${item.dosage} • ${item.frequency} • ${item.duration}`,
        frequency: item.frequency,
        duration: item.duration,
      }));

      const slipData: PrescriptionSlipData = {
        rxCode,
        clinicName: details.clinicName,
        clinicAddress: doctorApplication?.clinic_address || '',
        doctorName: details.doctorName,
        doctorDegrees: doctorApplication?.degrees || 'MBBS, MD',
        doctorSpecialty: details.specialty,
        doctorRegNo: details.doctorRegNo,
        patientName: details.patientName,
        patientAge: details.patientAge,
        patientBloodGroup: details.patientBloodGroup,
        issuedDate: new Date().toLocaleDateString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        }),
        diagnosis: diagnosis.trim(),
        medicines: itemsToSave.map((item) => ({
          name: item.name,
          dosage: item.dosage,
          timing: item.frequency,
          duration: item.duration,
        })),
        followUpDays: safeFollowUp,
        advice: `Follow up in ${safeFollowUp} days or earlier if symptoms persist.`,
        verificationStatus:
          doctorApplication?.verification_status === 'verified' && user?.id
            ? 'verified'
            : 'generated',
        verifiedByDoctorId:
          doctorApplication?.verification_status === 'verified' && user?.id
            ? user.id
            : null,
      };

      await new Promise((resolve) => setTimeout(resolve, 60));

      const uploadedFiles = await generateAndUploadPrescriptionFiles({
        data: slipData,
        viewRef: slipViewRef,
        patientId: details.patientUserId || cleanAppointmentId,
      });

      let backendConfirmation:
        | {
            status?: 'generated' | 'pending_verification' | 'verified' | 'rejected';
            verifiedByDoctorId?: string | null;
            verifiedAt?: string | null;
            verificationToken?: string | null;
          }
        | undefined;

      if (isSupabaseConfigured && user?.id) {
        const { data: insertedRow, error: insertError } = await supabase
          .from('prescriptions')
          .insert({
            rx_code: rxCode,
            verification_id: rxCode,
            appointment_id: /^[0-9a-f-]{36}$/i.test(cleanAppointmentId)
              ? cleanAppointmentId
              : null,
            patient_id: details.patientUserId,
            patient_user_id: details.patientUserId,
            patient_name: details.patientName,
            doctor_id: user.id,
            doctor_user_id: user.id,
            doctor_application_id: details.doctorApplicationId,
            doctor_name: details.doctorName,
            doctor_reg_no: details.doctorRegNo,
            doctor_registration_number: details.doctorRegNo,
            clinic_name: details.clinicName,
            diagnosis: diagnosis.trim(),
            medicines: formattedItems,
            items: formattedItems,
            follow_up_days: safeFollowUp,
            pdf_url: uploadedFiles.pdfUrl,
            jpg_url: uploadedFiles.jpgUrl,
            status: 'verified',
            special_instructions: `Follow up in ${safeFollowUp} days.`,
          })
          .select(
            'status, verified_by_doctor_id, verified_at, verification_token'
          )
          .maybeSingle();

        if (!insertError && insertedRow) {
          backendConfirmation = {
            status:
              insertedRow.status === 'verified' ||
              insertedRow.status === 'pending_verification' ||
              insertedRow.status === 'rejected'
                ? insertedRow.status
                : 'generated',
            verifiedByDoctorId: insertedRow.verified_by_doctor_id
              ? String(insertedRow.verified_by_doctor_id)
              : null,
            verifiedAt: insertedRow.verified_at
              ? String(insertedRow.verified_at)
              : null,
            verificationToken: insertedRow.verification_token
              ? String(insertedRow.verification_token)
              : null,
          };
        }

        if (/^[0-9a-f-]{36}$/i.test(cleanAppointmentId)) {
          await supabase
            .from('appointments')
            .update({
              status: 'completed',
              video_call_status: 'ended',
            })
            .eq('id', cleanAppointmentId);
        }
      }

      await saveDoctorPrescriptionToLocker({
        rxCode,
        doctorName: details.doctorName,
        doctorRegNumber: details.doctorRegNo,
        doctorUserId: user?.id ?? null,
        doctorApplicationId: details.doctorApplicationId,
        patientUserId: details.patientUserId,
        patientName: details.patientName,
        appointmentId: cleanAppointmentId,
        clinicName: details.clinicName,
        diagnosis: diagnosis.trim(),
        prescribedMedicines: formattedItems.map((i) => ({
          name: i.name,
          dosage: i.dosage,
        })),
        adviceNotes: `Follow up in ${safeFollowUp} days.`,
        pdfUrl: uploadedFiles.pdfUrl,
        jpgUrl: uploadedFiles.jpgUrl,
        skipRemoteInsert: true,
        backendConfirmation,
      });

      setRxSentCode(rxCode);
      setDraftRxCode(generatePrescriptionVerificationId());
      setMedicinesList([]);
      setDiagnosis('');
      setMedName('');
    } finally {
      setSendingRx(false);
    }
  }

  async function handleEndCall() {
    if (
      isSupabaseConfigured &&
      /^[0-9a-f-]{36}$/i.test(cleanAppointmentId) &&
      isDoctor
    ) {
      await supabase
        .from('appointments')
        .update({ video_call_status: 'ended' })
        .eq('id', cleanAppointmentId);
    }

    if (router.canGoBack()) {
      router.back();
    } else if (isDoctor) {
      router.replace('/(doctor)/appointments');
    } else {
      router.replace('/(patient)/appointments');
    }
  }

  return (
    <SafeAreaView edges={['top', 'bottom']} className="flex-1 bg-navy">
      {/* Top MEDCHOICE Video Consultation Header Bar */}
      <View className="bg-navy px-4 py-3 border-b border-white/15 gap-2.5">
        <View className="flex-row items-center justify-between gap-2">
          <View className="flex-1">
            <View className="flex-row items-center gap-1.5 flex-wrap">
              <BadgeCheck size={17} color="#16C6B1" />
              <Text className="text-base font-bold text-white" numberOfLines={1}>
                {details.doctorName}
              </Text>
              <View className="bg-white/15 px-2 py-0.5 rounded-full">
                <Text className="text-sm font-semibold text-mint">
                  {details.doctorRegNo}
                </Text>
              </View>
            </View>
            <Text className="text-base text-slate-300" numberOfLines={1}>
              {details.specialty} • {details.clinicName}
            </Text>
          </View>

          <View className="bg-white/15 px-3 py-1.5 rounded-full flex-row items-center gap-1.5">
            <Clock size={14} color="#16C6B1" />
            <Text className="text-base font-bold text-white">
              {formatTimer(elapsedSeconds)}
            </Text>
          </View>
        </View>

        <View className="flex-row items-center gap-2">
          {isDoctor ? (
            <Pressable
              onPress={() => {
                setRxSentCode(null);
                setRxModalVisible(true);
              }}
              className="flex-1 min-h-[44px] bg-primary rounded-xl px-3 flex-row items-center justify-center gap-2 active:opacity-90"
            >
              <ClipboardPlus size={18} color="#102A56" />
              <Text className="text-base font-bold text-navy">
                Write Digital Rx
              </Text>
            </Pressable>
          ) : (
            <View className="flex-1 bg-white/10 border border-white/15 rounded-xl px-3 py-2 flex-row items-center gap-2">
              <Video size={17} color="#16C6B1" />
              <Text className="text-base font-semibold text-mint flex-1">
                {details.videoCallStatus === 'doctor_joined'
                  ? 'Doctor is in the room'
                  : 'Encrypted 1-on-1 Call'}
              </Text>
            </View>
          )}

          <Pressable
            onPress={() => void handleEndCall()}
            className="min-h-[44px] bg-red-600 rounded-xl px-4 flex-row items-center justify-center gap-1.5 active:opacity-90"
          >
            <PhoneOff size={17} color="#FFFFFF" />
            <Text className="text-base font-bold text-white">End Call</Text>
          </Pressable>
        </View>
      </View>

      {/* Embedded WebRTC Video Consultation Viewport */}
      {loading ? (
        <View className="flex-1 items-center justify-center bg-navy gap-3">
          <ActivityIndicator size="large" color="#16C6B1" />
          <Text className="text-base font-semibold text-mint">
            Connecting encrypted 1-on-1 room...
          </Text>
        </View>
      ) : Platform.OS === 'web' ? (
        <View className="flex-1 bg-slate-900">
          <iframe
            src={jitsiUrl}
            allow="camera; microphone; fullscreen; display-capture; autoplay"
            style={{ width: '100%', height: '100%', border: 'none' }}
            title="MEDCHOICE Video Consultation"
          />
        </View>
      ) : (
        <WebView
          source={{ uri: jitsiUrl }}
          style={{ flex: 1, backgroundColor: '#102A56' }}
          javaScriptEnabled
          domStorageEnabled
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          onPermissionRequest={(event: {
            grant?: (resources: unknown) => void;
            resources?: unknown;
          }) => {
            if (event?.grant && event?.resources) {
              event.grant(event.resources);
            }
          }}
        />
      )}

      {/* Doctor Slide-Up In-Call Digital Prescription Drawer */}
      <Modal
        visible={rxModalVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setRxModalVisible(false)}
      >
        <SafeAreaView edges={['top', 'bottom']} className="flex-1 bg-canvas">
          <View className="px-4 pt-4 pb-3 flex-row items-center justify-between border-b border-surface-border bg-surface">
            <View className="flex-row items-center gap-2">
              <ClipboardPlus size={20} color={THEME_COLORS.primaryDark} />
              <Text className="text-xl font-bold text-navy">
                In-Call Digital Prescription
              </Text>
            </View>
            <Pressable
              onPress={() => setRxModalVisible(false)}
              className="w-10 h-10 rounded-full bg-slate-100 items-center justify-center"
            >
              <X size={20} color={THEME_COLORS.navy} />
            </Pressable>
          </View>

          <ScrollView contentContainerClassName="p-4 gap-4">
            {/* Patient Snapshot & Warning Amber Allergies (#FFB86B) */}
            <SurfaceCard className="gap-3">
              <View className="flex-row items-center gap-3">
                <View className="w-12 h-12 rounded-2xl bg-mint border border-primary-border items-center justify-center">
                  <UserRound size={24} color={THEME_COLORS.navy} />
                </View>
                <View className="flex-1">
                  <Text className="text-lg font-bold text-navy">
                    {details.patientName}
                  </Text>
                  <Text className="text-base text-slate-600">
                    {details.patientAge ? `Age ${details.patientAge} • ` : ''}
                    Blood Group: {details.patientBloodGroup}
                  </Text>
                </View>
              </View>

              <View
                style={{ backgroundColor: '#FFF5EB', borderColor: '#FFB86B' }}
                className="border-2 rounded-xl p-3 gap-1"
              >
                <View className="flex-row items-center gap-2">
                  <AlertTriangle size={18} color="#8F4700" />
                  <Text className="text-base font-bold text-soft-orange-text">
                    Known Patient Allergies
                  </Text>
                </View>
                <Text className="text-base font-bold text-soft-orange-text">
                  {details.patientAllergies.length > 0
                    ? details.patientAllergies.join('  •  ')
                    : 'No allergies recorded on profile'}
                </Text>
              </View>
            </SurfaceCard>

            {rxSentCode ? (
              <SurfaceCard className="bg-benefit-bg border-benefit-border gap-3">
                <View className="flex-row items-center gap-2">
                  <CheckCircle2 size={22} color={THEME_COLORS.benefitText} />
                  <Text className="text-lg font-bold text-benefit-text">
                    Signed Rx Sent to Patient Live!
                  </Text>
                </View>
                <Text className="text-base text-benefit-text leading-6">
                  Verification ID {rxSentCode} was delivered to the patient&apos;s Health Locker &amp; Records tab and marked the consultation completed.
                </Text>
                <PrimaryButton
                  label="Done"
                  onPress={() => setRxModalVisible(false)}
                />
              </SurfaceCard>
            ) : (
              <SurfaceCard className="gap-3.5">
                <FormField
                  label="Diagnosis *"
                  placeholder="e.g., Acute Viral Fever & Pharyngitis"
                  value={diagnosis}
                  onChangeText={setDiagnosis}
                />

                <FormField
                  label="Medicine Name *"
                  placeholder="e.g., Dolo 650 / Paracetamol"
                  value={medName}
                  onChangeText={setMedName}
                />

                <View className="flex-row gap-2.5">
                  <View className="flex-1">
                    <FormField
                      label="Dosage"
                      placeholder="500 mg"
                      value={medDosage}
                      onChangeText={setMedDosage}
                    />
                  </View>
                  <View className="flex-1">
                    <FormField
                      label="Duration"
                      placeholder="5 Days"
                      value={medDuration}
                      onChangeText={setMedDuration}
                    />
                  </View>
                </View>

                <FormField
                  label="Frequency & Timing"
                  placeholder="1-0-1 After Food"
                  value={medFrequency}
                  onChangeText={setMedFrequency}
                />

                <PrimaryButton
                  label="Add Medicine to Rx"
                  variant="outline"
                  icon={<Plus size={18} color={THEME_COLORS.navy} />}
                  onPress={handleAddMedicine}
                />

                {medicinesList.length > 0 ? (
                  <View className="gap-2">
                    <Text className="text-base font-bold text-navy">
                      Medicines ({medicinesList.length})
                    </Text>
                    {medicinesList.map((item) => (
                      <View
                        key={item.id}
                        className="bg-mint border border-primary-border rounded-xl p-3 flex-row items-center justify-between gap-2"
                      >
                        <View className="flex-1">
                          <Text className="text-base font-bold text-navy">
                            {item.name} ({item.dosage})
                          </Text>
                          <Text className="text-base text-primary-dark">
                            {item.frequency} • {item.duration}
                          </Text>
                        </View>
                        <Pressable
                          onPress={() =>
                            setMedicinesList((prev) =>
                              prev.filter((m) => m.id !== item.id)
                            )
                          }
                          className="w-9 h-9 rounded-full bg-surface items-center justify-center"
                        >
                          <Trash2 size={16} color={THEME_COLORS.warningText} />
                        </Pressable>
                      </View>
                    ))}
                  </View>
                ) : null}

                <FormField
                  label="Follow-up Days"
                  keyboardType="numeric"
                  placeholder="5"
                  value={followUpDays}
                  onChangeText={setFollowUpDays}
                />

                <PrimaryButton
                  label="Sign & Send to Patient (PDF + JPG)"
                  loading={sendingRx}
                  onPress={() => void handleSignAndSendRx()}
                />
              </SurfaceCard>
            )}

            {/* Live Branded Prescription Slip rendered for clean JPG capture */}
            <View
              style={{ position: 'absolute', left: -9999, top: 0 }}
              pointerEvents="none"
            >
              <PrescriptionDocumentView
                ref={slipViewRef}
                data={{
                  rxCode: draftRxCode,
                  clinicName: details.clinicName,
                  clinicAddress: doctorApplication?.clinic_address || '',
                  doctorName: details.doctorName,
                  doctorDegrees: doctorApplication?.degrees || 'MBBS, MD',
                  doctorSpecialty: details.specialty,
                  doctorRegNo: details.doctorRegNo,
                  patientName: details.patientName,
                  patientAge: details.patientAge,
                  patientBloodGroup: details.patientBloodGroup,
                  issuedDate: new Date().toLocaleDateString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  }),
                  diagnosis: diagnosis.trim() || 'Clinical Consultation',
                  medicines:
                    medicinesList.length > 0
                      ? medicinesList.map((m) => ({
                          name: m.name,
                          dosage: m.dosage,
                          timing: m.frequency,
                          duration: m.duration,
                        }))
                      : medName.trim()
                        ? [
                            {
                              name: medName.trim(),
                              dosage: medDosage,
                              timing: medFrequency,
                              duration: medDuration,
                            },
                          ]
                        : [],
                  verificationStatus:
                    doctorApplication?.verification_status === 'verified' &&
                    user?.id
                      ? 'verified'
                      : 'generated',
                  verifiedByDoctorId:
                    doctorApplication?.verification_status === 'verified' &&
                    user?.id
                      ? user.id
                      : null,
                  followUpDays: Number.parseInt(followUpDays, 10) || 5,
                }}
              />
            </View>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}
