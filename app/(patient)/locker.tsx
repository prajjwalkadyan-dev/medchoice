import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  Activity,
  AlarmClock,
  AlertTriangle,
  Calendar,
  Camera,
  Clock3,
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
  QrCode,
  ScanLine,
  Search,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import {
  AppCard,
  EmptyState,
  SectionHeader,
  StatusBadge,
  WarningBanner,
} from '@/components/ui';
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
  type BackendPrescriptionQrCheck,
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
  isDocumentVerifiedDoctorRx,
  loadBookedDoctorAccess,
  loadLockerPinDetails,
  createMemberDoctorPin,
  loadPatientVitals,
  type MedicalHistoryEntry,
  type PatientVitals,
  recordSupabaseAuditLog,
  resolveSignedStorageUrl,
  revokeDoctorPinAndConsent,
  saveBookedDoctorAccess,
  saveLockerPin,
  savePatientVitals,
  updateBookedDoctorAccessPreference,
  uploadHealthDocument,
  VAULT_FOLDERS,
  VAULT_SPECIALTIES,
  verifyPrescriptionByQrCode,
  type VaultFolder,
  type VaultSpecialty,
} from '@/lib/health-locker';
import { extractLabMarkersForDocument } from '@/lib/lab-explainer';
import { PRESCRIPTION_FILES_BUCKET } from '@/lib/supabase';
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

function VerificationBadge({
  doc,
  patientLabel = 'Patient',
}: {
  doc: HealthDocument;
  patientLabel?: string;
}) {
  if (doc.category === 'Prescriptions') {
    if (isDocumentVerifiedDoctorRx(doc)) {
      return (
        <StatusBadge
          label={`Verified by Dr. ${doc.doctorName || doc.issuerName}`}
          variant="verified"
          icon={<FileCheck2 size={14} color={THEME_COLORS.benefitText} />}
        />
      );
    }

    if (doc.prescriptionStatus === 'pending_verification') {
      return (
        <StatusBadge
          label="Pending Doctor Verification"
          variant="pending"
          icon={<Clock3 size={14} color={THEME_COLORS.softOrangeText} />}
        />
      );
    }

    if (doc.prescriptionStatus === 'rejected') {
      return (
        <StatusBadge
          label="Verification Rejected"
          variant="severe"
          icon={<ShieldAlert size={14} color="#FFFFFF" />}
        />
      );
    }

    return (
      <StatusBadge
        label={`Uploaded by Patient (${patientLabel})`}
        variant="neutral"
        icon={<Upload size={14} color={THEME_COLORS.textSecondary} />}
      />
    );
  }

  if (doc.sourceType === 'diagnostic_lab') {
    return (
      <StatusBadge
        label={`Verified by ${doc.issuerName || 'Diagnostic Lab'}`}
        variant="info"
        icon={<ShieldCheck size={14} color={THEME_COLORS.navy} />}
      />
    );
  }

  return (
    <StatusBadge
      label={`Uploaded by Patient (${patientLabel})`}
      variant="neutral"
      icon={<Upload size={14} color={THEME_COLORS.textSecondary} />}
    />
  );
}

function formatPinCountdown(expiresAt: string | null, nowMs: number): string {
  if (!expiresAt) return 'Temporary session (2h)';
  const diffMs = new Date(expiresAt).getTime() - nowMs;
  if (diffMs <= 0) return 'Expired — refresh or revoke';
  const totalMins = Math.ceil(diffMs / 60000);
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return hrs > 0 ? `Expires in ${hrs}h ${mins}m` : `Expires in ${mins}m`;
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

function SignedRxThumb({ pathOrUrl }: { pathOrUrl: string }) {
  const [uri, setUri] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void resolveSignedStorageUrl(pathOrUrl, {
      bucket: PRESCRIPTION_FILES_BUCKET,
      logView: false,
    }).then((resolved) => {
      if (active) setUri(resolved);
    });
    return () => {
      active = false;
    };
  }, [pathOrUrl]);

  if (!uri) {
    return (
      <View className="w-full h-40 bg-slate-100 items-center justify-center">
        <Text className="text-sm font-medium text-slate-500">
          Loading private prescription preview...
        </Text>
      </View>
    );
  }

  return (
    <Image source={{ uri }} resizeMode="cover" className="w-full h-40" />
  );
}

