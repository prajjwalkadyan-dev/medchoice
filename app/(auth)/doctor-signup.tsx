import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  Award,
  BadgeCheck,
  Building2,
  Calendar,
  CheckCircle2,
  FileCheck2,
  KeyRound,
  Link2,
  LocateFixed,
  Mail,
  MapPin,
  Phone,
  SearchCheck,
  ShieldCheck,
  Stethoscope,
  Upload,
  UserRound,
} from 'lucide-react-native';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';

import {
  FormField,
  PrimaryButton,
  ScreenContainer,
  ScreenHeader,
  StatusBadge,
  SurfaceCard,
  THEME_COLORS,
} from '@/components/carevault-ui';
import { MedchoiceLogo } from '@/components/medchoice-logo';
import { useAuth } from '@/context/auth-context';
import {
  type MedicalRegistrationLookupResult,
  submitDoctorApplicationToSupabase,
  uploadDoctorCredentialFile,
  verifyMedicalRegistration,
} from '../../services/ecosystem-store';

const STATE_MEDICAL_COUNCILS = [
  'NMC (National Medical Commission)',
  'Delhi Medical Council',
  'UP Medical Council',
  'Maharashtra Medical Council',
  'Karnataka Medical Council',
] as const;

interface PickedCredentialFile {
  uri: string;
  name: string;
  mimeType: string;
  isImage: boolean;
}

