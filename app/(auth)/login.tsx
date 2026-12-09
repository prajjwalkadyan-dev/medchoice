import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  AlertOctagon,
  ArrowLeft,
  CheckCircle2,
  Droplets,
  HeartPulse,
  KeyRound,
  Mail,
  PhoneCall,
  ShieldCheck,
  UserRound,
} from 'lucide-react-native';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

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
import { SUPER_ADMIN_EMAIL } from '../../services/supabase';

export default function PatientLoginScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ setup?: string }>();
  const {
    session,
    profile,
    requestEmailOtp,
    verifyEmailOtp,
    updateUserProfile,
    isSupabaseConfigured,
  } = useAuth();

  const [email, setEmail] = useState(session?.user?.email ?? '');
  const [step, setStep] = useState<
    'enter_email' | 'enter_otp' | 'profile_setup'
  >(params.setup === '1' && session ? 'profile_setup' : 'enter_email');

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

  // 1-Step First-Time Profile Onboarding
  const [fullName, setFullName] = useState(profile?.full_name ?? '');
  const [age, setAge] = useState(profile?.age ? String(profile.age) : '');
  const [bloodGroup, setBloodGroup] = useState(profile?.blood_group || 'O+');
  const [allergiesText, setAllergiesText] = useState(
    profile?.allergies?.join(', ') ?? ''
  );
  const [chronicText, setChronicText] = useState(
    profile?.chronic_conditions?.join(', ') ?? ''
  );
  const [emergencyContact, setEmergencyContact] = useState(
    profile?.emergency_contact ?? ''
  );

  const [statusMessage, setStatusMessage] = useState<{
    text: string;
    isError: boolean;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (params.setup === '1' && session) {
      setStep('profile_setup');
    }
  }, [params.setup, session]);

  useEffect(() => {
    if (resendSeconds <= 0) return;
    const timer = setTimeout(() => {
      setResendSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [resendSeconds]);

  async function handleSendOtp() {
    setStatusMessage(null);
    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedEmail.includes('@') || !trimmedEmail.includes('.')) {
      setStatusMessage({
        isError: true,
        text: 'Please enter a valid email address to receive your 6-digit OTP.',
      });
      return;
    }

    setSubmitting(true);
    const res = await requestEmailOtp(trimmedEmail, 'patient');
    setSubmitting(false);

    if (!res.ok) {
      setStatusMessage({ isError: true, text: res.message });
      return;
    }

    setStatusMessage({ isError: false, text: res.message });
    setOtpDigits(['', '', '', '', '', '']);
    setStep('enter_otp');
    setResendSeconds(60);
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
      const focusIdx = Math.min(5, sliced.length - 1);
      otpRefs.current[focusIdx]?.focus();
      return;
    }

    const next = [...otpDigits];
    next[index] = digitsOnly;
    setOtpDigits(next);

    if (digitsOnly && index < 5) {
      otpRefs.current[index + 1]?.focus();
    }
  }

  function handleOtpKeyPress(index: number, key: string) {
    if (key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    }
  }

  async function handleVerifyOtp() {
    setStatusMessage(null);
    const code = otpDigits.join('');
    if (code.length < 6) {
      setStatusMessage({
        isError: true,
        text: 'Please enter all 6 digits of your Email OTP.',
      });
      return;
    }

    setSubmitting(true);
    const cleanEmail = email.trim().toLowerCase();
    const res = await verifyEmailOtp(cleanEmail, code, 'patient');
    setSubmitting(false);

    if (!res.ok) {
      setStatusMessage({
        isError: true,
        text: res.error || 'OTP verification failed.',
      });
      return;
    }

    if (
      cleanEmail === SUPER_ADMIN_EMAIL ||
      res.profile?.role === 'admin'
    ) {
      router.replace('/(admin)/dashboard');
      return;
    }

    if (
      res.profile?.role === 'doctor' ||
      res.profile?.role === 'clinic'
    ) {
      if (!res.doctorApplication) {
        router.replace('/(auth)/doctor-signup');
      } else {
        router.replace('/(doctor)/appointments');
      }
      return;
    }

    if (res.profile?.full_name?.trim()) {
      router.replace('/(patient)/home');
    } else {
      setStep('profile_setup');
    }
  }

  async function handleCompleteProfileSetup() {
    setStatusMessage(null);
    if (!fullName.trim()) {
      setStatusMessage({
        isError: true,
        text: 'Please enter your Full Name to complete your profile.',
      });
      return;
    }

    setSubmitting(true);
    const parsedAge = Number.parseInt(age.trim(), 10);
    const allergies = allergiesText
      .split(',')
      .map((a) => a.trim())
      .filter(Boolean);
    const chronicConditions = chronicText
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean);

    const result = await updateUserProfile({
      full_name: fullName.trim(),
      age: Number.isFinite(parsedAge) ? parsedAge : null,
      blood_group: bloodGroup.trim() || 'O+',
      allergies,
      chronic_conditions: chronicConditions,
      emergency_contact: emergencyContact.trim(),
      role: 'patient',
    });

    setSubmitting(false);

    if (!result.ok) {
      setStatusMessage({
        isError: true,
        text: result.error || 'Could not save profile to Supabase.',
      });
      return;
    }

    router.replace('/(patient)/home');
  }

  return (
    <ScreenContainer>
      <View className="flex-row items-center justify-between">
        <Pressable
          onPress={() => {
            if (step === 'enter_otp') {
              setStep('enter_email');
              setStatusMessage(null);
            } else if (router.canGoBack()) {
              router.back();
            } else {
              router.replace('/(auth)/welcome');
            }
          }}
          className="flex-row items-center gap-2 self-start min-h-[48px] pr-3"
        >
          <ArrowLeft size={22} color={THEME_COLORS.navy} />
          <Text className="text-base font-semibold text-navy">Back</Text>
        </Pressable>
        <MedchoiceLogo size="sm" />
      </View>

      <ScreenHeader
        title={
          step === 'profile_setup'
            ? '1-Step Profile Setup'
            : 'Email OTP Sign In'
        }
        subtitle={
          step === 'profile_setup'
            ? 'Saved securely to your MEDCHOICE profile and cached offline for Emergency SOS.'
            : 'Enter your email address to receive a live 6-digit verification passcode.'
        }
      />

      {step === 'enter_email' ? (
        <SurfaceCard className="gap-4">
          <FormField
            label="Email Address *"
            placeholder="you@example.com"
            keyboardType="email-address"
            autoCapitalize="none"
            value={email}
            onChangeText={setEmail}
            leftIcon={<Mail size={20} color={THEME_COLORS.textMuted} />}
          />

          {statusMessage ? (
            <View
              className={`rounded-xl p-3 border ${
                statusMessage.isError
                  ? 'bg-allergy-bg border-allergy-border'
                  : 'bg-mint border-primary-border'
              }`}
            >
              <Text
                className={`text-base font-medium leading-6 ${
                  statusMessage.isError
                    ? 'text-allergy-text'
                    : 'text-primary-dark'
                }`}
              >
                {statusMessage.text}
              </Text>
            </View>
          ) : null}

          <PrimaryButton
            label="Send 6-Digit Email OTP"
            icon={<KeyRound size={20} color={THEME_COLORS.navy} />}
            loading={submitting}
            onPress={() => void handleSendOtp()}
          />
        </SurfaceCard>
      ) : null}

      {step === 'enter_otp' ? (
        <SurfaceCard className="gap-4">
          <Text className="text-base font-semibold text-ink leading-6">
            Enter the 6-digit code sent to{' '}
            <Text className="font-bold text-navy">{email.trim().toLowerCase()}</Text>
          </Text>

          {/* 6-Digit Interactive OTP Boxes */}
          <View className="flex-row justify-between gap-2">
            {otpDigits.map((digit, index) => (
              <TextInput
                key={index}
                ref={(el) => {
                  otpRefs.current[index] = el;
                }}
                value={digit}
                onChangeText={(val) => handleOtpChange(index, val)}
                onKeyPress={({ nativeEvent }) =>
                  handleOtpKeyPress(index, nativeEvent.key)
                }
                keyboardType="number-pad"
                maxLength={6}
                selectTextOnFocus
                accessibilityLabel={`OTP digit ${index + 1}`}
                className="flex-1 min-h-[56px] bg-canvas border-2 border-surface-border focus:border-primary rounded-xl text-center text-2xl font-extrabold text-navy"
              />
            ))}
          </View>

          {statusMessage ? (
            <View
              className={`rounded-xl p-3 border ${
                statusMessage.isError
                  ? 'bg-allergy-bg border-allergy-border'
                  : 'bg-mint border-primary-border'
              }`}
            >
              <Text
                className={`text-base font-medium leading-6 ${
                  statusMessage.isError
                    ? 'text-allergy-text'
                    : 'text-primary-dark'
                }`}
              >
                {statusMessage.text}
              </Text>
            </View>
          ) : null}

          <PrimaryButton
            label="Verify 6-Digit OTP"
            loading={submitting}
            onPress={() => void handleVerifyOtp()}
          />

          <View className="items-center pt-1">
            {resendSeconds > 0 ? (
              <Text className="text-base text-slate-600">
                Resend OTP in {resendSeconds}s
              </Text>
            ) : (
              <Pressable onPress={() => void handleSendOtp()}>
                <Text className="text-base font-bold text-primary-dark underline">
                  Resend 6-Digit OTP
                </Text>
              </Pressable>
            )}
          </View>
        </SurfaceCard>
      ) : null}

      {step === 'profile_setup' ? (
        <SurfaceCard className="gap-4">
          <FormField
            label="Full Name *"
            placeholder="e.g., Aarav Sharma"
            value={fullName}
            onChangeText={setFullName}
            leftIcon={<UserRound size={20} color={THEME_COLORS.textMuted} />}
          />

          <View className="flex-row gap-3">
            <View className="flex-1">
              <FormField
                label="Age"
                keyboardType="numeric"
                placeholder="34"
                value={age}
                onChangeText={setAge}
              />
            </View>
            <View className="flex-1">
              <FormField
                label="Blood Group"
                placeholder="O+"
                value={bloodGroup}
                onChangeText={setBloodGroup}
                leftIcon={
                  <Droplets size={18} color={THEME_COLORS.warningText} />
                }
              />
            </View>
          </View>

          <FormField
            label="Known Allergies"
            placeholder="e.g., Penicillin, Sulfa drugs"
            helperText="Separate multiple allergies with commas"
            value={allergiesText}
            onChangeText={setAllergiesText}
            leftIcon={<AlertOctagon size={18} color={THEME_COLORS.warningText} />}
          />

          <FormField
            label="Chronic Conditions"
            placeholder="e.g., Diabetes, Hypertension"
            helperText="Shown on your offline Emergency SOS Card"
            value={chronicText}
            onChangeText={setChronicText}
            leftIcon={<HeartPulse size={18} color={THEME_COLORS.softOrangeText} />}
          />

          <FormField
            label="Emergency Contact"
            placeholder="e.g., Ananya Sharma • +91 98200 11223"
            value={emergencyContact}
            onChangeText={setEmergencyContact}
            leftIcon={<PhoneCall size={18} color={THEME_COLORS.primaryDark} />}
          />

          {statusMessage ? (
            <View className="bg-allergy-bg border border-allergy-border rounded-xl p-3">
              <Text className="text-base font-medium text-allergy-text">
                {statusMessage.text}
              </Text>
            </View>
          ) : null}

          <PrimaryButton
            label="Save Profile & Enter MEDCHOICE"
            icon={<CheckCircle2 size={20} color={THEME_COLORS.navy} />}
            loading={submitting}
            onPress={() => void handleCompleteProfileSetup()}
          />
        </SurfaceCard>
      ) : null}

      <SurfaceCard className="gap-2">
        <StatusBadge
          label={
            isSupabaseConfigured
              ? 'Live Supabase Auth'
              : 'Supabase Key Needed in .env'
          }
          variant={isSupabaseConfigured ? 'benefit' : 'warning'}
          icon={<ShieldCheck size={16} color={THEME_COLORS.primaryDark} />}
        />
        <Text className="text-base text-slate-600 leading-6">
          {isSupabaseConfigured
            ? 'Sessions are encrypted in SecureStore and verified against your live Supabase project.'
            : 'Paste your real EXPO_PUBLIC_SUPABASE_ANON_KEY into .env and restart Expo to send live Email OTP codes.'}
        </Text>
      </SurfaceCard>
    </ScreenContainer>
  );
}
