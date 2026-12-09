import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  Activity,
  AlarmClock,
  Calendar,
  Camera,
  Download,
  FileCheck2,
  FileText,
  Folder,
  History,
  Hospital,
  Image as ImageIcon,
  KeyRound,
  Lock,
  Pill,
  Plus,
  ScanLine,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react-native';
import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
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
import { FamilySwitcherPill } from '@/components/family-switcher';
import {
  AddHistoryModal,
  DocumentViewerModal,
  ShareAccessModal,
  UploadDocumentModal,
} from '@/components/locker-modals';
import { PillReminderModal } from '@/components/pill-reminder-modal';
import { VitalsSummaryCard } from '@/components/vitals-card';
import { useAuth } from '@/context/auth-context';
import { useFamily } from '@/context/family-context';
import {
  addMedicalHistoryEntry,
  type BookedDoctorAccess,
  deleteHealthDocument,
  EMPTY_PATIENT_VITALS,
  fetchHealthDocuments,
  fetchMedicalHistory,
  formatReadableDate,
  generateOneTimePin,
  type HealthDocument,
  inferDocumentFolder,
  inferDocumentSpecialty,
  loadBookedDoctorAccess,
  loadOrCreateLockerPin,
  loadPatientVitals,
  type MedicalHistoryEntry,
  type PatientVitals,
  saveBookedDoctorAccess,
  saveLockerPin,
  savePatientVitals,
  updateBookedDoctorAccessPreference,
  uploadHealthDocument,
  VAULT_FOLDERS,
  VAULT_SPECIALTIES,
  type VaultFolder,
  type VaultSpecialty,
  type VerificationSource,
} from '@/lib/health-locker';
import {
  appendConsentAuditLog,
  type ConsentAuditEntry,
  loadConsentAuditLogs,
} from '@/lib/ecosystem-store';
import {
  downloadOrSharePrescriptionFile,
  type PrescriptionSlipData,
} from '../../services/prescription-generator';
import { isSupabaseConfigured, supabase } from '../../services/supabase';

function VerificationBadge({ source }: { source: VerificationSource }) {
  if (source === 'diagnostic_lab') {
    return (
      <View className="flex-row items-center self-start gap-1.5 bg-accent-soft border border-accent-border px-3 py-1 rounded-full">
        <ShieldCheck size={15} color={THEME_COLORS.accent} />
        <Text className="text-base font-semibold text-accent">
          Synced from Diagnostic Lab
        </Text>
      </View>
    );
  }

  if (source === 'verified_doctor') {
    return (
      <View className="flex-row items-center self-start gap-1.5 bg-primary-soft border border-primary-border px-3 py-1 rounded-full">
        <FileCheck2 size={15} color={THEME_COLORS.primary} />
        <Text className="text-base font-semibold text-primary-dark">
          Verified Doctor Rx
        </Text>
      </View>
    );
  }

  return (
    <View className="flex-row items-center self-start gap-1.5 bg-slate-100 border border-slate-200 px-3 py-1 rounded-full">
      <Upload size={15} color={THEME_COLORS.textSecondary} />
      <Text className="text-base font-semibold text-slate-700">
        Uploaded by You
      </Text>
    </View>
  );
}

function getFolderIcon(folder: VaultFolder) {
  switch (folder) {
    case 'X-Ray':
      return <ScanLine size={20} color={THEME_COLORS.cyan} />;
    case 'Diagnostic Reports':
      return <FileText size={20} color={THEME_COLORS.accent} />;
    case 'Blood Tests':
      return <Activity size={20} color={THEME_COLORS.warningText} />;
    case 'Prescriptions':
      return <FileCheck2 size={20} color={THEME_COLORS.primary} />;
    case 'Past Hospital Visits':
      return <Hospital size={20} color={THEME_COLORS.royal} />;
  }
}