export default function PatientLockerScreen() {
  const router = useRouter();
  const { session } = useAuth();
  const { activeMember, activeMemberId, updateMemberConsent, bodyTextClass } =
    useFamily();
  const patientId = session?.user?.id ?? null;

  const [activeTab, setActiveTab] = useState<'vault' | 'timeline' | 'compare'>(
    'vault'
  );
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
  const [compareDocAId, setCompareDocAId] = useState<string | null>(null);
  const [compareDocBId, setCompareDocBId] = useState<string | null>(null);

  const [accessPin, setAccessPin] = useState('');
  const [hasActivePinSession, setHasActivePinSession] = useState(false);
  const [pinExpiresAt, setPinExpiresAt] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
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
  const [qrCheckVisible, setQrCheckVisible] = useState(false);
  const [qrInput, setQrInput] = useState('');
  const [qrChecking, setQrChecking] = useState(false);
  const [qrResult, setQrResult] = useState<BackendPrescriptionQrCheck | null>(
    null
  );

  async function handleRunQrBackendCheck(rawCode?: string) {
    const code = (rawCode ?? qrInput).trim();
    if (!code) {
      Alert.alert(
        'Enter Prescription Code',
        'Type or paste an Rx Code (e.g., MC-RX-2026-1234) or QR Verification Token.'
      );
      return;
    }
    setQrChecking(true);
    const res = await verifyPrescriptionByQrCode(code);
    setQrResult(res);
    setQrChecking(false);
  }

  useEffect(() => {
    if (!hasActivePinSession && !accessPin) return;
    const timer = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(timer);
  }, [hasActivePinSession, accessPin]);

  useFocusEffect(
    useCallback(() => {
      let active = true;

      async function bootstrapLocker() {
        if (!patientId) {
          if (!active) return;
          setHistoryItems([]);
          setDocuments([]);
          setBookedDoctors([]);
          setAccessPin('');
          setHasActivePinSession(false);
          setPinExpiresAt(null);
          setVitals(EMPTY_PATIENT_VITALS);
          setAuditLogs([]);
          return;
        }

        const [history, docs, doctors, pinMeta, loadedVitals, logs] =
          await Promise.all([
            fetchMedicalHistory(patientId, activeMemberId),
            fetchHealthDocuments(patientId, activeMemberId),
            loadBookedDoctorAccess(patientId),
            loadLockerPinDetails(activeMemberId, patientId),
            loadPatientVitals(activeMemberId, patientId),
            loadConsentAuditLogs(patientId),
          ]);

        if (!active) return;
        setHistoryItems(history);
        setDocuments(docs);
        setBookedDoctors(doctors);
        setAccessPin('');
        setHasActivePinSession(pinMeta.hasActivePin);
        setPinExpiresAt(pinMeta.expiresAt);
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

  const longitudinalTimeline = useMemo(() => {
    type TimelineRow = {
      id: string;
      date: string;
      kind: 'history' | 'report' | 'prescription' | 'vitals';
      title: string;
      subtitle: string;
      badgeLabel: string;
      badgeVariant: 'verified' | 'pending' | 'info' | 'neutral';
      medicines?: { name: string; medicineId?: string }[];
      notes: string;
      doc?: HealthDocument;
    };

    const q = recordSearch.trim().toLowerCase();
    const rows: TimelineRow[] = [];

    const hasAnyVitals =
      vitals.bloodPressure !== '--' ||
      vitals.heartRate !== '--' ||
      vitals.bloodSugar !== '--' ||
      vitals.spo2 !== '--';

    if (hasAnyVitals) {
      rows.push({
        id: 'timeline-vitals',
        date: vitals.recordedAt || new Date().toISOString().split('T')[0],
        kind: 'vitals',
        title: 'Recorded Vitals Snapshot',
        subtitle: `Recorded ${vitals.recordedAt}`,
        badgeLabel: `Patient Vitals (${activeMember.label})`,
        badgeVariant: 'info',
        notes: `BP: ${vitals.bloodPressure} • HR: ${vitals.heartRate} • Sugar: ${vitals.bloodSugar} • SpO2: ${vitals.spo2}`,
      });
    }

    for (const h of filteredHistory) {
      rows.push({
        id: `hist-${h.id}`,
        date: h.diagnosedDate,
        kind: 'history',
        title: h.conditionName,
        subtitle: formatReadableDate(h.diagnosedDate),
        badgeLabel: 'Illness & Treatment Record',
        badgeVariant: 'neutral',
        medicines: h.medicinesUsed,
        notes: h.doctorNotes,
      });
    }

    for (const doc of documents) {
      if (
        q &&
        !doc.title.toLowerCase().includes(q) &&
        !doc.issuerName.toLowerCase().includes(q)
      ) {
        continue;
      }
      const isRx = doc.category === 'Prescriptions';
      const verifiedRx = isRx && isDocumentVerifiedDoctorRx(doc);
      rows.push({
        id: `doc-${doc.id}`,
        date: doc.documentDate,
        kind: isRx ? 'prescription' : 'report',
        title: doc.title,
        subtitle: `${doc.issuerName} • ${formatReadableDate(doc.documentDate)}`,
        badgeLabel: verifiedRx
          ? `Verified by Dr. ${doc.doctorName || doc.issuerName}`
          : doc.sourceType === 'diagnostic_lab'
            ? `Synced from ${doc.issuerName || 'Lab'}`
            : `Uploaded by Patient (${activeMember.label})`,
        badgeVariant: verifiedRx
          ? 'verified'
          : doc.sourceType === 'diagnostic_lab'
            ? 'info'
            : 'neutral',
        medicines: doc.prescribedItems?.map((p) => ({ name: p.name })),
        notes: doc.summaryText || `${doc.category} stored in private Health Locker.`,
        doc,
      });
    }

    return rows.sort((a, b) => b.date.localeCompare(a.date));
  }, [
    vitals,
    filteredHistory,
    documents,
    recordSearch,
    activeMember.label,
  ]);

  const comparableLabReports = useMemo(() => {
    return documents
      .filter(
        (d) =>
          d.category === 'Lab Reports' ||
          inferDocumentFolder(d) === 'Blood Tests' ||
          inferDocumentFolder(d) === 'Diagnostic Reports'
      )
      .sort((a, b) => b.documentDate.localeCompare(a.documentDate));
  }, [documents]);

  const labCompareResult = useMemo(() => {
    if (comparableLabReports.length < 2) return null;
    const docNew =
      comparableLabReports.find((d) => d.id === compareDocAId) ??
      comparableLabReports[0];
    const docOld =
      comparableLabReports.find(
        (d) => d.id === compareDocBId && d.id !== docNew.id
      ) ??
      comparableLabReports.find((d) => d.id !== docNew.id) ??
      comparableLabReports[1];

    const markersNew = extractLabMarkersForDocument(docNew);
    const markersOld = extractLabMarkersForDocument(docOld);

    const rows = markersNew.map((mNew) => {
      const matchOld = markersOld.find(
        (m) => m.testName.toLowerCase() === mNew.testName.toLowerCase()
      );
      return {
        testName: mNew.testName,
        newVal: mNew.recordedValue,
        oldVal: matchOld ? matchOld.recordedValue : 'Not in report',
        referenceRange: mNew.referenceRange,
        status: mNew.status,
      };
    });

    return { docNew, docOld, rows };
  }, [comparableLabReports, compareDocAId, compareDocBId]);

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
          onPress={() => {
            const openShareModal = async () => {
              const created = await createMemberDoctorPin(
                activeMemberId,
                patientId
              );
              if (!created.ok || !created.pin) {
                Alert.alert(
                  'Cannot Generate PIN',
                  created.error ||
                    'Backend connection and member consent are required to issue a Doctor PIN.'
                );
                return;
              }
              setAccessPin(created.pin);
              setHasActivePinSession(true);
              setPinExpiresAt(created.expiresAt);
              setShareModalVisible(true);
              void appendConsentAuditLog(
                {
                  actor: activeMember.fullName || activeMember.label,
                  action: `Issued single-use 6-digit Doctor PIN (${activeMember.label})`,
                  expiryLabel: 'Single-use session active (2 hrs)',
                },
                patientId
              ).then(setAuditLogs);
            };

            if (
              !activeMember.consentGranted ||
              !activeMember.sharedWithDoctors
            ) {
              Alert.alert(
                'Enable Doctor PIN Sharing?',
                `Doctor PIN sharing is currently OFF for ${activeMember.label}. Confirm consent to share ${activeMember.label}'s records via a single-use 6-digit PIN.`,
                [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Enable & Share PIN',
                    onPress: () => {
                      void updateMemberConsent(activeMember.id, {
                        consentGranted: true,
                        sharedWithDoctors: true,
                      }).then(() => void openShareModal());
                    },
                  },
                ]
              );
              return;
            }

            void openShareModal();
          }}
          accessibilityRole="button"
          accessibilityLabel="Share 6-Digit Doctor PIN"
          className="min-h-[48px] bg-primary rounded-xl px-4 flex-row items-center justify-center gap-2 active:bg-primary-dark"
        >
          <KeyRound size={18} color="#FFFFFF" />
          <Text className="text-base font-semibold text-white">
            {hasActivePinSession
              ? 'Generate New Single-Use Doctor PIN'
              : 'Share 6-Digit Doctor PIN'}
          </Text>
        </Pressable>

        {hasActivePinSession || accessPin ? (
          <View className="bg-white/10 border border-white/20 rounded-xl p-3 flex-row items-center justify-between gap-2">
            <View className="flex-1 gap-0.5">
              <Text className="text-sm font-bold text-white">
                PIN Session Active ({activeMember.label}) •{' '}
                {formatPinCountdown(pinExpiresAt, nowMs)}
              </Text>
              <Text className="text-xs text-slate-200">
                Single-use &amp; member-bound • Encrypted server-side hash
              </Text>
            </View>
            <Pressable
              onPress={() => {
                setAccessPin('');
                setHasActivePinSession(false);
                setPinExpiresAt(null);
                void revokeDoctorPinAndConsent(patientId, activeMemberId).then(
                  () => {
                    void appendConsentAuditLog(
                      {
                        actor: activeMember.fullName || activeMember.label,
                        action: `Revoked Doctor PIN for ${activeMember.label}`,
                        expiryLabel: 'Revoked immediately',
                      },
                      patientId
                    ).then(setAuditLogs);
                  }
                );
              }}
              accessibilityRole="button"
              accessibilityLabel="Revoke active Doctor PIN immediately"
              className="min-h-[38px] px-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] items-center justify-center"
            >
              <Text className="text-xs font-extrabold text-[#991B1B]">
                Revoke
              </Text>
            </Pressable>
          </View>
        ) : null}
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
        <PrimaryButton
          label="Verify Prescription QR / ID"
          variant="outline"
          icon={<QrCode size={20} color={THEME_COLORS.navy} />}
          onPress={() => {
            setQrResult(null);
            setQrCheckVisible(true);
          }}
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

      {/* 3. Segmented Pill Switcher (Vault / Chronological Timeline / Lab Compare) */}
      <View className="bg-surface border border-surface-border rounded-2xl p-1.5 flex-row gap-1">
        <Pressable
          onPress={() => setActiveTab('vault')}
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === 'vault' }}
          className={`flex-1 min-h-[48px] rounded-xl px-2 flex-row items-center justify-center gap-1.5 ${
            activeTab === 'vault' ? 'bg-royal' : 'bg-transparent'
          }`}
        >
          <Folder
            size={16}
            color={activeTab === 'vault' ? '#FFFFFF' : THEME_COLORS.royal}
          />
          <Text
            numberOfLines={1}
            className={`text-sm font-bold text-center ${
              activeTab === 'vault' ? 'text-white' : 'text-royal'
            }`}
          >
            Vault
          </Text>
        </Pressable>

        <Pressable
          onPress={() => setActiveTab('timeline')}
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === 'timeline' }}
          className={`flex-1 min-h-[48px] rounded-xl px-2 flex-row items-center justify-center gap-1.5 ${
            activeTab === 'timeline' ? 'bg-royal' : 'bg-transparent'
          }`}
        >
          <History
            size={16}
            color={activeTab === 'timeline' ? '#FFFFFF' : THEME_COLORS.royal}
          />
          <Text
            numberOfLines={1}
            className={`text-sm font-bold text-center ${
              activeTab === 'timeline' ? 'text-white' : 'text-royal'
            }`}
          >
            Timeline
          </Text>
        </Pressable>

        <Pressable
          onPress={() => setActiveTab('compare')}
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === 'compare' }}
          className={`flex-1 min-h-[48px] rounded-xl px-2 flex-row items-center justify-center gap-1.5 ${
            activeTab === 'compare' ? 'bg-royal' : 'bg-transparent'
          }`}
        >
          <Activity
            size={16}
            color={activeTab === 'compare' ? '#FFFFFF' : THEME_COLORS.royal}
          />
          <Text
            numberOfLines={1}
            className={`text-sm font-bold text-center ${
              activeTab === 'compare' ? 'text-white' : 'text-royal'
            }`}
          >
            Lab Compare
          </Text>
        </Pressable>
      </View>

      {activeTab === 'vault' ? (
        <View className="gap-3">
          {realtimeRxBanner ? (
            <SurfaceCard className="bg-benefit-bg border-benefit-border flex-row items-center justify-between gap-2">
              <View className="flex-1">
                <Text className="text-base font-bold text-benefit-text">
                  New Digital Prescription Delivered!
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
                <VerificationBadge
                  doc={doc}
                  patientLabel={activeMember.label}
                />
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
                      <SignedRxThumb pathOrUrl={doc.jpgUrl} />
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
                          doctorName:
                            doc.doctorName ||
                            doc.issuerName ||
                            'Doctor Not Listed',
                          doctorRegNo: doc.doctorRegNumber || 'Unverified',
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
                          verificationStatus:
                            doc.prescriptionStatus ?? 'generated',
                          verifiedByDoctorId: doc.verifiedByDoctorId ?? null,
                          verificationToken: doc.verificationToken ?? null,
                        };
                        void downloadOrSharePrescriptionFile({
                          url: doc.pdfUrl,
                          fileName: `${rxCode}.pdf`,
                          mimeType: 'application/pdf',
                          bucket: PRESCRIPTION_FILES_BUCKET,
                          recordId: doc.id,
                          patientId,
                          actorId: patientId,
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
                          bucket: PRESCRIPTION_FILES_BUCKET,
                          recordId: doc.id,
                          patientId,
                          actorId: patientId,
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

                  {isDocumentVerifiedDoctorRx(doc) ? (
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
                  ) : null}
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
            <EmptyState
              icon={<Folder size={26} color="#0D9488" />}
              title="No Documents Match Filter"
              description="Upload a lab report or prescription, or clear your folder and specialty filters to view all saved records."
              actionLabel={
                selectedFolder !== 'All' || selectedSpecialty !== 'All'
                  ? 'Reset Vault Filters'
                  : 'Upload Document'
              }
              onActionPress={() => {
                if (selectedFolder !== 'All' || selectedSpecialty !== 'All') {
                  setSelectedFolder('All');
                  setSelectedSpecialty('All');
                } else {
                  setUploadVisible(true);
                }
              }}
            />
          ) : null}
        </View>
      ) : activeTab === 'timeline' ? (
        /* Chronological Longitudinal Medical Timeline (Reports + Vitals + Prescriptions + Illnesses) */
        <View className="gap-3">
          <SectionHeader
            title="Chronological Medical Timeline"
            subtitle="Vitals, uploaded reports, prescriptions & past illnesses sorted newest first"
          />

          <PrimaryButton
            label="+ Add Past Illness Record"
            variant="outline"
            icon={<Plus size={20} color={THEME_COLORS.royal} />}
            onPress={() => setAddHistoryVisible(true)}
          />

          {longitudinalTimeline.length === 0 ? (
            <EmptyState
              icon={<History size={26} color="#0D9488" />}
              title="Your Timeline Is Empty"
              description="Add vitals, upload a diagnostic report, or log a past illness to build a longitudinal medical history."
              actionLabel="+ Add Past Record"
              onActionPress={() => setAddHistoryVisible(true)}
            />
          ) : (
            <View className="gap-3">
              {longitudinalTimeline.map((item, idx) => (
                <View key={item.id} className="flex-row gap-3">
                  <View className="items-center pt-5 w-5">
                    <View
                      className={`w-3.5 h-3.5 rounded-full border-2 ${
                        item.kind === 'prescription'
                          ? 'bg-[#0D9488] border-[#9EECE2]'
                          : item.kind === 'vitals'
                            ? 'bg-[#0F294A] border-slate-300'
                            : 'bg-primary border-primary-border'
                      }`}
                    />
                    {idx < longitudinalTimeline.length - 1 ? (
                      <View className="flex-1 w-[2px] bg-slate-200 mt-1" />
                    ) : null}
                  </View>

                  <AppCard
                    level="primary"
                    onPress={item.doc ? () => setViewingDoc(item.doc!) : undefined}
                    className="flex-1"
                  >
                    <View className="flex-row items-start justify-between gap-2">
                      <View className="flex-1 gap-1">
                        <Text className="text-[17px] font-bold text-[#0F294A] leading-6">
                          {item.title}
                        </Text>
                        <Text className="text-sm text-slate-600">
                          {item.subtitle}
                        </Text>
                      </View>
                      <StatusBadge
                        label={item.badgeLabel}
                        variant={item.badgeVariant}
                      />
                    </View>

                    {item.medicines && item.medicines.length > 0 ? (
                      <View className="flex-row flex-wrap gap-2">
                        {item.medicines.map((med, medIdx) => (
                          <Pressable
                            key={`${item.id}-${med.name}-${medIdx}`}
                            onPress={() =>
                              handleOpenMedicineGuide(med.medicineId, med.name)
                            }
                            className="min-h-[38px] bg-primary-soft border border-primary-border px-3 rounded-full flex-row items-center gap-1.5"
                          >
                            <Pill size={14} color={THEME_COLORS.primary} />
                            <Text className="text-sm font-semibold text-primary-dark">
                              {med.name}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    ) : null}

                    <View className="bg-canvas border border-surface-border rounded-xl p-3">
                      <Text className={bodyTextClass}>{item.notes}</Text>
                    </View>
                  </AppCard>
                </View>
              ))}
            </View>
          )}
        </View>
      ) : (
        /* Lab Report Comparison Across Two Dates */
        <View className="gap-3">
          <SectionHeader
            title="Lab Report Comparison"
            subtitle="Compare extracted lab markers side-by-side across two test dates"
          />

          {!labCompareResult ? (
            <EmptyState
              icon={<Activity size={26} color="#0D9488" />}
              title="Need 2+ Lab Reports to Compare"
              description="Upload or sync at least two diagnostic or blood test reports to track Hemoglobin, HbA1c, Lipid Profile, or Thyroid changes over time."
              actionLabel="+ Upload Lab Report"
              onActionPress={() => setUploadVisible(true)}
            />
          ) : (
            <AppCard level="primary">
              <View className="gap-2">
                <Text className="text-sm font-bold text-slate-600">
                  Latest Report (B):
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerClassName="flex-row gap-2"
                >
                  {comparableLabReports.map((doc) => {
                    const active = doc.id === labCompareResult.docNew.id;
                    return (
                      <Pressable
                        key={`cmp-new-${doc.id}`}
                        onPress={() => setCompareDocAId(doc.id)}
                        className={`min-h-[42px] px-3.5 rounded-full border items-center justify-center ${
                          active
                            ? 'bg-[#0F294A] border-[#0F294A]'
                            : 'bg-canvas border-surface-border'
                        }`}
                      >
                        <Text
                          className={`text-sm font-bold ${
                            active ? 'text-white' : 'text-[#0F294A]'
                          }`}
                        >
                          {doc.title} ({formatReadableDate(doc.documentDate)})
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>

                <Text className="text-sm font-bold text-slate-600 pt-1">
                  Comparison Report (A):
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerClassName="flex-row gap-2"
                >
                  {comparableLabReports
                    .filter((d) => d.id !== labCompareResult.docNew.id)
                    .map((doc) => {
                      const active = doc.id === labCompareResult.docOld.id;
                      return (
                        <Pressable
                          key={`cmp-old-${doc.id}`}
                          onPress={() => setCompareDocBId(doc.id)}
                          className={`min-h-[42px] px-3.5 rounded-full border items-center justify-center ${
                            active
                              ? 'bg-[#0D9488] border-[#0D9488]'
                              : 'bg-canvas border-surface-border'
                          }`}
                        >
                          <Text
                            className={`text-sm font-bold ${
                              active ? 'text-white' : 'text-[#0F294A]'
                            }`}
                          >
                            {doc.title} ({formatReadableDate(doc.documentDate)})
                          </Text>
                        </Pressable>
                      );
                    })}
                </ScrollView>
              </View>

              <View className="gap-2 pt-1">
                {labCompareResult.rows.map((row) => (
                  <View
                    key={`cmp-row-${row.testName}`}
                    className="bg-canvas border border-surface-border rounded-xl p-3 gap-1.5"
                  >
                    <View className="flex-row items-center justify-between gap-2">
                      <Text className="text-base font-bold text-[#0F294A] flex-1">
                        {row.testName}
                      </Text>
                      <StatusBadge
                        label={
                          row.status === 'normal'
                            ? 'Within Range'
                            : row.status === 'borderline'
                              ? 'Borderline'
                              : 'Out of Range'
                        }
                        variant={
                          row.status === 'normal'
                            ? 'verified'
                            : row.status === 'borderline'
                              ? 'pending'
                              : 'rx'
                        }
                      />
                    </View>
                    <View className="flex-row gap-2">
                      <View className="flex-1 bg-white border border-surface-border rounded-lg p-2">
                        <Text className="text-xs font-bold text-slate-500">
                          {formatReadableDate(labCompareResult.docOld.documentDate)}
                        </Text>
                        <Text className="text-sm font-bold text-slate-700 mt-0.5">
                          {row.oldVal}
                        </Text>
                      </View>
                      <View className="flex-1 bg-mint border border-primary-border rounded-lg p-2">
                        <Text className="text-xs font-bold text-[#0B6B5F]">
                          {formatReadableDate(labCompareResult.docNew.documentDate)}
                        </Text>
                        <Text className="text-sm font-extrabold text-[#0F294A] mt-0.5">
                          {row.newVal}
                        </Text>
                      </View>
                    </View>
                    <Text className="text-xs text-slate-500">
                      Reference Range: {row.referenceRange}
                    </Text>
                  </View>
                ))}
              </View>

              <WarningBanner
                tone="info"
                message="Reference comparison only — share longitudinal lab changes with your doctor before adjusting medicines."
              />
            </AppCard>
          )}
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
          void createMemberDoctorPin(activeMemberId, patientId).then((res) => {
            if (!res.ok || !res.pin) {
              Alert.alert(
                'Unable to Generate PIN',
                res.error || 'Please ensure sharing consent is enabled.'
              );
              return;
            }
            setAccessPin(res.pin);
            setHasActivePinSession(true);
            setPinExpiresAt(res.expiresAt);
            void appendConsentAuditLog(
              {
                actor: activeMember.fullName || activeMember.label,
                action: `Generated new single-use Doctor PIN (${activeMember.label})`,
                expiryLabel: 'Previous PINs revoked',
              },
              patientId
            ).then(setAuditLogs);
          });
        }}
        onRevokePin={() => {
          setAccessPin('');
          setHasActivePinSession(false);
          setPinExpiresAt(null);
          void revokeDoctorPinAndConsent(patientId, activeMemberId).then(() => {
            void appendConsentAuditLog(
              {
                actor: activeMember.fullName || activeMember.label,
                action: 'Revoked Doctor PIN & active clinic consent',
                expiryLabel: 'Revoked immediately',
              },
              patientId
            ).then(setAuditLogs);
            Alert.alert(
              'Access Revoked',
              'All active Doctor PIN sessions and temporary clinic access grants have been revoked.'
            );
          });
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
        patientId={patientId}
        actorId={patientId}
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

      {/* Authoritative Backend Prescription QR Verifier Modal */}
      <Modal
        visible={qrCheckVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setQrCheckVisible(false)}
      >
        <SafeAreaView edges={['top', 'bottom']} className="flex-1 bg-canvas">
          <View className="px-4 pt-4 pb-3 flex-row items-center justify-between border-b border-surface-border bg-surface">
            <Text className="text-xl font-bold text-navy">
              Verify Prescription Authenticity
            </Text>
            <Pressable
              onPress={() => setQrCheckVisible(false)}
              className="w-10 h-10 rounded-full bg-slate-100 items-center justify-center"
            >
              <X size={20} color={THEME_COLORS.navy} />
            </Pressable>
          </View>
          <ScrollView
            contentContainerClassName="p-4 gap-3.5"
            keyboardShouldPersistTaps="handled"
          >
            <SurfaceCard className="gap-3">
              <Text className="text-base text-slate-600 leading-6">
                Enter or paste the Prescription Rx Code or QR verification token.
                MEDCHOICE checks the live backend registry to confirm an
                approved doctor&apos;s signature.
              </Text>
              <FormField
                label="Rx Code or QR Verification Token"
                placeholder="e.g., MC-RX-2026-4821"
                value={qrInput}
                onChangeText={setQrInput}
              />
              <PrimaryButton
                label="Verify with Backend"
                loading={qrChecking}
                icon={<QrCode size={18} color={THEME_COLORS.navy} />}
                onPress={() => void handleRunQrBackendCheck()}
              />
            </SurfaceCard>

            {qrResult ? (
              <SurfaceCard
                className={`gap-2.5 border-2 ${
                  qrResult.verified
                    ? 'bg-benefit-bg border-benefit-border'
                    : qrResult.offlineOrError
                      ? 'bg-soft-orange-bg border-soft-orange-border'
                      : 'bg-allergy-bg border-allergy-border'
                }`}
              >
                <View className="flex-row items-center gap-2">
                  {qrResult.verified ? (
                    <ShieldCheck size={22} color={THEME_COLORS.benefitText} />
                  ) : (
                    <AlertTriangle
                      size={22}
                      color={
                        qrResult.offlineOrError
                          ? THEME_COLORS.softOrangeText
                          : THEME_COLORS.warningText
                      }
                    />
                  )}
                  <Text
                    className={`text-lg font-extrabold ${
                      qrResult.verified
                        ? 'text-benefit-text'
                        : qrResult.offlineOrError
                          ? 'text-soft-orange-text'
                          : 'text-allergy-text'
                    }`}
                  >
                    {qrResult.verified
                      ? 'Verified Doctor Rx'
                      : qrResult.status === 'pending_verification'
                        ? 'Pending Verification'
                        : qrResult.status === 'rejected'
                          ? 'Verification Rejected'
                          : qrResult.offlineOrError
                            ? 'Backend Unreachable'
                            : 'Not Verified'}
                  </Text>
                </View>

                <Text className="text-base font-medium text-navy leading-6">
                  {qrResult.message}
                </Text>

                {qrResult.found ? (
                  <View className="bg-white/80 rounded-xl p-3 gap-1">
                    <Text className="text-base text-navy font-bold">
                      Doctor: {qrResult.doctorName || 'Not provided'}
                    </Text>
                    <Text className="text-base text-slate-700">
                      Reg No: {qrResult.doctorRegNo || 'Unverified'}
                    </Text>
                    {qrResult.clinicName ? (
                      <Text className="text-base text-slate-700">
                        Clinic: {qrResult.clinicName}
                      </Text>
                    ) : null}
                    <Text className="text-sm text-slate-600">
                      Status: {qrResult.status}
                      {qrResult.verifiedAt
                        ? ` • Signed ${new Date(
                            qrResult.verifiedAt
                          ).toLocaleString()}`
                        : ''}
                    </Text>
                  </View>
                ) : null}
              </SurfaceCard>
            ) : null}
          </ScrollView>
        </SafeAreaView>
      </Modal>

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
