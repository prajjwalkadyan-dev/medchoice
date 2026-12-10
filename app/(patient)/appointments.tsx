import { useFocusEffect, useRouter } from 'expo-router';
import {
  ArrowLeft,
  Bell,
  BellOff,
  CalendarCheck2,
  Clock,
  MapPin,
  Video,
  XCircle,
} from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';

import {
  PrimaryButton,
  ScreenContainer,
  StatusBadge,
  SurfaceCard,
  THEME_COLORS,
} from '@/components/carevault-ui';
import {
  type AppointmentStatus,
  type ClinicTokenState,
  loadClinicTokenState,
  loadPatientAppointments,
  type PatientAppointmentEntry,
  pushNotification,
  toggleAppointmentReminder,
  updatePatientAppointmentStatus,
} from '@/lib/ecosystem-store';
import { formatReadableDate } from '@/lib/health-locker';
import { useAuth } from '@/context/auth-context';
import { isSupabaseConfigured, supabase } from '../../services/supabase';

const STATUS_BADGE_MAP: Record<
  AppointmentStatus,
  { label: string; variant: 'benefit' | 'warning' | 'info' | 'allergy' }
> = {
  pending: { label: 'Pending', variant: 'warning' },
  pending_sync: { label: 'Pending Sync', variant: 'warning' },
  confirmed: { label: 'Confirmed', variant: 'benefit' },
  in_consultation: { label: 'In Consultation', variant: 'info' },
  completed: { label: 'Completed', variant: 'info' },
  cancelled: { label: 'Cancelled', variant: 'allergy' },
};

