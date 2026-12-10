import { useFocusEffect, useRouter } from 'expo-router';
import {
  Activity,
  AlarmClock,
  Bell,
  Camera,
  ChevronRight,
  Clock3,
  FileText,
  FolderHeart,
  Pill,
  Search,
  Settings,
  ShieldAlert,
  Stethoscope,
  Video,
  X,
} from 'lucide-react-native';
import React, { useCallback, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '../../services/supabase';

import {
  PrimaryButton,
  ScreenContainer,
  SurfaceCard,
  THEME_COLORS,
} from '@/components/carevault-ui';
import {
  AppCard,
  EmptyState,
  SectionHeader,
  StatusBadge,
  WarningBanner,
} from '@/components/ui';
import { EmergencyCardModal } from '@/components/emergency-card-modal';
import { FamilySwitcherPill } from '@/components/family-switcher';
import { MedchoiceLogo } from '@/components/medchoice-logo';
import { MedicineScannerModal } from '@/components/medicine-scanner-modal';
import { useAuth } from '@/context/auth-context';
import { useFamily } from '@/context/family-context';
import { FALLBACK_DISEASES } from '@/lib/diseases';
import { type DoctorProfile, fetchDoctorProfiles } from '@/lib/doctors';
import {
  type AppNotification,
  loadNotificationPrefs,
  loadNotifications,
  loadPatientAppointments,
  loadRecentMedicineIds,
  markAllNotificationsRead,
  type NotificationPrefs,
  type PatientAppointmentEntry,
  saveNotificationPrefs,
} from '@/lib/ecosystem-store';
import {
  fetchHealthDocuments,
  formatReadableDate,
  type HealthDocument,
  loadPatientProfile,
} from '@/lib/health-locker';
import { FALLBACK_MEDICINES } from '@/lib/medicines';
import { loadPillReminders, type PillReminder } from '@/lib/pill-reminders';

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good Morning!';
  if (hour < 17) return 'Good Afternoon!';
  return 'Good Evening!';
}

const POPULAR_SEARCHES = ['Dolo 650', 'Pan-D', 'Cetirizine', 'Augmentin'];

