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
  familyMemberSlug: string;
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
    (effectiveRole === 'doctor' || effectiveRole === 'clinic') &&
    doctorApplication?.verification_status === 'verified';

  const [loading, setLoading] = useState(true);
  const [accessDeniedReason, setAccessDeniedReason] = useState<string | null>(
    null
  );
  const [authorizedRole, setAuthorizedRole] = useState<'patient' | 'doctor' | null>(
    null
  );
  const [details, setDetails] = useState<ConsultationDetails>({
    id: cleanAppointmentId,
    familyMemberSlug: 'self',
    doctorName: 'MEDCHOICE Doctor',
    doctorRegNo: 'Pending Verification',
    clinicName: 'MEDCHOICE Video Clinic',
    specialty: 'General Medicine',
    doctorUserId: null,
    doctorApplicationId: null,
    patientUserId: null,
    patientName: 'Patient',
    patientAge: null,
    patientBloodGroup: 'Not provided',
    patientAllergies: [],
    videoRoomId: '',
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
        if (!user?.id) {
          if (active) {
            setAccessDeniedReason(
              'Please sign in with an authorized patient or verified doctor account to join this consultation.'
            );
          }
          return;
        }

        if (
          !isSupabaseConfigured ||
          !/^[0-9a-f-]{36}$/i.test(cleanAppointmentId)
        ) {
          if (active) {
            setAccessDeniedReason(
              'Verified server appointment authorization is required before entering a video consultation room.'
            );
          }
          return;
        }

        const { data, error } = await supabase.rpc(
          'get_authorized_consultation_session',
          { p_appointment_id: cleanAppointmentId }
        );

        if (!active) return;

        if (error || !data) {
          setAccessDeniedReason(
            error?.message ||
              'Unable to verify consultation access right now. Check your connection and try again.'
          );
          return;
        }

        const payload = data as Record<string, unknown>;
        if (!payload.authorized || !payload.appointment) {
          setAccessDeniedReason(
            String(
              payload.error ||
                'You are not authorized to access this consultation room.'
            )
          );
          return;
        }

        const apt = payload.appointment as Record<string, unknown>;
        const roleFromServer =
          payload.role === 'doctor' ? 'doctor' : 'patient';
        setAuthorizedRole(roleFromServer);
        setAccessDeniedReason(null);

        setDetails({
          id: String(apt.id),
          familyMemberSlug: String(apt.family_member_slug || 'self'),
          doctorName: String(apt.doctor_name || 'Verified Doctor'),
          doctorRegNo: String(apt.doctor_reg_no || 'NMC-Verified'),
          clinicName: String(apt.clinic_name || 'MEDCHOICE Clinic'),
          specialty: String(apt.specialty || 'General Medicine'),
          doctorUserId:
            roleFromServer === 'doctor' ? user.id : null,
          doctorApplicationId: apt.doctor_application_id
            ? String(apt.doctor_application_id)
            : null,
          patientUserId: apt.patient_user_id
            ? String(apt.patient_user_id)
            : null,
          patientName: String(apt.patient_name || 'Patient'),
          patientAge:
            typeof apt.patient_age === 'number' ? apt.patient_age : null,
          patientBloodGroup: String(apt.patient_blood_group || 'Not provided'),
          patientAllergies: Array.isArray(apt.patient_allergies)
            ? apt.patient_allergies.map(String)
            : [],
          videoRoomId: String(apt.video_room_id || ''),
          videoCallStatus:
            apt.video_call_status === 'doctor_joined' ||
            apt.video_call_status === 'ended'
              ? apt.video_call_status
              : 'scheduled',
        });
      } finally {
        if (active) setLoading(false);
      }
    }

    void bootstrapRoom();

    if (
      !isSupabaseConfigured ||
      !user?.id ||
      !/^[0-9a-f-]{36}$/i.test(cleanAppointmentId)
    ) {
      return () => {
        active = false;
      };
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
          const nextAptStatus = payload.new?.status;
          if (nextAptStatus === 'cancelled' || nextStatus === 'ended') {
            setAccessDeniedReason(
              nextAptStatus === 'cancelled'
                ? 'This appointment was cancelled and the video room is closed.'
                : 'This video consultation has ended.'
            );
          }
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
  }, [cleanAppointmentId, user?.id]);

  const isEffectiveDoctor = authorizedRole === 'doctor' && isDoctor;

  const jitsiUrl = useMemo(() => {
    if (!details.videoRoomId || accessDeniedReason) return '';
    const userName =
      profile?.full_name?.trim() ||
      displayName ||
      (isEffectiveDoctor ? details.doctorName : 'MEDCHOICE Patient');

    return `https://meet.jit.si/${encodeURIComponent(
      details.videoRoomId
    )}#config.prejoinPageEnabled=false&config.startWithAudioMuted=false&userInfo.displayName="${encodeURIComponent(
      userName
    )}"`;
  }, [
    accessDeniedReason,
    details.doctorName,
    details.videoRoomId,
    displayName,
    isEffectiveDoctor,
    profile?.full_name,
  ]);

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
            family_member_slug: details.familyMemberSlug,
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
        memberId: details.familyMemberSlug,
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
      authorizedRole
    ) {
      await supabase.rpc('end_consultation_call', {
        p_appointment_id: cleanAppointmentId,
      });
    }

    if (router.canGoBack()) {
      router.back();
    } else if (isEffectiveDoctor) {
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
          {isEffectiveDoctor && !accessDeniedReason ? (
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
                {accessDeniedReason
                  ? 'Consultation Access Restricted'
                  : details.videoCallStatus === 'doctor_joined'
                    ? 'Doctor is in the room'
                    : 'Authorized Video Consultation'}
              </Text>
            </View>
          )}

          <Pressable
            onPress={() => void handleEndCall()}
            className="min-h-[44px] bg-red-600 rounded-xl px-4 flex-row items-center justify-center gap-1.5 active:opacity-90"
          >
            <PhoneOff size={17} color="#FFFFFF" />
            <Text className="text-base font-bold text-white">
              {accessDeniedReason ? 'Close' : 'End Call'}
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Embedded WebRTC Video Consultation Viewport */}
      {loading ? (
        <View className="flex-1 items-center justify-center bg-navy gap-3">
          <ActivityIndicator size="large" color="#16C6B1" />
          <Text className="text-base font-semibold text-mint">
            Verifying consultation authorization...
          </Text>
        </View>
      ) : accessDeniedReason || !jitsiUrl ? (
        <View className="flex-1 items-center justify-center bg-canvas px-6 gap-4">
          <SurfaceCard className="w-full gap-3 border-2 border-allergy-border bg-allergy-bg">
            <Text className="text-xl font-extrabold text-allergy-text">
              Consultation Unavailable
            </Text>
            <Text className="text-base text-allergy-text leading-6">
              {accessDeniedReason ||
                'Unable to authorize this consultation session.'}
            </Text>
            <PrimaryButton
              label="Return to Appointments"
              onPress={() => void handleEndCall()}
            />
          </SurfaceCard>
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
          onShouldStartLoadWithRequest={(req) =>
            req.url.startsWith('https://meet.jit.si/')
          }
          onPermissionRequest={(event: {
            origin?: string;
            grant?: (resources: unknown) => void;
            resources?: unknown;
          }) => {
            const origin = String(event?.origin || 'https://meet.jit.si');
            if (
              origin.startsWith('https://meet.jit.si') &&
              event?.grant &&
              Array.isArray(event?.resources)
            ) {
              const allowed = event.resources.filter((r) =>
                /AUDIO_CAPTURE|VIDEO_CAPTURE|audio|video/i.test(String(r))
              );
              if (allowed.length > 0) {
                event.grant(allowed);
              }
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
