import { useFocusEffect, useRouter } from 'expo-router';
import {
  ArrowLeftRight,
  BadgeCheck,
  Building2,
  CheckCircle2,
  Clock,
  FileText,
  LogOut,
  Plus,
  ShieldAlert,
  Stethoscope,
  Upload,
  Users,
} from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';

import {
  FormField,
  PrimaryButton,
  ScreenContainer,
  StatusBadge,
  SurfaceCard,
  THEME_COLORS,
} from '@/components/carevault-ui';
import { MedchoiceLogo } from '@/components/medchoice-logo';
import { useAuth } from '@/context/auth-context';
import {
  type HospitalOrgProfile,
  loadHospitalOrg,
  pushNotification,
  saveHospitalOrg,
} from '@/lib/ecosystem-store';
import { uploadHealthDocument } from '@/lib/health-locker';

export default function HospitalDashboardScreen() {
  const router = useRouter();
  const { isSuperAdmin, setAdminPreviewRole, signOut } = useAuth();

  const [org, setOrg] = useState<HospitalOrgProfile | null>(null);
  const [newDocName, setNewDocName] = useState('');
  const [newDocSpec, setNewDocSpec] = useState('');
  const [reportTitle, setReportTitle] = useState('');
  const [reportUploadedMsg, setReportUploadedMsg] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      async function load() {
        const data = await loadHospitalOrg();
        if (active) setOrg(data);
      }
      void load();
      return () => {
        active = false;
      };
    }, [])
  );

  if (!org) return null;

  async function handleAddDoctor() {
    if (!org || !newDocName.trim() || !newDocSpec.trim()) return;
    const updated: HospitalOrgProfile = {
      ...org,
      affiliatedDoctors: [
        ...org.affiliatedDoctors,
        {
          id: `hd-${Date.now()}`,
          name: newDocName.trim(),
          specialty: newDocSpec.trim(),
          schedule: 'Mon–Sat • 10:00 AM – 2:00 PM',
          verified: false,
        },
      ],
    };
    setOrg(updated);
    await saveHospitalOrg(updated);
    setNewDocName('');
    setNewDocSpec('');
  }

  async function handlePartnerReportUpload() {
    if (!org || !reportTitle.trim()) {
      Alert.alert(
        'Report Title Required',
        'Enter the diagnostic report title before uploading to the patient vault.'
      );
      return;
    }

    await uploadHealthDocument({
      title: reportTitle.trim(),
      category: 'Lab Reports',
      issuerName: org.name,
      uri: '',
      fileName: `${reportTitle.trim().replace(/\s+/g, '_')}.pdf`,
      mimeType: 'application/pdf',
      patientId: null,
    });

    await pushNotification({
      title: 'Hospital Report Synced',
      body: `${org.name} uploaded "${reportTitle.trim()}" to your Health Vault.`,
      category: 'report',
    });

    setReportTitle('');
    setReportUploadedMsg(true);
  }

  return (
    <ScreenContainer>
      <View className="flex-row items-center justify-between pb-1">
        <MedchoiceLogo size="sm" />
        <StatusBadge
          label={org.verificationStatus}
          variant={
            org.verificationStatus === 'Verified' ? 'benefit' : 'warning'
          }
          icon={
            org.verificationStatus === 'Verified' ? (
              <BadgeCheck size={16} color={THEME_COLORS.primaryDark} />
            ) : (
              <Clock size={16} color={THEME_COLORS.softOrangeText} />
            )
          }
        />
      </View>

      {/* Organisation Hero Card */}
      <View className="bg-navy rounded-2xl p-4 gap-2.5">
        <View className="flex-row items-center gap-2">
          <Building2 size={22} color="#16C6B1" />
          <Text className="text-xl font-bold text-white flex-1">
            {org.name}
          </Text>
        </View>
        <Text className="text-base text-slate-200">
          {org.orgType} • Reg: {org.registrationNumber}
        </Text>
        <Text className="text-base text-teal-100 leading-6">
          {org.address} • {org.phone}
        </Text>
      </View>

      {org.verificationStatus !== 'Verified' ? (
        <View className="bg-soft-orange-bg border border-soft-orange-border rounded-2xl p-3.5 flex-row items-start gap-2.5">
          <ShieldAlert size={19} color={THEME_COLORS.softOrangeText} />
          <Text className="flex-1 text-base text-soft-orange-text leading-6">
            Organisation pending Super-Admin verification. Approve it in the Admin Dashboard to display the verified badge.
          </Text>
        </View>
      ) : null}

      {/* Analytics Row */}
      <View className="flex-row gap-2.5">
        <SurfaceCard className="flex-1 items-center py-3.5">
          <Text className="text-2xl font-bold text-navy">
            {org.affiliatedDoctors.length}
          </Text>
          <Text className="text-base text-slate-600">Doctors</Text>
        </SurfaceCard>
        <SurfaceCard className="flex-1 items-center py-3.5">
          <Text className="text-2xl font-bold text-primary-dark">
            {org.staffMembers.length}
          </Text>
          <Text className="text-base text-slate-600">Staff</Text>
        </SurfaceCard>
        <SurfaceCard className="flex-1 items-center py-3.5">
          <Text className="text-2xl font-bold text-navy">18</Text>
          <Text className="text-base text-slate-600">Today Visits</Text>
        </SurfaceCard>
      </View>

      {/* Doctor Onboarding & Schedules */}
      <SurfaceCard className="gap-3">
        <View className="flex-row items-center gap-2">
          <Stethoscope size={20} color={THEME_COLORS.primaryDark} />
          <Text className="text-lg font-bold text-navy">
            Affiliated Doctors &amp; Schedules
          </Text>
        </View>

        {org.affiliatedDoctors.map((doc) => (
          <View
            key={doc.id}
            className="bg-canvas border border-surface-border rounded-xl p-3 gap-1"
          >
            <View className="flex-row items-center justify-between gap-2">
              <Text className="text-base font-bold text-navy flex-1">
                {doc.name}
              </Text>
              <StatusBadge
                label={doc.verified ? 'Verified' : 'Pending'}
                variant={doc.verified ? 'benefit' : 'warning'}
              />
            </View>
            <Text className="text-base text-slate-700">{doc.specialty}</Text>
            <Text className="text-base text-slate-600">{doc.schedule}</Text>
          </View>
        ))}

        <View className="gap-2 pt-1">
          <TextInput
            value={newDocName}
            onChangeText={setNewDocName}
            placeholder="Onboard Doctor Name (e.g., Dr. Anil Kapoor)"
            placeholderTextColor="#64748B"
            className="min-h-[48px] bg-canvas border border-surface-border rounded-xl px-3.5 text-base text-ink"
          />
          <View className="flex-row gap-2">
            <TextInput
              value={newDocSpec}
              onChangeText={setNewDocSpec}
              placeholder="Specialisation"
              placeholderTextColor="#64748B"
              className="flex-1 min-h-[48px] bg-canvas border border-surface-border rounded-xl px-3.5 text-base text-ink"
            />
            <Pressable
              onPress={() => void handleAddDoctor()}
              className="min-h-[48px] px-4 rounded-xl bg-primary flex-row items-center gap-1.5"
            >
              <Plus size={18} color={THEME_COLORS.navy} />
              <Text className="text-base font-bold text-navy">Add</Text>
            </Pressable>
          </View>
        </View>
      </SurfaceCard>

      {/* Staff & Role Permissions */}
      <SurfaceCard className="gap-2.5">
        <View className="flex-row items-center gap-2">
          <Users size={20} color={THEME_COLORS.navy} />
          <Text className="text-lg font-bold text-navy">
            Staff Accounts &amp; Role Permissions
          </Text>
        </View>
        {org.staffMembers.map((st) => (
          <View
            key={st.id}
            className="bg-canvas border border-surface-border rounded-xl p-3 gap-0.5"
          >
            <Text className="text-base font-bold text-navy">
              {st.name} • {st.role}
            </Text>
            <Text className="text-base text-primary-dark">
              Access: {st.permission}
            </Text>
          </View>
        ))}
      </SurfaceCard>

      {/* Diagnostic Report Upload to Consented Patient Vault */}
      <SurfaceCard className="gap-3">
        <View className="flex-row items-center gap-2">
          <FileText size={20} color={THEME_COLORS.primaryDark} />
          <Text className="text-lg font-bold text-navy">
            Upload Diagnostic Report to Patient Vault
          </Text>
        </View>

        <FormField
          label="Report Title (for Patient Aarav Sharma)"
          placeholder="e.g., Lipid Profile & Liver Function Panel"
          value={reportTitle}
          onChangeText={(v) => {
            setReportTitle(v);
            setReportUploadedMsg(false);
          }}
        />

        {reportUploadedMsg ? (
          <StatusBadge
            label="Report synced to Patient Health Vault"
            variant="benefit"
            icon={<CheckCircle2 size={16} color={THEME_COLORS.primaryDark} />}
          />
        ) : null}

        <PrimaryButton
          label="Sync Diagnostic Report"
          icon={<Upload size={19} color={THEME_COLORS.navy} />}
          onPress={() => void handlePartnerReportUpload()}
        />
      </SurfaceCard>

      {isSuperAdmin ? (
        <PrimaryButton
          label="Return to Super-Admin Dashboard"
          variant="outline"
          icon={<ArrowLeftRight size={19} color={THEME_COLORS.navy} />}
          onPress={async () => {
            await setAdminPreviewRole(null);
            router.replace('/(admin)/dashboard');
          }}
        />
      ) : null}

      <PrimaryButton
        label="Sign Out"
        variant="subtle-danger"
        icon={<LogOut size={19} color={THEME_COLORS.softOrangeText} />}
        onPress={async () => {
          await signOut();
          router.replace('/(auth)/welcome');
        }}
      />
    </ScreenContainer>
  );
}
