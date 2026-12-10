import * as DocumentPicker from 'expo-document-picker';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  ArrowLeftRight,
  BadgeCheck,
  Building2,
  CheckCircle2,
  Clock,
  FileCheck2,
  FileText,
  KeyRound,
  LogOut,
  Plus,
  ShieldAlert,
  Stethoscope,
  Upload,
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
import {
  redeemDoctorPinSession,
  uploadHealthDocument,
} from '@/lib/health-locker';
import { isSupabaseConfigured, supabase } from '../../services/supabase';

interface PickedReportFile {
  uri: string;
  name: string;
  mimeType: string;
}

export default function HospitalDashboardScreen() {
  const router = useRouter();
  const { user, doctorApplication, isSuperAdmin, setAdminPreviewRole, signOut } =
    useAuth();

  const [org, setOrg] = useState<HospitalOrgProfile | null>(null);
  const [todayVisitsCount, setTodayVisitsCount] = useState<number | null>(null);
  const [newDocName, setNewDocName] = useState('');
  const [newDocSpec, setNewDocSpec] = useState('');

  // Consented patient diagnostic report binding state
  const [patientPin, setPatientPin] = useState('');
  const [unlockedPatient, setUnlockedPatient] = useState<{
    patientId: string;
    patientName: string;
    memberSlug: string;
  } | null>(null);
  const [unlockingPin, setUnlockingPin] = useState(false);

  const [reportTitle, setReportTitle] = useState('');
  const [pickedFile, setPickedFile] = useState<PickedReportFile | null>(null);
  const [uploadingReport, setUploadingReport] = useState(false);
  const [reportUploadedMsg, setReportUploadedMsg] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      async function load() {
        const data = await loadHospitalOrg(user?.id ?? null, doctorApplication);
        if (!active) return;
        setOrg(data);

        if (isSupabaseConfigured && doctorApplication?.id) {
          try {
            const todayIso = new Date().toISOString().split('T')[0];
            const { count, error } = await supabase
              .from('appointments')
              .select('id', { count: 'exact', head: true })
              .eq('doctor_application_id', doctorApplication.id)
              .eq('appointment_date', todayIso)
              .neq('status', 'cancelled');

            if (active && !error && typeof count === 'number') {
              setTodayVisitsCount(count);
            }
          } catch {
            if (active) setTodayVisitsCount(null);
          }
        } else if (active) {
          setTodayVisitsCount(null);
        }
      }
      void load();
      return () => {
        active = false;
      };
    }, [doctorApplication, user?.id])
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
          schedule: 'Clinic schedule to be confirmed',
          verified: false,
        },
      ],
    };
    setOrg(updated);
    await saveHospitalOrg(updated, user?.id ?? null);
    setNewDocName('');
    setNewDocSpec('');
  }

  async function handleUnlockPatientByPin() {
    const cleaned = patientPin.trim();
    if (!/^\d{6}$/.test(cleaned)) {
      Alert.alert(
        'Invalid PIN',
        'Ask the patient for their 6-digit Health Locker PIN.'
      );
      return;
    }

    setUnlockingPin(true);
    try {
      const res = await redeemDoctorPinSession(cleaned, user?.id ?? null);
      if (!res.ok || !res.patientId) {
        Alert.alert(
          'Consent PIN Rejected',
          res.error || 'PIN is invalid, expired, revoked, or caller not verified.'
        );
        return;
      }

      setUnlockedPatient({
        patientId: res.patientId,
        patientName: res.patientName || 'Consented Patient',
        memberSlug: res.familyMemberSlug || 'self',
      });
      setPatientPin('');
      setReportUploadedMsg(null);
    } finally {
      setUnlockingPin(false);
    }
  }

  async function handlePickReportFile() {
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'image/*'],
        copyToCacheDirectory: true,
      });
      if (picked.canceled || !picked.assets[0]?.uri) return;
      const asset = picked.assets[0];
      setPickedFile({
        uri: asset.uri,
        name: asset.name || `Diagnostic_Report_${Date.now()}.pdf`,
        mimeType: asset.mimeType || 'application/pdf',
      });
      setReportUploadedMsg(null);
    } catch {
      Alert.alert('File Picker Error', 'Unable to select diagnostic report file.');
    }
  }

  async function handlePartnerReportUpload() {
    if (!org) return;
    if (!unlockedPatient) {
      Alert.alert(
        'Patient Consent Required',
        'Unlock a patient account via their 6-digit Health Locker PIN before uploading a diagnostic report.'
      );
      return;
    }
    if (!reportTitle.trim()) {
      Alert.alert(
        'Report Title Required',
        'Enter the diagnostic report title before uploading.'
      );
      return;
    }
    if (!pickedFile?.uri) {
      Alert.alert(
        'Report File Required',
        'Select a PDF or image diagnostic file from this device before syncing.'
      );
      return;
    }

    setUploadingReport(true);
    try {
      const result = await uploadHealthDocument({
        title: reportTitle.trim(),
        category: 'Lab Reports',
        issuerName: org.name,
        uri: pickedFile.uri,
        fileName: pickedFile.name,
        mimeType: pickedFile.mimeType,
        patientId: unlockedPatient.patientId,
        memberId: unlockedPatient.memberSlug,
        sourceType: 'diagnostic_lab',
      });

      if (!result.syncedToSupabase) {
        Alert.alert(
          'Cloud Sync Incomplete',
          'The report file could not be synced to the patient’s remote Supabase Health Vault. Ensure your partner account is verified and the patient PIN session is active.'
        );
        return;
      }

      await pushNotification({
        title: 'Hospital Report Synced',
        body: `${org.name} uploaded "${reportTitle.trim()}" for ${unlockedPatient.patientName}.`,
        category: 'report',
      });

      setReportTitle('');
      setPickedFile(null);
      setReportUploadedMsg(
        `Synced "${result.document.title}" to ${unlockedPatient.patientName}'s encrypted Health Vault.`
      );
    } finally {
      setUploadingReport(false);
    }
  }

  return (
    <ScreenContainer>
      <View className="flex-row items-center justify-between pb-1">
        <MedchoiceLogo size="sm" />
        <StatusBadge
          label={org.verificationStatus}
          variant={org.verificationStatus === 'Verified' ? 'benefit' : 'warning'}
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
            Organisation pending Super-Admin verification. Live diagnostic report uploads require an approved Partner application.
          </Text>
        </View>
      ) : null}

      {/* Analytics Row (Live counts only — no fabricated visit numbers) */}
      <View className="flex-row gap-2.5">
        <SurfaceCard className="flex-1 items-center py-3.5">
          <Text className="text-2xl font-bold text-navy">
            {org.affiliatedDoctors.length}
          </Text>
          <Text className="text-base text-slate-600">Roster Doctors</Text>
        </SurfaceCard>
        <SurfaceCard className="flex-1 items-center py-3.5">
          <Text className="text-2xl font-bold text-primary-dark">
            {doctorApplication?.current_serving_token ?? '--'}
          </Text>
          <Text className="text-base text-slate-600">Queue Token</Text>
        </SurfaceCard>
        <SurfaceCard className="flex-1 items-center py-3.5">
          <Text className="text-2xl font-bold text-navy">
            {todayVisitsCount !== null ? todayVisitsCount : '--'}
          </Text>
          <Text className="text-base text-slate-600">Today Visits</Text>
        </SurfaceCard>
      </View>

      {/* Doctor Onboarding & Schedules */}
      <SurfaceCard className="gap-3">
        <View className="flex-row items-center gap-2">
          <Stethoscope size={20} color={THEME_COLORS.primaryDark} />
          <Text className="text-lg font-bold text-navy">
            Clinic Doctor Roster (Local Note)
          </Text>
        </View>
        <Text className="text-sm text-slate-600 leading-5">
          Track roster schedules for your clinic. Each clinician must complete separate credential verification in the Partner Portal before issuing verified prescriptions.
        </Text>

        {org.affiliatedDoctors.length === 0 ? (
          <View className="bg-canvas border border-surface-border rounded-xl p-3">
            <Text className="text-base text-slate-600">
              No affiliated doctors listed in your local clinic roster yet.
            </Text>
          </View>
        ) : (
          org.affiliatedDoctors.map((doc) => (
            <View
              key={doc.id}
              className="bg-canvas border border-surface-border rounded-xl p-3 gap-1"
            >
              <View className="flex-row items-center justify-between gap-2">
                <Text className="text-base font-bold text-navy flex-1">
                  {doc.name}
                </Text>
                <StatusBadge
                  label={doc.verified ? 'Verified' : 'Unverified Note'}
                  variant={doc.verified ? 'benefit' : 'warning'}
                />
              </View>
              <Text className="text-base text-slate-700">{doc.specialty}</Text>
              <Text className="text-base text-slate-600">{doc.schedule}</Text>
            </View>
          ))
        )}

        <View className="gap-2 pt-1">
          <TextInput
            value={newDocName}
            onChangeText={setNewDocName}
            placeholder="Add Doctor Name to Clinic Roster"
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

      {/* Diagnostic Report Upload to Consented Patient Vault */}
      <SurfaceCard className="gap-3">
        <View className="flex-row items-center gap-2">
          <FileText size={20} color={THEME_COLORS.primaryDark} />
          <Text className="text-lg font-bold text-navy">
            Upload Diagnostic Report to Patient Vault
          </Text>
        </View>

        <View className="bg-canvas border border-surface-border rounded-xl p-3 gap-2.5">
          <Text className="text-base font-semibold text-navy">
            1. Bind Patient via 6-Digit Consent PIN
          </Text>
          {unlockedPatient ? (
            <View className="bg-mint border border-primary-border rounded-xl p-2.5 flex-row items-center justify-between gap-2">
              <Text className="text-base font-bold text-primary-dark flex-1">
                Unlocked: {unlockedPatient.patientName} ({unlockedPatient.memberSlug})
              </Text>
              <Pressable onPress={() => setUnlockedPatient(null)}>
                <Text className="text-sm font-bold text-navy">Change</Text>
              </Pressable>
            </View>
          ) : (
            <View className="flex-row gap-2">
              <TextInput
                value={patientPin}
                onChangeText={(v) => setPatientPin(v.replace(/\D/g, '').slice(0, 6))}
                keyboardType="number-pad"
                placeholder="6-digit PIN"
                placeholderTextColor="#64748B"
                maxLength={6}
                className="flex-1 min-h-[48px] bg-surface border border-surface-border rounded-xl px-3.5 text-base font-bold text-navy"
              />
              <Pressable
                disabled={unlockingPin}
                onPress={() => void handleUnlockPatientByPin()}
                className="min-h-[48px] px-4 rounded-xl bg-navy flex-row items-center gap-1.5"
              >
                <KeyRound size={17} color="#FFFFFF" />
                <Text className="text-base font-bold text-white">
                  {unlockingPin ? 'Checking...' : 'Unlock'}
                </Text>
              </Pressable>
            </View>
          )}
        </View>

        <FormField
          label="2. Report Title"
          placeholder="e.g., Lipid Profile & Liver Function Panel"
          value={reportTitle}
          onChangeText={(v) => {
            setReportTitle(v);
            setReportUploadedMsg(null);
          }}
        />

        <PrimaryButton
          label={pickedFile ? `Selected: ${pickedFile.name}` : '3. Choose Diagnostic PDF / Image'}
          variant="outline"
          icon={<FileCheck2 size={19} color={THEME_COLORS.navy} />}
          onPress={() => void handlePickReportFile()}
        />

        {reportUploadedMsg ? (
          <StatusBadge
            label={reportUploadedMsg}
            variant="benefit"
            icon={<CheckCircle2 size={16} color={THEME_COLORS.primaryDark} />}
          />
        ) : null}

        <PrimaryButton
          label="Sync Diagnostic Report to Patient"
          loading={uploadingReport}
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
