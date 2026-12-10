import * as Location from 'expo-location';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  ArrowLeftRight,
  Award,
  BadgeCheck,
  Building2,
  CheckCircle2,
  Clock,
  IndianRupee,
  Link2,
  LocateFixed,
  Lock,
  LogOut,
  MapPin,
  Phone,
  Plus,
  Stethoscope,
  X,
} from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import {
  FormField,
  PrimaryButton,
  ScreenContainer,
  SurfaceCard,
  THEME_COLORS,
} from '@/components/carevault-ui';
import { ClinicMapView } from '@/components/clinic-map-view';
import { DoctorApprovalGate } from '@/components/doctor-approval-gate';
import { useAuth } from '@/context/auth-context';
import {
  type ClinicSetupProfile,
  DEFAULT_CLINIC_SETUP,
  loadClinicSetup,
  saveClinicSetup,
} from '@/lib/doctor-portal';
import { FALLBACK_DOCTORS } from '@/lib/doctors';
import { isSupabaseConfigured, supabase } from '../../services/supabase';

export default function DoctorClinicSetupScreen() {
  const router = useRouter();
  const {
    displayName,
    user,
    profile,
    doctorApplication,
    isSuperAdmin,
    setAdminPreviewRole,
    refreshAuthProfile,
    signOut,
  } = useAuth();

  const [form, setForm] = useState<ClinicSetupProfile>(DEFAULT_CLINIC_SETUP);
  const [city, setCity] = useState('');
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [googleMapsUrl, setGoogleMapsUrl] = useState('');
  const [newTag, setNewTag] = useState('');

  const [locatingGps, setLocatingGps] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;

      async function load() {
        await refreshAuthProfile();
        const loaded = await loadClinicSetup(displayName, user?.id ?? null);
        if (!active) return;

        if (doctorApplication) {
          setForm({
            ...loaded,
            doctorName: doctorApplication.full_name || loaded.doctorName,
            registrationNumber:
              doctorApplication.medical_reg_number || loaded.registrationNumber,
            stateMedicalCouncil:
              doctorApplication.state_medical_council ||
              loaded.stateMedicalCouncil,
            clinicName: doctorApplication.clinic_name || loaded.clinicName,
            degrees: doctorApplication.degrees || loaded.degrees,
            specialty: doctorApplication.specialty || loaded.specialty,
            famousFor:
              Array.isArray(doctorApplication.known_for) &&
              doctorApplication.known_for.length > 0
                ? doctorApplication.known_for
                : loaded.famousFor,
            consultationFee: String(
              doctorApplication.consultation_fee || loaded.consultationFee || 500
            ),
            phone: doctorApplication.phone || loaded.phone,
            timings: doctorApplication.timings || loaded.timings,
            address: doctorApplication.clinic_address || loaded.address,
            verificationStatus: doctorApplication.verification_status,
          });
          setCity(doctorApplication.city || '');
          setLatitude(doctorApplication.latitude ?? null);
          setLongitude(doctorApplication.longitude ?? null);
          setGoogleMapsUrl(doctorApplication.google_maps_url || '');
        } else {
          setForm(loaded);
        }
      }

      void load();
      return () => {
        active = false;
      };
    }, [displayName, doctorApplication, refreshAuthProfile, user?.id])
  );

  function updateField<K extends keyof ClinicSetupProfile>(
    key: K,
    value: ClinicSetupProfile[K]
  ) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setSavedBanner(false);
    setSaveError(null);
  }

  function handleAddTag() {
    const trimmed = newTag.trim();
    if (!trimmed) return;
    if (
      form.famousFor.some((tag) => tag.toLowerCase() === trimmed.toLowerCase())
    ) {
      setNewTag('');
      return;
    }
    updateField('famousFor', [...form.famousFor, trimmed]);
    setNewTag('');
  }

  function handleRemoveTag(tagToRemove: string) {
    updateField(
      'famousFor',
      form.famousFor.filter((tag) => tag !== tagToRemove)
    );
  }

  async function handlePinGps() {
    setSaveError(null);
    setLocatingGps(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setSaveError(
          'Location permission denied. You can still update your Clinic Address or Google Maps link manually.'
        );
        return;
      }

      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      setLatitude(Number(pos.coords.latitude.toFixed(6)));
      setLongitude(Number(pos.coords.longitude.toFixed(6)));
      setSavedBanner(false);
    } catch {
      setSaveError('Unable to read GPS location right now.');
    } finally {
      setLocatingGps(false);
    }
  }

  async function handleSaveClinic() {
    setSaveError(null);
    setSavedBanner(false);

    const parsedFee = Number.parseInt(form.consultationFee.trim(), 10);
    if (!Number.isFinite(parsedFee) || parsedFee <= 0) {
      setSaveError('Enter a valid Consultation Fee in ₹.');
      return;
    }

    if (
      !form.clinicName.trim() ||
      !form.address.trim() ||
      !form.specialty.trim() ||
      !form.degrees.trim()
    ) {
      setSaveError(
        'Clinic Name, Clinic Address, Specialty, and Qualifications are required.'
      );
      return;
    }

    setSaving(true);
    try {
      await saveClinicSetup(form, user?.id ?? null);

      if (isSupabaseConfigured && user?.id) {
        const { error } = await supabase
          .from('doctor_applications')
          .update({
            consultation_fee: parsedFee,
            clinic_name: form.clinicName.trim(),
            clinic_address: form.address.trim(),
            city: city.trim() || 'India',
            latitude,
            longitude,
            google_maps_url: googleMapsUrl.trim() || null,
            specialty: form.specialty.trim(),
            qualifications: form.degrees.trim(),
            known_for: form.famousFor,
            phone: form.phone.trim(),
            timings: form.timings.trim(),
          })
          .eq('user_id', user.id);

        if (error) {
          setSaveError(error.message);
          return;
        }

        await refreshAuthProfile();
      }

      setSavedBanner(true);
    } finally {
      setSaving(false);
    }
  }

  async function handleReturnToAdmin() {
    await setAdminPreviewRole(null);
    router.replace('/(admin)/dashboard');
  }

  async function handleSignOut() {
    await signOut();
    router.replace('/(auth)/welcome');
  }

  const previewMapDoctor = {
    ...FALLBACK_DOCTORS[0],
    name: form.doctorName,
    clinicName: form.clinicName,
    clinicAddress: form.address,
    city: city || 'India',
    latitude: latitude ?? FALLBACK_DOCTORS[0].latitude,
    longitude: longitude ?? FALLBACK_DOCTORS[0].longitude,
    consultationFee: Number(form.consultationFee) || 500,
  };

  const isApprovedDoctor =
    isSuperAdmin ||
    ((profile?.role === 'doctor' || profile?.role === 'clinic') &&
      doctorApplication?.verification_status === 'verified' &&
      Boolean(doctorApplication?.medical_reg_number?.trim()));

  if (!isApprovedDoctor) {
    return (
      <DoctorApprovalGate
        application={doctorApplication}
        onRefresh={refreshAuthProfile}
      />
    );
  }

  return (
    <ScreenContainer>
      {/* Header */}
      <View className="gap-0.5 pb-1">
        <Text className="text-base font-bold text-accent tracking-wide">
          MEDCHOICE • DOCTOR PORTAL
        </Text>
        <Text className="text-2xl font-bold text-royal tracking-tight">
          Edit Clinic &amp; Consultation Fee
        </Text>
        <Text className="text-base text-slate-600 leading-6">
          Updates sync live to Supabase (`doctor_applications`) and appear immediately on every patient screen.
        </Text>
      </View>

      {/* Verified Credentials Summary (Read-Only) */}
      <View className="bg-navy rounded-2xl p-4 gap-2.5">
        <View className="flex-row items-center justify-between gap-2">
          <Text className="text-xl font-bold text-white flex-1">
            {form.doctorName}
          </Text>
          <View className="flex-row items-center gap-1.5 bg-primary/25 border border-primary/50 px-3 py-1 rounded-full">
            <BadgeCheck size={16} color="#5EEAD4" />
            <Text className="text-base font-semibold text-teal-200">
              Verified
            </Text>
          </View>
        </View>

        <View className="bg-white/10 border border-white/15 rounded-xl p-3 gap-1">
          <View className="flex-row items-center gap-1.5">
            <Lock size={15} color="#16C6B1" />
            <Text className="text-base font-bold text-mint">
              Verified Credentials (Read-Only)
            </Text>
          </View>
          <Text className="text-base text-white font-semibold">
            Reg No: {form.registrationNumber}
          </Text>
          <Text className="text-base text-slate-200">
            Council: {form.stateMedicalCouncil}
          </Text>
        </View>
      </View>

      {/* Editable Practice Details & Fee */}
      <SurfaceCard className="gap-4">
        <FormField
          label="Consultation Fee (₹) *"
          keyboardType="numeric"
          value={form.consultationFee}
          onChangeText={(val) => updateField('consultationFee', val)}
          leftIcon={<IndianRupee size={20} color={THEME_COLORS.primaryDark} />}
        />

        <FormField
          label="Medical Specialty *"
          value={form.specialty}
          onChangeText={(val) => updateField('specialty', val)}
          leftIcon={<Stethoscope size={20} color={THEME_COLORS.textMuted} />}
        />

        <FormField
          label="Qualifications / Degrees *"
          value={form.degrees}
          onChangeText={(val) => updateField('degrees', val)}
          leftIcon={<Award size={20} color={THEME_COLORS.textMuted} />}
        />

        <FormField
          label="Clinic / Hospital Name *"
          value={form.clinicName}
          onChangeText={(val) => updateField('clinicName', val)}
          leftIcon={<Building2 size={20} color={THEME_COLORS.textMuted} />}
        />

        <FormField
          label="Full Clinic / Hospital Address *"
          multiline
          value={form.address}
          onChangeText={(val) => updateField('address', val)}
          leftIcon={<MapPin size={20} color={THEME_COLORS.textMuted} />}
        />

        <FormField
          label="City"
          value={city}
          onChangeText={(val) => {
            setCity(val);
            setSavedBanner(false);
          }}
          placeholder="e.g., Ghaziabad, Bengaluru, Delhi"
        />

        <PrimaryButton
          label={
            locatingGps
              ? 'Updating Clinic GPS...'
              : 'Use Current Clinic GPS Location'
          }
          variant="outline"
          loading={locatingGps}
          icon={<LocateFixed size={19} color={THEME_COLORS.primaryDark} />}
          onPress={() => void handlePinGps()}
        />

        {latitude !== null && longitude !== null ? (
          <View className="bg-benefit-bg border border-benefit-border rounded-xl p-3 flex-row items-center gap-2">
            <CheckCircle2 size={18} color={THEME_COLORS.benefitText} />
            <Text className="text-base font-bold text-benefit-text flex-1">
              GPS Pinned: {latitude.toFixed(4)}, {longitude.toFixed(4)}
            </Text>
          </View>
        ) : null}

        <FormField
          label="Google Maps Share Link (Optional)"
          value={googleMapsUrl}
          onChangeText={(val) => {
            setGoogleMapsUrl(val);
            setSavedBanner(false);
          }}
          placeholder="https://maps.google.com/?q=..."
          autoCapitalize="none"
          leftIcon={<Link2 size={18} color={THEME_COLORS.textMuted} />}
        />

        <ClinicMapView
          doctors={[previewMapDoctor]}
          selectedDoctorId={previewMapDoctor.id}
          height={165}
        />

        <FormField
          label="Contact Phone Number"
          keyboardType="phone-pad"
          value={form.phone}
          onChangeText={(val) => updateField('phone', val)}
          leftIcon={<Phone size={20} color={THEME_COLORS.textMuted} />}
        />

        <FormField
          label="Clinic Timings"
          value={form.timings}
          onChangeText={(val) => updateField('timings', val)}
          leftIcon={<Clock size={20} color={THEME_COLORS.textMuted} />}
        />

        {/* Conditions / Known For Tags */}
        <View className="gap-2">
          <Text className="text-base font-semibold text-slate-800">
            Diseases / Conditions Known For
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {form.famousFor.map((tag) => (
              <View
                key={tag}
                className="min-h-[42px] bg-benefit-bg border border-benefit-border rounded-full pl-3.5 pr-2 flex-row items-center gap-1.5"
              >
                <Text className="text-base font-semibold text-benefit-text">
                  {tag}
                </Text>
                <Pressable
                  onPress={() => handleRemoveTag(tag)}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${tag}`}
                  className="w-8 h-8 rounded-full bg-surface items-center justify-center"
                >
                  <X size={15} color={THEME_COLORS.benefitText} />
                </Pressable>
              </View>
            ))}
          </View>

          <View className="flex-row items-center gap-2 pt-1">
            <TextInput
              value={newTag}
              onChangeText={setNewTag}
              placeholder="Add condition (e.g., Fever, Diabetes)"
              placeholderTextColor="#64748B"
              returnKeyType="done"
              onSubmitEditing={handleAddTag}
              className="flex-1 min-h-[48px] bg-canvas border border-surface-border rounded-xl px-3.5 text-base text-slate-900"
            />
            <Pressable
              onPress={handleAddTag}
              className="min-h-[48px] px-4 rounded-xl bg-primary flex-row items-center gap-1.5"
            >
              <Plus size={18} color="#FFFFFF" />
              <Text className="text-base font-semibold text-white">Add</Text>
            </Pressable>
          </View>
        </View>

        {saveError ? (
          <View className="bg-allergy-bg border border-allergy-border rounded-xl p-3">
            <Text className="text-base font-medium text-allergy-text leading-6">
              {saveError}
            </Text>
          </View>
        ) : null}

        {savedBanner ? (
          <View className="bg-benefit-bg border border-benefit-border rounded-xl p-3.5 flex-row items-center gap-2.5">
            <CheckCircle2 size={20} color={THEME_COLORS.benefitText} />
            <Text className="flex-1 text-base font-bold text-benefit-text leading-6">
              Clinic details &amp; fee updated live for all patients
            </Text>
          </View>
        ) : null}

        <PrimaryButton
          label="Save Live Changes"
          variant="primary"
          loading={saving}
          onPress={() => void handleSaveClinic()}
        />
      </SurfaceCard>

      {/* Admin Switcher (Super-Admin only) & Sign Out */}
      {isSuperAdmin ? (
        <SurfaceCard className="gap-3 bg-primary-soft border-primary-border">
          <Text className="text-base font-bold text-royal">
            Super-Admin Preview Controls
          </Text>
          <PrimaryButton
            label="Return to Super-Admin Dashboard"
            variant="primary"
            icon={<ArrowLeftRight size={20} color="#FFFFFF" />}
            onPress={() => void handleReturnToAdmin()}
          />
        </SurfaceCard>
      ) : null}

      <PrimaryButton
        label="Sign Out"
        variant="subtle-danger"
        icon={<LogOut size={20} color={THEME_COLORS.warningText} />}
        onPress={() => void handleSignOut()}
      />
    </ScreenContainer>
  );
}