export default function PatientLockerScreen() {
  const router = useRouter();
  const { session } = useAuth();
  const { activeMember, activeMemberId, bodyTextClass } = useFamily();
  const patientId = session?.user?.id ?? null;

  const [activeTab, setActiveTab] = useState<'timeline' | 'vault'>('vault');
  const [historyItems, setHistoryItems] = useState<MedicalHistoryEntry[]>([]);
  const [documents, setDocuments] = useState<HealthDocument[]>([]);
  const [vitals, setVitals] = useState<PatientVitals>(EMPTY_PATIENT_VITALS);
  const [vitalsModalVisible, setVitalsModalVisible] = useState(false);
  const [vitalsDraft, setVitalsDraft] = useState<PatientVitals>(EMPTY_PATIENT_VITALS);
  const [selectedFolder, setSelectedFolder] = useState<'All' | VaultFolder>(
    'All'
  );
  const [selectedSpecialty, setSelectedSpecialty] =
    useState<VaultSpecialty>('All');
  const [recordSearch, setRecordSearch] = useState('');
  const [auditLogs, setAuditLogs] = useState<ConsentAuditEntry[]>([]);
  const [bookedDoctors, setBookedDoctors] = useState<BookedDoctorAccess[]>([]);

  const [accessPin, setAccessPin] = useState(() => generateOneTimePin());
  const [shareModalVisible, setShareModalVisible] = useState(false);
  const [addHistoryVisible, setAddHistoryVisible] = useState(false);
  const [uploadVisible, setUploadVisible] = useState(false);
  const [analyzePickerVisible, setAnalyzePickerVisible] = useState(false);
  const [viewingDoc, setViewingDoc] = useState<HealthDocument | null>(null);
  const [autoAnalyzeViewer, setAutoAnalyzeViewer] = useState(false);
  const [autoExplainRxViewer, setAutoExplainRxViewer] = useState(false);
  const [realtimeRxBanner, setRealtimeRxBanner] = useState(false);
  const [viewerImageBase64, setViewerImageBase64] = useState<string | null>(
    null
  );
  const [reminderMedName, setReminderMedName] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;

      async function bootstrapLocker() {
        const [history, docs, doctors, pin, loadedVitals, logs] =
          await Promise.all([
            fetchMedicalHistory(patientId, activeMemberId),
            fetchHealthDocuments(patientId, activeMemberId),
            loadBookedDoctorAccess(patientId),
            loadOrCreateLockerPin(activeMemberId),
            loadPatientVitals(activeMemberId, patientId),
            loadConsentAuditLogs(patientId),
          ]);

        if (!active) return;
        setHistoryItems(history);
        setDocuments(docs);
        setBookedDoctors(doctors);
        setAccessPin(pin);
        setVitals(loadedVitals);
        setAuditLogs(logs);
      }

      void bootstrapLocker();

      if (!isSupabaseConfigured || !patientId) {
        return () => {
          active = false;
        };
      }

      const channel = supabase
        .channel(`patient_prescriptions:${patientId}`)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'prescriptions',
            filter: `patient_user_id=eq.${patientId}`,
          },
          () => {
            setRealtimeRxBanner(true);
            void bootstrapLocker();
          }
        )
        .subscribe();

      return () => {
        active = false;
        void supabase.removeChannel(channel);
      };
    }, [patientId, activeMemberId])
  );

  const folderCounts = useMemo(() => {
    const counts: Record<VaultFolder, number> = {
      'X-Ray': 0,
      'Diagnostic Reports': 0,
      'Blood Tests': 0,
      Prescriptions: 0,
      'Past Hospital Visits': 0,
    };
    for (const doc of documents) {
      const folder = inferDocumentFolder(doc);
      counts[folder] += 1;
    }
    return counts;
  }, [documents]);

  const filteredDocuments = useMemo(() => {
    const q = recordSearch.trim().toLowerCase();
    return documents.filter((doc) => {
      const folderOk =
        selectedFolder === 'All' || inferDocumentFolder(doc) === selectedFolder;
      const specialtyOk =
        selectedSpecialty === 'All' ||
        inferDocumentSpecialty(doc) === selectedSpecialty;
      const searchOk =
        !q ||
        doc.title.toLowerCase().includes(q) ||
        doc.issuerName.toLowerCase().includes(q) ||
        doc.summaryText.toLowerCase().includes(q);
      return folderOk && specialtyOk && searchOk;
    });
  }, [documents, selectedFolder, selectedSpecialty, recordSearch]);

  const filteredHistory = useMemo(() => {
    const q = recordSearch.trim().toLowerCase();
    if (!q) return historyItems;
    return historyItems.filter(
      (item) =>
        item.conditionName.toLowerCase().includes(q) ||
        item.doctorNotes.toLowerCase().includes(q) ||
        item.medicinesUsed.some((m) => m.name.toLowerCase().includes(q))
    );
  }, [historyItems, recordSearch]);

  function openVitalsEditor() {
    setVitalsDraft({
      heartRate: vitals.heartRate === '--' ? '' : vitals.heartRate,
      bloodPressure: vitals.bloodPressure === '--' ? '' : vitals.bloodPressure,
      bodyTemp: vitals.bodyTemp === '--' ? '' : vitals.bodyTemp,
      spo2: vitals.spo2 === '--' ? '' : vitals.spo2,
      bloodSugar: vitals.bloodSugar === '--' ? '' : vitals.bloodSugar,
      bmi: vitals.bmi === '--' ? '' : vitals.bmi,
      recordedAt: vitals.recordedAt,
    });
    setVitalsModalVisible(true);
  }

  async function handleSaveVitals() {
    const todayLabel = formatReadableDate(new Date().toISOString().split('T')[0]);
    const saved: PatientVitals = {
      heartRate: vitalsDraft.heartRate.trim() || '--',
      bloodPressure: vitalsDraft.bloodPressure.trim() || '--',
      bodyTemp: vitalsDraft.bodyTemp.trim() || '--',
      spo2: vitalsDraft.spo2.trim() || '--',
      bloodSugar: vitalsDraft.bloodSugar.trim() || '--',
      bmi: vitalsDraft.bmi.trim() || '--',
      recordedAt: todayLabel,
    };
    setVitals(saved);
    setVitalsModalVisible(false);
    await savePatientVitals(saved, activeMemberId, patientId);
    const logs = await appendConsentAuditLog(
      {
        actor: activeMember.fullName,
        action: 'Updated Health Vault vitals summary',
        expiryLabel: 'Private patient record',
      },
      patientId
    );
    setAuditLogs(logs);
  }

  function handleToggleDoctorAccess(doctorId: string) {
    setBookedDoctors((prev) => {
      const target = prev.find((d) => d.id === doctorId);
      const updated = prev.map((d) =>
        d.id === doctorId ? { ...d, hasAccess: !d.hasAccess } : d
      );
      void saveBookedDoctorAccess(updated, patientId);
      if (target) {
        void updateBookedDoctorAccessPreference(
          doctorId,
          !target.hasAccess,
          patientId
        );
        void appendConsentAuditLog(
          {
            actor: `${target.doctorName} (${target.clinicName})`,
            action: !target.hasAccess
              ? 'Access granted by patient'
              : 'Access revoked by patient',
            expiryLabel: !target.hasAccess ? 'Expires in 7 days' : 'Revoked',
          },
          patientId
        ).then(setAuditLogs);
      }
      return updated;
    });
  }

  function handleDeleteDocument(doc: HealthDocument) {
    Alert.alert(
      'Delete Record',
      `Remove "${doc.title}" from your Health Vault?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            const next = await deleteHealthDocument(
              doc.id,
              patientId,
              activeMemberId
            );
            setDocuments(next);
            const logs = await appendConsentAuditLog(
              {
                actor: activeMember.fullName,
                action: `Deleted record: ${doc.title}`,
                expiryLabel: 'Retention action logged',
              },
              patientId
            );
            setAuditLogs(logs);
          },
        },
      ]
    );
  }

  async function handleSaveHistory(input: {
    conditionName: string;
    diagnosedDate: string;
    medicinesText: string;
    doctorNotes: string;
  }) {
    const created = await addMedicalHistoryEntry(
      input,
      patientId,
      activeMemberId
    );
    setHistoryItems((prev) =>
      [created, ...prev].sort((a, b) =>
        b.diagnosedDate.localeCompare(a.diagnosedDate)
      )
    );
  }

  async function handleUploadComplete(input: {
    title: string;
    category: 'Lab Reports' | 'Prescriptions' | 'Scans';
    issuerName: string;
    uri: string;
    fileName: string;
    mimeType: string;
  }) {
    const { document } = await uploadHealthDocument({
      ...input,
      patientId,
      memberId: activeMemberId,
    });
    setDocuments((prev) => [document, ...prev]);
  }

  async function handleAnalyzePhotoPick(useCamera: boolean) {
    try {
      if (useCamera) {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          Alert.alert(
            'Permission Needed',
            'Please allow camera access to capture your lab report.'
          );
          return;
        }
      }

      const result = useCamera
        ? await ImagePicker.launchCameraAsync({
            mediaTypes: ['images'],
            quality: 0.7,
            base64: true,
          })
        : await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            quality: 0.7,
            base64: true,
          });

      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];
        const { document } = await uploadHealthDocument({
          title: asset.fileName
            ? asset.fileName.replace(/\.[^/.]+$/, '')
            : 'Uploaded Lab Report',
          category: 'Lab Reports',
          issuerName: 'AI Report Scan',
          uri: asset.uri,
          fileName: asset.fileName || `lab-report-${Date.now()}.jpg`,
          mimeType: asset.mimeType || 'image/jpeg',
          patientId,
          memberId: activeMemberId,
        });
        setDocuments((prev) => [document, ...prev]);
        setAnalyzePickerVisible(false);
        setViewerImageBase64(asset.base64 ?? null);
        setAutoAnalyzeViewer(true);
        setViewingDoc(document);
      }
    } catch {
      Alert.alert(
        'Scanner Unavailable',
        'Could not open image picker. Try analyzing an existing vault report below.'
      );
    }
  }

  async function handleAnalyzePdfPick() {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'image/*'],
        copyToCacheDirectory: true,
      });

      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];
        const { document } = await uploadHealthDocument({
          title: asset.name.replace(/\.[^/.]+$/, '') || 'Uploaded Lab Report',
          category: 'Lab Reports',
          issuerName: 'Uploaded Diagnostic Report',
          uri: asset.uri,
          fileName: asset.name,
          mimeType: asset.mimeType || 'application/pdf',
          patientId,
          memberId: activeMemberId,
        });
        setDocuments((prev) => [document, ...prev]);
        setAnalyzePickerVisible(false);
        setViewerImageBase64(null);
        setAutoAnalyzeViewer(true);
        setViewingDoc(document);
      }
    } catch {
      Alert.alert('File Picker Error', 'Unable to pick document right now.');
    }
  }

  function handleOpenMedicineGuide(medicineId?: string, medName?: string) {
    if (medicineId) {
      router.push({
        pathname: '/(patient)/medicines',
        params: { openId: medicineId, q: medName ?? '' },
      });
    } else if (medName) {
      router.push({
        pathname: '/(patient)/medicines',
        params: { q: medName },
      });
    } else {
      router.push('/(patient)/medicines');
    }
  }

  return (
    <ScreenContainer>
      {/* Header + Family Switcher */}
      <View className="flex-row items-start justify-between gap-2 pb-1">
        <View className="flex-1 gap-0.5">
          <Text className="text-base font-bold text-accent tracking-wide">
            MEDCHOICE • HEALTH VAULT
          </Text>
          <Text className="text-2xl font-bold text-royal tracking-tight">
            {activeMember.label}&apos;s Vault
          </Text>
        </View>
        <FamilySwitcherPill />
      </View>

      {/* 1. Privacy & Doctor Access Control Banner (#0A2540) */}
      <View className="bg-royal rounded-2xl p-4 gap-3">
        <View className="flex-row items-start gap-3">
          <View className="w-11 h-11 rounded-xl bg-white/15 items-center justify-center mt-0.5">
            <Lock size={22} color="#5EEAD4" />
          </View>
          <Text className="flex-1 text-base font-bold text-white leading-6">
            Private Health Locker — Approved Doctors Only
          </Text>
        </View>

        <Pressable
          onPress={() => setShareModalVisible(true)}
          accessibilityRole="button"
          accessibilityLabel="Share 6-Digit Doctor PIN"
          className="min-h-[48px] bg-primary rounded-xl px-4 flex-row items-center justify-center gap-2 active:bg-primary-dark"
        >
          <KeyRound size={18} color="#FFFFFF" />
          <Text className="text-base font-semibold text-white">
            Share 6-Digit Doctor PIN
          </Text>
        </Pressable>
      </View>

      {/* 2. Latest Vitals & Examination Summary 3x2 Card + Upload CTA */}
      <VitalsSummaryCard vitals={vitals} onAddVitals={openVitalsEditor} />

      <View className="gap-2.5">
        <PrimaryButton
          label="+ Upload Report / Prescription"
          variant="primary"
          icon={<Upload size={20} color={THEME_COLORS.navy} />}
          onPress={() => setUploadVisible(true)}
        />
        <PrimaryButton
          label="Analyze My Report with AI"
          variant="accent"
          icon={<Sparkles size={20} color="#FFFFFF" />}
          onPress={() => setAnalyzePickerVisible(true)}
        />
      </View>

      {/* Search Records Input */}
      <View className="min-h-[50px] bg-surface border border-surface-border rounded-2xl px-4 flex-row items-center gap-2.5">
        <Search size={19} color={THEME_COLORS.primaryDark} />
        <TextInput
          value={recordSearch}
          onChangeText={setRecordSearch}
          placeholder="Search reports, prescriptions, or illnesses..."
          placeholderTextColor="#64748B"
          className="flex-1 text-base text-ink py-2.5"
        />
        {recordSearch.length > 0 ? (
          <Pressable
            onPress={() => setRecordSearch('')}
            className="w-8 h-8 rounded-full bg-slate-100 items-center justify-center"
          >
            <X size={16} color={THEME_COLORS.textSecondary} />
          </Pressable>
        ) : null}
      </View>

      {/* 3. Segmented Pill Switcher */}
      <View className="bg-surface border border-surface-border rounded-2xl p-1.5 flex-row gap-1.5">
        <Pressable
          onPress={() => setActiveTab('vault')}
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === 'vault' }}
          className={`flex-1 min-h-[50px] rounded-xl px-2.5 flex-row items-center justify-center gap-1.5 ${
            activeTab === 'vault' ? 'bg-royal' : 'bg-transparent'
          }`}
        >
          <Folder
            size={18}
            color={activeTab === 'vault' ? '#FFFFFF' : THEME_COLORS.royal}
          />
          <Text
            numberOfLines={2}
            className={`text-base font-semibold text-center ${
              activeTab === 'vault' ? 'text-white' : 'text-royal'
            }`}
          >
            Reports Vault
          </Text>
        </Pressable>

        <Pressable
          onPress={() => setActiveTab('timeline')}
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === 'timeline' }}
          className={`flex-1 min-h-[50px] rounded-xl px-2.5 flex-row items-center justify-center gap-1.5 ${
            activeTab === 'timeline' ? 'bg-royal' : 'bg-transparent'
          }`}
        >
          <History
            size={18}
            color={activeTab === 'timeline' ? '#FFFFFF' : THEME_COLORS.royal}
          />
          <Text
            numberOfLines={2}
            className={`text-base font-semibold text-center ${
              activeTab === 'timeline' ? 'text-white' : 'text-royal'
            }`}
          >
            Illness &amp; Medicine History
          </Text>
        </Pressable>
      </View>

      {activeTab === 'vault' ? (
        <View className="gap-3">
          {realtimeRxBanner ? (
            <SurfaceCard className="bg-benefit-bg border-benefit-border flex-row items-center justify-between gap-2">
              <View className="flex-1">
                <Text className="text-base font-bold text-benefit-text">
                  New QR-Verified Prescription Delivered!
                </Text>
                <Text className="text-base text-benefit-text">
                  Tap your newest prescription below to view or get an AI explanation.
                </Text>
              </View>
              <Pressable
                onPress={() => setRealtimeRxBanner(false)}
                className="w-8 h-8 rounded-full bg-surface items-center justify-center"
              >
                <X size={16} color={THEME_COLORS.benefitText} />
              </Pressable>
            </SurfaceCard>
          ) : null}

          {/* 2-Column Folder Grid Overview */}
          <SurfaceCard className="gap-3">
            <View className="flex-row items-center justify-between">
              <Text className="text-lg font-bold text-royal">
                Medical Folders
              </Text>
              {selectedFolder !== 'All' ? (
                <Pressable onPress={() => setSelectedFolder('All')}>
                  <Text className="text-base font-semibold text-accent">
                    Show All ({documents.length})
                  </Text>
                </Pressable>
              ) : null}
            </View>

            <View className="flex-row flex-wrap gap-2.5">
              {VAULT_FOLDERS.map((folder) => {
                const isSelected = selectedFolder === folder;
                const count = folderCounts[folder];
                return (
                  <Pressable
                    key={folder}
                    onPress={() =>
                      setSelectedFolder(isSelected ? 'All' : folder)
                    }
                    style={{ width: '48%' }}
                    className={`rounded-xl border p-3 gap-2 ${
                      isSelected
                        ? 'bg-primary-soft border-primary'
                        : 'bg-canvas border-surface-border'
                    }`}
                  >
                    <View className="flex-row items-center justify-between">
                      <View className="w-9 h-9 rounded-lg bg-surface border border-surface-border items-center justify-center">
                        {getFolderIcon(folder)}
                      </View>
                      <Text className="text-base font-bold text-royal">
                        {count}
                      </Text>
                    </View>
                    <Text
                      numberOfLines={2}
                      className="text-base font-semibold text-royal leading-5"
                    >
                      {folder}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </SurfaceCard>

          {/* Specialty Filter Chips */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              paddingVertical: 2,
              paddingRight: 16,
            }}
          >
            {VAULT_SPECIALTIES.map((specialty) => {
              const active = selectedSpecialty === specialty;
              return (
                <Pressable
                  key={specialty}
                  onPress={() => setSelectedSpecialty(specialty)}
                  style={{ flexShrink: 0, paddingHorizontal: 18 }}
                  className={`min-h-[46px] rounded-full border items-center justify-center ${
                    active
                      ? 'bg-primary border-primary'
                      : 'bg-surface border-surface-border'
                  }`}
                >
                  <Text
                    style={{ flexShrink: 0 }}
                    className={`text-base font-semibold ${
                      active ? 'text-navy' : 'text-slate-700'
                    }`}
                  >
                    {specialty}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* DigiLocker Document Cards */}
          {filteredDocuments.map((doc) => (
            <Pressable
              key={doc.id}
              onPress={() => setViewingDoc(doc)}
              accessibilityRole="button"
              accessibilityLabel={`Open ${doc.title}`}
              className="bg-surface border border-surface-border rounded-2xl p-4 gap-3 active:bg-slate-50"
            >
              <View className="flex-row items-start gap-3">
                <View className="w-12 h-12 rounded-xl bg-accent-soft border border-accent-border items-center justify-center">
                  <FileText size={24} color={THEME_COLORS.accent} />
                </View>
                <View className="flex-1">
                  <Text className="text-[18px] font-bold text-royal leading-6">
                    {doc.title}
                  </Text>
                  <Text className="text-base text-slate-600 mt-0.5">
                    {doc.issuerName} • {formatReadableDate(doc.documentDate)}
                  </Text>
                </View>
              </View>

              <View className="flex-row items-center justify-between gap-2 flex-wrap">
                <VerificationBadge source={doc.sourceType} />
                <View className="flex-row items-center gap-3">
                  <Text className="text-base font-semibold text-accent">
                    Tap to View
                  </Text>
                  <Pressable
                    onPress={() => handleDeleteDocument(doc)}
                    accessibilityRole="button"
                    accessibilityLabel={`Delete ${doc.title}`}
                    className="w-9 h-9 rounded-full bg-slate-100 items-center justify-center"
                  >
                    <Trash2 size={16} color={THEME_COLORS.warningText} />
                  </Pressable>
                </View>
              </View>

              {doc.category === 'Prescriptions' ? (
                <View className="gap-2.5">
                  {doc.jpgUrl ? (
                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation?.();
                        setAutoAnalyzeViewer(false);
                        setAutoExplainRxViewer(false);
                        setViewingDoc(doc);
                      }}
                      className="rounded-xl overflow-hidden border border-slate-200 bg-slate-50"
                    >
                      <Image
                        source={{ uri: doc.jpgUrl }}
                        resizeMode="cover"
                        className="w-full h-40"
                      />
                      <View className="px-3 py-1.5 bg-mint border-t border-primary-border flex-row items-center justify-between">
                        <Text className="text-sm font-bold text-navy">
                          Rx Preview • Tap to Zoom
                        </Text>
                        {doc.verificationId ? (
                          <Text className="text-sm font-bold text-primary-dark">
                            {doc.verificationId}
                          </Text>
                        ) : null}
                      </View>
                    </Pressable>
                  ) : null}

                  {doc.prescribedItems && doc.prescribedItems.length > 0 ? (
                    <View className="bg-slate-50 border border-slate-200 rounded-xl p-3 gap-1.5">
                      {doc.prescribedItems.slice(0, 3).map((item, idx) => (
                        <Text
                          key={`${doc.id}-rx-${idx}`}
                          className="text-base text-navy font-semibold"
                        >
                          {idx + 1}. {item.name} —{' '}
                          <Text className="font-normal text-slate-600">
                            {item.dosage}
                          </Text>
                        </Text>
                      ))}
                      {doc.prescribedItems.length > 3 ? (
                        <Text className="text-sm font-semibold text-primary-dark">
                          +{doc.prescribedItems.length - 3} more medicine(s)
                        </Text>
                      ) : null}
                    </View>
                  ) : null}

                  <View className="flex-row gap-2">
                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation?.();
                        const rxCode = doc.verificationId || doc.id;
                        const fallbackSlip: PrescriptionSlipData = {
                          rxCode,
                          clinicName: doc.issuerName || 'MEDCHOICE Clinic',
                          doctorName: doc.doctorName || doc.issuerName || 'Verified Doctor',
                          doctorRegNo: doc.doctorRegNumber || 'NMC Verified',
                          patientName: activeMember?.fullName || 'Patient',
                          patientAge: activeMember?.age ? Number(activeMember.age) || null : null,
                          patientBloodGroup: activeMember?.bloodGroup,
                          issuedDate: doc.documentDate,
                          diagnosis: doc.diagnosisText || doc.title,
                          medicines: (doc.prescribedItems ?? []).map((item) => ({
                            name: item.name,
                            dosage: item.dosage,
                          })),
                          advice: doc.adviceText,
                        };
                        void downloadOrSharePrescriptionFile({
                          url: doc.pdfUrl,
                          fileName: `${rxCode}.pdf`,
                          mimeType: 'application/pdf',
                          fallbackHtmlData: fallbackSlip,
                        }).catch(() =>
                          Alert.alert('Unable to open PDF', 'Please try again.')
                        );
                      }}
                      className="flex-1 min-h-[46px] bg-navy rounded-xl px-3 flex-row items-center justify-center gap-1.5"
                    >
                      <Download size={16} color="#FFFFFF" />
                      <Text className="text-sm font-bold text-white">
                        View / Save PDF
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation?.();
                        if (!doc.jpgUrl) {
                          setAutoAnalyzeViewer(false);
                          setAutoExplainRxViewer(false);
                          setViewingDoc(doc);
                          return;
                        }
                        const rxCode = doc.verificationId || doc.id;
                        void downloadOrSharePrescriptionFile({
                          url: doc.jpgUrl,
                          fileName: `${rxCode}.jpg`,
                          mimeType: 'image/jpeg',
                        }).catch(() =>
                          Alert.alert('Unable to share JPG', 'Please try again.')
                        );
                      }}
                      className="flex-1 min-h-[46px] bg-white border border-navy rounded-xl px-3 flex-row items-center justify-center gap-1.5"
                    >
                      <Share2 size={16} color={THEME_COLORS.navy} />
                      <Text className="text-sm font-bold text-navy">
                        Save / Share JPG
                      </Text>
                    </Pressable>
                  </View>

                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation?.();
                      setAutoAnalyzeViewer(false);
                      setAutoExplainRxViewer(true);
                      setViewingDoc(doc);
                    }}
                    className="min-h-[46px] bg-primary rounded-xl px-3.5 flex-row items-center justify-center gap-2"
                  >
                    <Sparkles size={18} color={THEME_COLORS.navy} />
                    <Text className="text-base font-bold text-navy">
                      Explain Medicines in Simple Language / हिंदी
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation?.();
                      setReminderMedName(doc.title);
                    }}
                    className="min-h-[46px] bg-mint border border-primary-border rounded-xl px-3.5 flex-row items-center justify-center gap-2"
                  >
                    <AlarmClock size={18} color={THEME_COLORS.primaryDark} />
                    <Text className="text-base font-bold text-navy">
                      Set Daily Pill Reminder
                    </Text>
                  </Pressable>
                </View>
              ) : null}
            </Pressable>
          ))}

          {filteredDocuments.length === 0 ? (
            <SurfaceCard className="items-center py-6 gap-2">
              <Text className="text-lg font-bold text-royal">
                No documents in this filter
              </Text>
              <Text className="text-base text-slate-600 text-center">
                Tap &ldquo;Show All&rdquo; or switch specialty filter above.
              </Text>
            </SurfaceCard>
          ) : null}
        </View>
      ) : (
        /* Chronological Illness & Medicine History Timeline */
        <View className="gap-3">
          <PrimaryButton
            label="+ Add Past Record"
            variant="outline"
            icon={<Plus size={20} color={THEME_COLORS.royal} />}
            onPress={() => setAddHistoryVisible(true)}
          />

          <View className="gap-3">
            {filteredHistory.map((entry, idx) => (
              <View key={entry.id} className="flex-row gap-3">
                <View className="items-center pt-5 w-5">
                  <View className="w-3.5 h-3.5 rounded-full bg-primary border-2 border-primary-border" />
                  {idx < filteredHistory.length - 1 ? (
                    <View className="flex-1 w-[2px] bg-slate-200 mt-1" />
                  ) : null}
                </View>

                <SurfaceCard className="flex-1 gap-3">
                  <View className="flex-row items-start justify-between gap-2">
                    <Text className="flex-1 text-[18px] font-bold text-royal leading-6">
                      {entry.conditionName}
                    </Text>
                    <View className="flex-row items-center gap-1 bg-canvas border border-surface-border px-2.5 py-1 rounded-full">
                      <Calendar size={14} color={THEME_COLORS.textSecondary} />
                      <Text className="text-base font-medium text-slate-700">
                        {formatReadableDate(entry.diagnosedDate)}
                      </Text>
                    </View>
                  </View>

                  {entry.medicinesUsed.length > 0 ? (
                    <View className="gap-1.5">
                      <Text className="text-base font-semibold text-slate-700">
                        Medicines Used (tap for safety guide)
                      </Text>
                      <View className="flex-row flex-wrap gap-2">
                        {entry.medicinesUsed.map((med, medIdx) => (
                          <Pressable
                            key={`${entry.id}-${med.name}-${medIdx}`}
                            onPress={() =>
                              handleOpenMedicineGuide(med.medicineId, med.name)
                            }
                            className="min-h-[42px] bg-primary-soft border border-primary-border px-3.5 rounded-full flex-row items-center gap-1.5 active:opacity-80"
                          >
                            <Pill size={15} color={THEME_COLORS.primary} />
                            <Text className="text-base font-semibold text-primary-dark">
                              {med.name}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    </View>
                  ) : null}

                  <View className="bg-canvas border border-surface-border rounded-xl p-3">
                    <Text className={bodyTextClass}>
                      {entry.doctorNotes}
                    </Text>
                  </View>
                </SurfaceCard>
              </View>
            ))}
          </View>
        </View>
      )}

      {/* Consent Access History & Audit Log */}
      <SurfaceCard className="gap-2.5">
        <Text className="text-lg font-bold text-navy">
          Consent &amp; Access Audit Log
        </Text>
        {auditLogs.length === 0 ? (
          <View className="bg-canvas border border-surface-border rounded-xl p-4 items-center">
            <Text className="text-base font-medium text-slate-600 text-center">
              No access or upload activity yet
            </Text>
          </View>
        ) : (
          auditLogs.slice(0, 5).map((log) => (
            <View
              key={log.id}
              className="bg-canvas border border-surface-border rounded-xl p-3 gap-1"
            >
              <View className="flex-row items-center justify-between gap-2">
                <Text className="text-base font-bold text-navy flex-1">
                  {log.actor}
                </Text>
                <Text className="text-base text-slate-500">{log.timestamp}</Text>
              </View>
              <Text className="text-base text-ink">{log.action}</Text>
              <Text className="text-base font-medium text-primary-dark">
                {log.expiryLabel}
              </Text>
            </View>
          ))
        )}
      </SurfaceCard>

      {/* Modals */}
      <ShareAccessModal
        visible={shareModalVisible}
        onClose={() => setShareModalVisible(false)}
        accessPin={accessPin}
        onRefreshPin={() => {
          const nextPin = generateOneTimePin();
          setAccessPin(nextPin);
          void saveLockerPin(nextPin, activeMemberId);
        }}
        doctors={bookedDoctors}
        onToggleDoctorAccess={handleToggleDoctorAccess}
      />

      <AddHistoryModal
        visible={addHistoryVisible}
        onClose={() => setAddHistoryVisible(false)}
        onSave={handleSaveHistory}
      />

      <UploadDocumentModal
        visible={uploadVisible}
        onClose={() => setUploadVisible(false)}
        onUploadComplete={handleUploadComplete}
      />

      <DocumentViewerModal
        document={viewingDoc}
        autoAnalyze={autoAnalyzeViewer}
        autoExplainRx={autoExplainRxViewer}
        imageBase64ForAnalysis={viewerImageBase64}
        onClose={() => {
          setViewingDoc(null);
          setAutoAnalyzeViewer(false);
          setAutoExplainRxViewer(false);
          setViewerImageBase64(null);
        }}
        onFindSpecialist={(specialty) =>
          router.push({
            pathname: '/(patient)/doctors',
            params: { disease: specialty },
          })
        }
      />

      {/* AI Report Analyzer Upload / Select Modal */}
      <Modal
        visible={analyzePickerVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setAnalyzePickerVisible(false)}
      >
        <SafeAreaView edges={['top', 'bottom']} className="flex-1 bg-canvas">
          <View className="px-4 pt-4 pb-3 flex-row items-center justify-between border-b border-surface-border bg-surface">
            <View className="flex-row items-center gap-2">
              <Sparkles size={20} color={THEME_COLORS.primaryDark} />
              <Text className="text-xl font-bold text-navy">
                Analyze My Report with AI
              </Text>
            </View>
            <Pressable
              onPress={() => setAnalyzePickerVisible(false)}
              className="w-10 h-10 rounded-full bg-slate-100 items-center justify-center"
            >
              <X size={20} color={THEME_COLORS.navy} />
            </Pressable>
          </View>

          <ScrollView contentContainerClassName="p-4 gap-4">
            <View className="bg-navy rounded-2xl p-4 gap-1.5">
              <Text className="text-lg font-bold text-white">
                Instant Plain-Language Lab Guide
              </Text>
              <Text className="text-base text-slate-200 leading-6">
                Upload a photo or PDF of your lab report, or select an existing report below for English &amp; Hindi AI insights.
              </Text>
            </View>

            <SurfaceCard className="gap-3">
              <Text className="text-base font-bold text-navy">
                Upload New Report for AI Analysis
              </Text>
              <View className="flex-row gap-2.5">
                <PrimaryButton
                  label="Camera"
                  variant="outline"
                  icon={<Camera size={19} color={THEME_COLORS.primaryDark} />}
                  onPress={() => void handleAnalyzePhotoPick(true)}
                  className="flex-1"
                />
                <PrimaryButton
                  label="Gallery"
                  variant="outline"
                  icon={<ImageIcon size={19} color={THEME_COLORS.primaryDark} />}
                  onPress={() => void handleAnalyzePhotoPick(false)}
                  className="flex-1"
                />
              </View>
              <PrimaryButton
                label="Choose Lab Report PDF / File"
                variant="primary"
                icon={<Upload size={19} color={THEME_COLORS.navy} />}
                onPress={() => void handleAnalyzePdfPick()}
              />
            </SurfaceCard>

            <SurfaceCard className="gap-3">
              <Text className="text-base font-bold text-navy">
                Or Analyze an Existing Vault Report
              </Text>
              {documents
                .filter(
                  (d) =>
                    d.category === 'Lab Reports' || d.category === 'Scans'
                )
                .map((doc) => (
                  <Pressable
                    key={`ai-pick-${doc.id}`}
                    onPress={() => {
                      setAnalyzePickerVisible(false);
                      setViewerImageBase64(null);
                      setAutoAnalyzeViewer(true);
                      setViewingDoc(doc);
                    }}
                    className="bg-canvas border border-surface-border rounded-xl p-3.5 flex-row items-center justify-between gap-2 active:bg-slate-100"
                  >
                    <View className="flex-1">
                      <Text className="text-base font-bold text-navy">
                        {doc.title}
                      </Text>
                      <Text className="text-base text-slate-600">
                        {doc.issuerName} • {formatReadableDate(doc.documentDate)}
                      </Text>
                    </View>
                    <View className="bg-mint border border-primary-border px-3 py-1.5 rounded-full">
                      <Text className="text-base font-bold text-primary-dark">
                        Analyze
                      </Text>
                    </View>
                  </Pressable>
                ))}
            </SurfaceCard>
          </ScrollView>
        </SafeAreaView>
      </Modal>

      <PillReminderModal
        visible={Boolean(reminderMedName)}
        onClose={() => setReminderMedName(null)}
        medicineName={reminderMedName || 'Prescribed Medicine'}
      />

      {/* Add / Update Vitals Modal */}
      <Modal
        visible={vitalsModalVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setVitalsModalVisible(false)}
      >
        <SafeAreaView edges={['top', 'bottom']} className="flex-1 bg-canvas">
          <View className="px-4 pt-4 pb-3 flex-row items-center justify-between border-b border-surface-border bg-surface">
            <Text className="text-xl font-bold text-navy">
              Add / Update Vitals
            </Text>
            <Pressable
              onPress={() => setVitalsModalVisible(false)}
              className="w-10 h-10 rounded-full bg-slate-100 items-center justify-center"
            >
              <X size={20} color={THEME_COLORS.navy} />
            </Pressable>
          </View>
          <ScrollView
            contentContainerClassName="p-4 gap-3"
            keyboardShouldPersistTaps="handled"
          >
            <SurfaceCard className="gap-3">
              <FormField
                label="Heart Rate"
                placeholder="e.g., 74 bpm"
                value={vitalsDraft.heartRate}
                onChangeText={(val) =>
                  setVitalsDraft((p) => ({ ...p, heartRate: val }))
                }
              />
              <FormField
                label="Blood Pressure"
                placeholder="e.g., 120/80"
                value={vitalsDraft.bloodPressure}
                onChangeText={(val) =>
                  setVitalsDraft((p) => ({ ...p, bloodPressure: val }))
                }
              />
              <FormField
                label="Body Temperature"
                placeholder="e.g., 98.4 °F"
                value={vitalsDraft.bodyTemp}
                onChangeText={(val) =>
                  setVitalsDraft((p) => ({ ...p, bodyTemp: val }))
                }
              />
              <FormField
                label="SpO2 (Oxygen)"
                placeholder="e.g., 99%"
                value={vitalsDraft.spo2}
                onChangeText={(val) =>
                  setVitalsDraft((p) => ({ ...p, spo2: val }))
                }
              />
              <FormField
                label="Blood Sugar"
                placeholder="e.g., 96 mg/dL"
                value={vitalsDraft.bloodSugar}
                onChangeText={(val) =>
                  setVitalsDraft((p) => ({ ...p, bloodSugar: val }))
                }
              />
              <FormField
                label="BMI"
                placeholder="e.g., 22.8"
                value={vitalsDraft.bmi}
                onChangeText={(val) =>
                  setVitalsDraft((p) => ({ ...p, bmi: val }))
                }
              />
            </SurfaceCard>
            <PrimaryButton
              label="Save Vitals"
              onPress={() => void handleSaveVitals()}
            />
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </ScreenContainer>
  );
}
