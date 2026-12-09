import { useRouter } from 'expo-router';
import {
  ArrowRight,
  Building2,
  ShieldCheck,
  UserRound,
} from 'lucide-react-native';
import React from 'react';
import { Pressable, Text, View } from 'react-native';

import {
  PrimaryButton,
  ScreenContainer,
  StatusBadge,
  SurfaceCard,
  THEME_COLORS,
} from '@/components/carevault-ui';
import { MedchoiceLogo } from '@/components/medchoice-logo';

export default function WelcomeScreen() {
  const router = useRouter();

  return (
    <ScreenContainer>
      {/* Hero Section with MEDCHOICE Logo */}
      <View className="pt-8 pb-4 items-center gap-3">
        <MedchoiceLogo size="lg" />

        <StatusBadge
          label="Smarter Healthcare. Better Choices."
          variant="teal"
          icon={<ShieldCheck size={16} color={THEME_COLORS.primaryDark} />}
        />

        <Text className="text-base text-ink opacity-85 text-center leading-6 px-3">
          Your medicines, verified doctors, and private family Health Vault — secured by live Email OTP authentication.
        </Text>
      </View>

      {/* Primary Entry Route: Patient Email OTP Login / Sign Up */}
      <SurfaceCard className="gap-4 border-2 border-primary-border">
        <View className="flex-row items-center gap-3">
          <View className="w-12 h-12 rounded-2xl bg-mint border border-primary-border items-center justify-center">
            <UserRound size={24} color={THEME_COLORS.primaryDark} />
          </View>
          <View className="flex-1">
            <Text className="text-xl font-bold text-navy">
              For Patients &amp; Families
            </Text>
            <Text className="text-base text-slate-600">
              Medicines, AI Lab Reports &amp; Doctor Visits
            </Text>
          </View>
        </View>

        <PrimaryButton
          label="Continue as Patient (Email OTP Login)"
          icon={<ArrowRight size={20} color={THEME_COLORS.navy} />}
          onPress={() => router.push('/(auth)/login')}
        />
      </SurfaceCard>

      {/* Separate Partner Portal Card: Doctor, Clinic or Hospital */}
      <Pressable
        onPress={() => router.push('/(auth)/doctor-signup')}
        accessibilityRole="button"
        accessibilityLabel="Doctor, Clinic or Hospital Open Verified Partner Portal"
        className="bg-navy rounded-2xl p-5 gap-3 mt-1 active:opacity-95"
      >
        <View className="flex-row items-center justify-between">
          <View className="flex-row items-center gap-2 bg-white/15 px-3 py-1 rounded-full">
            <Building2 size={15} color="#16C6B1" />
            <Text className="text-base font-semibold text-mint">
              Partner Portal
            </Text>
          </View>
          <ArrowRight size={22} color="#16C6B1" />
        </View>

        <Text className="text-xl font-bold text-white leading-7">
          Doctor, Clinic or Hospital? → Open Verified Partner Portal
        </Text>
        <Text className="text-base text-slate-200 leading-6">
          Medical Council verification, live credential checks, queue tokens, and QR digital prescriptions.
        </Text>
      </Pressable>
    </ScreenContainer>
  );
}