export default function PatientAppointmentsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const [appointments, setAppointments] = useState<PatientAppointmentEntry[]>(
    []
  );
  const [tokenState, setTokenState] = useState<ClinicTokenState>({
    currentlyServingToken: 1,
    avgMinutesPerPatient: 8,
    updatedAt: '',
  });
  const [tokenByDoctor, setTokenByDoctor] = useState<
    Record<string, ClinicTokenState>
  >({});

  useFocusEffect(
    useCallback(() => {
      let active = true;
      async function load() {
        const list = await loadPatientAppointments(user?.id ?? null);
        const clinicDoctorIds = Array.from(
          new Set(
            list
              .filter((a) => a.visitType === 'clinic' && a.doctorId)
              .map((a) => a.doctorId)
          )
        );
        const firstDoctorAppId =
          list.find(
            (a) => a.visitType === 'clinic' && a.status === 'confirmed'
          )?.doctorId ?? clinicDoctorIds[0];

        const [queueState, ...doctorStates] = await Promise.all([
          loadClinicTokenState(firstDoctorAppId),
          ...clinicDoctorIds.map(async (docId) => ({
            docId,
            state: await loadClinicTokenState(docId),
          })),
        ]);

        if (active) {
          setAppointments(list);
          setTokenState(queueState);
          const map: Record<string, ClinicTokenState> = {};
          doctorStates.forEach(({ docId, state }) => {
            map[docId] = state;
          });
          setTokenByDoctor(map);
        }
      }
      void load();

      if (!isSupabaseConfigured || !user?.id) {
        return () => {
          active = false;
        };
      }

      const channel = supabase
        .channel(`patient_appointments:${user.id}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'appointments',
            filter: `patient_user_id=eq.${user.id}`,
          },
          () => {
            void load();
          }
        )
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'doctor_applications',
          },
          (payload) => {
            const row = payload.new as {
              id?: string;
              current_serving_token?: number;
            };
            if (row?.id && typeof row.current_serving_token === 'number') {
              const updatedToken: ClinicTokenState = {
                currentlyServingToken: row.current_serving_token,
                avgMinutesPerPatient: 8,
                updatedAt: new Date().toISOString(),
              };
              setTokenByDoctor((prev) => ({
                ...prev,
                [row.id as string]: updatedToken,
              }));
              setTokenState(updatedToken);
            }
          }
        )
        .subscribe();

      return () => {
        active = false;
        void supabase.removeChannel(channel);
      };
    }, [user])
  );

  async function handleToggleReminder(id: string) {
    const updated = await toggleAppointmentReminder(id, user?.id ?? null);
    setAppointments(updated);
  }

  function handleCancelAppointment(apt: PatientAppointmentEntry) {
    Alert.alert(
      'Cancel Appointment',
      `Cancel your ${apt.timeSlot} appointment with ${apt.doctorName}?`,
      [
        { text: 'Keep Slot', style: 'cancel' },
        {
          text: 'Cancel Appointment',
          style: 'destructive',
          onPress: async () => {
            try {
              const updated = await updatePatientAppointmentStatus(
                apt.id,
                'cancelled',
                user?.id ?? null
              );
              setAppointments(updated);
              await pushNotification({
                title: 'Appointment Cancelled',
                body: `Your ${apt.timeSlot} visit with ${apt.doctorName} was cancelled.`,
                category: 'appointment',
              });
            } catch (err) {
              Alert.alert(
                'Cancellation Failed',
                err instanceof Error
                  ? err.message
                  : 'Unable to cancel this appointment right now.'
              );
            }
          },
        },
      ]
    );
  }

  return (
    <ScreenContainer>
      <View className="flex-row items-center justify-between pb-1">
        <Pressable
          onPress={() =>
            router.canGoBack()
              ? router.back()
              : router.replace('/(patient)/home')
          }
          className="min-h-[48px] flex-row items-center gap-2 pr-3"
        >
          <ArrowLeft size={22} color={THEME_COLORS.navy} />
          <Text className="text-base font-semibold text-navy">Back</Text>
        </Pressable>
        <Text className="text-base font-bold text-primary-dark">MEDCHOICE</Text>
      </View>

      <View className="gap-1">
        <Text className="text-2xl font-bold text-navy tracking-tight">
          My Appointments
        </Text>
        <Text className="text-base text-slate-600 leading-6">
          Track booking statuses, toggle visit reminders, or cancel slots.
        </Text>
      </View>

      <PrimaryButton
        label="Book New Doctor Visit"
        icon={<CalendarCheck2 size={20} color={THEME_COLORS.navy} />}
        onPress={() => router.push('/(patient)/doctors')}
      />

      {appointments.map((apt) => {
        const badge = STATUS_BADGE_MAP[apt.status];
        const canModify =
          apt.status === 'pending' || apt.status === 'confirmed';

        return (
          <SurfaceCard key={apt.id} className="gap-3">
            <View className="flex-row items-start justify-between gap-2">
              <View className="flex-1">
                <Text className="text-xl font-bold text-navy">
                  {apt.doctorName}
                </Text>
                <Text className="text-base text-slate-600">
                  {apt.specialty} • {apt.clinicName}
                </Text>
              </View>
              <StatusBadge label={badge.label} variant={badge.variant} />
            </View>

            <View className="bg-canvas border border-surface-border rounded-xl p-3 gap-1.5">
              <View className="flex-row items-center gap-2">
                <Clock size={17} color={THEME_COLORS.primaryDark} />
                <Text className="text-base font-semibold text-navy">
                  {formatReadableDate(apt.appointmentDate)} • {apt.timeSlot}
                </Text>
              </View>
              <View className="flex-row items-center gap-2">
                {apt.visitType === 'video' ? (
                  <Video size={17} color={THEME_COLORS.navy} />
                ) : (
                  <MapPin size={17} color={THEME_COLORS.navy} />
                )}
                <Text className="text-base text-slate-700">
                  {apt.visitType === 'video'
                    ? 'Online Video Visit'
                    : 'In-Person Clinic Visit'}
                </Text>
              </View>
              {apt.reason ? (
                <Text className="text-base text-slate-600">
                  Reason: {apt.reason}
                </Text>
              ) : null}
            </View>

            {apt.status === 'pending_sync' ? (
              <View className="bg-soft-orange-bg border border-soft-orange-border rounded-xl p-3">
                <Text className="text-base font-semibold text-soft-orange-text">
                  Saved offline only — not yet synced or confirmed by the clinic. Re-book once online.
                </Text>
              </View>
            ) : null}

            {/* Video Consultation Card */}
            {apt.status === 'confirmed' &&
            apt.visitType === 'video' &&
            apt.videoCallStatus !== 'ended' ? (
              <View
                className={`rounded-xl p-3.5 gap-2.5 border ${
                  apt.videoCallStatus === 'doctor_joined'
                    ? 'bg-benefit-bg border-benefit-border'
                    : 'bg-mint border-primary-border'
                }`}
              >
                <View className="flex-row items-center gap-2">
                  <Video size={19} color={THEME_COLORS.primaryDark} />
                  <Text className="text-base font-extrabold text-navy flex-1">
                    {apt.videoCallStatus === 'doctor_joined'
                      ? `${apt.doctorName} is in the video room — Join Now`
                      : 'Video Consultation Room Ready'}
                  </Text>
                </View>
                <PrimaryButton
                  label={
                    apt.videoCallStatus === 'doctor_joined'
                      ? 'Join Video Call Now'
                      : 'Open Video Consultation Room'
                  }
                  icon={<Video size={18} color={THEME_COLORS.navy} />}
                  onPress={() =>
                    router.push(`/consultation/${apt.id}` as never)
                  }
                />
              </View>
            ) : null}

            {/* Live Clinic Queue Status Card for Confirmed In-Person Visits */}
            {apt.status === 'confirmed' &&
            apt.visitType === 'clinic' &&
            typeof apt.tokenNumber === 'number' &&
            apt.tokenNumber > 0 ? (
              (() => {
                const liveState =
                  (apt.doctorId ? tokenByDoctor[apt.doctorId] : undefined) ??
                  tokenState;
                const myToken = apt.tokenNumber;
                const diff = myToken - liveState.currentlyServingToken;
                return (
                  <View className="bg-mint border border-primary-border rounded-xl p-3.5 gap-2.5">
                    <View className="flex-row items-center justify-between">
                      <Text className="text-base font-extrabold text-navy">
                        Clinic Queue Status (Live)
                      </Text>
                      <Text className="text-base font-bold text-primary-dark">
                        {diff <= 0
                          ? 'Your Turn Now!'
                          : `Est. Wait ~${diff * liveState.avgMinutesPerPatient} mins`}
                      </Text>
                    </View>

                    <View className="flex-row gap-2.5">
                      <View className="flex-1 bg-surface border border-primary-border rounded-xl p-2.5 items-center">
                        <Text className="text-base text-slate-600">
                          Your Token
                        </Text>
                        <Text className="text-2xl font-extrabold text-navy">
                          #{myToken}
                        </Text>
                      </View>
                      <View className="flex-1 bg-surface border border-primary-border rounded-xl p-2.5 items-center">
                        <Text className="text-base text-slate-600">
                          Now Serving
                        </Text>
                        <Text className="text-2xl font-extrabold text-primary-dark">
                          #{liveState.currentlyServingToken}
                        </Text>
                      </View>
                    </View>
                  </View>
                );
              })()
            ) : null}

            {canModify ? (
              <View className="flex-row gap-2.5">
                <PrimaryButton
                  label={apt.reminderEnabled ? 'Reminder ON' : 'Reminder OFF'}
                  variant="outline"
                  icon={
                    apt.reminderEnabled ? (
                      <Bell size={18} color={THEME_COLORS.primaryDark} />
                    ) : (
                      <BellOff size={18} color={THEME_COLORS.textMuted} />
                    )
                  }
                  onPress={() => void handleToggleReminder(apt.id)}
                  className="flex-1"
                />
                <PrimaryButton
                  label="Cancel"
                  variant="subtle-danger"
                  icon={<XCircle size={18} color={THEME_COLORS.softOrangeText} />}
                  onPress={() => handleCancelAppointment(apt)}
                  className="px-4"
                />
              </View>
            ) : null}
          </SurfaceCard>
        );
      })}
    </ScreenContainer>
  );
}
