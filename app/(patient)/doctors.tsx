import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import {
  BadgeCheck,
  Building2,
  CalendarCheck2,
  CheckCircle2,
  Clock3,
  List,
  Map as MapIcon,
  MapPin,
  Navigation,
  Search,
  SlidersHorizontal,
  Star,
  Stethoscope,
  UserRound,
  Video,
  X,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Linking,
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

import {
  FormField,
  PrimaryButton,
  ScreenContainer,
  SurfaceCard,
  THEME_COLORS,
} from '@/components/carevault-ui';
import { AppCard, EmptyState, StatusBadge } from '@/components/ui';
import { ClinicMapView } from '@/components/clinic-map-view';
import { useAuth } from '@/context/auth-context';
import { useFamily } from '@/context/family-context';
import {
  type AppointmentRecord,
  buildGoogleMapsDirectionsUrl,
  createAppointment,
  type DoctorAvailability,
  type DoctorGender,
  type DoctorProfile,
  fetchBookedSlotsForDoctorDate,
  fetchDoctorProfiles,
  type TimeOfDaySlot,
} from '@/lib/doctors';
import {
  pushNotification,
  savePatientAppointmentEntry,
} from '@/lib/ecosystem-store';
import { isSupabaseConfigured, supabase } from '../../services/supabase';

type DistanceLimit = 'All' | 5 | 15 | 25;

export default function PatientDoctorsScreen() {
  const router = useRouter();
  const { user, profile } = useAuth();
  const { seniorMode, bodyTextClass, activeMemberId } = useFamily();
  const params = useLocalSearchParams<{ disease?: string; query?: string }>();
  const incomingFilter =
    typeof params.disease === 'string'
      ? params.disease
      : typeof params.query === 'string'
        ? params.query
        : '';

  const [doctors, setDoctors] = useState<DoctorProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchText, setSearchText] = useState(incomingFilter);
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [selectedMapDoctorId, setSelectedMapDoctorId] = useState<string | null>(
    null
  );

  // Filter Drawer & Quick Filter Bar State
  const [filterVisible, setFilterVisible] = useState(false);
  const [specialtyFilter, setSpecialtyFilter] = useState<string>('All');
  const [availabilityFilter, setAvailabilityFilter] = useState<
    'All' | DoctorAvailability
  >('All');
  const [timeFilter, setTimeFilter] = useState<'All' | TimeOfDaySlot>('All');
  const [genderFilter, setGenderFilter] = useState<'All' | DoctorGender>('All');
  const [distanceFilter, setDistanceFilter] = useState<DistanceLimit>('All');

  // Quick Booking Modal State (1-on-1 Video Call vs In-Clinic Visit)
  const [bookingDoctor, setBookingDoctor] = useState<DoctorProfile | null>(
    null
  );
  const [consultationType, setConsultationType] = useState<'video' | 'clinic'>(
    'video'
  );
  const [bookingSlot, setBookingSlot] = useState('10:30 AM');
  const [bookingReason, setBookingReason] = useState('');
  const [shareLocker, setShareLocker] = useState(true);
  const [bookingLoading, setBookingLoading] = useState(false);
  const [quickConfirmed, setQuickConfirmed] =
    useState<AppointmentRecord | null>(null);
  const [quickBookedSlots, setQuickBookedSlots] = useState<string[]>([]);
  const [quickBookError, setQuickBookError] = useState<string | null>(null);

  useEffect(() => {
    if (!incomingFilter) return;
    let active = true;
    queueMicrotask(() => {
      if (active) setSearchText(incomingFilter);
    });
    return () => {
      active = false;
    };
  }, [incomingFilter]);

  const loadVerifiedDoctors = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    const { doctors: loaded } = await fetchDoctorProfiles();
    setDoctors(loaded);
    setSelectedMapDoctorId((prev) =>
      prev && loaded.some((d) => d.id === prev)
        ? prev
        : (loaded[0]?.id ?? null)
    );
    setLoading(false);
    setRefreshing(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadVerifiedDoctors(doctors.length === 0);

      if (!isSupabaseConfigured) {
        return undefined;
      }

      const channel = supabase
        .channel('public:doctor_applications')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'doctor_applications' },
          () => {
            void loadVerifiedDoctors(false);
          }
        )
        .subscribe();

      return () => {
        void supabase.removeChannel(channel);
      };
    }, [doctors.length, loadVerifiedDoctors])
  );

  async function handleRefresh() {
    setRefreshing(true);
    await loadVerifiedDoctors(false);
  }

  const specialtyOptions = useMemo(() => {
    const unique = Array.from(
      new Set(doctors.map((d) => d.specialty.trim()).filter(Boolean))
    );
    return ['All', ...unique];
  }, [doctors]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (specialtyFilter !== 'All') count += 1;
    if (availabilityFilter !== 'All') count += 1;
    if (timeFilter !== 'All') count += 1;
    if (genderFilter !== 'All') count += 1;
    if (distanceFilter !== 'All') count += 1;
    return count;
  }, [
    specialtyFilter,
    availabilityFilter,
    timeFilter,
    genderFilter,
    distanceFilter,
  ]);

  const filteredDoctors = useMemo(() => {
    const q = searchText.trim().toLowerCase();

    return doctors.filter((doc) => {
      if (
        specialtyFilter !== 'All' &&
        doc.specialty.toLowerCase() !== specialtyFilter.toLowerCase()
      ) {
        return false;
      }
      if (
        availabilityFilter !== 'All' &&
        doc.availability !== availabilityFilter
      ) {
        return false;
      }
      if (timeFilter !== 'All' && !doc.timeOfDay.includes(timeFilter)) {
        return false;
      }
      if (genderFilter !== 'All' && doc.gender !== genderFilter) {
        return false;
      }
      if (distanceFilter !== 'All' && doc.distanceKm > distanceFilter) {
        return false;
      }

      if (!q) return true;
      return (
        doc.name.toLowerCase().includes(q) ||
        doc.specialty.toLowerCase().includes(q) ||
        doc.clinicName.toLowerCase().includes(q) ||
        doc.knownFor.some((item) => item.toLowerCase().includes(q))
      );
    });
  }, [
    doctors,
    searchText,
    specialtyFilter,
    availabilityFilter,
    timeFilter,
    genderFilter,
    distanceFilter,
  ]);

  const selectedMapDoctor = useMemo(() => {
    return (
      filteredDoctors.find((d) => d.id === selectedMapDoctorId) ??
      filteredDoctors[0] ??
      null
    );
  }, [filteredDoctors, selectedMapDoctorId]);

  function openDoctorProfile(doctorId: string) {
    router.push({
      pathname: '/(patient)/doctor/[id]',
      params: { id: doctorId },
    });
  }

  function resetAllFilters() {
    setSpecialtyFilter('All');
    setAvailabilityFilter('All');
    setTimeFilter('All');
    setGenderFilter('All');
    setDistanceFilter('All');
    setSearchText('');
  }

  function openQuickBookModal(doc: DoctorProfile) {
    setBookingDoctor(doc);
    setConsultationType('video');
    setBookingSlot('10:30 AM');
    setBookingReason('');
    setQuickConfirmed(null);
    setQuickBookError(null);
    const todayIso = new Date().toISOString().split('T')[0];
    void fetchBookedSlotsForDoctorDate(doc.id, todayIso).then((taken) => {
      setQuickBookedSlots(taken);
      const firstOpen = ['10:30 AM', '12:00 PM', '05:00 PM', '06:30 PM'].find(
        (s) => !taken.includes(s)
      );
      if (firstOpen) setBookingSlot(firstOpen);
    });
  }

  async function handleConfirmQuickBooking() {
    if (!bookingDoctor) return;
    setBookingLoading(true);
    setQuickBookError(null);
    try {
      const todayIso = new Date().toISOString().split('T')[0];
      const created = await createAppointment({
        doctorId: bookingDoctor.id,
        doctorName: bookingDoctor.name,
        specialty: bookingDoctor.specialty,
        clinicName: bookingDoctor.clinicName,
        doctorRegNo: bookingDoctor.registrationNumber,
        patientId: user?.id ?? null,
        patientEmail: user?.email ?? null,
        patientName: profile?.full_name ?? 'Patient',
        familyMemberSlug: activeMemberId,
        appointmentDate: todayIso,
        timeSlot: bookingSlot,
        visitType: consultationType,
        reason: bookingReason.trim() || 'General Consultation',
        historyAccessGranted: shareLocker,
      });

      if (created.conflict) {
        const refreshed = await fetchBookedSlotsForDoctorDate(bookingDoctor.id, todayIso);
        setQuickBookedSlots(refreshed);
        setQuickBookError(
          created.error || `${bookingSlot} is already booked. Choose another slot.`
        );
        return;
      }

      await savePatientAppointmentEntry(
        {
          id: created.id,
          doctorId: bookingDoctor.id,
          doctorName: bookingDoctor.name,
          doctorRegNo: bookingDoctor.registrationNumber,
          specialty: bookingDoctor.specialty,
          clinicName: bookingDoctor.clinicName,
          appointmentDate: todayIso,
          timeSlot: bookingSlot,
          visitType: consultationType,
          consultationType,
          videoRoomId: created.videoRoomId,
          videoCallStatus: created.videoCallStatus,
          reason: bookingReason.trim() || 'General Consultation',
          tokenNumber: created.tokenNumber,
          status: created.syncedToSupabase ? 'confirmed' : 'pending_sync',
          reminderEnabled: true,
          historyAccessGranted: shareLocker,
          createdAt: new Date().toISOString(),
        },
        {
          userId: user?.id ?? null,
          email: user?.email ?? null,
          fullName: profile?.full_name ?? 'Patient',
          skipRemoteInsert: created.syncedToSupabase,
        }
      );

      if (created.syncedToSupabase) {
        const refreshed = await fetchBookedSlotsForDoctorDate(bookingDoctor.id, todayIso);
        setQuickBookedSlots(refreshed);
        await pushNotification({
          title:
            consultationType === 'video'
              ? 'Video Consultation Booked'
              : 'Clinic Appointment Booked',
          body: `Scheduled ${
            consultationType === 'video' ? '1-on-1 Video Call' : 'Clinic Visit'
          } with ${bookingDoctor.name} at ${bookingSlot}.`,
          category: 'appointment',
        });
      }

      setQuickConfirmed(created);
    } finally {
      setBookingLoading(false);
    }
  }

  return (
    <ScreenContainer
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void handleRefresh()}
          tintColor={THEME_COLORS.primary}
          colors={[THEME_COLORS.primary, THEME_COLORS.navy]}
        />
      }
    >
      {/* MEDCHOICE Header + List/Map Toggle */}
      <View className="flex-row items-start justify-between gap-3 pb-1">
        <View className="flex-1">
          <Text className="text-base font-bold text-accent tracking-wide">
            MEDCHOICE
          </Text>
          <Text className="text-2xl font-bold text-royal mt-0.5 tracking-tight">
            Find Your Doctor
          </Text>
        </View>

        {/* List / Map View Pill Toggle */}
        <View className="flex-row bg-surface border border-surface-border rounded-full p-1">
          <Pressable
            onPress={() => setViewMode('list')}
            accessibilityRole="button"
            accessibilityLabel="List view"
            className={`min-h-[42px] px-3.5 rounded-full flex-row items-center gap-1.5 ${
              viewMode === 'list' ? 'bg-royal' : 'bg-transparent'
            }`}
          >
            <List
              size={16}
              color={viewMode === 'list' ? '#FFFFFF' : THEME_COLORS.royal}
            />
            <Text
              className={`text-base font-semibold ${
                viewMode === 'list' ? 'text-white' : 'text-royal'
              }`}
            >
              List
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setViewMode('map')}
            accessibilityRole="button"
            accessibilityLabel="Map view"
            className={`min-h-[42px] px-3.5 rounded-full flex-row items-center gap-1.5 ${
              viewMode === 'map' ? 'bg-royal' : 'bg-transparent'
            }`}
          >
            <MapIcon
              size={16}
              color={viewMode === 'map' ? '#FFFFFF' : THEME_COLORS.royal}
            />
            <Text
              className={`text-base font-semibold ${
                viewMode === 'map' ? 'text-white' : 'text-royal'
              }`}
            >
              Map
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Search Bar + Filter Button Row */}
      <View className="flex-row items-center gap-2.5">
        <View
          className={`flex-1 ${
            seniorMode ? 'min-h-[58px] border-2' : 'min-h-[52px] border'
          } bg-surface border-surface-border rounded-2xl px-3.5 flex-row items-center gap-2.5`}
        >
          <Search size={20} color={THEME_COLORS.cyan} />
          <TextInput
            value={searchText}
            onChangeText={setSearchText}
            placeholder="Doctor, specialty, or condition..."
            placeholderTextColor="#64748B"
            returnKeyType="search"
            accessibilityLabel="Search doctors by name, specialty, or condition"
            className={`flex-1 ${
              seniorMode ? 'text-[20px]' : 'text-base'
            } text-slate-900 py-3`}
          />
          {searchText.length > 0 ? (
            <Pressable
              onPress={() => setSearchText('')}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              className="w-8 h-8 rounded-full bg-slate-100 items-center justify-center"
            >
              <X size={16} color={THEME_COLORS.textSecondary} />
            </Pressable>
          ) : null}
        </View>

        <Pressable
          onPress={() => setFilterVisible(true)}
          accessibilityRole="button"
          accessibilityLabel="Open doctor filters"
          className={`min-h-[52px] px-3.5 rounded-2xl border flex-row items-center justify-center gap-1.5 ${
            activeFilterCount > 0
              ? 'bg-royal border-royal'
              : 'bg-surface border-surface-border'
          }`}
        >
          <SlidersHorizontal
            size={20}
            color={activeFilterCount > 0 ? '#FFFFFF' : THEME_COLORS.royal}
          />
          {activeFilterCount > 0 ? (
            <Text className="text-base font-bold text-white">
              {activeFilterCount}
            </Text>
          ) : null}
        </Pressable>
      </View>

      {/* Specialty, Distance & Availability Quick Filters */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          paddingVertical: 2,
          paddingRight: 12,
        }}
      >
        <Pressable
          onPress={() =>
            setAvailabilityFilter((prev) => (prev === 'ASAP' ? 'All' : 'ASAP'))
          }
          style={{ flexShrink: 0, paddingHorizontal: 14 }}
          className={`min-h-[42px] rounded-full border items-center justify-center ${
            availabilityFilter === 'ASAP'
              ? 'bg-[#0D9488] border-[#0D9488]'
              : 'bg-surface border-surface-border'
          }`}
        >
          <Text
            className={`text-sm font-bold ${
              availabilityFilter === 'ASAP' ? 'text-white' : 'text-[#0F294A]'
            }`}
          >
            Available ASAP
          </Text>
        </Pressable>

        <Pressable
          onPress={() =>
            setDistanceFilter((prev) =>
              prev === 5 ? 15 : prev === 15 ? 'All' : 5
            )
          }
          style={{ flexShrink: 0, paddingHorizontal: 14 }}
          className={`min-h-[42px] rounded-full border items-center justify-center ${
            distanceFilter !== 'All'
              ? 'bg-[#0F294A] border-[#0F294A]'
              : 'bg-surface border-surface-border'
          }`}
        >
          <Text
            className={`text-sm font-bold ${
              distanceFilter !== 'All' ? 'text-white' : 'text-[#0F294A]'
            }`}
          >
            {distanceFilter === 'All'
              ? 'Distance: Any'
              : `Within ${distanceFilter} km`}
          </Text>
        </Pressable>

        {specialtyOptions.map((spec) => {
          const active = specialtyFilter === spec;
          return (
            <Pressable
              key={`spec-${spec}`}
              onPress={() => setSpecialtyFilter(spec)}
              style={{ flexShrink: 0, paddingHorizontal: 14 }}
              className={`min-h-[42px] rounded-full border items-center justify-center ${
                active
                  ? 'bg-[#0F294A] border-[#0F294A]'
                  : 'bg-surface border-surface-border'
              }`}
            >
              <Text
                className={`text-sm font-semibold ${
                  active ? 'text-white' : 'text-slate-700'
                }`}
              >
                {spec === 'All' ? 'All Specialties' : spec}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {loading ? (
        <View className="gap-3">
          {[0, 1].map((idx) => (
            <SurfaceCard key={idx} className="gap-3">
              <View className="h-6 w-48 rounded-lg bg-slate-200" />
              <View className="h-5 w-36 rounded-lg bg-slate-100" />
              <View className="h-12 w-full rounded-xl bg-slate-100" />
            </SurfaceCard>
          ))}
        </View>
      ) : viewMode === 'map' ? (
        /* MAP VIEW WITH FLOATING WHITE BOTTOM CARD */
        <View className="relative rounded-2xl overflow-hidden">
          <ClinicMapView
            doctors={filteredDoctors}
            selectedDoctorId={selectedMapDoctor?.id}
            onSelectDoctor={(doc) => setSelectedMapDoctorId(doc.id)}
            height={470}
          />

          {selectedMapDoctor ? (
            <View
              style={{
                position: 'absolute',
                left: 12,
                right: 12,
                bottom: 12,
              }}
              className="bg-surface border border-surface-border rounded-2xl p-4 gap-3 shadow-sm"
            >
              <View className="flex-row items-start gap-3">
                <View className="w-14 h-14 rounded-2xl bg-accent-soft border border-accent-border items-center justify-center">
                  <UserRound size={28} color={THEME_COLORS.royal} />
                </View>

                <View className="flex-1 gap-0.5">
                  <View className="flex-row items-center justify-between gap-2">
                    <Text
                      numberOfLines={1}
                      className="text-lg font-bold text-royal flex-1"
                    >
                      {selectedMapDoctor.name}
                    </Text>
                    <View className="flex-row items-center gap-1 bg-soft-orange-bg px-2.5 py-0.5 rounded-full">
                      <Star size={14} color="#D97706" fill="#F59E0B" />
                      <Text className="text-base font-bold text-royal">
                        {selectedMapDoctor.rating.toFixed(1)}
                      </Text>
                    </View>
                  </View>

                  <Text className="text-base font-medium text-accent">
                    {selectedMapDoctor.specialty} • ₹{selectedMapDoctor.consultationFee}
                  </Text>

                  <View className="flex-row items-center gap-1.5 mt-0.5">
                    <MapPin size={15} color={THEME_COLORS.textMuted} />
                    <Text
                      numberOfLines={1}
                      className="flex-1 text-base text-slate-600"
                    >
                      {selectedMapDoctor.clinicAddress}
                    </Text>
                  </View>
                </View>
              </View>

              <View className="flex-row gap-2">
                <PrimaryButton
                  label="Directions"
                  variant="outline"
                  icon={<Navigation size={17} color={THEME_COLORS.navy} />}
                  onPress={() =>
                    void Linking.openURL(
                      buildGoogleMapsDirectionsUrl({
                        googleMapsUrl: selectedMapDoctor.googleMapsUrl,
                        latitude: selectedMapDoctor.hasGpsCoordinates
                          ? selectedMapDoctor.latitude
                          : null,
                        longitude: selectedMapDoctor.hasGpsCoordinates
                          ? selectedMapDoctor.longitude
                          : null,
                        clinicName: selectedMapDoctor.clinicName,
                        clinicAddress: selectedMapDoctor.clinicAddress,
                        city: selectedMapDoctor.city,
                      })
                    )
                  }
                  className="flex-1"
                />
                <PrimaryButton
                  label="Check Availability"
                  variant="primary"
                  onPress={() => openDoctorProfile(selectedMapDoctor.id)}
                  className="flex-1"
                />
              </View>
            </View>
          ) : null}
        </View>
      ) : (
        <View className="gap-3">
          {filteredDoctors.map((doc) => {
            const nextSlotLabel =
              doc.availability === 'ASAP'
                ? `Next Slot: Today • ${doc.timeOfDay[0] || 'Morning'} (10:30 AM)`
                : doc.timeOfDay[0]
                  ? `Next Slot: ${doc.timeOfDay[0]} • ${doc.timings}`
                  : doc.timings;

            return (
              <AppCard key={doc.id} level="primary">
                {/* Verified Medical Council Registration Badge + Name + Qualification + Fee */}
                <View className="flex-row items-start justify-between gap-3">
                  <View className="flex-1 gap-1.5">
                    <View className="flex-row items-center flex-wrap gap-2">
                      <StatusBadge
                        label={
                          doc.registrationNumber
                            ? `Reg. ${doc.registrationNumber}`
                            : 'Verified Medical Reg.'
                        }
                        variant="verified"
                        icon={<BadgeCheck size={14} color="#0B6B5F" />}
                      />
                      <StatusBadge
                        label={doc.availability}
                        variant={doc.availability === 'ASAP' ? 'otc' : 'pending'}
                      />
                    </View>

                    <Text className="text-xl font-extrabold text-[#0F294A] mt-0.5">
                      {doc.name}
                    </Text>
                    <Text className={`${bodyTextClass} font-semibold text-slate-700`}>
                      {doc.degrees} • {doc.specialty}
                    </Text>
                  </View>

                  <View className="items-end bg-mint border border-primary-border rounded-xl px-3 py-2">
                    <Text className="text-xs font-bold text-slate-500">Fee</Text>
                    <Text className="text-lg font-extrabold text-[#0F294A]">
                      ₹{doc.consultationFee}
                    </Text>
                  </View>
                </View>

                {/* Next Available Slot Highlight */}
                <View className="bg-[#E9F8F6] border border-[#9EECE2] rounded-xl px-3 py-2 flex-row items-center gap-2">
                  <Clock3 size={16} color="#0D9488" />
                  <Text className="text-sm font-bold text-[#0F294A] flex-1">
                    {nextSlotLabel}
                  </Text>
                </View>

                {/* Known For Disease/Condition Pills */}
                <View className="gap-1.5">
                  <Text className="text-sm font-bold text-slate-600">
                    Known For
                  </Text>
                  <View className="flex-row flex-wrap gap-1.5">
                    {doc.knownFor.map((condition) => (
                      <StatusBadge
                        key={condition}
                        label={condition}
                        variant="neutral"
                      />
                    ))}
                  </View>
                </View>

                {/* Clinic Name, Address, City & Rating */}
                <View className="bg-canvas border border-surface-border rounded-xl p-3 gap-2">
                  <View className="flex-row items-center gap-2">
                    <Building2 size={18} color="#0D9488" />
                    <Text className="flex-1 text-base font-semibold text-slate-800">
                      {doc.clinicName}
                    </Text>
                  </View>
                  <View className="flex-row items-start gap-2">
                    <MapPin size={17} color="#0F294A" />
                    <Text className="flex-1 text-base text-slate-600 leading-5">
                      {doc.clinicAddress}
                      {doc.city &&
                      !doc.clinicAddress
                        .toLowerCase()
                        .includes(doc.city.toLowerCase())
                        ? `, ${doc.city}`
                        : ''}
                    </Text>
                  </View>
                  <View className="flex-row items-center justify-between gap-2">
                    <View className="flex-row items-center gap-1.5">
                      <Star size={17} color="#D97706" fill="#F59E0B" />
                      <Text className="text-base font-semibold text-slate-800">
                        {doc.rating.toFixed(1)}
                      </Text>
                      <Text className="text-base text-slate-600">
                        ({doc.reviewCount} reviews)
                      </Text>
                    </View>
                    <Text className="text-sm font-semibold text-slate-600">
                      {doc.city || doc.distanceLabel}
                    </Text>
                  </View>
                </View>

                <View className="flex-row gap-2">
                  <PrimaryButton
                    label="Directions"
                    variant="outline"
                    icon={<Navigation size={17} color={THEME_COLORS.navy} />}
                    onPress={() =>
                      void Linking.openURL(
                        buildGoogleMapsDirectionsUrl({
                          googleMapsUrl: doc.googleMapsUrl,
                          latitude: doc.hasGpsCoordinates ? doc.latitude : null,
                          longitude: doc.hasGpsCoordinates ? doc.longitude : null,
                          clinicName: doc.clinicName,
                          clinicAddress: doc.clinicAddress,
                          city: doc.city,
                        })
                      )
                    }
                    className="flex-1"
                  />
                  <PrimaryButton
                    label="Quick Book"
                    variant="primary"
                    icon={<Video size={17} color={THEME_COLORS.navy} />}
                    onPress={() => openQuickBookModal(doc)}
                    className="flex-1"
                  />
                </View>
                <PrimaryButton
                  label="View Profile & Slots"
                  variant="outline"
                  onPress={() => openDoctorProfile(doc.id)}
                />
              </AppCard>
            );
          })}

          {filteredDoctors.length === 0 ? (
            <EmptyState
              icon={<Stethoscope size={26} color="#0D9488" />}
              title="No Matching Doctors Found"
              description="No verified doctors match your active specialty, distance, or availability filters right now."
              actionLabel={
                activeFilterCount > 0 || searchText.trim().length > 0
                  ? 'Reset All Filters'
                  : 'Refresh Directory'
              }
              onActionPress={() => {
                if (activeFilterCount > 0 || searchText.trim().length > 0) {
                  resetAllFilters();
                } else {
                  void handleRefresh();
                }
              }}
            />
          ) : null}
        </View>
      )}

      {/* Filter Modal / Drawer */}
      <Modal
        visible={filterVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setFilterVisible(false)}
      >
        <SafeAreaView edges={['top', 'bottom']} className="flex-1 bg-canvas">
          <View className="px-4 pt-3 pb-3 flex-row items-center justify-between border-b border-surface-border bg-surface">
            <Text className="text-xl font-bold text-royal">Filter Doctors</Text>
            <Pressable
              onPress={() => setFilterVisible(false)}
              className="w-11 h-11 rounded-full bg-slate-100 items-center justify-center"
            >
              <X size={22} color={THEME_COLORS.royal} />
            </Pressable>
          </View>

          <ScrollView contentContainerClassName="p-4 gap-4">
            {/* Specialty */}
            <SurfaceCard className="gap-2.5">
              <Text className="text-lg font-bold text-royal">Specialty</Text>
              <View className="flex-row flex-wrap gap-2">
                {specialtyOptions.map((option) => {
                  const active = specialtyFilter === option;
                  return (
                    <Pressable
                      key={`modal-spec-${option}`}
                      onPress={() => setSpecialtyFilter(option)}
                      className={`min-h-[46px] px-4 rounded-full border items-center justify-center ${
                        active
                          ? 'bg-primary border-primary'
                          : 'bg-canvas border-surface-border'
                      }`}
                    >
                      <Text
                        className={`text-base font-semibold ${
                          active ? 'text-white' : 'text-royal'
                        }`}
                      >
                        {option}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </SurfaceCard>

            {/* Availability */}
            <SurfaceCard className="gap-2.5">
              <Text className="text-lg font-bold text-royal">Availability</Text>
              <View className="flex-row flex-wrap gap-2">
                {(['All', 'ASAP', 'Flexible'] as const).map((option) => {
                  const active = availabilityFilter === option;
                  return (
                    <Pressable
                      key={option}
                      onPress={() => setAvailabilityFilter(option)}
                      className={`min-h-[46px] px-4 rounded-full border items-center justify-center ${
                        active
                          ? 'bg-primary border-primary'
                          : 'bg-canvas border-surface-border'
                      }`}
                    >
                      <Text
                        className={`text-base font-semibold ${
                          active ? 'text-white' : 'text-royal'
                        }`}
                      >
                        {option}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </SurfaceCard>

            {/* Time of Day */}
            <SurfaceCard className="gap-2.5">
              <Text className="text-lg font-bold text-royal">Time of Day</Text>
              <View className="flex-row flex-wrap gap-2">
                {(['All', 'Morning', 'Afternoon', 'Evening'] as const).map(
                  (option) => {
                    const active = timeFilter === option;
                    return (
                      <Pressable
                        key={option}
                        onPress={() => setTimeFilter(option)}
                        className={`min-h-[46px] px-4 rounded-full border items-center justify-center ${
                          active
                            ? 'bg-primary border-primary'
                            : 'bg-canvas border-surface-border'
                        }`}
                      >
                        <Text
                          className={`text-base font-semibold ${
                            active ? 'text-white' : 'text-royal'
                          }`}
                        >
                          {option}
                        </Text>
                      </Pressable>
                    );
                  }
                )}
              </View>
            </SurfaceCard>

            {/* Doctor Gender */}
            <SurfaceCard className="gap-2.5">
              <Text className="text-lg font-bold text-royal">
                Doctor Gender
              </Text>
              <View className="flex-row flex-wrap gap-2">
                {(['All', 'Male', 'Female'] as const).map((option) => {
                  const active = genderFilter === option;
                  return (
                    <Pressable
                      key={option}
                      onPress={() => setGenderFilter(option)}
                      className={`min-h-[46px] px-4 rounded-full border items-center justify-center ${
                        active
                          ? 'bg-primary border-primary'
                          : 'bg-canvas border-surface-border'
                      }`}
                    >
                      <Text
                        className={`text-base font-semibold ${
                          active ? 'text-white' : 'text-royal'
                        }`}
                      >
                        {option}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </SurfaceCard>

            {/* Distance */}
            <SurfaceCard className="gap-2.5">
              <Text className="text-lg font-bold text-royal">Distance</Text>
              <View className="flex-row flex-wrap gap-2">
                {(['All', 5, 15, 25] as const).map((option) => {
                  const active = distanceFilter === option;
                  return (
                    <Pressable
                      key={String(option)}
                      onPress={() => setDistanceFilter(option)}
                      className={`min-h-[46px] px-4 rounded-full border items-center justify-center ${
                        active
                          ? 'bg-primary border-primary'
                          : 'bg-canvas border-surface-border'
                      }`}
                    >
                      <Text
                        className={`text-base font-semibold ${
                          active ? 'text-white' : 'text-royal'
                        }`}
                      >
                        {option === 'All' ? 'Any Distance' : `Within ${option} km`}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </SurfaceCard>
          </ScrollView>

          <View className="bg-surface border-t border-surface-border px-4 py-3 flex-row gap-3">
            <PrimaryButton
              label="Reset"
              variant="outline"
              onPress={resetAllFilters}
              className="flex-1"
            />
            <PrimaryButton
              label={`Show ${filteredDoctors.length} Doctors`}
              variant="primary"
              onPress={() => setFilterVisible(false)}
              className="flex-1"
            />
          </View>
        </SafeAreaView>
      </Modal>

      {/* Quick Book Modal: 1-on-1 Video Call vs In-Clinic Visit */}
      <Modal
        visible={Boolean(bookingDoctor)}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setBookingDoctor(null)}
      >
        <SafeAreaView edges={['top', 'bottom']} className="flex-1 bg-canvas">
          <View className="px-4 pt-3 pb-3 flex-row items-center justify-between border-b border-surface-border bg-surface">
            <View className="flex-1 pr-2">
              <Text className="text-xl font-bold text-navy" numberOfLines={1}>
                Book {bookingDoctor?.name}
              </Text>
              <Text className="text-base text-slate-600" numberOfLines={1}>
                {bookingDoctor?.specialty} • ₹{bookingDoctor?.consultationFee}
              </Text>
            </View>
            <Pressable
              onPress={() => setBookingDoctor(null)}
              className="w-11 h-11 rounded-full bg-slate-100 items-center justify-center"
            >
              <X size={22} color={THEME_COLORS.navy} />
            </Pressable>
          </View>

          <ScrollView contentContainerClassName="p-4 gap-4">
            {quickConfirmed ? (
              <SurfaceCard
                className={
                  quickConfirmed.syncedToSupabase
                    ? 'bg-benefit-bg border-benefit-border gap-3'
                    : 'bg-soft-orange-bg border-soft-orange-border gap-3'
                }
              >
                <View className="flex-row items-center gap-2">
                  <CheckCircle2
                    size={24}
                    color={
                      quickConfirmed.syncedToSupabase
                        ? THEME_COLORS.benefitText
                        : THEME_COLORS.softOrangeText
                    }
                  />
                  <Text
                    className={`text-xl font-bold ${
                      quickConfirmed.syncedToSupabase
                        ? 'text-benefit-text'
                        : 'text-soft-orange-text'
                    }`}
                  >
                    {quickConfirmed.syncedToSupabase
                      ? 'Booking Confirmed'
                      : 'Saved Offline — Pending Sync'}
                  </Text>
                </View>
                <Text
                  className={`text-base leading-6 ${
                    quickConfirmed.syncedToSupabase
                      ? 'text-benefit-text'
                      : 'text-soft-orange-text'
                  }`}
                >
                  {!quickConfirmed.syncedToSupabase
                    ? quickConfirmed.error ||
                      'We could not reach the booking server. This slot is NOT confirmed yet.'
                    : quickConfirmed.visitType === 'video'
                      ? `1-on-1 Video Room created (${quickConfirmed.videoRoomId}). Join anytime when your slot starts.`
                      : `In-Clinic Token #${quickConfirmed.tokenNumber ?? 1} confirmed for ${bookingSlot}.`}
                </Text>
                {quickConfirmed.visitType === 'video' &&
                quickConfirmed.syncedToSupabase ? (
                  <PrimaryButton
                    label="Enter 1-on-1 Video Room"
                    icon={<Video size={19} color={THEME_COLORS.navy} />}
                    onPress={() => {
                      const aptId = quickConfirmed.id;
                      setBookingDoctor(null);
                      router.push(`/consultation/${aptId}` as never);
                    }}
                  />
                ) : (
                  <PrimaryButton
                    label="View My Appointments"
                    onPress={() => {
                      setBookingDoctor(null);
                      router.push('/(patient)/appointments');
                    }}
                  />
                )}
              </SurfaceCard>
            ) : (
              <SurfaceCard className="gap-4">
                <Text className="text-base font-bold text-navy">
                  Select Consultation Type
                </Text>
                <View className="flex-row bg-canvas border border-surface-border rounded-2xl p-1.5 gap-1.5">
                  <Pressable
                    onPress={() => setConsultationType('video')}
                    className={`flex-1 min-h-[48px] rounded-xl flex-row items-center justify-center gap-2 ${
                      consultationType === 'video' ? 'bg-navy' : 'bg-transparent'
                    }`}
                  >
                    <Video
                      size={18}
                      color={
                        consultationType === 'video'
                          ? '#FFFFFF'
                          : THEME_COLORS.navy
                      }
                    />
                    <Text
                      className={`text-base font-bold ${
                        consultationType === 'video'
                          ? 'text-white'
                          : 'text-navy'
                      }`}
                    >
                      1-on-1 Video Call
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setConsultationType('clinic')}
                    className={`flex-1 min-h-[48px] rounded-xl flex-row items-center justify-center gap-2 ${
                      consultationType === 'clinic' ? 'bg-navy' : 'bg-transparent'
                    }`}
                  >
                    <Building2
                      size={18}
                      color={
                        consultationType === 'clinic'
                          ? '#FFFFFF'
                          : THEME_COLORS.navy
                      }
                    />
                    <Text
                      className={`text-base font-bold ${
                        consultationType === 'clinic'
                          ? 'text-white'
                          : 'text-navy'
                      }`}
                    >
                      In-Clinic Visit
                    </Text>
                  </Pressable>
                </View>

                <View className="gap-2">
                  <Text className="text-base font-bold text-navy">
                    Select Time Slot (Today)
                  </Text>
                  <View className="flex-row flex-wrap gap-2">
                    {['10:30 AM', '12:00 PM', '05:00 PM', '06:30 PM'].map(
                      (slot) => {
                        const taken = quickBookedSlots.includes(slot);
                        const active = bookingSlot === slot && !taken;
                        return (
                          <Pressable
                            key={slot}
                            disabled={taken}
                            onPress={() => {
                              setBookingSlot(slot);
                              setQuickBookError(null);
                            }}
                            className={`min-h-[44px] px-4 rounded-xl border items-center justify-center ${
                              taken
                                ? 'bg-slate-100 border-slate-200 opacity-60'
                                : active
                                  ? 'bg-primary border-primary'
                                  : 'bg-canvas border-surface-border'
                            }`}
                          >
                            <Text
                              className={`text-base font-bold ${
                                taken
                                  ? 'text-slate-400 line-through'
                                  : active
                                    ? 'text-navy'
                                    : 'text-slate-700'
                              }`}
                            >
                              {taken ? `${slot} (Booked)` : slot}
                            </Text>
                          </Pressable>
                        );
                      }
                    )}
                  </View>
                </View>

                {quickBookError ? (
                  <View className="bg-soft-orange-bg border border-soft-orange-border rounded-xl p-3">
                    <Text className="text-base font-semibold text-soft-orange-text">
                      {quickBookError}
                    </Text>
                  </View>
                ) : null}

                <FormField
                  label="Reason for Consultation (Optional)"
                  placeholder="e.g., Fever since 2 days, report review"
                  value={bookingReason}
                  onChangeText={setBookingReason}
                />

                <View className="bg-canvas border border-surface-border rounded-xl p-3 flex-row items-center justify-between gap-3">
                  <Text className="flex-1 text-base font-medium text-ink leading-5">
                    Share my Health Locker &amp; Allergies with this doctor
                  </Text>
                  <Switch
                    value={shareLocker}
                    onValueChange={setShareLocker}
                    trackColor={{ false: '#CBD5E1', true: '#16C6B1' }}
                    thumbColor="#FFFFFF"
                  />
                </View>

                <PrimaryButton
                  label={`Confirm ${
                    consultationType === 'video' ? 'Video Call' : 'Clinic Visit'
                  } • ₹${bookingDoctor?.consultationFee ?? 500}`}
                  icon={<CalendarCheck2 size={19} color={THEME_COLORS.navy} />}
                  loading={bookingLoading}
                  onPress={() => void handleConfirmQuickBooking()}
                />
              </SurfaceCard>
            )}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </ScreenContainer>
  );
}