export default function PatientHomeScreen() {
  const router = useRouter();
  const {
    displayName,
    user,
    profile: authProfile,
    isSupabaseConfigured,
    isSuperAdmin,
    setAdminPreviewRole,
  } = useAuth();
  const { activeMember, activeMemberId, seniorMode, bodyTextClass } =
    useFamily();

  const [searchQuery, setSearchQuery] = useState('');
  const [recentMedIds, setRecentMedIds] = useState<string[]>([
    'dolo-650',
    'pan-d',
  ]);
  const [appointments, setAppointments] = useState<PatientAppointmentEntry[]>(
    []
  );
  const [recentReports, setRecentReports] = useState<HealthDocument[]>([]);
  const [verifiedDoctors, setVerifiedDoctors] = useState<DoctorProfile[]>([]);
  const [pillReminders, setPillReminders] = useState<PillReminder[]>([]);
  const [activeAllergies, setActiveAllergies] = useState<string[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [notifPrefs, setNotifPrefs] = useState<NotificationPrefs>({
    appointmentReminders: true,
    labReportsReady: true,
    prescriptionAlerts: true,
    securityAlerts: true,
  });
  const [notifModalVisible, setNotifModalVisible] = useState(false);
  const [scannerVisible, setScannerVisible] = useState(false);
  const [emergencyVisible, setEmergencyVisible] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const loadDashboard = useCallback(async () => {
    const activeUid = user?.id ?? null;
    if (!activeUid) {
      setRecentMedIds([]);
      setAppointments([]);
      setRecentReports([]);
      setActiveAllergies([]);
      setNotifications([]);
      setVerifiedDoctors([]);
      setPillReminders([]);
      setRefreshing(false);
      return;
    }

    const [
      medIds,
      apts,
      docs,
      notifs,
      prefs,
      memberProfile,
      docResult,
      reminders,
    ] = await Promise.all([
      loadRecentMedicineIds(),
      loadPatientAppointments(activeUid),
      fetchHealthDocuments(activeUid, activeMemberId),
      loadNotifications(),
      loadNotificationPrefs(),
      loadPatientProfile(
        activeMemberId === 'self' ? displayName : activeMember.fullName,
        activeMemberId,
        activeUid
      ),
      fetchDoctorProfiles(),
      loadPillReminders(activeMemberId, activeUid),
    ]);

    setRecentMedIds(medIds);
    setAppointments(apts.filter((a) => a.status !== 'cancelled'));
    setRecentReports(docs.slice(0, 3));
    setActiveAllergies(
      activeMemberId === 'self' &&
        authProfile?.allergies &&
        authProfile.allergies.length > 0
        ? authProfile.allergies
        : memberProfile.allergies
    );
    setNotifications(notifs);
    setNotifPrefs(prefs);
    setVerifiedDoctors(docResult.doctors);
    setPillReminders(reminders);
    setRefreshing(false);
  }, [
    activeMemberId,
    activeMember.fullName,
    displayName,
    user?.id,
    authProfile?.allergies,
  ]);

  useFocusEffect(
    useCallback(() => {
      void loadDashboard();

      if (!isSupabaseConfigured) {
        return undefined;
      }

      const channel = supabase
        .channel('public:doctor_applications:home')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'doctor_applications' },
          () => {
            void fetchDoctorProfiles().then((res) =>
              setVerifiedDoctors(res.doctors)
            );
          }
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'appointments',
            ...(user?.id
              ? { filter: `patient_user_id=eq.${user.id}` }
              : {}),
          },
          () => {
            void loadPatientAppointments(user?.id ?? null).then((apts) =>
              setAppointments(apts.filter((a) => a.status !== 'cancelled'))
            );
          }
        )
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'prescriptions',
            ...(user?.id
              ? { filter: `patient_user_id=eq.${user.id}` }
              : {}),
          },
          () => {
            void fetchHealthDocuments(user?.id ?? null, activeMemberId).then(
              (docs) => setRecentReports(docs.slice(0, 2))
            );
          }
        )
        .subscribe();

      return () => {
        void supabase.removeChannel(channel);
      };
    }, [activeMemberId, isSupabaseConfigured, loadDashboard, user?.id])
  );

  const firstName = useMemo(() => {
    const raw =
      activeMemberId === 'self'
        ? (displayName || activeMember.fullName).trim()
        : activeMember.fullName.trim();
    return raw.split(/\s+/)[0] || 'Friend';
  }, [displayName, activeMemberId, activeMember.fullName]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const recentMedicines = useMemo(
    () =>
      recentMedIds
        .map((id) => FALLBACK_MEDICINES.find((m) => m.id === id))
        .filter((m): m is NonNullable<typeof m> => Boolean(m)),
    [recentMedIds]
  );

  const unifiedResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return null;

    return {
      medicines: FALLBACK_MEDICINES.filter(
        (m) =>
          m.brandName.toLowerCase().includes(q) ||
          m.genericSalt.toLowerCase().includes(q) ||
          m.summary.toLowerCase().includes(q)
      ).slice(0, 3),
      diseases: FALLBACK_DISEASES.filter(
        (d) =>
          d.name.toLowerCase().includes(q) ||
          d.symptoms.some((s) => s.toLowerCase().includes(q))
      ).slice(0, 2),
      doctors: verifiedDoctors.filter(
        (doc) =>
          doc.name.toLowerCase().includes(q) ||
          doc.specialty.toLowerCase().includes(q) ||
          doc.knownFor.some((k) => k.toLowerCase().includes(q))
      ).slice(0, 2),
    };
  }, [searchQuery, verifiedDoctors]);

  const quickActions = [
    {
      title: 'Medicine Guide',
      subtitle: 'Salts & safety',
      icon: <Pill size={21} color={THEME_COLORS.primaryDark} />,
      onPress: () => router.push('/(patient)/medicines'),
    },
    {
      title: 'Find Doctors',
      subtitle: 'Book & video',
      icon: <Stethoscope size={21} color={THEME_COLORS.navy} />,
      onPress: () => router.push('/(patient)/doctors'),
    },
    {
      title: 'Health Vault',
      subtitle: 'Reports & Rx',
      icon: <FolderHeart size={21} color={THEME_COLORS.primaryDark} />,
      onPress: () => router.push('/(patient)/locker'),
    },
    {
      title: 'Disease Guide',
      subtitle: 'Care & symptoms',
      icon: <Activity size={21} color={THEME_COLORS.navy} />,
      onPress: () => router.push('/(patient)/diseases'),
    },
  ];

  const recentTimelineItems = useMemo(() => {
    const items: {
      id: string;
      kind: 'report' | 'medicine' | 'appointment';
      title: string;
      meta: string;
      onPress: () => void;
    }[] = [];

    for (const doc of recentReports.slice(0, 2)) {
      items.push({
        id: `doc-${doc.id}`,
        kind: 'report',
        title: doc.title,
        meta: `${doc.category} • ${formatReadableDate(doc.documentDate)}`,
        onPress: () => router.push('/(patient)/locker'),
      });
    }

    for (const apt of appointments.slice(0, 1)) {
      items.push({
        id: `apt-${apt.id}`,
        kind: 'appointment',
        title: `${apt.doctorName} (${apt.specialty})`,
        meta: `${formatReadableDate(apt.appointmentDate)} • ${apt.timeSlot}`,
        onPress: () => router.push('/(patient)/appointments'),
      });
    }

    for (const med of recentMedicines.slice(0, 2)) {
      items.push({
        id: `med-${med.id}`,
        kind: 'medicine',
        title: med.brandName,
        meta: `Viewed safety guide • ${med.genericSalt}`,
        onPress: () =>
          router.push({
            pathname: '/(patient)/medicines',
            params: { openId: med.id, q: med.brandName },
          }),
      });
    }

    return items.slice(0, 4);
  }, [recentReports, appointments, recentMedicines, router]);

  async function handleOpenNotifications() {
    setNotifModalVisible(true);
    const updated = await markAllNotificationsRead();
    setNotifications(updated);
  }

  function togglePref(key: keyof NotificationPrefs) {
    const next = { ...notifPrefs, [key]: !notifPrefs[key] };
    setNotifPrefs(next);
    void saveNotificationPrefs(next);
  }

  return (
    <ScreenContainer
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            void loadDashboard();
          }}
          tintColor={THEME_COLORS.primary}
          colors={[THEME_COLORS.primary, THEME_COLORS.navy]}
        />
      }
    >
      {/* Top Header: MEDCHOICE Logo, Family Switcher, Greeting, Notifications & Settings Header Actions */}
      <View className="flex-row items-center justify-between gap-2 pb-1">
        <View className="flex-1 gap-1">
          <View className="flex-row items-center flex-wrap gap-2">
            <MedchoiceLogo size="sm" />
            <FamilySwitcherPill />
          </View>
          <Text className="text-xl font-bold text-navy mt-1">
            {getTimeGreeting()} {firstName}
          </Text>
        </View>

        <View className="flex-row items-center gap-2">
          <Pressable
            onPress={() => void handleOpenNotifications()}
            accessibilityRole="button"
            accessibilityLabel="Notifications"
            className="w-11 h-11 rounded-2xl bg-surface border border-surface-border items-center justify-center relative"
          >
            <Bell size={20} color={THEME_COLORS.navy} />
            {unreadCount > 0 ? (
              <View className="w-2.5 h-2.5 rounded-full bg-soft-orange border border-white absolute top-2 right-2" />
            ) : null}
          </Pressable>

          <Pressable
            onPress={() => router.push('/(patient)/profile')}
            accessibilityRole="button"
            accessibilityLabel="Settings and Profile"
            className="w-11 h-11 rounded-2xl bg-mint border border-primary-border items-center justify-center"
          >
            <Settings size={20} color={THEME_COLORS.navy} />
          </Pressable>
        </View>
      </View>

      {!isSupabaseConfigured ? (
        <WarningBanner
          tone="offline"
          title="Live Cloud Sync Paused"
          message={`Viewing cached profile for ${activeMember.label} (${activeMember.fullName}).`}
        />
      ) : null}

      {/* Prominent Emergency SOS Medical Card at Top */}
      {isSuperAdmin ? (
        <Pressable
          onPress={async () => {
            await setAdminPreviewRole(null);
            router.replace('/(admin)/dashboard');
          }}
          className="bg-navy rounded-xl px-3.5 py-2.5 flex-row items-center justify-between"
        >
          <Text className="text-base font-semibold text-white">
            Super-Admin Previewing Patient App
          </Text>
          <Text className="text-base font-bold text-primary">
            Back to Admin
          </Text>
        </Pressable>
      ) : null}

      <Pressable
        onPress={() => setEmergencyVisible(true)}
        accessibilityRole="button"
        accessibilityLabel="Open Emergency Medical Card"
        className={`${
          seniorMode ? 'min-h-[60px]' : 'min-h-[54px]'
        } bg-allergy-bg border-2 border-allergy-border rounded-2xl px-4 py-3 flex-row items-center justify-between gap-3 active:opacity-90`}
      >
        <View className="flex-row items-center gap-3 flex-1">
          <View className="w-10 h-10 rounded-xl bg-allergy-text items-center justify-center">
            <ShieldAlert size={21} color="#FFFFFF" />
          </View>
          <View className="flex-1">
            <Text className="text-lg font-extrabold text-allergy-text">
              Emergency Medical Card
            </Text>
            <Text className="text-base font-medium text-allergy-text">
              {activeMember.label} • Blood{' '}
              {activeMember.bloodGroup || 'Not provided'} •{' '}
              {activeAllergies.length} Allergies
            </Text>
          </View>
        </View>
        <ChevronRight size={22} color={THEME_COLORS.warningText} />
      </Pressable>

      {/* Live Video Room Joined Banner */}
      {(() => {
        const liveCall = appointments.find(
          (a) =>
            a.status === 'confirmed' &&
            a.visitType === 'video' &&
            a.videoCallStatus === 'doctor_joined'
        );
        if (!liveCall) return null;
        return (
          <Pressable
            onPress={() =>
              router.push(`/consultation/${liveCall.id}` as never)
            }
            className="bg-benefit-bg border-2 border-primary rounded-2xl p-4 flex-row items-center justify-between gap-3 active:opacity-90"
          >
            <View className="flex-row items-center gap-3 flex-1">
              <View className="w-11 h-11 rounded-xl bg-primary items-center justify-center">
                <Video size={22} color="#102A56" />
              </View>
              <View className="flex-1">
                <Text className="text-base font-extrabold text-navy">
                  {liveCall.doctorName} is in the video room — Join Now
                </Text>
                <Text className="text-base font-medium text-primary-dark">
                  Tap to enter encrypted 1-on-1 video call
                </Text>
              </View>
            </View>
            <ChevronRight size={22} color={THEME_COLORS.navy} />
          </Pressable>
        );
      })()}

      {/* Prominent Unified Search Bar + Camera Scan Icon */}
      <View
        className={`${
          seniorMode ? 'min-h-[58px] border-2' : 'min-h-[54px] border'
        } bg-surface border-surface-border rounded-2xl px-3.5 flex-row items-center gap-2.5`}
      >
        <Search size={21} color={THEME_COLORS.primaryDark} />
        <TextInput
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Search medicines, diseases, doctors..."
          placeholderTextColor="#64748B"
          className={`flex-1 ${
            seniorMode ? 'text-[20px]' : 'text-base'
          } text-ink py-3`}
        />
        {searchQuery.length > 0 ? (
          <Pressable
            onPress={() => setSearchQuery('')}
            className="w-9 h-9 rounded-full bg-slate-100 items-center justify-center"
          >
            <X size={18} color={THEME_COLORS.textSecondary} />
          </Pressable>
        ) : null}
        <Pressable
          onPress={() => setScannerVisible(true)}
          accessibilityRole="button"
          accessibilityLabel="Scan medicine strip or prescription"
          className="w-10 h-10 rounded-xl bg-mint border border-primary-border items-center justify-center"
        >
          <Camera size={20} color={THEME_COLORS.navy} />
        </Pressable>
      </View>

      {/* Instant Unified Search Dropdown */}
      {unifiedResults ? (
        <AppCard level="primary">
          <SectionHeader
            title={`Instant Matches for "${searchQuery.trim()}"`}
          />
          {unifiedResults.medicines.map((med) => (
            <Pressable
              key={med.id}
              onPress={() =>
                router.push({
                  pathname: '/(patient)/medicines',
                  params: { openId: med.id, q: med.brandName },
                })
              }
              className="bg-mint border border-primary-border rounded-xl p-3 flex-row items-center justify-between"
            >
              <View className="flex-1">
                <Text className="text-base font-bold text-navy">
                  Medicine: {med.brandName}
                </Text>
                <Text className="text-sm text-primary-dark">
                  {med.genericSalt}
                </Text>
              </View>
              <ChevronRight size={20} color={THEME_COLORS.navy} />
            </Pressable>
          ))}

          {unifiedResults.diseases.map((dis) => (
            <Pressable
              key={dis.id}
              onPress={() =>
                router.push({
                  pathname: '/(patient)/disease/[id]',
                  params: { id: dis.id },
                })
              }
              className="bg-canvas border border-surface-border rounded-xl p-3 flex-row items-center justify-between"
            >
              <View className="flex-1">
                <Text className="text-base font-bold text-navy">
                  Condition: {dis.name}
                </Text>
                <Text className="text-sm text-slate-600" numberOfLines={1}>
                  {dis.overview}
                </Text>
              </View>
              <ChevronRight size={20} color={THEME_COLORS.navy} />
            </Pressable>
          ))}

          {unifiedResults.doctors.map((doc) => (
            <Pressable
              key={doc.id}
              onPress={() =>
                router.push({
                  pathname: '/(patient)/doctor/[id]',
                  params: { id: doc.id },
                })
              }
              className="bg-canvas border border-surface-border rounded-xl p-3 flex-row items-center justify-between"
            >
              <View className="flex-1">
                <Text className="text-base font-bold text-navy">
                  Doctor: {doc.name}
                </Text>
                <Text className="text-sm text-slate-600">
                  {doc.specialty} • {doc.clinicName}
                </Text>
              </View>
              <ChevronRight size={20} color={THEME_COLORS.navy} />
            </Pressable>
          ))}

          {unifiedResults.medicines.length === 0 &&
          unifiedResults.diseases.length === 0 &&
          unifiedResults.doctors.length === 0 ? (
            <Text className="text-base text-slate-600">
              No direct matches found. Try &ldquo;Dolo&rdquo;, &ldquo;Acidity&rdquo;, or &ldquo;Cardiology&rdquo;.
            </Text>
          ) : null}
        </AppCard>
      ) : null}

      {/* Quick Access 2x2 Primary Actions */}
      <View className="gap-2.5">
        <SectionHeader title="Quick Actions" />
        <View className="flex-row flex-wrap gap-2.5">
          {quickActions.map((tile) => (
            <Pressable
              key={tile.title}
              onPress={tile.onPress}
              style={{ width: '48.5%' }}
              className="bg-surface border border-surface-border rounded-2xl p-3.5 gap-2 active:bg-slate-50"
            >
              <View className="w-11 h-11 rounded-xl bg-mint border border-primary-border items-center justify-center">
                {tile.icon}
              </View>
              <View>
                <Text className="text-base font-bold text-[#0F294A] leading-5">
                  {tile.title}
                </Text>
                <Text className="text-xs font-medium text-slate-500 mt-0.5">
                  {tile.subtitle}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      </View>

      {/* Consolidated Upcoming Appointment & Daily Pill Reminders Summary */}
      <AppCard level="primary">
        <SectionHeader
          title="Upcoming Appointment & Reminders"
          actionLabel="Manage"
          onActionPress={() => router.push('/(patient)/appointments')}
        />

        {appointments.length > 0 ? (
          <View className="bg-mint border border-primary-border rounded-xl p-3 gap-1.5">
            <View className="flex-row items-center justify-between gap-2">
              <Text className="text-base font-bold text-[#0F294A] flex-1">
                {appointments[0].doctorName} ({appointments[0].specialty})
              </Text>
              <StatusBadge
                label={
                  appointments[0].visitType === 'video' ? 'Video Call' : 'Clinic'
                }
                variant="verified"
              />
            </View>
            <Text className="text-sm font-semibold text-[#0D9488]">
              {formatReadableDate(appointments[0].appointmentDate)} •{' '}
              {appointments[0].timeSlot}
              {appointments[0].tokenNumber
                ? ` • Token #${appointments[0].tokenNumber}`
                : ''}
            </Text>
          </View>
        ) : (
          <View className="bg-canvas border border-surface-border rounded-xl p-3">
            <Text className="text-base text-slate-600">
              No upcoming visits scheduled. Tap Find Doctors to book a video or clinic slot.
            </Text>
          </View>
        )}

        <View className="bg-canvas border border-surface-border rounded-xl p-3 gap-1.5">
          <View className="flex-row items-center justify-between gap-2">
            <View className="flex-row items-center gap-2">
              <AlarmClock size={17} color="#0D9488" />
              <Text className="text-sm font-bold text-[#0F294A]">
                Daily Pill Reminders ({pillReminders.length})
              </Text>
            </View>
            <Pressable onPress={() => router.push('/(patient)/medicines')}>
              <Text className="text-sm font-bold text-[#0D9488]">
                Set Reminder
              </Text>
            </Pressable>
          </View>

          {pillReminders.length > 0 ? (
            pillReminders.slice(0, 2).map((rem) => (
              <Text key={rem.id} className="text-sm text-ink">
                • <Text className="font-bold">{rem.medicineName}</Text> —{' '}
                {rem.timesOfDay.join(', ')} ({rem.foodTiming})
              </Text>
            ))
          ) : (
            <Text className="text-sm text-slate-500">
              No active pill reminders for {activeMember.label} yet.
            </Text>
          )}
        </View>
      </AppCard>

      {/* Concise Recent Activity Timeline */}
      <AppCard level="primary">
        <SectionHeader
          title="Recent Activity Timeline"
          subtitle="Latest reports, visits & medicine safety lookups"
          actionLabel="Open Vault"
          onActionPress={() => router.push('/(patient)/locker')}
        />

        {recentTimelineItems.length === 0 ? (
          <EmptyState
            icon={<Clock3 size={24} color="#0D9488" />}
            title="No Recent Activity Yet"
            description="Search any medicine, upload a lab report, or book a verified doctor to build your care timeline."
            actionLabel="Explore Medicines"
            onActionPress={() => router.push('/(patient)/medicines')}
          />
        ) : (
          <View className="gap-2">
            {recentTimelineItems.map((entry) => (
              <Pressable
                key={entry.id}
                onPress={entry.onPress}
                className="bg-canvas border border-surface-border rounded-xl p-3 flex-row items-center justify-between gap-2.5 active:bg-slate-100"
              >
                <View className="w-9 h-9 rounded-lg bg-mint border border-primary-border items-center justify-center">
                  {entry.kind === 'report' ? (
                    <FileText size={17} color="#0F294A" />
                  ) : entry.kind === 'appointment' ? (
                    <Stethoscope size={17} color="#0F294A" />
                  ) : (
                    <Pill size={17} color="#0D9488" />
                  )}
                </View>
                <View className="flex-1">
                  <Text className="text-base font-bold text-[#0F294A]" numberOfLines={1}>
                    {entry.title}
                  </Text>
                  <Text className="text-sm text-slate-600" numberOfLines={1}>
                    {entry.meta}
                  </Text>
                </View>
                <ChevronRight size={18} color={THEME_COLORS.textMuted} />
              </Pressable>
            ))}
          </View>
        )}

        <View className="flex-row flex-wrap gap-2 pt-1">
          {POPULAR_SEARCHES.map((term) => (
            <Pressable
              key={term}
              onPress={() => setSearchQuery(term)}
              className="min-h-[38px] bg-mint border border-primary-border px-3 rounded-full items-center justify-center"
            >
              <Text className="text-sm font-semibold text-[#0F294A]">
                Try: {term}
              </Text>
            </Pressable>
          ))}
        </View>
      </AppCard>

      {/* Notifications & Preferences Modal */}
      <Modal
        visible={notifModalVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setNotifModalVisible(false)}
      >
        <SafeAreaView edges={['top', 'bottom']} className="flex-1 bg-canvas">
          <View className="px-4 pt-3 pb-3 flex-row items-center justify-between border-b border-surface-border bg-surface">
            <Text className="text-xl font-bold text-navy">Notifications</Text>
            <Pressable
              onPress={() => setNotifModalVisible(false)}
              className="w-11 h-11 rounded-full bg-slate-100 items-center justify-center"
            >
              <X size={22} color={THEME_COLORS.navy} />
            </Pressable>
          </View>

          <ScrollView contentContainerClassName="p-4 gap-3">
            {notifications.map((notif) => (
              <SurfaceCard key={notif.id} className="gap-1.5">
                <View className="flex-row items-center justify-between gap-2">
                  <Text className="text-base font-bold text-navy flex-1">
                    {notif.title}
                  </Text>
                  <Text className="text-base text-slate-500">
                    {notif.timeLabel}
                  </Text>
                </View>
                <Text className="text-base text-ink leading-6">
                  {notif.body}
                </Text>
              </SurfaceCard>
            ))}

            <SurfaceCard className="gap-3 mt-1">
              <Text className="text-lg font-bold text-navy">
                Notification Preferences
              </Text>
              {(
                [
                  {
                    key: 'appointmentReminders',
                    label: 'Appointment Reminders',
                  },
                  {
                    key: 'labReportsReady',
                    label: 'Diagnostic Lab Reports Ready',
                  },
                  {
                    key: 'prescriptionAlerts',
                    label: 'New Digital Prescriptions',
                  },
                  {
                    key: 'securityAlerts',
                    label: 'Health Vault Access & Security Alerts',
                  },
                ] as const
              ).map((item) => (
                <View
                  key={item.key}
                  className="flex-row items-center justify-between py-1"
                >
                  <Text className="text-base font-medium text-ink flex-1 pr-3">
                    {item.label}
                  </Text>
                  <Switch
                    value={notifPrefs[item.key]}
                    onValueChange={() => togglePref(item.key)}
                    trackColor={{ false: '#CBD5E1', true: '#16C6B1' }}
                    thumbColor="#FFFFFF"
                  />
                </View>
              ))}
            </SurfaceCard>
          </ScrollView>
        </SafeAreaView>
      </Modal>
      <MedicineScannerModal
        visible={scannerVisible}
        onClose={() => setScannerVisible(false)}
      />

      <EmergencyCardModal
        visible={emergencyVisible}
        onClose={() => setEmergencyVisible(false)}
        member={activeMember}
        allergies={activeAllergies}
      />
    </ScreenContainer>
  );
}
