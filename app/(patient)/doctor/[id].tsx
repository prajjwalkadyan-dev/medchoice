import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  BadgeCheck,
  Building2,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  MapPin,
  Navigation,
  Phone,
  ShieldCheck,
  Star,
  UserRound,
  Video,
} from 'lucide-react-native';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Linking,
  Pressable,
  ScrollView,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  FormField,
  PrimaryButton,
  SurfaceCard,
  THEME_COLORS,
} from '@/components/carevault-ui';
import { ClinicMapView } from '@/components/clinic-map-view';
import { useAuth } from '@/context/auth-context';
import { useFamily } from '@/context/family-context';
import {
  type AppointmentRecord,
  buildGoogleMapsDirectionsUrl,
  createAppointment,
  type DoctorProfile,
  fetchBookedSlotsForDoctorDate,
  fetchDoctorById,
} from '@/lib/doctors';
import {
  appendConsentAuditLog,
  isSlotAlreadyBooked,
  pushNotification,
  savePatientAppointmentEntry,
} from '@/lib/ecosystem-store';

interface DateOption {
  iso: string;
  title: string;
  subtitle: string;
}

const TIME_SLOTS = ['10:00 AM', '11:30 AM', '05:00 PM', '06:30 PM'] as const;

function buildBookingDates(): DateOption[] {
  const days: DateOption[] = [];
  const base = new Date();

  for (let offset = 0; offset < 7; offset++) {
    const d = new Date(base);
    d.setDate(base.getDate() + offset);
    const iso = d.toISOString().split('T')[0];
    const weekday = d.toLocaleDateString('en-IN', { weekday: 'short' });
    const monthDay = d.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
    });

    const title =
      offset === 0 ? 'Today' : offset === 1 ? 'Tomorrow' : weekday;

    days.push({
      iso,
      title,
      subtitle: monthDay,
    });
  }

  return days;
}

