import { useFocusEffect, useRouter } from 'expo-router';
import {
  Activity,
  Bell,
  BookOpen,
  Building2,
  CalendarCheck2,
  Camera,
  ChevronRight,
  FileText,
  FolderHeart,
  Pill,
  Search,
  ShieldAlert,
  Sparkles,
  Star,
  Stethoscope,
  UserRound,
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
  DEFAULT_PATIENT_PROFILE,
  fetchHealthDocuments,
  formatReadableDate,
  type HealthDocument,
  loadPatientProfile,
  SAMPLE_HEALTH_DOCUMENTS,
} from '@/lib/health-locker';
import { FALLBACK_MEDICINES } from '@/lib/medicines';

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
  const [recentReports, setRecentReports] = useState<HealthDocument[]>(
    SAMPLE_HEALTH_DOCUMENTS.slice(0, 2)
  );
  const [verifiedDoctors, setVerifiedDoctors] = useState<DoctorProfile[]>([]);
  const [activeAllergies, setActiveAllergies] = useState<string[]>(
    DEFAULT_PATIENT_PROFILE.allergies
  );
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
    const [medIds, apts, docs, notifs, prefs, memberProfile, docResult] =
      await Promise.all([
        loadRecentMedicineIds(),
        loadPatientAppointments(user?.id ?? null),
        fetchHealthDocuments(user?.id ?? null, activeMemberId),
        loadNotifications(),
        loadNotificationPrefs(),
        loadPatientProfile(
          activeMemberId === 'self' ? displayName : activeMember.fullName,
          activeMemberId
        ),
        fetchDoctorProfiles(),
      ]);

    setRecentMedIds(medIds);
    setAppointments(apts.filter((a) => a.status !== 'cancelled'));
    setRecentReports(docs.slice(0, 2));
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
      title: 'Medicine Explorer',
      icon: <Pill size={22} color={THEME_COLORS.primaryDark} />,
      onPress: () => router.push('/(patient)/medicines'),
    },
    {
      title: 'Find Doctors',
      icon: <Stethoscope size={22} color={THEME_COLORS.navy} />,
      onPress: () => router.push('/(patient)/doctors'),
    },
    {
      title: 'Health Vault',
      icon: <FolderHeart size={22} color={THEME_COLORS.primaryDark} />,
      onPress: () => router.push('/(patient)/locker'),
    },
    {
      title: 'Hospitals',
      icon: <Building2 size={22} color={THEME_COLORS.navy} />,
      onPress: () =>
        router.push({
          pathname: '/(patient)/doctors',
          params: { disease: 'Heart' },
        }),
    },
    {
      title: 'My Appointments',
      icon: <CalendarCheck2 size={22} color={THEME_COLORS.primaryDark} />,
      onPress: () => router.push('/(patient)/appointments'),
    },
    {
      title: 'Diagnostic Reports',
      icon: <FileText size={22} color={THEME_COLORS.navy} />,
      onPress: () => router.push('/(patient)/locker'),
    },
  ];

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
      {/* Top Header: MEDCHOICE Logo, Family Switcher, Greeting, Notifications & Profile Icons */}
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
            className="w-12 h-12 rounded-2xl bg-surface border border-surface-border items-center justify-center relative"
          >
            <Bell size={22} color={THEME_COLORS.navy} />
            {unreadCount > 0 ? (
              <View className="w-3 h-3 rounded-full bg-soft-orange border border-white absolute top-2.5 right-2.5" />
            ) : null}
          </Pressable>

          <Pressable
            onPress={() => router.push('/(patient)/profile')}
            accessibilityRole="button"
            accessibilityLabel="Patient Profile"
            className="w-12 h-12 rounded-2xl bg-mint border border-primary-border items-center justify-center"
          >
            <UserRound size={22} color={THEME_COLORS.navy} />
          </Pressable>
        </View>
      </View>

      {!isSupabaseConfigured ? (
        <View className="bg-soft-orange-bg border border-soft-orange-border rounded-xl px-3.5 py-2 flex-row items-center justify-between">
          <Text className="text-base font-medium text-soft-orange-text flex-1">
            Add real EXPO_PUBLIC_SUPABASE_ANON_KEY in .env to enable live sync • Viewing {activeMember.label} ({activeMember.fullName})
          </Text>
        </View>
      ) : null}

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

      {/* High-Contrast Emergency SOS Medical Card Quick Action */}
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
              {activeMember.label} • Blood {activeMember.bloodGroup} •{' '}
              {activeAllergies.length} Allergies
            </Text>
          </View>
        </View>
        <ChevronRight size={22} color={THEME_COLORS.warningText} />
      </Pressable>

      {/* Instant Unified Search Dropdown */}
      {unifiedResults ? (
        <SurfaceCard className="gap-3">
          <Text className="text-base font-bold text-navy">
            Instant Matches for &ldquo;{searchQuery.trim()}&rdquo;
          </Text>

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
                <Text className="text-base text-primary-dark">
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
                <Text className="text-base text-slate-600" numberOfLines={1}>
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
                <Text className="text-base text-slate-600">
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
        </SurfaceCard>
      ) : null}

      {/* Featured Hero Card: Understand Your Medicines */}
      <View className="bg-navy rounded-2xl p-5 gap-3">
        <View className="flex-row items-center gap-2 self-start bg-white/15 px-3 py-1 rounded-full">
          <Sparkles size={15} color="#16C6B1" />
          <Text className="text-base font-semibold text-mint">
            Primary Feature
          </Text>
        </View>

        <Text className="text-2xl font-bold text-white tracking-tight">
          Understand Your Medicines
        </Text>
        <Text
          className={`${
            seniorMode ? 'text-[20px] leading-7' : 'text-base leading-6'
          } text-slate-200`}
        >
          Know what you take. Understand how it works.
        </Text>

        <PrimaryButton
          label="Explore Medicines"
          variant="primary"
          icon={<Pill size={20} color={THEME_COLORS.navy} />}
          onPress={() => router.push('/(patient)/medicines')}
        />
      </View>

      {/* Quick Access 2x3 Grid */}
      <View className="gap-2.5">
        <Text className="text-lg font-bold text-navy">Quick Access</Text>
        <View className="flex-row flex-wrap gap-2.5">
          {quickActions.map((tile) => (
            <Pressable
              key={tile.title}
              onPress={tile.onPress}
              style={{ width: '48.5%' }}
              className="bg-surface border border-surface-border rounded-2xl p-3.5 gap-2.5 active:bg-slate-50"
            >
              <View className="w-11 h-11 rounded-xl bg-mint border border-primary-border items-center justify-center">
                {tile.icon}
              </View>
              <Text className="text-base font-bold text-navy leading-5">
                {tile.title}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      {/* Recently Viewed Medicines */}
      <SurfaceCard className="gap-3">
        <View className="flex-row items-center justify-between">
          <Text className="text-lg font-bold text-navy">
            Recently Viewed Medicines
          </Text>
          <Pressable onPress={() => router.push('/(patient)/medicines')}>
            <Text className="text-base font-semibold text-primary-dark">
              See All
            </Text>
          </Pressable>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="flex-row gap-2.5"
        >
          {recentMedicines.map((med) => (
            <Pressable
              key={med.id}
              onPress={() =>
                router.push({
                  pathname: '/(patient)/medicines',
                  params: { openId: med.id, q: med.brandName },
                })
              }
              className="w-48 bg-canvas border border-surface-border rounded-xl p-3 gap-1.5"
            >
              <Text className="text-base font-bold text-navy" numberOfLines={1}>
                {med.brandName}
              </Text>
              <Text className="text-base text-slate-600" numberOfLines={1}>
                {med.genericSalt}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </SurfaceCard>

      {/* Popular Medicine Searches */}
      <SurfaceCard className="gap-2.5">
        <Text className="text-lg font-bold text-navy">
          Popular Medicine Searches
        </Text>
        <View className="flex-row flex-wrap gap-2">
          {POPULAR_SEARCHES.map((term) => (
            <Pressable
              key={term}
              onPress={() => setSearchQuery(term)}
              className="min-h-[42px] bg-mint border border-primary-border px-3.5 rounded-full items-center justify-center"
            >
              <Text className="text-base font-semibold text-navy">{term}</Text>
            </Pressable>
          ))}
        </View>
      </SurfaceCard>

      {/* Recommended Medical Specialists */}
      <SurfaceCard className="gap-3">
        <View className="flex-row items-center justify-between">
          <Text className="text-lg font-bold text-navy">
            Recommended Specialists
          </Text>
          <Pressable onPress={() => router.push('/(patient)/doctors')}>
            <Text className="text-base font-semibold text-primary-dark">
              Browse
            </Text>
          </Pressable>
        </View>

        {verifiedDoctors.slice(0, 2).map((doc) => (
          <Pressable
            key={doc.id}
            onPress={() =>
              router.push({
                pathname: '/(patient)/doctor/[id]',
                params: { id: doc.id },
              })
            }
            className="bg-canvas border border-surface-border rounded-xl p-3 flex-row items-center justify-between gap-3"
          >
            <View className="flex-1">
              <Text className="text-base font-bold text-navy">{doc.name}</Text>
              <Text className="text-base text-slate-600">
                {doc.specialty} • ₹{doc.consultationFee}
              </Text>
            </View>
            <View className="flex-row items-center gap-1 bg-soft-orange-bg px-2.5 py-1 rounded-full">
              <Star size={14} color="#D97706" fill="#F59E0B" />
              <Text className="text-base font-bold text-navy">
                {doc.rating.toFixed(1)}
              </Text>
            </View>
          </Pressable>
        ))}
      </SurfaceCard>

      {/* Upcoming Appointments */}
      <SurfaceCard className="gap-3">
        <View className="flex-row items-center justify-between">
          <Text className="text-lg font-bold text-navy">
            Upcoming Appointments
          </Text>
          <Pressable onPress={() => router.push('/(patient)/appointments')}>
            <Text className="text-base font-semibold text-primary-dark">
              Manage
            </Text>
          </Pressable>
        </View>

        {appointments.length > 0 ? (
          appointments.slice(0, 2).map((apt) => (
            <View
              key={apt.id}
              className="bg-mint border border-primary-border rounded-xl p-3 gap-1"
            >
              <Text className="text-base font-bold text-navy">
                {apt.doctorName} ({apt.specialty})
              </Text>
              <Text className="text-base text-primary-dark">
                {formatReadableDate(apt.appointmentDate)} • {apt.timeSlot} •{' '}
                {apt.status.toUpperCase()}
              </Text>
            </View>
          ))
        ) : (
          <Text className="text-base text-slate-600">
            No upcoming appointments booked. Tap Find Doctors to schedule a visit.
          </Text>
        )}
      </SurfaceCard>

      {/* Recently Uploaded Reports */}
      <SurfaceCard className="gap-3">
        <View className="flex-row items-center justify-between">
          <Text className="text-lg font-bold text-navy">
            Recently Uploaded Reports
          </Text>
          <Pressable onPress={() => router.push('/(patient)/locker')}>
            <Text className="text-base font-semibold text-primary-dark">
              Open Vault
            </Text>
          </Pressable>
        </View>

        {recentReports.map((doc) => (
          <Pressable
            key={doc.id}
            onPress={() => router.push('/(patient)/locker')}
            className="bg-canvas border border-surface-border rounded-xl p-3 flex-row items-center justify-between gap-2"
          >
            <View className="flex-1">
              <Text className="text-base font-bold text-navy" numberOfLines={1}>
                {doc.title}
              </Text>
              <Text className="text-base text-slate-600">
                {doc.issuerName} • {formatReadableDate(doc.documentDate)}
              </Text>
            </View>
            <ChevronRight size={20} color={THEME_COLORS.textMuted} />
          </Pressable>
        ))}
      </SurfaceCard>

      {/* Health Information & Educational Articles (Disease Explorer) */}
      <SurfaceCard className="gap-3">
        <View className="flex-row items-center justify-between">
          <View className="flex-row items-center gap-2">
            <BookOpen size={20} color={THEME_COLORS.navy} />
            <Text className="text-lg font-bold text-navy">
              Health &amp; Disease Guides
            </Text>
          </View>
          <Pressable onPress={() => router.push('/(patient)/diseases')}>
            <Text className="text-base font-semibold text-primary-dark">
              Explore All
            </Text>
          </Pressable>
        </View>

        {FALLBACK_DISEASES.slice(0, 2).map((disease) => (
          <Pressable
            key={disease.id}
            onPress={() =>
              router.push({
                pathname: '/(patient)/disease/[id]',
                params: { id: disease.id },
              })
            }
            className="bg-canvas border border-surface-border rounded-xl p-3.5 flex-row items-center justify-between gap-3"
          >
            <View className="flex-row items-center gap-2.5 flex-1">
              <Activity size={20} color={THEME_COLORS.primaryDark} />
              <View className="flex-1">
                <Text className="text-base font-bold text-navy">
                  {disease.name}
                </Text>
                <Text className="text-base text-slate-600" numberOfLines={1}>
                  {disease.overview}
                </Text>
              </View>
            </View>
            <ChevronRight size={20} color={THEME_COLORS.textMuted} />
          </Pressable>
        ))}
      </SurfaceCard>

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
