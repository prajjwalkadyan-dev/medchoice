import { useFocusEffect, useRouter } from 'expo-router';
import {
  AlertOctagon,
  BadgeCheck,
  Building2,
  CalendarClock,
  ClipboardPlus,
  Clock,
  FileText,
  FolderHeart,
  KeyRound,
  Lock,
  ShieldCheck,
  UserRound,
  Users,
  Video,
  X,
} from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  PrimaryButton,
  ScreenContainer,
  SurfaceCard,
  THEME_COLORS,
} from '@/components/carevault-ui';
import { DoctorApprovalGate } from '@/components/doctor-approval-gate';
import { useAuth } from '@/context/auth-context';
import {
  type ClinicSetupProfile,
  DEFAULT_CLINIC_SETUP,
  DEFAULT_DOCTOR_QUEUE,
  type DoctorQueueAppointment,
  loadClinicSetup,
  loadDoctorQueue,
  saveClinicSetup,
  saveDoctorQueue,
  setActiveQueuePatientId,
} from '@/lib/doctor-portal';
import {
  advanceClinicTokenState,
  type ClinicTokenState,
  loadClinicTokenState,
  loadDoctorAppointmentsFromSupabase,
  type PatientAppointmentEntry,
  pushNotification,
} from '@/lib/ecosystem-store';
import {
  redeemDoctorPinSession,
} from '@/lib/health-locker';
import { isSupabaseConfigured, supabase } from '../../services/supabase';