export default function DoctorDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { session, user, profile } = useAuth();
  const { activeMemberId } = useFamily();
  const doctorId = typeof id === 'string' ? id : '';

  const [doctor, setDoctor] = useState<DoctorProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [bookedSlots, setBookedSlots] = useState<string[]>([]);

  const dateOptions = useMemo(() => buildBookingDates(), []);
  const [selectedDateIso, setSelectedDateIso] = useState(
    dateOptions[0]?.iso ?? ''
  );
  const [selectedSlot, setSelectedSlot] = useState<string>(TIME_SLOTS[0]);
  const [visitType, setVisitType] = useState<'clinic' | 'video'>('clinic');
  const [reason, setReason] = useState('');
  const [slotTakenError, setSlotTakenError] = useState<string | null>(null);
  const [shareHealthLocker, setShareHealthLocker] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [confirmedAppointment, setConfirmedAppointment] =
    useState<AppointmentRecord | null>(null);

  useEffect(() => {
    let active = true;

    async function load() {
      if (!doctorId) {
        setLoading(false);
        return;
      }
      const found = await fetchDoctorById(doctorId);
      if (active) {
        setDoctor(found);
        setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [doctorId]);

  useEffect(() => {
    let active = true;
    async function loadSlots() {
      if (!doctorId || !selectedDateIso) return;
      const taken = await fetchBookedSlotsForDoctorDate(doctorId, selectedDateIso);
      if (active) setBookedSlots(taken);
    }
    void loadSlots();
    return () => {
      active = false;
    };
  }, [doctorId, selectedDateIso]);

  function handleBack() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(patient)/doctors');
    }
  }

  function handleOpenMaps() {
    if (!doctor) return;
    const url = buildGoogleMapsDirectionsUrl({
      googleMapsUrl: doctor.googleMapsUrl,
      latitude: doctor.hasGpsCoordinates ? doctor.latitude : null,
      longitude: doctor.hasGpsCoordinates ? doctor.longitude : null,
      clinicName: doctor.clinicName,
      clinicAddress: doctor.clinicAddress,
      city: doctor.city,
    });
    void Linking.openURL(url);
  }

  function handleCallClinic() {
    if (!doctor) return;
    void Linking.openURL(`tel:${doctor.phone}`);
  }

  const selectedDateLabel = useMemo(() => {
    const found = dateOptions.find((d) => d.iso === selectedDateIso);
    return found ? `${found.title} (${found.subtitle})` : selectedDateIso;
  }, [dateOptions, selectedDateIso]);

  async function handleConfirmAppointment() {
    if (!doctor || !selectedDateIso || !selectedSlot) return;
    setSlotTakenError(null);

    const alreadyBooked = await isSlotAlreadyBooked(
      doctor.id,
      selectedDateIso,
      selectedSlot,
      session?.user?.id ?? null
    );
    if (alreadyBooked) {
      setSlotTakenError(
        `${selectedSlot} on ${selectedDateLabel} is already booked. Please choose another available slot.`
      );
      return;
    }

    setSubmitting(true);
    const created = await createAppointment({
      doctorId: doctor.id,
      doctorName: doctor.name,
      specialty: doctor.specialty,
      clinicName: doctor.clinicName,
      doctorRegNo: doctor.registrationNumber,
      patientId: session?.user?.id ?? null,
      patientEmail: user?.email ?? null,
      patientName: profile?.full_name ?? 'Patient',
      familyMemberSlug: activeMemberId,
      appointmentDate: selectedDateIso,
      timeSlot: selectedSlot,
      visitType,
      reason: reason.trim() || 'General Consultation',
      historyAccessGranted: shareHealthLocker,
    });

    if (created.conflict) {
      const taken = await fetchBookedSlotsForDoctorDate(doctor.id, selectedDateIso);
      setBookedSlots(taken);
      setSubmitting(false);
      setSlotTakenError(
        created.error ||
          `${selectedSlot} on ${selectedDateLabel} was just booked by another patient. Please pick a different time slot.`
      );
      return;
    }

    await savePatientAppointmentEntry(
      {
        id: created.id,
        doctorId: doctor.id,
        doctorName: doctor.name,
        doctorRegNo: doctor.registrationNumber,
        specialty: doctor.specialty,
        clinicName: doctor.clinicName,
        appointmentDate: selectedDateIso,
        timeSlot: selectedSlot,
        visitType,
        consultationType: visitType,
        videoRoomId: created.videoRoomId,
        videoCallStatus: created.videoCallStatus,
        reason: reason.trim() || 'General Consultation',
        tokenNumber: created.tokenNumber,
        status: created.syncedToSupabase ? 'confirmed' : 'pending_sync',
        reminderEnabled: true,
        historyAccessGranted: shareHealthLocker,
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
      const taken = await fetchBookedSlotsForDoctorDate(doctor.id, selectedDateIso);
      setBookedSlots(taken);
      await pushNotification({
        title: 'Appointment Booked',
        body: `Visit with ${doctor.name} scheduled for ${selectedDateLabel} at ${selectedSlot}.`,
        category: 'appointment',
      });
    }

    if (shareHealthLocker && created.syncedToSupabase) {
      await appendConsentAuditLog({
        actor: `${doctor.name} (${doctor.clinicName})`,
        action: 'Consultation record access granted at booking',
        expiryLabel: 'Expires 24h after visit',
      });
    }

    setSubmitting(false);
    setConfirmedAppointment(created);
  }

  return (
    <SafeAreaView edges={['top', 'bottom']} className="flex-1 bg-canvas">
      {/* Top Bar */}
      <View className="px-4 pt-2 pb-2 flex-row items-center justify-between">
        <Pressable
          onPress={handleBack}
          accessibilityRole="button"
          accessibilityLabel="Back to Doctors"
          className="min-h-[48px] flex-row items-center gap-2 pr-4 self-start"
        >
          <ArrowLeft size={22} color={THEME_COLORS.royal} />
          <Text className="text-base font-semibold text-royal">
            Back to Doctors
          </Text>
        </Pressable>
        <Text className="text-base font-bold text-accent">MEDCHOICE</Text>
      </View>

      {loading ? (
        <View className="flex-1 px-4 gap-3">
          <SurfaceCard className="gap-3">
            <View className="h-16 w-16 rounded-2xl bg-slate-200" />
            <View className="h-6 w-48 rounded-lg bg-slate-200" />
            <View className="h-5 w-60 rounded-lg bg-slate-100" />
          </SurfaceCard>
        </View>
      ) : !doctor ? (
        <View className="flex-1 px-4 justify-center">
          <SurfaceCard className="items-center py-8 gap-3">
            <Text className="text-xl font-bold text-royal">
              Doctor profile not found
            </Text>
            <Text className="text-base text-slate-600 text-center">
              Please return to the directory and choose a doctor.
            </Text>
            <PrimaryButton
              label="Browse Doctors"
              variant="primary"
              onPress={() => router.replace('/(patient)/doctors')}
            />
          </SurfaceCard>
        </View>
      ) : (
        <>
          <ScrollView
            className="flex-1"
            contentContainerClassName="px-4 pt-1 pb-6 gap-3"
            showsVerticalScrollIndicator={false}
          >
            {/* Booking Confirmation Card */}
            {confirmedAppointment ? (
              <SurfaceCard
                className={
                  confirmedAppointment.syncedToSupabase
                    ? 'bg-benefit-bg border-benefit-border gap-3'
                    : 'bg-soft-orange-bg border-soft-orange-border gap-3'
                }
              >
                <View className="flex-row items-center gap-2.5">
                  <CheckCircle2
                    size={26}
                    color={
                      confirmedAppointment.syncedToSupabase
                        ? THEME_COLORS.benefitText
                        : THEME_COLORS.softOrangeText
                    }
                  />
                  <Text
                    className={`text-xl font-bold ${
                      confirmedAppointment.syncedToSupabase
                        ? 'text-benefit-text'
                        : 'text-soft-orange-text'
                    }`}
                  >
                    {confirmedAppointment.syncedToSupabase
                      ? 'Appointment Confirmed'
                      : 'Saved Offline — Pending Server Sync'}
                  </Text>
                </View>
                <Text
                  className={`text-base leading-6 ${
                    confirmedAppointment.syncedToSupabase
                      ? 'text-benefit-text'
                      : 'text-soft-orange-text'
                  }`}
                >
                  {confirmedAppointment.syncedToSupabase
                    ? `Your ${
                        confirmedAppointment.visitType === 'video'
                          ? '1-on-1 Video Call'
                          : 'In-Clinic Visit'
                      } with ${doctor.name} is booked for ${selectedDateLabel} at ${
                        confirmedAppointment.timeSlot
                      }.`
                    : confirmedAppointment.error ||
                      'We could not reach the booking server. Your request is queued locally and is NOT yet confirmed by the clinic.'}
                </Text>
                <View
                  className={`bg-surface rounded-xl p-3 gap-1 border ${
                    confirmedAppointment.syncedToSupabase
                      ? 'border-benefit-border'
                      : 'border-soft-orange-border'
                  }`}
                >
                  <Text className="text-base font-semibold text-royal">
                    Health Locker Access:{' '}
                    {confirmedAppointment.historyAccessGranted
                      ? 'Shared for this visit'
                      : 'Private (Not shared)'}
                  </Text>
                  <Text className="text-base text-slate-600">
                    Booking Ref: {confirmedAppointment.id}
                  </Text>
                  {confirmedAppointment.videoRoomId && confirmedAppointment.syncedToSupabase ? (
                    <Text className="text-base text-primary-dark font-medium">
                      Room ID: {confirmedAppointment.videoRoomId}
                    </Text>
                  ) : null}
                </View>
                {confirmedAppointment.visitType === 'video' &&
                confirmedAppointment.syncedToSupabase ? (
                  <PrimaryButton
                    label="Join 1-on-1 Video Consultation"
                    icon={<Video size={19} color={THEME_COLORS.navy} />}
                    onPress={() =>
                      router.push(
                        `/consultation/${confirmedAppointment.id}` as never
                      )
                    }
                  />
                ) : null}
                <PrimaryButton
                  label="Browse More Doctors"
                  variant={
                    confirmedAppointment.visitType === 'video' &&
                    confirmedAppointment.syncedToSupabase
                      ? 'outline'
                      : 'primary'
                  }
                  onPress={() => router.replace('/(patient)/doctors')}
                />
              </SurfaceCard>
            ) : null}

            {/* 1. Soft Blue-Tinted Top Profile Card + 3-Column Stat Row */}
            <View className="bg-accent-soft border border-accent-border rounded-2xl p-4 gap-4">
              <View className="flex-row items-start gap-3.5">
                <View className="w-16 h-16 rounded-2xl bg-surface border border-accent-border items-center justify-center">
                  <UserRound size={32} color={THEME_COLORS.royal} />
                </View>
                <View className="flex-1 gap-1">
                  <Text className="text-2xl font-bold text-royal">
                    {doctor.name}
                  </Text>
                  <Text className="text-base text-slate-700 font-medium">
                    {doctor.degrees} • {doctor.specialty}
                  </Text>
                  <View className="flex-row items-center self-start gap-1.5 bg-surface border border-primary-border px-2.5 py-1 rounded-full mt-1">
                    <BadgeCheck size={16} color={THEME_COLORS.primary} />
                    <Text className="text-base font-semibold text-primary-dark">
                      Reg: {doctor.registrationNumber}
                    </Text>
                  </View>
                </View>
              </View>

              {/* 3-Column Stat Row: Rating | Experience | Reviews */}
              <View className="flex-row gap-2.5">
                <View className="flex-1 bg-surface border border-surface-border rounded-xl p-3 items-center">
                  <View className="flex-row items-center gap-1">
                    <Text className="text-lg font-bold text-royal">
                      {doctor.rating.toFixed(1)}
                    </Text>
                    <Star size={16} color="#D97706" fill="#F59E0B" />
                  </View>
                  <Text className="text-base text-slate-600">Rating</Text>
                </View>

                <View className="flex-1 bg-surface border border-surface-border rounded-xl p-3 items-center">
                  <Text className="text-lg font-bold text-royal">
                    {doctor.experienceYears} Yrs
                  </Text>
                  <Text className="text-base text-slate-600">Experience</Text>
                </View>

                <View className="flex-1 bg-surface border border-surface-border rounded-xl p-3 items-center">
                  <Text className="text-lg font-bold text-royal">
                    {doctor.reviewCount}
                  </Text>
                  <Text className="text-base text-slate-600">Reviews</Text>
                </View>
              </View>
            </View>

            {/* 2. "Book Appointment" Card (In-Person vs Video + Address + Fee + Slots) */}
            <SurfaceCard className="gap-4">
              <View className="flex-row items-center justify-between gap-2">
                <View className="flex-row items-center gap-2">
                  <CalendarCheck2 size={20} color={THEME_COLORS.primary} />
                  <Text className="text-xl font-bold text-royal">
                    Book Appointment
                  </Text>
                </View>
                <View className="bg-primary-soft border border-primary-border px-3 py-1 rounded-full">
                  <Text className="text-base font-bold text-primary-dark">
                    ₹{doctor.consultationFee}
                  </Text>
                </View>
              </View>

              {/* In-Person Clinic vs Video Visit Pill Toggle */}
              <View className="bg-canvas border border-surface-border rounded-2xl p-1.5 flex-row gap-1.5">
                <Pressable
                  onPress={() => {
                    setVisitType('clinic');
                    setConfirmedAppointment(null);
                  }}
                  className={`flex-1 min-h-[48px] rounded-xl flex-row items-center justify-center gap-2 ${
                    visitType === 'clinic' ? 'bg-royal' : 'bg-transparent'
                  }`}
                >
                  <Building2
                    size={18}
                    color={
                      visitType === 'clinic' ? '#FFFFFF' : THEME_COLORS.royal
                    }
                  />
                  <Text
                    className={`text-base font-semibold ${
                      visitType === 'clinic' ? 'text-white' : 'text-royal'
                    }`}
                  >
                    In-Clinic Visit
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    setVisitType('video');
                    setConfirmedAppointment(null);
                  }}
                  className={`flex-1 min-h-[48px] rounded-xl flex-row items-center justify-center gap-2 ${
                    visitType === 'video' ? 'bg-royal' : 'bg-transparent'
                  }`}
                >
                  <Video
                    size={18}
                    color={
                      visitType === 'video' ? '#FFFFFF' : THEME_COLORS.royal
                    }
                  />
                  <Text
                    className={`text-base font-semibold ${
                      visitType === 'video' ? 'text-white' : 'text-royal'
                    }`}
                  >
                    1-on-1 Video Call
                  </Text>
                </Pressable>
              </View>

              {/* Clinic Address + Open in Google Maps & Call Buttons */}
              <View className="bg-canvas border border-surface-border rounded-xl p-3.5 gap-2.5">
                <View className="flex-row items-start gap-2">
                  <MapPin size={19} color={THEME_COLORS.accent} />
                  <View className="flex-1">
                    <Text className="text-base font-bold text-royal">
                      {doctor.clinicName}
                    </Text>
                    <Text className="text-base text-slate-600 leading-6">
                      {doctor.clinicAddress}
                      {doctor.city &&
                      !doctor.clinicAddress
                        .toLowerCase()
                        .includes(doctor.city.toLowerCase())
                        ? `, ${doctor.city}`
                        : ''}
                    </Text>
                  </View>
                </View>

                <ClinicMapView
                  doctors={[doctor]}
                  selectedDoctorId={doctor.id}
                  height={160}
                />

                <View className="flex-row gap-2.5">
                  <PrimaryButton
                    label="Open in Google Maps / Get Directions"
                    variant="outline"
                    icon={<Navigation size={17} color={THEME_COLORS.accent} />}
                    onPress={handleOpenMaps}
                    className="flex-1"
                  />
                  <PrimaryButton
                    label="Call"
                    variant="outline"
                    icon={<Phone size={17} color={THEME_COLORS.primary} />}
                    onPress={handleCallClinic}
                    className="px-4"
                  />
                </View>
              </View>

              {/* Date Selector Pills */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerClassName="flex-row gap-2"
              >
                {dateOptions.map((day) => {
                  const active = selectedDateIso === day.iso;
                  return (
                    <Pressable
                      key={day.iso}
                      onPress={() => {
                        setSelectedDateIso(day.iso);
                        setConfirmedAppointment(null);
                      }}
                      className={`min-h-[56px] px-4 py-2 rounded-2xl border items-center justify-center ${
                        active
                          ? 'bg-primary border-primary'
                          : 'bg-surface border-surface-border'
                      }`}
                    >
                      <Text
                        className={`text-base font-bold ${
                          active ? 'text-white' : 'text-royal'
                        }`}
                      >
                        {day.title}
                      </Text>
                      <Text
                        className={`text-base ${
                          active ? 'text-teal-50' : 'text-slate-600'
                        }`}
                      >
                        {day.subtitle}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              {/* Time Slot Chips */}
              <View className="flex-row flex-wrap gap-2.5">
                {TIME_SLOTS.map((slot) => {
                  const isTaken = bookedSlots.includes(slot);
                  const active = selectedSlot === slot && !isTaken;
                  return (
                    <Pressable
                      key={slot}
                      disabled={isTaken}
                      onPress={() => {
                        setSelectedSlot(slot);
                        setSlotTakenError(null);
                        setConfirmedAppointment(null);
                      }}
                      className={`min-h-[48px] px-4 rounded-xl border flex-row items-center gap-2 ${
                        isTaken
                          ? 'bg-slate-100 border-slate-200 opacity-60'
                          : active
                            ? 'bg-royal border-royal'
                            : 'bg-canvas border-surface-border'
                      }`}
                    >
                      <Clock
                        size={16}
                        color={active ? '#FFFFFF' : THEME_COLORS.textSecondary}
                      />
                      <Text
                        className={`text-base font-semibold ${
                          isTaken
                            ? 'text-slate-400 line-through'
                            : active
                              ? 'text-white'
                              : 'text-slate-800'
                        }`}
                      >
                        {isTaken ? `${slot} (Booked)` : slot}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <FormField
                label="Reason for Consultation"
                placeholder="e.g., Persistent fever, stomach acidity, BP checkup"
                value={reason}
                onChangeText={setReason}
              />

              {slotTakenError ? (
                <View className="bg-soft-orange-bg border border-soft-orange-border rounded-xl p-3">
                  <Text className="text-base font-semibold text-soft-orange-text">
                    {slotTakenError}
                  </Text>
                </View>
              ) : null}

              {/* Health Locker Consent Toggle */}
              <View className="bg-primary-soft border border-primary-border rounded-xl p-3.5 flex-row items-center justify-between gap-3">
                <View className="flex-1 flex-row items-start gap-2.5">
                  <ShieldCheck size={20} color={THEME_COLORS.primary} />
                  <Text className="flex-1 text-base font-medium text-royal leading-6">
                    Share my Health Locker history &amp; past medicines with this doctor for this visit
                  </Text>
                </View>
                <Switch
                  value={shareHealthLocker}
                  onValueChange={setShareHealthLocker}
                  trackColor={{ false: '#CBD5E1', true: '#0D9488' }}
                  thumbColor="#FFFFFF"
                  accessibilityLabel="Share my Health Locker history and past medicines"
                />
              </View>
            </SurfaceCard>

            {/* 3. Patient Reviews Section */}
            <SurfaceCard className="gap-3">
              <Text className="text-lg font-bold text-royal">
                Patient Reviews ({doctor.reviews.length})
              </Text>
              {doctor.reviews.map((review) => (
                <View
                  key={review.id}
                  className="bg-canvas border border-surface-border rounded-xl p-3.5 gap-1.5"
                >
                  <View className="flex-row items-center justify-between">
                    <Text className="text-base font-bold text-royal">
                      {review.patientName}
                    </Text>
                    <View className="flex-row items-center gap-1">
                      <Star size={15} color="#D97706" fill="#F59E0B" />
                      <Text className="text-base font-semibold text-slate-800">
                        {review.rating}
                      </Text>
                    </View>
                  </View>
                  <Text className="text-base text-slate-700 leading-6">
                    {review.comment}
                  </Text>
                  <Text className="text-base text-slate-500">{review.date}</Text>
                </View>
              ))}
            </SurfaceCard>
          </ScrollView>

          {/* Sticky Bottom CTA */}
          <View className="bg-surface border-t border-surface-border px-4 pt-3 pb-3">
            <PrimaryButton
              label={
                confirmedAppointment
                  ? 'Appointment Confirmed'
                  : 'Confirm Appointment'
              }
              variant="primary"
              loading={submitting}
              disabled={Boolean(confirmedAppointment)}
              onPress={() => void handleConfirmAppointment()}
            />
          </View>
        </>
      )}
    </SafeAreaView>
  );
}
