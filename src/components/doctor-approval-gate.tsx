import { useRouter } from 'expo-router';
import {
  CheckCircle2,
  Clock,
  FileCheck2,
  LogOut,
  RefreshCw,
  ShieldAlert,
  XCircle,
} from 'lucide-react-native';
import React, { useState } from 'react';
import { Text, View } from 'react-native';

import {
  PrimaryButton,
  ScreenContainer,
  StatusBadge,
  SurfaceCard,
  THEME_COLORS,
} from '@/components/carevault-ui';
import { MedchoiceLogo } from '@/components/medchoice-logo';
import {
  type DoctorApplicationRow,
  useAuth,
} from '@/context/auth-context';

interface DoctorApprovalGateProps {
  application: DoctorApplicationRow | null;
  onRefresh: () => Promise<void> | void;
}

export function DoctorApprovalGate({
  application,
  onRefresh,
}: DoctorApprovalGateProps) {
  const router = useRouter();
  const { signOut } = useAuth();
  const [refreshing, setRefreshing] = useState(false);

  const isRejected = application?.verification_status === 'rejected';

  async function handleRefresh() {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <ScreenContainer>
      <View className="flex-row items-center justify-between pb-1">
        <MedchoiceLogo size="sm" />
        <StatusBadge
          label={isRejected ? 'Rejected' : 'Verification Pending'}
          variant={isRejected ? 'allergy' : 'warning'}
          icon={
            isRejected ? (
              <XCircle size={16} color={THEME_COLORS.warningText} />
            ) : (
              <Clock size={16} color={THEME_COLORS.softOrangeText} />
            )
          }
        />
      </View>

      <View className="bg-navy rounded-2xl p-5 gap-2">
        <View className="flex-row items-center gap-2">
          <ShieldAlert
            size={22}
            color={isRejected ? '#FCA5A5' : '#FFB86B'}
          />
          <Text className="text-xl font-bold text-white flex-1">
            {isRejected
              ? 'Application Needs Re-Verification'
              : 'Verification Under Review'}
          </Text>
        </View>
        <Text className="text-base text-slate-200 leading-6">
          {isRejected
            ? application?.rejection_reason ||
              'Your Medical Council credentials could not be verified. Update and resubmit clear document images.'
            : 'Your MEDCHOICE Partner Portal access to patient appointments and records remains locked until our Super-Admin verifies your Medical Council registration and uploaded certificates.'}
        </Text>
      </View>

      {application ? (
        <SurfaceCard className="gap-3.5">
          <Text className="text-lg font-bold text-navy">
            Submitted Partner Credentials
          </Text>

          <View className="bg-canvas border border-surface-border rounded-xl p-3.5 gap-1.5">
            <Text className="text-lg font-bold text-navy">
              {application.full_name}
            </Text>
            <Text className="text-base text-slate-700">
              {application.degrees} • {application.specialty}
            </Text>
            <Text className="text-base text-slate-700">
              {application.partner_role === 'clinic'
                ? 'Clinic / Hospital'
                : 'Individual Doctor'}{' '}
              • {application.clinic_name}
            </Text>
            <Text className="text-base font-semibold text-primary-dark mt-1">
              NMC / Council ID: {application.medical_reg_number} (
              {application.year_of_registration || 'Registered'})
            </Text>
            <Text className="text-base text-slate-600">
              {application.state_medical_council}
            </Text>
          </View>

          <View className="gap-2.5">
            <View className="flex-row items-center gap-2.5 bg-benefit-bg border border-benefit-border rounded-xl p-3">
              <CheckCircle2 size={20} color={THEME_COLORS.benefitText} />
              <Text className="text-base font-semibold text-benefit-text flex-1">
                1. Medical Council Registration Recorded
              </Text>
            </View>

            <View className="flex-row items-center gap-2.5 bg-benefit-bg border border-benefit-border rounded-xl p-3">
              <FileCheck2 size={20} color={THEME_COLORS.benefitText} />
              <Text className="text-base font-semibold text-benefit-text flex-1">
                2. Degree Certificate &amp; Govt ID Uploaded to Storage
              </Text>
            </View>

            <View
              className={`flex-row items-center gap-2.5 border rounded-xl p-3 ${
                isRejected
                  ? 'bg-allergy-bg border-allergy-border'
                  : 'bg-soft-orange-bg border-soft-orange-border'
              }`}
            >
              {isRejected ? (
                <XCircle size={20} color={THEME_COLORS.warningText} />
              ) : (
                <Clock size={20} color={THEME_COLORS.softOrangeText} />
              )}
              <Text
                className={`text-base font-semibold flex-1 ${
                  isRejected ? 'text-allergy-text' : 'text-soft-orange-text'
                }`}
              >
                {isRejected
                  ? '3. Rejected by Super-Admin'
                  : '3. Pending Super-Admin Credential Review'}
              </Text>
            </View>
          </View>
        </SurfaceCard>
      ) : null}

      <SurfaceCard className="gap-3">
        <PrimaryButton
          label={
            refreshing ? 'Checking Status...' : 'Check Verification Status'
          }
          icon={<RefreshCw size={19} color={THEME_COLORS.navy} />}
          loading={refreshing}
          onPress={() => void handleRefresh()}
        />

        {isRejected ? (
          <PrimaryButton
            label="Update & Re-Submit Credentials"
            variant="outline"
            onPress={() => router.replace('/(auth)/doctor-signup')}
          />
        ) : null}

        <PrimaryButton
          label="Sign Out"
          variant="subtle-danger"
          icon={<LogOut size={19} color={THEME_COLORS.warningText} />}
          onPress={async () => {
            await signOut();
            router.replace('/(auth)/welcome');
          }}
        />
      </SurfaceCard>
    </ScreenContainer>
  );
}