export default function DoctorAppointmentsScreen() {
  const router = useRouter();
  const {
    user,
    profile,
    displayName,
    doctorApplication,
    refreshAuthProfile,
    isSuperAdmin,
    setAdminPreviewRole,
  } = useAuth();

  const [clinicSetup, setClinicSetup] =
    useState<ClinicSetupProfile>(DEFAULT_CLINIC_SETUP);
  const [setupLoaded, setSetupLoaded] = useState(false);
  const [queue, setQueue] =
    useState<DoctorQueueAppointment[]>(DEFAULT_DOCTOR_QUEUE);
  const [liveAppointments, setLiveAppointments] = useState<
    PatientAppointmentEntry[]
  >([]);
  const [reportsCount, setReportsCount] = useState(0);
  const [allergyAlertsCount, setAllergyAlertsCount] = useState(0);
  const [tokenState, setTokenState] = useState<ClinicTokenState>({
    currentlyServingToken: 11,
    avgMinutesPerPatient: 8,
    updatedAt: '',
  });

  const [pinModalVisible, setPinModalVisible] = useState(false);
  const [pinInput, setPinInput] = useState('');

  const refreshDoctorDashboard = useCallback(async () => {
    await refreshAuthProfile();
    const [loadedClinic, loadedQueue, loadedToken, remoteApts] =
      await Promise.all([
        loadClinicSetup(displayName, user?.id ?? null),
        loadDoctorQueue(),
        loadClinicTokenState(doctorApplication?.id),
        loadDoctorAppointmentsFromSupabase(doctorApplication?.id),
      ]);
    setClinicSetup({
      ...loadedClinic,
      acceptingBookings:
        typeof doctorApplication?.accepting_bookings === 'boolean'
          ? doctorApplication.accepting_bookings
          : loadedClinic.acceptingBookings,
    });
    setQueue(loadedQueue);
    setLiveAppointments(remoteApts);
    setReportsCount(0);
    setAllergyAlertsCount(0);
    setTokenState(loadedToken);
    setSetupLoaded(true);
  }, [
    displayName,
    doctorApplication,
    refreshAuthProfile,
    user,
  ]);

  useFocusEffect(
    useCallback(() => {
      void refreshDoctorDashboard();
      if (!isSupabaseConfigured || !doctorApplication?.id) {
        return undefined;
      }

      const channel = supabase
        .channel(`doctor_appointments:${doctorApplication.id}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'appointments',
            filter: `doctor_application_id=eq.${doctorApplication.id}`,
          },
          () => {
            void refreshDoctorDashboard();
          }
        )
        .subscribe();

      return () => {
        void supabase.removeChannel(channel);
      };
    }, [doctorApplication, refreshDoctorDashboard])
  );

  async function handleCallNextToken() {
    const nextTokenState = await advanceClinicTokenState(doctorApplication?.id);
    setTokenState(nextTokenState);

    let activePatientName = '';
    const nextQueue = queue.map((item) => {
      if (item.tokenNumber === nextTokenState.currentlyServingToken) {
        activePatientName = item.patientName;
        return { ...item, queueStatus: 'In Consultation' as const };
      }
      if (item.queueStatus === 'In Consultation') {
        return { ...item, queueStatus: 'Completed' as const };
      }
      return item;
    });

    // If token jumped ahead or matched none, mark the first Waiting patient In Consultation
    const anyInConsultation = nextQueue.some(
      (p) => p.queueStatus === 'In Consultation'
    );
    const finalizedQueue = anyInConsultation
      ? nextQueue
      : nextQueue.map((item, idx) => {
          const firstWaitingIdx = nextQueue.findIndex(
            (q) => q.queueStatus === 'Waiting'
          );
          if (idx === firstWaitingIdx) {
            activePatientName = item.patientName;
            return { ...item, queueStatus: 'In Consultation' as const };
          }
          return item;
        });

    setQueue(finalizedQueue);
    await saveDoctorQueue(finalizedQueue);

    await pushNotification({
      title: `Token #${nextTokenState.currentlyServingToken} Called`,
      body: activePatientName
        ? `${activePatientName} is now In Consultation.`
        : `Clinic is now serving Token #${nextTokenState.currentlyServingToken}.`,
      category: 'appointment',
    });
  }

  async function handleToggleAcceptingBookings(nextValue: boolean) {
    const previous = clinicSetup.acceptingBookings;
    const updated = { ...clinicSetup, acceptingBookings: nextValue };
    setClinicSetup(updated);
    await saveClinicSetup(updated, user?.id ?? null);

    if (isSupabaseConfigured && user?.id) {
      const { error } = await supabase
        .from('doctor_applications')
        .update({ accepting_bookings: nextValue })
        .eq('user_id', user.id);

      if (error) {
        const reverted = { ...clinicSetup, acceptingBookings: previous };
        setClinicSetup(reverted);
        await saveClinicSetup(reverted, user?.id ?? null);
        Alert.alert(
          'Booking Status Sync Failed',
          error.message || 'Unable to update live booking availability right now.'
        );
        return;
      }
      await refreshAuthProfile();
    }
  }

  async function handleAssistPatient(
    patient: DoctorQueueAppointment,
    section?: 'records' | 'reports' | 'rx'
  ) {
    await setActiveQueuePatientId(patient.id);
    if (section) {
      router.push({
        pathname: '/(doctor)/patient-view',
        params: { section },
      });
    } else {
      router.push('/(doctor)/patient-view');
    }
  }

  async function handleUnlockByPin() {
    const cleaned = pinInput.trim();
    if (!/^\d{6}$/.test(cleaned)) {
      Alert.alert(
        'Invalid PIN',
        'Please enter the 6-digit Health Locker PIN shared by the patient.'
      );
      return;
    }

    const redeemRes = await redeemDoctorPinSession(cleaned, user?.id ?? null);
    if (!redeemRes.ok || !redeemRes.patientId) {
      Alert.alert(
        'PIN Unlock Denied',
        redeemRes.error ||
          'Invalid, expired, revoked, or unauthorized Health Locker PIN.'
      );
      return;
    }

    const updatedQueue = queue.map((item, idx) =>
      idx === 0
        ? {
            ...item,
            id: redeemRes.patientId || item.id,
            patientUserId: redeemRes.patientId,
            familyMemberSlug: redeemRes.familyMemberSlug || 'self',
            patientName: redeemRes.patientName || item.patientName,
            bloodGroup: redeemRes.bloodGroup || item.bloodGroup,
            age: redeemRes.age ?? item.age,
            allergiesOverride: redeemRes.allergies ?? item.allergiesOverride,
            historyShared: true,
          }
        : item
    );
    setQueue(updatedQueue);
    await saveDoctorQueue(updatedQueue);
    await setActiveQueuePatientId(updatedQueue[0].id);
    setPinInput('');
    setPinModalVisible(false);
    router.push('/(doctor)/patient-view');
  }

  const pendingRxCount = queue.filter((p) => p.historyShared).length;

  const isApprovedDoctor =
    isSuperAdmin ||
    ((profile?.role === 'doctor' || profile?.role === 'clinic') &&
      doctorApplication?.verification_status === 'verified' &&
      Boolean(doctorApplication?.medical_reg_number?.trim()));

  if (!setupLoaded) {
    return (
      <ScreenContainer>
        <View className="py-12 items-center justify-center">
          <ActivityIndicator size="large" color={THEME_COLORS.primaryDark} />
        </View>
      </ScreenContainer>
    );
  }

  if (!isApprovedDoctor) {
    return (
      <DoctorApprovalGate
        application={doctorApplication}
        onRefresh={refreshDoctorDashboard}
      />
    );
  }

  const effectiveDoctorName =
    doctorApplication?.full_name || clinicSetup.doctorName;
  const effectiveClinicName =
    doctorApplication?.clinic_name || clinicSetup.clinicName;

  return (
    <ScreenContainer>
      {isSuperAdmin ? (
        <Pressable
          onPress={async () => {
            await setAdminPreviewRole(null);
            router.replace('/(admin)/dashboard');
          }}
          className="bg-navy rounded-xl px-3.5 py-2.5 flex-row items-center justify-between"
        >
          <Text className="text-base font-semibold text-white">
            Super-Admin Previewing Doctor Portal
          </Text>
          <Text className="text-base font-bold text-primary">
            Back to Admin
          </Text>
        </Pressable>
      ) : null}

      {/* Top MEDCHOICE Label */}
      <Text className="text-base font-bold text-accent tracking-wide">
        MEDCHOICE • DOCTOR PORTAL
      </Text>

      {/* 1. Soft Sky-Blue Welcome Hero Card + 4 Quick Action Icon Tiles */}
      <View className="bg-accent-soft border border-accent-border rounded-2xl p-4 gap-3.5">
        <View className="flex-row items-start justify-between gap-3">
          <View className="flex-1 gap-1">
            <View className="flex-row items-center self-start gap-1.5 bg-surface border border-primary-border px-3 py-1 rounded-full">
              <BadgeCheck size={16} color={THEME_COLORS.primary} />
              <Text className="text-base font-semibold text-primary-dark">
                Verified Medical Partner
              </Text>
            </View>
            <Text className="text-2xl font-bold text-royal mt-1">
              Good morning, {effectiveDoctorName}!
            </Text>
            <View className="flex-row items-center gap-2">
              <Building2 size={17} color={THEME_COLORS.royal} />
              <Text className="text-base font-medium text-slate-700">
                {effectiveClinicName}
              </Text>
            </View>
          </View>
        </View>

        {/* Accepting Walk-ins Toggle */}
        <View className="bg-surface border border-surface-border rounded-xl p-3 flex-row items-center justify-between gap-3">
          <Text className="flex-1 text-base font-semibold text-royal leading-6">
            Accepting Walk-ins / Online Bookings
          </Text>
          <Switch
            value={clinicSetup.acceptingBookings}
            onValueChange={handleToggleAcceptingBookings}
            trackColor={{ false: '#CBD5E1', true: '#0D9488' }}
            thumbColor="#FFFFFF"
            accessibilityLabel="Accepting walk-ins or online bookings"
          />
        </View>

        {/* 4 Quick Action Icon Tiles */}
        <View className="flex-row flex-wrap gap-2">
          <Pressable
            onPress={() => void handleAssistPatient(queue[0], 'records')}
            style={{ width: '48.5%' }}
            className="bg-surface border border-surface-border rounded-xl p-3 flex-row items-center gap-2.5 active:bg-slate-50"
          >
            <View className="w-9 h-9 rounded-lg bg-primary-soft items-center justify-center">
              <FolderHeart size={18} color={THEME_COLORS.primary} />
            </View>
            <Text className="text-base font-semibold text-royal flex-1">
              Patient Records
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setPinModalVisible(true)}
            style={{ width: '48.5%' }}
            className="bg-surface border border-surface-border rounded-xl p-3 flex-row items-center gap-2.5 active:bg-slate-50"
          >
            <View className="w-9 h-9 rounded-lg bg-accent-soft items-center justify-center">
              <CalendarClock size={18} color={THEME_COLORS.accent} />
            </View>
            <Text className="text-base font-semibold text-royal flex-1">
              Appointments
            </Text>
          </Pressable>

          <Pressable
            onPress={() => void handleAssistPatient(queue[0], 'rx')}
            style={{ width: '48.5%' }}
            className="bg-surface border border-surface-border rounded-xl p-3 flex-row items-center gap-2.5 active:bg-slate-50"
          >
            <View className="w-9 h-9 rounded-lg bg-benefit-bg items-center justify-center">
              <ClipboardPlus size={18} color={THEME_COLORS.benefitText} />
            </View>
            <Text className="text-base font-semibold text-royal flex-1">
              Write Rx
            </Text>
          </Pressable>

          <Pressable
            onPress={() => void handleAssistPatient(queue[0], 'reports')}
            style={{ width: '48.5%' }}
            className="bg-surface border border-surface-border rounded-xl p-3 flex-row items-center gap-2.5 active:bg-slate-50"
          >
            <View className="w-9 h-9 rounded-lg bg-soft-orange-bg items-center justify-center">
              <FileText size={18} color={THEME_COLORS.softOrangeText} />
            </View>
            <Text className="text-base font-semibold text-royal flex-1">
              Lab Reports
            </Text>
          </Pressable>
        </View>

        <PrimaryButton
          label="Edit Clinic & Consultation Fee"
          variant="outline"
          onPress={() => router.push('/(doctor)/profile')}
        />
      </View>

      {/* 2. 4-Card KPI Summary Strip (Horizontal Scrollable) */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="flex-row gap-2.5 py-0.5"
      >
        <SurfaceCard className="w-40 gap-1.5">
          <View className="w-9 h-9 rounded-xl bg-accent-soft items-center justify-center">
            <Users size={18} color={THEME_COLORS.royal} />
          </View>
          <Text className="text-2xl font-bold text-royal">{queue.length}</Text>
          <Text className="text-base font-medium text-slate-600">
            Today&apos;s Patients
          </Text>
        </SurfaceCard>

        <SurfaceCard className="w-40 gap-1.5">
          <View className="w-9 h-9 rounded-xl bg-primary-soft items-center justify-center">
            <ClipboardPlus size={18} color={THEME_COLORS.primary} />
          </View>
          <Text className="text-2xl font-bold text-primary">
            {pendingRxCount}
          </Text>
          <Text className="text-base font-medium text-slate-600">
            Pending Rx
          </Text>
        </SurfaceCard>

        <SurfaceCard className="w-44 gap-1.5">
          <View className="w-9 h-9 rounded-xl bg-soft-orange-bg items-center justify-center">
            <FileText size={18} color={THEME_COLORS.softOrangeText} />
          </View>
          <Text className="text-2xl font-bold text-soft-orange-text">
            {reportsCount}
          </Text>
          <Text className="text-base font-medium text-slate-600">
            Reports to Review
          </Text>
        </SurfaceCard>

        <SurfaceCard className="w-40 gap-1.5 bg-allergy-bg border-allergy-border">
          <View className="w-9 h-9 rounded-xl bg-surface items-center justify-center">
            <AlertOctagon size={18} color={THEME_COLORS.warningText} />
          </View>
          <Text className="text-2xl font-bold text-allergy-text">
            {allergyAlertsCount}
          </Text>
          <Text className="text-base font-medium text-allergy-text">
            Allergy Alerts
          </Text>
        </SurfaceCard>
      </ScrollView>

      {/* Live Clinic Token Tracker + Call Next Token Control */}
      <SurfaceCard className="bg-mint border-primary-border gap-3">
        <View className="flex-row items-center justify-between gap-2">
          <View className="flex-1">
            <Text className="text-base font-semibold text-primary-dark">
              Live Clinic Queue
            </Text>
            <Text className="text-2xl font-extrabold text-navy">
              Serving Token #{tokenState.currentlyServingToken}
            </Text>
          </View>
          <Pressable
            onPress={() => void handleCallNextToken()}
            className="min-h-[48px] bg-navy rounded-xl px-4 items-center justify-center active:opacity-90"
          >
            <Text className="text-base font-bold text-white">
              Call Next Token
            </Text>
          </Pressable>
        </View>
      </SurfaceCard>

      {/* Quick Unlock via 6-Digit Patient PIN */}
      <PrimaryButton
        label="Quick Unlock via 6-Digit Patient PIN"
        variant="accent"
        icon={<KeyRound size={20} color="#FFFFFF" />}
        onPress={() => setPinModalVisible(true)}
      />

      {/* Live 1-on-1 Video Consultations from Supabase */}
      {liveAppointments.filter(
        (a) => a.visitType === 'video' && a.status !== 'cancelled'
      ).length > 0 ? (
        <View className="gap-2.5 pt-1">
          <Text className="text-xl font-bold text-royal">
            1-on-1 Video Consultations
          </Text>
          {liveAppointments
            .filter((a) => a.visitType === 'video' && a.status !== 'cancelled')
            .map((apt) => (
              <SurfaceCard
                key={`vid-${apt.id}`}
                className="bg-mint border-primary-border gap-3"
              >
                <View className="flex-row items-center justify-between gap-2">
                  <View className="flex-1">
                    <Text className="text-lg font-bold text-navy">
                      {apt.patientName || 'Patient'}
                    </Text>
                    <Text className="text-base text-primary-dark font-medium">
                      {apt.appointmentDate} • {apt.timeSlot}
                    </Text>
                  </View>
                  <View className="bg-surface border border-primary-border px-3 py-1 rounded-full">
                    <Text className="text-base font-bold text-navy">
                      {apt.status === 'completed'
                        ? 'Completed'
                        : apt.videoCallStatus === 'doctor_joined'
                          ? 'In Room'
                          : 'Video Call'}
                    </Text>
                  </View>
                </View>
                {apt.reason ? (
                  <Text className="text-base text-ink">
                    Reason: {apt.reason}
                  </Text>
                ) : null}
                <PrimaryButton
                  label={
                    apt.status === 'completed'
                      ? 'Re-open Room & Rx'
                      : 'Start 1-on-1 Video Consultation'
                  }
                  icon={<Video size={19} color={THEME_COLORS.navy} />}
                  onPress={() =>
                    router.push(`/consultation/${apt.id}` as never)
                  }
                />
              </SurfaceCard>
            ))}
        </View>
      ) : null}

      {/* Live In-Clinic Queue Bookings from Supabase */}
      {liveAppointments.filter(
        (a) => a.visitType === 'clinic' && a.status !== 'cancelled'
      ).length > 0 ? (
        <View className="gap-2.5 pt-1">
          <Text className="text-xl font-bold text-royal">
            Live In-Clinic Token Bookings
          </Text>
          {liveAppointments
            .filter((a) => a.visitType === 'clinic' && a.status !== 'cancelled')
            .map((apt) => (
              <SurfaceCard key={`clinic-${apt.id}`} className="gap-3">
                <View className="flex-row items-center justify-between gap-2">
                  <View className="flex-1">
                    <Text className="text-lg font-bold text-navy">
                      {apt.patientName || 'Patient'}
                    </Text>
                    <Text className="text-base text-slate-600">
                      {apt.appointmentDate} • {apt.timeSlot}
                    </Text>
                  </View>
                  <View className="bg-navy px-3 py-1 rounded-full">
                    <Text className="text-base font-bold text-white">
                      Token #{apt.tokenNumber ?? 1}
                    </Text>
                  </View>
                </View>
                {apt.reason ? (
                  <Text className="text-base text-ink">
                    Reason: {apt.reason}
                  </Text>
                ) : null}
                <PrimaryButton
                  label={
                    apt.status === 'completed'
                      ? 'View Consultation & Rx'
                      : 'Open Visit & Issue Digital Rx'
                  }
                  variant="outline"
                  onPress={() =>
                    router.push(`/consultation/${apt.id}` as never)
                  }
                />
              </SurfaceCard>
            ))}
        </View>
      ) : null}

      {/* Today's Patient Queue */}
      <View className="flex-row items-center justify-between pt-1">
        <Text className="text-xl font-bold text-royal">
          Today&apos;s Patient Queue ({queue.length})
        </Text>
      </View>

      {queue.map((patient) => (
        <SurfaceCard key={patient.id} className="gap-3">
          <View className="flex-row items-start justify-between gap-3">
            <View className="flex-row items-center gap-3 flex-1">
              <View className="w-12 h-12 rounded-2xl bg-accent-soft border border-accent-border items-center justify-center">
                <UserRound size={24} color={THEME_COLORS.royal} />
              </View>
              <View className="flex-1">
                <Text className="text-xl font-bold text-royal">
                  {patient.patientName}
                </Text>
                <Text className="text-base text-slate-600">
                  {patient.age > 0 ? `${patient.age} yrs • ` : ''}
                  {patient.gender}
                </Text>
              </View>
            </View>

            <View className="flex-row items-center gap-1.5 bg-canvas border border-surface-border px-3 py-1 rounded-full">
              <Clock size={15} color={THEME_COLORS.textSecondary} />
              <Text className="text-base font-semibold text-slate-800">
                {patient.timeSlot}
              </Text>
            </View>
          </View>

          <Text className="text-base text-slate-700 leading-6">
            Reason: {patient.reason}
          </Text>

          {/* History Access Status Pill + Live Token Status */}
          <View className="flex-row flex-wrap items-center justify-between gap-2">
            <View className="flex-row items-center gap-2 flex-wrap">
              <View className="bg-navy px-3 py-1.5 rounded-full">
                <Text className="text-base font-bold text-white">
                  Token #{patient.tokenNumber ?? 14}
                </Text>
              </View>
              <View
                className={`px-3 py-1.5 rounded-full border ${
                  patient.queueStatus === 'In Consultation'
                    ? 'bg-mint border-primary'
                    : patient.queueStatus === 'Completed'
                      ? 'bg-slate-100 border-slate-200'
                      : 'bg-soft-orange-bg border-soft-orange-border'
                }`}
              >
                <Text
                  className={`text-base font-bold ${
                    patient.queueStatus === 'In Consultation'
                      ? 'text-primary-dark'
                      : patient.queueStatus === 'Completed'
                        ? 'text-slate-600'
                        : 'text-soft-orange-text'
                  }`}
                >
                  {patient.queueStatus || 'Waiting'}
                </Text>
              </View>
            </View>

            {patient.historyShared ? (
              <View className="flex-row items-center gap-1.5 bg-primary-soft border border-primary-border px-3 py-1.5 rounded-full">
                <ShieldCheck size={16} color={THEME_COLORS.primary} />
                <Text className="text-base font-semibold text-primary-dark">
                  Health Locker Shared
                </Text>
              </View>
            ) : (
              <View className="flex-row items-center gap-1.5 bg-soft-orange-bg border border-soft-orange-border px-3 py-1.5 rounded-full">
                <Lock size={16} color={THEME_COLORS.softOrangeText} />
                <Text className="text-base font-semibold text-soft-orange-text">
                  PIN Required
                </Text>
              </View>
            )}
          </View>

          <View className="flex-row gap-2.5">
            <PrimaryButton
              label="Assist Patient"
              variant={patient.historyShared ? 'primary' : 'outline'}
              onPress={() => void handleAssistPatient(patient)}
              className="flex-1"
            />
            <Pressable
              onPress={() => {
                Alert.alert(
                  'Appointment Action',
                  `Manage ${patient.patientName}'s ${patient.timeSlot} slot`,
                  [
                    {
                      text: 'Confirm Slot',
                      onPress: () =>
                        Alert.alert(
                          'Confirmed',
                          `${patient.patientName}'s appointment is confirmed.`
                        ),
                    },
                    {
                      text: 'Decline / Remove',
                      style: 'destructive',
                      onPress: async () => {
                        const updated = queue.filter((q) => q.id !== patient.id);
                        setQueue(updated);
                        await saveDoctorQueue(updated);
                      },
                    },
                    { text: 'Close', style: 'cancel' },
                  ]
                );
              }}
              className="min-h-[52px] px-4 rounded-xl bg-canvas border border-surface-border items-center justify-center"
            >
              <Text className="text-base font-bold text-navy">Manage</Text>
            </Pressable>
          </View>
        </SurfaceCard>
      ))}

      {/* 6-Digit Patient PIN Unlock Modal */}
      <Modal
        visible={pinModalVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setPinModalVisible(false)}
      >
        <SafeAreaView edges={['top', 'bottom']} className="flex-1 bg-canvas">
          <View className="px-4 pt-3 pb-3 flex-row items-center justify-between border-b border-surface-border bg-surface">
            <Text className="text-xl font-bold text-royal">
              Unlock Walk-In Patient Records
            </Text>
            <Pressable
              onPress={() => setPinModalVisible(false)}
              className="w-11 h-11 rounded-full bg-slate-100 items-center justify-center"
            >
              <X size={22} color={THEME_COLORS.royal} />
            </Pressable>
          </View>

          <View className="p-4 gap-4">
            <SurfaceCard className="gap-3.5">
              <Text className="text-base text-slate-700 leading-6">
                Ask the patient to tap &ldquo;Share 6-Digit Doctor PIN&rdquo; in their MEDCHOICE Health Locker and enter the PIN below.
              </Text>

              <TextInput
                value={pinInput}
                onChangeText={setPinInput}
                keyboardType="number-pad"
                maxLength={6}
                placeholder="Enter 6-digit PIN"
                placeholderTextColor="#64748B"
                className="min-h-[56px] bg-canvas border border-surface-border rounded-xl px-4 text-center text-2xl font-bold text-royal tracking-[6px]"
              />

              <PrimaryButton
                label="Unlock & View Health Locker"
                variant="accent"
                onPress={() => void handleUnlockByPin()}
              />
            </SurfaceCard>
          </View>
        </SafeAreaView>
      </Modal>
    </ScreenContainer>
  );
}