export default function DoctorSignupScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ role?: string }>();
  const {
    session,
    user,
    doctorApplication,
    requestEmailOtp,
    verifyEmailOtp,
    refreshAuthProfile,
    isSupabaseConfigured,
  } = useAuth();

  const [partnerRole, setPartnerRole] = useState<'doctor' | 'clinic'>(
    params.role === 'clinic' ? 'clinic' : 'doctor'
  );

  // Step 1: Supabase Partner Email OTP Auth (when !session)
  const [partnerEmail, setPartnerEmail] = useState(user?.email ?? '');
  const [otpRequested, setOtpRequested] = useState(false);
  const [otpDigits, setOtpDigits] = useState<string[]>([
    '',
    '',
    '',
    '',
    '',
    '',
  ]);
  const otpRefs = useRef<Array<{ focus: () => void } | null>>([]);
  const [resendSeconds, setResendSeconds] = useState(0);
  const [authStatus, setAuthStatus] = useState<{
    text: string;
    isError: boolean;
  } | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  // Step 2: Credential Registration Form & Uploads
  const [fullName, setFullName] = useState('');
  const [medicalRegNumber, setMedicalRegNumber] = useState('');
  const [stateCouncil, setStateCouncil] = useState<string>(
    STATE_MEDICAL_COUNCILS[0]
  );
  const [showCouncilList, setShowCouncilList] = useState(false);
  const [yearOfRegistration, setYearOfRegistration] = useState('2016');
  const [degrees, setDegrees] = useState('');
  const [university, setUniversity] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [clinicName, setClinicName] = useState('');
  const [clinicAddress, setClinicAddress] = useState('');
  const [city, setCity] = useState('');
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [locatingGps, setLocatingGps] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [googleMapsUrl, setGoogleMapsUrl] = useState('');
  const [phone, setPhone] = useState('');

  const [degreeFile, setDegreeFile] = useState<PickedCredentialFile | null>(
    null
  );
  const [govIdFile, setGovIdFile] = useState<PickedCredentialFile | null>(null);

  const [verifyingReg, setVerifyingReg] = useState(false);
  const [lookupResult, setLookupResult] =
    useState<MedicalRegistrationLookupResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (doctorApplication) {
      router.replace('/(doctor)/appointments');
    }
  }, [doctorApplication, router]);

  useEffect(() => {
    if (resendSeconds <= 0) return;
    const t = setTimeout(() => setResendSeconds((p) => Math.max(0, p - 1)), 1000);
    return () => clearTimeout(t);
  }, [resendSeconds]);

  async function handleSendPartnerOtp() {
    setAuthStatus(null);
    const clean = partnerEmail.trim().toLowerCase();
    if (!clean.includes('@')) {
      setAuthStatus({
        isError: true,
        text: 'Enter a valid medical/clinic email address.',
      });
      return;
    }

    setAuthLoading(true);
    const res = await requestEmailOtp(clean, partnerRole);
    setAuthLoading(false);

    if (!res.ok) {
      setAuthStatus({ isError: true, text: res.message });
      return;
    }

    setOtpRequested(true);
    setResendSeconds(60);
    setOtpDigits(['', '', '', '', '', '']);
    setAuthStatus({ isError: false, text: res.message });
    setTimeout(() => otpRefs.current[0]?.focus(), 150);
  }

  function handleOtpChange(index: number, value: string) {
    const digitsOnly = value.replace(/\D/g, '');
    if (digitsOnly.length > 1) {
      const sliced = digitsOnly.slice(0, 6).split('');
      const next = ['', '', '', '', '', ''];
      sliced.forEach((d, idx) => {
        next[idx] = d;
      });
      setOtpDigits(next);
      otpRefs.current[Math.min(5, sliced.length - 1)]?.focus();
      return;
    }
    const next = [...otpDigits];
    next[index] = digitsOnly;
    setOtpDigits(next);
    if (digitsOnly && index < 5) {
      otpRefs.current[index + 1]?.focus();
    }
  }

  async function handleVerifyPartnerOtp() {
    setAuthStatus(null);
    const code = otpDigits.join('');
    if (code.length < 6) {
      setAuthStatus({ isError: true, text: 'Enter all 6 digits of your OTP.' });
      return;
    }

    setAuthLoading(true);
    const res = await verifyEmailOtp(
      partnerEmail.trim().toLowerCase(),
      code,
      partnerRole
    );
    setAuthLoading(false);

    if (!res.ok) {
      setAuthStatus({
        isError: true,
        text: res.error || 'Partner OTP verification failed.',
      });
      return;
    }

    if (res.profile?.role === 'admin') {
      router.replace('/(admin)/dashboard');
      return;
    }

    if (res.doctorApplication) {
      router.replace('/(doctor)/appointments');
    }
  }

  async function handleLookupRegistration() {
    setErrorMessage(null);
    if (!medicalRegNumber.trim()) {
      setErrorMessage(
        'Enter your Medical Council Registration Number first.'
      );
      return;
    }

    setVerifyingReg(true);
    try {
      const result = await verifyMedicalRegistration(
        medicalRegNumber.trim(),
        stateCouncil,
        yearOfRegistration.trim() || '2016'
      );
      setLookupResult(result);
      if (result.doctorName && !fullName.trim()) {
        setFullName(result.doctorName);
      }
      if (result.degrees && !degrees.trim()) {
        setDegrees(result.degrees);
      }
      if (result.university) {
        setUniversity(result.university);
      }
    } finally {
      setVerifyingReg(false);
    }
  }

  async function handleCaptureClinicGps() {
    setGpsError(null);
    setLocatingGps(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setGpsError(
          'Location permission denied. You can still type your Clinic Address or paste a Google Maps Share Link below.'
        );
        return;
      }

      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      setLatitude(Number(pos.coords.latitude.toFixed(6)));
      setLongitude(Number(pos.coords.longitude.toFixed(6)));
    } catch {
      setGpsError(
        'Could not read device GPS. Paste a Google Maps Share Link or verify your street address below.'
      );
    } finally {
      setLocatingGps(false);
    }
  }

  async function pickCredentialFile(target: 'degree' | 'govId') {
    setErrorMessage(null);
    try {
      const img = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.75,
      });
      if (!img.canceled && img.assets[0]) {
        const asset = img.assets[0];
        const file: PickedCredentialFile = {
          uri: asset.uri,
          name:
            asset.fileName ||
            (target === 'degree' ? 'degree-cert.jpg' : 'govt-id.jpg'),
          mimeType: asset.mimeType || 'image/jpeg',
          isImage: true,
        };
        if (target === 'degree') setDegreeFile(file);
        else setGovIdFile(file);
        return;
      }
    } catch {
      // Fallback to DocumentPicker if photo library unavailable
    }

    try {
      const doc = await DocumentPicker.getDocumentAsync({
        type: ['image/*', 'application/pdf'],
        copyToCacheDirectory: true,
      });
      if (!doc.canceled && doc.assets[0]) {
        const asset = doc.assets[0];
        const mime = asset.mimeType || 'application/pdf';
        const file: PickedCredentialFile = {
          uri: asset.uri,
          name: asset.name,
          mimeType: mime,
          isImage: mime.startsWith('image/'),
        };
        if (target === 'degree') setDegreeFile(file);
        else setGovIdFile(file);
      }
    } catch {
      setErrorMessage('Could not open file picker. Please allow storage/photo permissions.');
    }
  }

  async function handleDoctorSignup() {
    setErrorMessage(null);

    if (!user?.id || !isSupabaseConfigured) {
      setErrorMessage('Verify your partner email with OTP first.');
      return;
    }

    if (
      !fullName.trim() ||
      !medicalRegNumber.trim() ||
      !yearOfRegistration.trim() ||
      !degrees.trim() ||
      !specialty.trim() ||
      !clinicName.trim() ||
      !clinicAddress.trim()
    ) {
      setErrorMessage(
        'Please complete Name, Medical Registration Number, Year, Degrees, Specialty, Clinic/Hospital Name, and Clinic Address.'
      );
      return;
    }

    if (!degreeFile || !govIdFile) {
      setErrorMessage(
        'Uploading both your Degree Certificate and Government ID images to Supabase Storage is mandatory.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const [degUpload, govUpload] = await Promise.all([
        uploadDoctorCredentialFile(user.id, 'degree', degreeFile),
        uploadDoctorCredentialFile(user.id, 'gov_id', govIdFile),
      ]);

      if (!degUpload.ok || !degUpload.publicUrl) {
        setErrorMessage(
          degUpload.error || 'Failed to upload Degree Certificate.'
        );
        return;
      }

      if (!govUpload.ok || !govUpload.publicUrl) {
        setErrorMessage(govUpload.error || 'Failed to upload Government ID.');
        return;
      }

      const submitRes = await submitDoctorApplicationToSupabase({
        userId: user.id,
        email: user.email || partnerEmail,
        fullName: fullName.trim(),
        partnerRole,
        medicalRegNumber: medicalRegNumber.trim().toUpperCase(),
        stateMedicalCouncil: stateCouncil,
        yearOfRegistration: yearOfRegistration.trim(),
        university:
          university.trim() || 'State Medical Council Verified Institution',
        degrees: degrees.trim(),
        specialty: specialty.trim(),
        clinicName: clinicName.trim(),
        clinicAddress: clinicAddress.trim(),
        city: city.trim() || 'India',
        latitude,
        longitude,
        googleMapsUrl: googleMapsUrl.trim() || null,
        phone: phone.trim(),
        degreeCertUrl: degUpload.publicUrl,
        govIdUrl: govUpload.publicUrl,
      });

      if (!submitRes.ok) {
        setErrorMessage(
          submitRes.error || 'Could not submit application to Supabase.'
        );
        return;
      }

      await refreshAuthProfile();
      router.replace('/(doctor)/appointments');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ScreenContainer>
      <Pressable
        onPress={() =>
          router.canGoBack() ? router.back() : router.replace('/(auth)/welcome')
        }
        className="flex-row items-center gap-2 self-start py-1.5 px-1"
      >
        <ArrowLeft size={20} color={THEME_COLORS.navy} />
        <Text className="text-base font-semibold text-navy">Back</Text>
      </Pressable>

      <View className="flex-row items-center justify-between">
        <MedchoiceLogo size="sm" />
        <StatusBadge
          label="Partner Portal"
          variant="info"
          icon={<ShieldCheck size={16} color={THEME_COLORS.navy} />}
        />
      </View>

      <View className="bg-navy rounded-2xl p-4 gap-1.5">
        <Text className="text-base font-bold text-primary">
          MEDCHOICE Partner Portal — Verified Medical Professionals Only
        </Text>
        <ScreenHeader
          title={
            partnerRole === 'clinic'
              ? 'Clinic / Hospital Onboarding'
              : 'Doctor Verification & Signup'
          }
          subtitle="All partners undergo live document upload and Super-Admin verification before appearing to patients."
        />
      </View>

      {/* Role Selector */}
      <SurfaceCard className="gap-3">
        <Text className="text-base font-bold text-navy">
          Select Partner Account Type
        </Text>
        <View className="flex-row bg-canvas border border-surface-border rounded-2xl p-1.5 gap-1.5">
          <Pressable
            onPress={() => setPartnerRole('doctor')}
            className={`flex-1 min-h-[48px] rounded-xl flex-row items-center justify-center gap-2 ${
              partnerRole === 'doctor' ? 'bg-navy' : 'bg-transparent'
            }`}
          >
            <Stethoscope
              size={18}
              color={partnerRole === 'doctor' ? '#FFFFFF' : THEME_COLORS.navy}
            />
            <Text
              className={`text-base font-bold ${
                partnerRole === 'doctor' ? 'text-white' : 'text-navy'
              }`}
            >
              Individual Doctor
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setPartnerRole('clinic')}
            className={`flex-1 min-h-[48px] rounded-xl flex-row items-center justify-center gap-2 ${
              partnerRole === 'clinic' ? 'bg-navy' : 'bg-transparent'
            }`}
          >
            <Building2
              size={18}
              color={partnerRole === 'clinic' ? '#FFFFFF' : THEME_COLORS.navy}
            />
            <Text
              className={`text-base font-bold ${
                partnerRole === 'clinic' ? 'text-white' : 'text-navy'
              }`}
            >
              Clinic / Hospital
            </Text>
          </Pressable>
        </View>
      </SurfaceCard>

      {/* Step 1: Supabase Email OTP Authentication when not signed in */}
      {!session ? (
        <SurfaceCard className="gap-4">
          <Text className="text-lg font-bold text-navy">
            Step 1: Verify Partner Email (6-Digit OTP)
          </Text>
          <FormField
            label="Work / Clinic Email *"
            value={partnerEmail}
            onChangeText={setPartnerEmail}
            placeholder="doctor@hospital.org"
            keyboardType="email-address"
            autoCapitalize="none"
            leftIcon={<Mail size={20} color="#64748B" />}
          />

          {!otpRequested ? (
            <PrimaryButton
              label="Send 6-Digit Partner OTP"
              icon={<KeyRound size={19} color={THEME_COLORS.navy} />}
              loading={authLoading}
              onPress={() => void handleSendPartnerOtp()}
            />
          ) : (
            <View className="gap-3">
              <View className="flex-row justify-between gap-2">
                {otpDigits.map((digit, index) => (
                  <TextInput
                    key={index}
                    ref={(el) => {
                      otpRefs.current[index] = el;
                    }}
                    value={digit}
                    onChangeText={(val) => handleOtpChange(index, val)}
                    keyboardType="number-pad"
                    maxLength={6}
                    selectTextOnFocus
                    className="flex-1 min-h-[54px] bg-canvas border-2 border-surface-border focus:border-primary rounded-xl text-center text-2xl font-extrabold text-navy"
                  />
                ))}
              </View>

              <PrimaryButton
                label="Verify Partner OTP & Continue"
                loading={authLoading}
                onPress={() => void handleVerifyPartnerOtp()}
              />

              {resendSeconds > 0 ? (
                <Text className="text-base text-slate-600 text-center">
                  Resend OTP in {resendSeconds}s
                </Text>
              ) : (
                <Pressable onPress={() => void handleSendPartnerOtp()}>
                  <Text className="text-base font-bold text-primary-dark text-center underline">
                    Resend 6-Digit OTP
                  </Text>
                </Pressable>
              )}
            </View>
          )}

          {authStatus ? (
            <View
              className={`rounded-xl p-3 border ${
                authStatus.isError
                  ? 'bg-allergy-bg border-allergy-border'
                  : 'bg-mint border-primary-border'
              }`}
            >
              <Text
                className={`text-base font-medium leading-6 ${
                  authStatus.isError ? 'text-allergy-text' : 'text-primary-dark'
                }`}
              >
                {authStatus.text}
              </Text>
            </View>
          ) : null}
        </SurfaceCard>
      ) : (
        <>
          {/* Authenticated Partner Indicator */}
          <SurfaceCard className="bg-benefit-bg border-benefit-border flex-row items-center gap-2.5">
            <CheckCircle2 size={20} color={THEME_COLORS.benefitText} />
            <Text className="text-base font-semibold text-benefit-text flex-1">
              Verified Email: {user?.email}
            </Text>
          </SurfaceCard>

          {/* Step 2: Medical Council Lookup & Credentials */}
          <SurfaceCard className="gap-4">
            <FormField
              label={
                partnerRole === 'clinic'
                  ? 'Medical Director / Lead Doctor Name *'
                  : 'Doctor Full Name *'
              }
              value={fullName}
              onChangeText={setFullName}
              placeholder="e.g., Dr. Meera Nair"
              leftIcon={<UserRound size={20} color="#64748B" />}
            />

            {/* State Medical Council Selector */}
            <View className="gap-1.5">
              <Text className="text-base font-semibold text-navy">
                State Medical Council *
              </Text>
              <Pressable
                onPress={() => setShowCouncilList((prev) => !prev)}
                className="min-h-[50px] bg-canvas border border-surface-border rounded-xl px-4 py-3 flex-row items-center justify-between"
              >
                <Text className="text-base font-medium text-ink flex-1">
                  {stateCouncil}
                </Text>
                <Text className="text-base font-bold text-primary-dark">
                  {showCouncilList ? 'Hide' : 'Select'}
                </Text>
              </Pressable>
              {showCouncilList ? (
                <View className="bg-canvas border border-surface-border rounded-xl p-2 gap-1.5 mt-1">
                  {STATE_MEDICAL_COUNCILS.map((council) => {
                    const selected = council === stateCouncil;
                    return (
                      <Pressable
                        key={council}
                        onPress={() => {
                          setStateCouncil(council);
                          setShowCouncilList(false);
                        }}
                        className={`px-3 py-2.5 rounded-lg flex-row items-center justify-between ${
                          selected
                            ? 'bg-mint border border-primary-border'
                            : 'bg-surface'
                        }`}
                      >
                        <Text className="text-base text-navy font-medium">
                          {council}
                        </Text>
                        {selected ? (
                          <CheckCircle2
                            size={18}
                            color={THEME_COLORS.primaryDark}
                          />
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
            </View>

            <View className="flex-row gap-3">
              <View className="flex-1">
                <FormField
                  label="Registration Number *"
                  value={medicalRegNumber}
                  onChangeText={setMedicalRegNumber}
                  placeholder="NMC-2016-44120"
                  autoCapitalize="characters"
                  leftIcon={<BadgeCheck size={20} color="#64748B" />}
                />
              </View>
              <View style={{ width: 112 }}>
                <FormField
                  label="Year *"
                  value={yearOfRegistration}
                  onChangeText={setYearOfRegistration}
                  placeholder="2016"
                  keyboardType="number-pad"
                  leftIcon={<Calendar size={18} color="#64748B" />}
                />
              </View>
            </View>

            <Pressable
              onPress={() => void handleLookupRegistration()}
              disabled={verifyingReg}
              className="min-h-[48px] bg-mint border border-primary-border rounded-xl px-4 flex-row items-center justify-center gap-2 active:opacity-80"
            >
              {verifyingReg ? (
                <ActivityIndicator color={THEME_COLORS.primaryDark} />
              ) : (
                <SearchCheck size={20} color={THEME_COLORS.primaryDark} />
              )}
              <Text className="text-base font-bold text-primary-dark">
                {verifyingReg
                  ? 'Checking Format...'
                  : 'Validate Registration Format'}
              </Text>
            </Pressable>

            {lookupResult ? (
              <View
                className={`rounded-xl p-3.5 border gap-1 ${
                  lookupResult.found
                    ? 'bg-benefit-bg border-benefit-border'
                    : 'bg-soft-orange-bg border-soft-orange-border'
                }`}
              >
                <Text className="text-base text-ink leading-6">
                  {lookupResult.note}
                </Text>
              </View>
            ) : null}

            <FormField
              label="Degrees & Qualifications *"
              value={degrees}
              onChangeText={setDegrees}
              placeholder="e.g., MBBS, MD (General Medicine)"
              leftIcon={<Award size={20} color="#64748B" />}
            />

            <FormField
              label="Medical Specialty *"
              value={specialty}
              onChangeText={setSpecialty}
              placeholder="e.g., General Medicine, Cardiology"
              leftIcon={<Stethoscope size={20} color="#64748B" />}
            />

            <FormField
              label="Clinic / Hospital Name *"
              value={clinicName}
              onChangeText={setClinicName}
              placeholder="e.g., Sunrise Care Clinic"
              leftIcon={<Building2 size={20} color="#64748B" />}
            />

            <FormField
              label="Clinic Contact Phone"
              value={phone}
              onChangeText={setPhone}
              placeholder="+91 98765 43210"
              keyboardType="phone-pad"
              leftIcon={<Phone size={20} color="#64748B" />}
            />
          </SurfaceCard>

          {/* Clinic Location & Google Maps Pin Section */}
          <SurfaceCard className="gap-3.5">
            <View className="flex-row items-center gap-2">
              <MapPin size={20} color={THEME_COLORS.primaryDark} />
              <Text className="text-lg font-bold text-navy">
                Clinic Location &amp; Google Maps Pin
              </Text>
            </View>

            <FormField
              label="Full Clinic / Hospital Address *"
              value={clinicAddress}
              onChangeText={setClinicAddress}
              placeholder="e.g., 14 Green Park Main Road, Sector 4"
              multiline
              leftIcon={<MapPin size={20} color="#64748B" />}
            />

            <FormField
              label="City"
              value={city}
              onChangeText={setCity}
              placeholder="e.g., Ghaziabad, Bengaluru, Delhi"
            />

            <PrimaryButton
              label={
                locatingGps
                  ? 'Reading Clinic GPS...'
                  : 'Use Current Clinic GPS Location'
              }
              variant="outline"
              loading={locatingGps}
              icon={<LocateFixed size={19} color={THEME_COLORS.primaryDark} />}
              onPress={() => void handleCaptureClinicGps()}
            />

            {latitude !== null && longitude !== null ? (
              <View className="bg-benefit-bg border border-benefit-border rounded-xl p-3 flex-row items-center gap-2">
                <CheckCircle2 size={18} color={THEME_COLORS.benefitText} />
                <Text className="text-base font-bold text-benefit-text flex-1">
                  GPS Pinned: {latitude.toFixed(4)}, {longitude.toFixed(4)}
                </Text>
              </View>
            ) : null}

            {gpsError ? (
              <View className="bg-soft-orange-bg border border-soft-orange-border rounded-xl p-3">
                <Text className="text-base text-soft-orange-text leading-6">
                  {gpsError}
                </Text>
              </View>
            ) : null}

            <FormField
              label="Google Maps Share Link (Optional)"
              value={googleMapsUrl}
              onChangeText={setGoogleMapsUrl}
              placeholder="https://maps.google.com/?q=..."
              autoCapitalize="none"
              helperText="Registering from home? Paste your clinic's Google Maps link so patients get exact directions."
              leftIcon={<Link2 size={18} color="#64748B" />}
            />
          </SurfaceCard>

          {/* Mandatory Supabase Storage Document Upload Card */}
          <SurfaceCard className="gap-3.5">
            <View className="flex-row items-center gap-2">
              <FileCheck2 size={20} color={THEME_COLORS.navy} />
              <Text className="text-lg font-bold text-navy">
                Mandatory Credential Uploads
              </Text>
            </View>
            <Text className="text-base text-slate-600 leading-6">
              Files are uploaded directly to encrypted Supabase Storage (`doctor-credentials`) for Super-Admin inspection.
            </Text>

            {/* Degree Certificate */}
            <View className="bg-canvas border border-surface-border rounded-xl p-3.5 gap-2.5">
              <View className="flex-row items-center justify-between gap-2">
                <Text className="text-base font-bold text-navy flex-1">
                  1. Medical Degree Certificate *
                </Text>
                <StatusBadge
                  label={degreeFile ? 'Selected' : 'Required'}
                  variant={degreeFile ? 'benefit' : 'warning'}
                />
              </View>
              {degreeFile ? (
                <View className="gap-2">
                  <Text className="text-base text-primary-dark font-medium">
                    File: {degreeFile.name}
                  </Text>
                  {degreeFile.isImage ? (
                    <Image
                      source={{ uri: degreeFile.uri }}
                      style={{ width: '100%', height: 140, borderRadius: 12 }}
                      resizeMode="cover"
                    />
                  ) : null}
                </View>
              ) : null}
              <Pressable
                onPress={() => void pickCredentialFile('degree')}
                className="min-h-[46px] bg-surface border border-surface-border rounded-xl px-3 flex-row items-center justify-center gap-2"
              >
                <Upload size={17} color={THEME_COLORS.navy} />
                <Text className="text-base font-semibold text-navy">
                  {degreeFile ? 'Replace Degree Image' : 'Upload Degree Certificate'}
                </Text>
              </Pressable>
            </View>

            {/* Government ID */}
            <View className="bg-canvas border border-surface-border rounded-xl p-3.5 gap-2.5">
              <View className="flex-row items-center justify-between gap-2">
                <Text className="text-base font-bold text-navy flex-1">
                  2. Government Photo ID *
                </Text>
                <StatusBadge
                  label={govIdFile ? 'Selected' : 'Required'}
                  variant={govIdFile ? 'benefit' : 'warning'}
                />
              </View>
              {govIdFile ? (
                <View className="gap-2">
                  <Text className="text-base text-primary-dark font-medium">
                    File: {govIdFile.name}
                  </Text>
                  {govIdFile.isImage ? (
                    <Image
                      source={{ uri: govIdFile.uri }}
                      style={{ width: '100%', height: 140, borderRadius: 12 }}
                      resizeMode="cover"
                    />
                  ) : null}
                </View>
              ) : null}
              <Pressable
                onPress={() => void pickCredentialFile('govId')}
                className="min-h-[46px] bg-surface border border-surface-border rounded-xl px-3 flex-row items-center justify-center gap-2"
              >
                <Upload size={17} color={THEME_COLORS.navy} />
                <Text className="text-base font-semibold text-navy">
                  {govIdFile ? 'Replace Govt ID Image' : 'Upload Government ID'}
                </Text>
              </Pressable>
            </View>
          </SurfaceCard>

          {errorMessage ? (
            <View className="bg-allergy-bg border border-allergy-border rounded-xl p-3.5">
              <Text className="text-base font-medium text-allergy-text leading-6">
                {errorMessage}
              </Text>
            </View>
          ) : null}

          <PrimaryButton
            label="Upload Credentials & Submit Application"
            onPress={() => void handleDoctorSignup()}
            loading={submitting}
          />
        </>
      )}
    </ScreenContainer>
  );
}
