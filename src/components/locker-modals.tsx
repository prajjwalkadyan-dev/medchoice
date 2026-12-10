import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import {
  Activity,
  Camera,
  CheckCircle2,
  Download,
  FileCheck2,
  FileText,
  Image as ImageIcon,
  KeyRound,
  RefreshCw,
  Share2,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Upload,
  X,
} from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  Share,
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
import { QrPrescriptionCard } from '@/components/qr-prescription-card';
import {
  analyzeLabReport,
  explainPrescriptionInSimpleLanguage,
  type LabAnalysisResult,
  type PrescriptionExplanationResult,
} from '../../services/medicine-search-engine';
import { downloadOrSharePrescriptionFile } from '../../services/prescription-generator';
import {
  type BookedDoctorAccess,
  type DocumentCategory,
  formatReadableDate,
  type HealthDocument,
  isDocumentVerifiedDoctorRx,
  recordSupabaseAuditLog,
  resolveSignedStorageUrl,
} from '@/lib/health-locker';
import { extractLabMarkersForDocument } from '@/lib/lab-explainer';
import {
  HEALTH_RECORDS_BUCKET,
  PRESCRIPTION_FILES_BUCKET,
} from '@/lib/supabase';

/* -------------------------------------------------------------------------- */
/* 1. Share Access Code & Doctor Access Modal                                 */
/* -------------------------------------------------------------------------- */

interface ShareAccessModalProps {
  visible: boolean;
  onClose: () => void;
  accessPin: string;
  onRefreshPin: () => void;
  onRevokePin?: () => void;
  doctors: BookedDoctorAccess[];
  onToggleDoctorAccess: (doctorId: string) => void;
}

export function ShareAccessModal({
  visible,
  onClose,
  accessPin,
  onRefreshPin,
  onRevokePin,
  doctors,
  onToggleDoctorAccess,
}: ShareAccessModalProps) {
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView edges={['top', 'bottom']} className="flex-1 bg-canvas">
        <View className="px-4 pt-3 pb-3 flex-row items-center justify-between border-b border-surface-border bg-surface">
          <Text className="text-xl font-bold text-royal">
            Doctor Access Control
          </Text>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close access modal"
            className="w-11 h-11 rounded-full bg-slate-100 items-center justify-center"
          >
            <X size={22} color={THEME_COLORS.royal} />
          </Pressable>
        </View>

        <ScrollView contentContainerClassName="p-4 gap-4">
          {/* 6-digit One-Time PIN Card */}
          <SurfaceCard className="bg-royal border-royal gap-3 items-center py-5">
            <View className="flex-row items-center gap-2">
              <KeyRound size={20} color="#5EEAD4" />
              <Text className="text-base font-semibold text-teal-200">
                One-Time Doctor Access PIN
              </Text>
            </View>

            <Text className="text-4xl font-bold text-white tracking-[8px] my-1">
              {accessPin || 'GENERATE PIN'}
            </Text>

            <Text className="text-base text-slate-200 text-center leading-6 px-2">
              {accessPin
                ? 'Share this single-use 6-digit PIN (valid 2 hrs for this family member only) directly with your verified doctor.'
                : 'PINs are never stored in plain text. Tap Generate New PIN to create a single-use code when your doctor is ready.'}
            </Text>

            <View className="flex-row flex-wrap gap-2 justify-center mt-1">
              <Pressable
                onPress={onRefreshPin}
                className="min-h-[48px] px-4 rounded-xl bg-white/15 flex-row items-center gap-2"
              >
                <RefreshCw size={18} color="#FFFFFF" />
                <Text className="text-base font-semibold text-white">
                  Generate New PIN
                </Text>
              </Pressable>

              {onRevokePin ? (
                <Pressable
                  onPress={onRevokePin}
                  className="min-h-[48px] px-4 rounded-xl bg-allergy-text flex-row items-center gap-2"
                >
                  <X size={18} color="#FFFFFF" />
                  <Text className="text-base font-semibold text-white">
                    Revoke All PINs
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </SurfaceCard>

          {/* Booked Doctors Toggle List */}
          <SurfaceCard className="gap-3">
            <View className="flex-row items-center gap-2">
              <ShieldCheck size={20} color={THEME_COLORS.primary} />
              <Text className="text-lg font-bold text-royal">
                Booked Doctors with Access
              </Text>
            </View>
            <Text className="text-base text-slate-600 leading-6">
              Turn off access anytime after your appointment ends.
            </Text>

            {doctors.length === 0 ? (
              <View className="bg-canvas border border-surface-border rounded-xl p-4 items-center">
                <Text className="text-base font-semibold text-slate-600 text-center">
                  No booked doctors yet. Share the 6-digit PIN above during a clinic visit or book a verified doctor first.
                </Text>
              </View>
            ) : (
              doctors.map((doc) => (
                <View
                  key={doc.id}
                  className="flex-row items-center justify-between gap-3 bg-canvas border border-surface-border rounded-xl p-3.5"
                >
                  <View className="flex-1">
                    <Text className="text-base font-bold text-royal">
                      {doc.doctorName}
                    </Text>
                    <Text className="text-base text-slate-600">
                      {doc.specialty} • {doc.appointmentLabel}
                    </Text>
                  </View>
                  <Switch
                    value={doc.hasAccess}
                    onValueChange={() => onToggleDoctorAccess(doc.id)}
                    trackColor={{ false: '#CBD5E1', true: '#0D9488' }}
                    thumbColor="#FFFFFF"
                  />
                </View>
              ))
            )}
          </SurfaceCard>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. Add Past Illness & Medicine Modal                                       */
/* -------------------------------------------------------------------------- */

interface AddHistoryModalProps {
  visible: boolean;
  onClose: () => void;
  onSave: (input: {
    conditionName: string;
    diagnosedDate: string;
    medicinesText: string;
    doctorNotes: string;
  }) => Promise<void>;
}

export function AddHistoryModal({
  visible,
  onClose,
  onSave,
}: AddHistoryModalProps) {
  const [conditionName, setConditionName] = useState('');
  const [diagnosedDate, setDiagnosedDate] = useState(
    new Date().toISOString().split('T')[0]
  );
  const [medicinesText, setMedicinesText] = useState('');
  const [doctorNotes, setDoctorNotes] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSubmit() {
    if (!conditionName.trim()) {
      Alert.alert(
        'Missing Condition',
        'Please enter the illness or condition name.'
      );
      return;
    }
    setSaving(true);
    await onSave({
      conditionName,
      diagnosedDate,
      medicinesText,
      doctorNotes,
    });
    setSaving(false);
    setConditionName('');
    setMedicinesText('');
    setDoctorNotes('');
    onClose();
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView edges={['top', 'bottom']} className="flex-1 bg-canvas">
        <View className="px-4 pt-3 pb-3 flex-row items-center justify-between border-b border-surface-border bg-surface">
          <Text className="text-xl font-bold text-royal">
            Add Past Illness Record
          </Text>
          <Pressable
            onPress={onClose}
            className="w-11 h-11 rounded-full bg-slate-100 items-center justify-center"
          >
            <X size={22} color={THEME_COLORS.royal} />
          </Pressable>
        </View>

        <ScrollView
          contentContainerClassName="p-4 gap-4"
          keyboardShouldPersistTaps="handled"
        >
          <SurfaceCard className="gap-4">
            <FormField
              label="Disease or Condition *"
              placeholder="e.g., Typhoid Fever, Migraine, Gastritis"
              value={conditionName}
              onChangeText={setConditionName}
            />

            <FormField
              label="Diagnosed Date (YYYY-MM-DD)"
              placeholder="2026-11-15"
              value={diagnosedDate}
              onChangeText={setDiagnosedDate}
            />

            <FormField
              label="Medicines Taken"
              placeholder="e.g., Dolo 650, Pan-D (comma separated)"
              helperText="Separate multiple medicines with commas"
              value={medicinesText}
              onChangeText={setMedicinesText}
            />

            <FormField
              label="Doctor or Clinic Notes"
              placeholder="e.g., Dr. Nair advised rest and plenty of fluids"
              multiline
              value={doctorNotes}
              onChangeText={setDoctorNotes}
            />

            <PrimaryButton
              label="Save to Health Timeline"
              loading={saving}
              onPress={() => void handleSubmit()}
            />
          </SurfaceCard>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. Upload Report / Prescription Modal                                      */
/* -------------------------------------------------------------------------- */

interface UploadDocumentModalProps {
  visible: boolean;
  onClose: () => void;
  onUploadComplete: (input: {
    title: string;
    category: DocumentCategory;
    issuerName: string;
    uri: string;
    fileName: string;
    mimeType: string;
  }) => Promise<void>;
}

const UPLOAD_CATEGORIES: DocumentCategory[] = [
  'Lab Reports',
  'Prescriptions',
  'Scans',
];

export function UploadDocumentModal({
  visible,
  onClose,
  onUploadComplete,
}: UploadDocumentModalProps) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<DocumentCategory>('Lab Reports');
  const [issuerName, setIssuerName] = useState('');
  const [pickedFile, setPickedFile] = useState<{
    uri: string;
    name: string;
    mimeType: string;
  } | null>(null);
  const [uploading, setUploading] = useState(false);

  async function handlePickPdfOrFile() {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'image/*'],
        copyToCacheDirectory: true,
      });
      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];
        setPickedFile({
          uri: asset.uri,
          name: asset.name,
          mimeType: asset.mimeType || 'application/pdf',
        });
        if (!title.trim()) {
          setTitle(asset.name.replace(/\.[^/.]+$/, ''));
        }
      }
    } catch {
      Alert.alert('Upload Error', 'Could not open the document picker.');
    }
  }

  async function handlePickPhoto(useCamera: boolean) {
    try {
      if (useCamera) {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          Alert.alert(
            'Camera Permission',
            'Please allow camera access to scan a prescription or report.'
          );
          return;
        }
        const res = await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          quality: 0.85,
        });
        if (!res.canceled && res.assets[0]) {
          const asset = res.assets[0];
          const name = asset.fileName || `scan_${Date.now()}.jpg`;
          setPickedFile({
            uri: asset.uri,
            name,
            mimeType: asset.mimeType || 'image/jpeg',
          });
          if (!title.trim()) {
            setTitle('Scanned Health Record');
          }
        }
      } else {
        const res = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          quality: 0.85,
        });
        if (!res.canceled && res.assets[0]) {
          const asset = res.assets[0];
          const name = asset.fileName || `photo_${Date.now()}.jpg`;
          setPickedFile({
            uri: asset.uri,
            name,
            mimeType: asset.mimeType || 'image/jpeg',
          });
          if (!title.trim()) {
            setTitle('Uploaded Report Photo');
          }
        }
      }
    } catch {
      Alert.alert('Photo Error', 'Could not capture or select a photo.');
    }
  }

  async function handleSubmit() {
    if (!pickedFile) {
      Alert.alert(
        'Select a File',
        'Please pick a PDF or photo of your report or prescription.'
      );
      return;
    }

    setUploading(true);
    await onUploadComplete({
      title: title.trim() || pickedFile.name,
      category,
      issuerName: issuerName.trim() || 'Uploaded by You',
      uri: pickedFile.uri,
      fileName: pickedFile.name,
      mimeType: pickedFile.mimeType,
    });
    setUploading(false);
    setTitle('');
    setIssuerName('');
    setPickedFile(null);
    onClose();
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView edges={['top', 'bottom']} className="flex-1 bg-canvas">
        <View className="px-4 pt-3 pb-3 flex-row items-center justify-between border-b border-surface-border bg-surface">
          <Text className="text-xl font-bold text-royal">
            Upload Report / Prescription
          </Text>
          <Pressable
            onPress={onClose}
            className="w-11 h-11 rounded-full bg-slate-100 items-center justify-center"
          >
            <X size={22} color={THEME_COLORS.royal} />
          </Pressable>
        </View>

        <ScrollView
          contentContainerClassName="p-4 gap-4"
          keyboardShouldPersistTaps="handled"
        >
          <SurfaceCard className="gap-4">
            <FormField
              label="Document Title"
              placeholder="e.g., Blood Sugar Fasting Report"
              value={title}
              onChangeText={setTitle}
            />

            <View className="gap-2">
              <Text className="text-base font-semibold text-slate-800">
                Category
              </Text>
              <View className="flex-row flex-wrap gap-2">
                {UPLOAD_CATEGORIES.map((cat) => {
                  const active = category === cat;
                  return (
                    <Pressable
                      key={cat}
                      onPress={() => setCategory(cat)}
                      className={`min-h-[48px] px-4 rounded-xl border items-center justify-center ${
                        active
                          ? 'bg-primary border-primary'
                          : 'bg-canvas border-surface-border'
                      }`}
                    >
                      <Text
                        className={`text-base font-semibold ${
                          active ? 'text-white' : 'text-slate-700'
                        }`}
                      >
                        {cat}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <FormField
              label="Lab or Hospital Name (Optional)"
              placeholder="e.g., City Diagnostics Lab"
              value={issuerName}
              onChangeText={setIssuerName}
            />

            <View className="gap-2.5">
              <Text className="text-base font-semibold text-slate-800">
                Choose File Source
              </Text>
              <PrimaryButton
                label="Pick PDF or Document"
                variant="outline"
                icon={<FileText size={20} color={THEME_COLORS.accent} />}
                onPress={() => void handlePickPdfOrFile()}
              />
              <View className="flex-row gap-3">
                <PrimaryButton
                  label="Take Photo"
                  variant="outline"
                  icon={<Camera size={20} color={THEME_COLORS.primary} />}
                  onPress={() => void handlePickPhoto(true)}
                  className="flex-1"
                />
                <PrimaryButton
                  label="Gallery"
                  variant="outline"
                  icon={<ImageIcon size={20} color={THEME_COLORS.primary} />}
                  onPress={() => void handlePickPhoto(false)}
                  className="flex-1"
                />
              </View>
            </View>

            {pickedFile ? (
              <View className="bg-benefit-bg border border-benefit-border rounded-xl p-3 flex-row items-center gap-2.5">
                <CheckCircle2 size={20} color={THEME_COLORS.benefitText} />
                <Text className="flex-1 text-base font-medium text-benefit-text">
                  Selected: {pickedFile.name}
                </Text>
              </View>
            ) : null}

            <PrimaryButton
              label="Save to Health Locker"
              variant="accent"
              icon={<Upload size={20} color="#FFFFFF" />}
              loading={uploading}
              onPress={() => void handleSubmit()}
            />
          </SurfaceCard>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. Full-Screen PDF / Image Document Viewer Modal                           */
/* -------------------------------------------------------------------------- */

interface DocumentViewerModalProps {
  document: HealthDocument | null;
  patientId?: string | null;
  actorId?: string | null;
  onClose: () => void;
  onFindSpecialist?: (specialty: string) => void;
  autoAnalyze?: boolean;
  autoExplainRx?: boolean;
  imageBase64ForAnalysis?: string | null;
}

export function DocumentViewerModal({
  document,
  patientId,
  actorId,
  onClose,
  onFindSpecialist,
  autoAnalyze = false,
  autoExplainRx = false,
  imageBase64ForAnalysis = null,
}: DocumentViewerModalProps) {
  const [signedFileUrl, setSignedFileUrl] = useState<string | null>(null);
  const [signedJpgUrl, setSignedJpgUrl] = useState<string | null>(null);
  const [analysisLang, setAnalysisLang] = useState<'en-IN' | 'hi-IN'>('en-IN');
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisResult, setAnalysisResult] =
    useState<LabAnalysisResult | null>(null);
  const [explainingRx, setExplainingRx] = useState(false);
  const [rxExplanation, setRxExplanation] =
    useState<PrescriptionExplanationResult | null>(null);

  async function runAiAnalysis(
    targetDoc: HealthDocument,
    lang: 'en-IN' | 'hi-IN'
  ) {
    setAnalyzing(true);
    try {
      const result = await analyzeLabReport(
        {
          title: targetDoc.title,
          summaryText: targetDoc.summaryText,
          imageBase64: imageBase64ForAnalysis,
          mimeType: targetDoc.mimeType,
          document: targetDoc,
        },
        lang
      );
      setAnalysisResult(result);
    } finally {
      setAnalyzing(false);
    }
  }

  async function runRxExplain(
    targetDoc: HealthDocument,
    lang: 'en-IN' | 'hi-IN'
  ) {
    if (!isDocumentVerifiedDoctorRx(targetDoc)) {
      setRxExplanation({
        ok: false,
        overview: '',
        medicinePointers: [],
        followUpNote: '',
        disclaimer:
          'Only prescriptions verified by an authorized doctor in our registry can receive clinical medicine explanations.',
        usedGemini: false,
        error:
          'This document is not backend-verified by a registered doctor, so automated prescription explanation is blocked for safety.',
      });
      return;
    }

    setExplainingRx(true);
    try {
      const res = await explainPrescriptionInSimpleLanguage(
        { prescriptionId: targetDoc.id },
        lang
      );
      setRxExplanation(res);
    } finally {
      setExplainingRx(false);
    }
  }

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setSignedFileUrl(null);
      setSignedJpgUrl(null);
      setAnalysisResult(null);
      setAnalyzing(false);
      setRxExplanation(null);
      setExplainingRx(false);

      if (document) {
        const isRx =
          document.category === 'Prescriptions' ||
          Boolean(document.verificationId);

        if (!document.pdfUrl && !document.fileUrl && (patientId || actorId)) {
          void recordSupabaseAuditLog({
            userId: patientId ?? actorId ?? null,
            recordId: document.id,
            action: 'record_view',
            actorId: actorId ?? patientId ?? null,
            metadata: { title: document.title, category: document.category },
          });
        }

        void (async () => {
          const [resolvedFile, resolvedJpg] = await Promise.all([
            resolveSignedStorageUrl(document.pdfUrl || document.fileUrl, {
              bucket: isRx ? PRESCRIPTION_FILES_BUCKET : HEALTH_RECORDS_BUCKET,
              recordId: document.id,
              patientId: patientId ?? null,
              actorId: actorId ?? patientId ?? null,
              logView: Boolean(document.pdfUrl || document.fileUrl),
            }),
            resolveSignedStorageUrl(document.jpgUrl, {
              bucket: PRESCRIPTION_FILES_BUCKET,
              recordId: document.id,
              patientId: patientId ?? null,
              actorId: actorId ?? patientId ?? null,
              logView: false,
            }),
          ]);
          if (!active) return;
          setSignedFileUrl(resolvedFile);
          setSignedJpgUrl(resolvedJpg);
        })();

        if (autoAnalyze) {
          void runAiAnalysis(document, analysisLang);
        }
        if (autoExplainRx) {
          void runRxExplain(document, analysisLang);
        }
      }
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [document?.id, autoAnalyze, autoExplainRx, patientId, actorId]);

  if (!document) return null;

  const isImage =
    Boolean(document.fileUrl) && document.mimeType.startsWith('image/');
  const isLabReport =
    document.category === 'Lab Reports' || document.category === 'Scans';
  const isPrescription =
    document.category === 'Prescriptions' || Boolean(document.verificationId);

  const labMarkers =
    document.category === 'Lab Reports'
      ? extractLabMarkersForDocument(document)
      : [];
  const flaggedMarkers = labMarkers.filter((m) => m.status !== 'normal');
  const recommendedSpecialist =
    flaggedMarkers[0]?.specialist ?? 'General Medicine';

  const rxMedicines =
    document.prescribedItems && document.prescribedItems.length > 0
      ? document.prescribedItems
      : [
          {
            name: document.title,
            dosage: document.summaryText.split('\n')[0] || 'As prescribed',
          },
        ];

  async function handleShare() {
    if (!document) return;
    try {
      await Share.share({
        title: document.title,
        message: `${document.title} (${document.issuerName} • ${formatReadableDate(
          document.documentDate
        )})\n\n${document.summaryText}${
          signedFileUrl ? `\n\nTemporary Link (15 min): ${signedFileUrl}` : ''
        }`,
      });
    } catch {
      // Ignore user cancel.
    }
  }

  async function handleDownloadOrOpen() {
    if (!document) return;
    const targetUrl =
      signedFileUrl ??
      (await resolveSignedStorageUrl(document.fileUrl, {
        bucket: isPrescription
          ? PRESCRIPTION_FILES_BUCKET
          : HEALTH_RECORDS_BUCKET,
        recordId: document.id,
        patientId,
        actorId: actorId ?? patientId,
        logView: true,
      }));
    if (targetUrl) {
      void Linking.openURL(targetUrl);
    } else {
      Alert.alert(
        'Verified Health Record',
        'No remote attachment is linked to this record summary yet.'
      );
    }
  }

  return (
    <Modal
      visible={Boolean(document)}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <SafeAreaView edges={['top', 'bottom']} className="flex-1 bg-canvas">
        {/* Viewer Top Header */}
        <View className="px-4 pt-3 pb-3 flex-row items-center justify-between border-b border-surface-border bg-surface">
          <View className="flex-1 pr-3">
            <Text className="text-lg font-bold text-royal" numberOfLines={1}>
              {document.title}
            </Text>
            <Text className="text-base text-slate-600" numberOfLines={1}>
              {document.issuerName} • {formatReadableDate(document.documentDate)}
            </Text>
          </View>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close viewer"
            className="w-11 h-11 rounded-full bg-slate-100 items-center justify-center"
          >
            <X size={22} color={THEME_COLORS.royal} />
          </Pressable>
        </View>

        <ScrollView contentContainerClassName="p-4 gap-4 flex-grow">
          {isImage && signedFileUrl ? (
            <SurfaceCard className="p-2 items-center justify-center bg-slate-900">
              <Image
                source={{ uri: signedFileUrl }}
                resizeMode="contain"
                style={{ width: '100%', height: 420 }}
              />
            </SurfaceCard>
          ) : (
            <SurfaceCard className="gap-4 py-6">
              <View className="items-center gap-2">
                <View className="w-16 h-16 rounded-2xl bg-accent-soft border border-accent-border items-center justify-center">
                  <FileCheck2 size={32} color={THEME_COLORS.accent} />
                </View>
                <Text className="text-xl font-bold text-royal text-center">
                  {document.title}
                </Text>
                <Text className="text-base text-slate-600 text-center">
                  {document.category} • {document.mimeType.toUpperCase()}
                </Text>
              </View>

              <View className="bg-canvas border border-surface-border rounded-xl p-4 gap-2">
                <Text className="text-base font-bold text-royal">
                  Report &amp; Record Summary
                </Text>
                <Text className="text-base text-slate-700 leading-6">
                  {document.summaryText}
                </Text>
              </View>
            </SurfaceCard>
          )}

          {/* QR-Verified Digital Prescription Card */}
          {isPrescription ? (
            <>
              {signedJpgUrl ? (
                <SurfaceCard className="p-2 gap-2">
                  <Image
                    source={{ uri: signedJpgUrl }}
                    resizeMode="contain"
                    style={{ width: '100%', height: 340, borderRadius: 10 }}
                  />
                </SurfaceCard>
              ) : null}

              <View className="flex-row gap-2.5">
                <PrimaryButton
                  label="View / Save PDF"
                  variant="primary"
                  icon={<Download size={17} color={THEME_COLORS.navy} />}
                  onPress={() =>
                    void downloadOrSharePrescriptionFile({
                      url: document.pdfUrl || document.fileUrl,
                      fileName: `${
                        document.verificationId || document.id
                      }.pdf`,
                      mimeType: 'application/pdf',
                      bucket: PRESCRIPTION_FILES_BUCKET,
                      recordId: document.id,
                      patientId,
                      actorId: actorId ?? patientId,
                      fallbackHtmlData: {
                        rxCode: document.verificationId || document.id,
                        clinicName: document.issuerName,
                        doctorName:
                          document.doctorName ||
                          document.issuerName ||
                          'Doctor Not Listed',
                        doctorRegNo: document.doctorRegNumber || 'Unverified',
                        patientName: 'Patient',
                        issuedDate: formatReadableDate(document.documentDate),
                        diagnosis: document.diagnosisText || document.title,
                        medicines: rxMedicines,
                        advice: document.adviceText,
                        verificationStatus:
                          document.prescriptionStatus ?? 'generated',
                        verifiedByDoctorId:
                          document.verifiedByDoctorId ?? null,
                        verificationToken: document.verificationToken ?? null,
                      },
                    })
                  }
                  className="flex-1"
                />
                {document.jpgUrl ? (
                  <PrimaryButton
                    label="Save / Share JPG"
                    variant="outline"
                    icon={<Share2 size={17} color={THEME_COLORS.navy} />}
                    onPress={() =>
                      void downloadOrSharePrescriptionFile({
                        url: document.jpgUrl,
                        fileName: `${
                          document.verificationId || document.id
                        }.jpg`,
                        mimeType: 'image/jpeg',
                        bucket: PRESCRIPTION_FILES_BUCKET,
                        recordId: document.id,
                        patientId,
                        actorId: actorId ?? patientId,
                      })
                    }
                    className="flex-1"
                  />
                ) : null}
              </View>

              <QrPrescriptionCard
                verificationId={
                  document.verificationId || `MC-RX-${document.id.slice(-4)}`
                }
                verificationToken={document.verificationToken}
                prescriptionStatus={document.prescriptionStatus ?? 'generated'}
                verifiedByDoctorId={document.verifiedByDoctorId}
                verifiedAt={document.verifiedAt}
                doctorName={
                  document.doctorName ||
                  document.issuerName ||
                  'Doctor Not Listed'
                }
                doctorRegNumber={document.doctorRegNumber || 'Unverified'}
                clinicName={document.issuerName}
                issuedDate={formatReadableDate(document.documentDate)}
                diagnosis={document.diagnosisText || document.title}
                medicines={rxMedicines}
                advice={document.adviceText}
              />

              {/* 1-Tap AI Prescription Medicine Explainer */}
              <SurfaceCard className="gap-3">
                <View className="flex-row items-center justify-between gap-2">
                  <View className="flex-row items-center gap-2 flex-1">
                    <Sparkles size={20} color={THEME_COLORS.primaryDark} />
                    <Text className="text-lg font-bold text-navy flex-1">
                      Simple Medicine Guide
                    </Text>
                  </View>
                  <View className="flex-row bg-canvas border border-surface-border rounded-xl p-1 gap-1">
                    <Pressable
                      onPress={() => {
                        setAnalysisLang('en-IN');
                        if (rxExplanation) void runRxExplain(document, 'en-IN');
                      }}
                      className={`px-2.5 py-1 rounded-lg ${
                        analysisLang === 'en-IN' ? 'bg-navy' : 'bg-transparent'
                      }`}
                    >
                      <Text
                        className={`text-base font-bold ${
                          analysisLang === 'en-IN' ? 'text-white' : 'text-navy'
                        }`}
                      >
                        EN
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        setAnalysisLang('hi-IN');
                        if (rxExplanation) void runRxExplain(document, 'hi-IN');
                      }}
                      className={`px-2.5 py-1 rounded-lg ${
                        analysisLang === 'hi-IN' ? 'bg-navy' : 'bg-transparent'
                      }`}
                    >
                      <Text
                        className={`text-base font-bold ${
                          analysisLang === 'hi-IN' ? 'text-white' : 'text-navy'
                        }`}
                      >
                        हिंदी
                      </Text>
                    </Pressable>
                  </View>
                </View>

                <PrimaryButton
                  label={
                    explainingRx
                      ? 'Preparing Guide...'
                      : 'Explain Medicines in Simple Language / हिंदी'
                  }
                  icon={<Sparkles size={19} color={THEME_COLORS.navy} />}
                  loading={explainingRx}
                  onPress={() => void runRxExplain(document, analysisLang)}
                />

                {rxExplanation ? (
                  rxExplanation.ok ? (
                    <View className="gap-3">
                      <View className="bg-mint border border-primary-border rounded-xl p-3.5 gap-1">
                        <Text className="text-base font-bold text-navy">
                          MEDCHOICE Verified Rx Guide
                        </Text>
                        <Text className="text-base text-ink leading-6">
                          {rxExplanation.overview}
                        </Text>
                      </View>

                      {rxExplanation.medicinePointers.map((mp, idx) => (
                        <View
                          key={`mp-${idx}`}
                          className="bg-canvas border border-surface-border rounded-xl p-3 gap-1"
                        >
                          <Text className="text-base font-bold text-navy">
                            {mp.name}
                          </Text>
                          <Text className="text-base text-ink leading-6">
                            {mp.plainMeaning}
                          </Text>
                          <Text className="text-base font-semibold text-primary-dark">
                            {mp.timingTip}
                          </Text>
                        </View>
                      ))}

                      {rxExplanation.followUpNote ? (
                        <View className="bg-soft-orange-bg border border-soft-orange-border rounded-xl p-3">
                          <Text className="text-base font-medium text-soft-orange-text leading-6">
                            {rxExplanation.followUpNote}
                          </Text>
                        </View>
                      ) : null}

                      <Text className="text-xs text-slate-500">
                        {rxExplanation.disclaimer}
                      </Text>
                    </View>
                  ) : (
                    <View className="bg-allergy-bg border border-allergy-border rounded-xl p-3 gap-1">
                      <Text className="text-base font-bold text-allergy-text">
                        Explanation Blocked / Unavailable
                      </Text>
                      <Text className="text-sm text-allergy-text leading-5">
                        {rxExplanation.error || rxExplanation.disclaimer}
                      </Text>
                    </View>
                  )
                ) : null}
              </SurfaceCard>
            </>
          ) : null}

          {/* AI Lab Report Analyzer Section */}
          {isLabReport ? (
            <SurfaceCard className="gap-3.5">
              <View className="flex-row items-center justify-between gap-2">
                <View className="flex-row items-center gap-2 flex-1">
                  <Sparkles size={20} color={THEME_COLORS.primaryDark} />
                  <Text className="text-lg font-bold text-navy flex-1">
                    AI Lab Report Analyzer
                  </Text>
                </View>

                <View className="flex-row bg-canvas border border-surface-border rounded-xl p-1 gap-1">
                  <Pressable
                    onPress={() => {
                      setAnalysisLang('en-IN');
                      if (analysisResult) {
                        void runAiAnalysis(document, 'en-IN');
                      }
                    }}
                    className={`px-2.5 py-1 rounded-lg ${
                      analysisLang === 'en-IN' ? 'bg-navy' : 'bg-transparent'
                    }`}
                  >
                    <Text
                      className={`text-base font-bold ${
                        analysisLang === 'en-IN' ? 'text-white' : 'text-navy'
                      }`}
                    >
                      EN
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      setAnalysisLang('hi-IN');
                      if (analysisResult) {
                        void runAiAnalysis(document, 'hi-IN');
                      }
                    }}
                    className={`px-2.5 py-1 rounded-lg ${
                      analysisLang === 'hi-IN' ? 'bg-navy' : 'bg-transparent'
                    }`}
                  >
                    <Text
                      className={`text-base font-bold ${
                        analysisLang === 'hi-IN' ? 'text-white' : 'text-navy'
                      }`}
                    >
                      हिंदी
                    </Text>
                  </Pressable>
                </View>
              </View>

              <PrimaryButton
                label={
                  analyzing
                    ? 'Reading Report Values...'
                    : analysisResult
                      ? 'Re-Extract & Explain Report'
                      : 'Extract Values & Explain Report'
                }
                icon={<Sparkles size={19} color={THEME_COLORS.navy} />}
                loading={analyzing}
                onPress={() => void runAiAnalysis(document, analysisLang)}
              />

              {analyzing ? (
                <View className="bg-mint border border-primary-border rounded-xl p-3.5 flex-row items-center gap-3">
                  <ActivityIndicator color={THEME_COLORS.primaryDark} />
                  <Text className="text-base font-medium text-navy flex-1">
                    Extracting printed lab values, reference ranges, and simple terminology definitions...
                  </Text>
                </View>
              ) : null}

              {analysisResult ? (
                <View className="gap-3.5">
                  {/* Overall Reference Summary (Non-Diagnostic) */}
                  <View
                    className={`rounded-xl p-3.5 border gap-2 ${
                      analysisResult.overallStatus === 'Normal'
                        ? 'bg-benefit-bg border-benefit-border'
                        : 'bg-soft-orange-bg border-soft-orange-border'
                    }`}
                  >
                    <View className="flex-row items-center justify-between gap-2 flex-wrap">
                      <Text
                        className={`text-base font-bold ${
                          analysisResult.overallStatus === 'Normal'
                            ? 'text-benefit-text'
                            : 'text-soft-orange-text'
                        }`}
                      >
                        Range Match Summary: {analysisResult.overallStatus}
                      </Text>
                      <View className="bg-surface px-2.5 py-1 rounded-full border border-surface-border">
                        <Text className="text-xs font-semibold text-navy">
                          {analysisResult.usedGemini
                            ? 'MEDCHOICE Report Guide'
                            : 'Printed Reference Guide'}
                        </Text>
                      </View>
                    </View>
                    <Text className="text-base text-ink leading-6">
                      {analysisResult.summary}
                    </Text>
                  </View>

                  {/* 1. Extracted Lab Values */}
                  <View className="gap-2">
                    <Text className="text-base font-bold text-navy">
                      1. Extracted Lab Values
                    </Text>
                    {analysisResult.extractedValues.map((row, idx) => (
                      <View
                        key={`${row.testName}-${idx}`}
                        className="bg-surface border border-surface-border rounded-xl p-3 gap-1"
                      >
                        <View className="flex-row items-center justify-between gap-2">
                          <Text className="text-base font-bold text-navy flex-1">
                            {row.testName}
                          </Text>
                          <Text className="text-base font-extrabold text-navy">
                            {row.measuredValue}{' '}
                            {row.unit && row.unit !== '-' ? row.unit : ''}
                          </Text>
                        </View>
                        <Text className="text-sm text-slate-600">
                          Printed Reference Range: {row.referenceRange}
                        </Text>
                      </View>
                    ))}
                  </View>

                  {/* 2. Out-of-Range Comparison */}
                  <View className="gap-2">
                    <Text className="text-base font-bold text-navy">
                      2. Out-of-Range Comparison
                    </Text>
                    {analysisResult.outOfRangeComparisons.map((cmp, idx) => {
                      const isHigh = cmp.flag === 'High';
                      const isLow = cmp.flag === 'Low';
                      return (
                        <View
                          key={`${cmp.testName}-cmp-${idx}`}
                          className={`rounded-xl p-3.5 border gap-1.5 ${
                            isHigh
                              ? 'bg-allergy-bg border-allergy-border'
                              : isLow
                                ? 'bg-soft-orange-bg border-soft-orange-border'
                                : 'bg-mint border-primary-border'
                          }`}
                        >
                          <View className="flex-row items-center justify-between gap-2">
                            <Text className="text-base font-bold text-navy flex-1">
                              {cmp.testName}
                            </Text>
                            <View className="bg-surface px-2.5 py-0.5 rounded-full border border-surface-border">
                              <Text
                                className={`text-sm font-bold ${
                                  isHigh
                                    ? 'text-allergy-text'
                                    : isLow
                                      ? 'text-soft-orange-text'
                                      : 'text-benefit-text'
                                }`}
                              >
                                {cmp.flag}
                              </Text>
                            </View>
                          </View>
                          <Text className="text-sm text-ink leading-5">
                            {cmp.comparisonNote}
                          </Text>
                        </View>
                      );
                    })}
                  </View>

                  {/* 3. Plain-Language Terminology Guide & Questions for Your Doctor */}
                  <View className="bg-canvas border border-surface-border rounded-xl p-3.5 gap-2.5">
                    <Text className="text-base font-bold text-navy">
                      3. Plain-Language Terminology Guide &amp; Questions for Your Doctor
                    </Text>

                    {analysisResult.terminologyGuide.map((item, tIdx) => (
                      <View
                        key={`term-${tIdx}`}
                        className="bg-surface border border-surface-border rounded-xl p-3 gap-1"
                      >
                        <Text className="text-sm font-bold text-navy">
                          {item.term}
                        </Text>
                        <Text className="text-sm text-ink leading-5">
                          {item.meaning}
                        </Text>
                      </View>
                    ))}

                    <Text className="text-base font-semibold text-slate-700 pt-1">
                      Questions to Ask Your Doctor:
                    </Text>
                    {analysisResult.questionsForDoctor.map((q, qIdx) => (
                      <Text
                        key={`q-${qIdx}`}
                        className="text-base text-ink leading-6"
                      >
                        • {q}
                      </Text>
                    ))}
                    <Text className="text-sm font-bold text-navy pt-1">
                      Suggested Specialty to Review With: {analysisResult.recommendedSpecialist}
                    </Text>
                    {onFindSpecialist ? (
                      <PrimaryButton
                        label={`Book Recommended Specialist (${analysisResult.recommendedSpecialist})`}
                        icon={<Stethoscope size={19} color={THEME_COLORS.navy} />}
                        onPress={() => {
                          onClose();
                          onFindSpecialist(analysisResult.recommendedSpecialist);
                        }}
                      />
                    ) : null}
                  </View>

                  {/* Strict Non-Diagnostic Disclaimer */}
                  <View className="bg-soft-orange-bg border border-soft-orange-border rounded-xl p-3">
                    <Text className="text-base font-medium text-soft-orange-text leading-6">
                      {analysisResult.disclaimer}
                    </Text>
                  </View>
                </View>
              ) : null}
            </SurfaceCard>
          ) : null}

          {/* Smart Lab Report Value Explainer */}
          {document.category === 'Lab Reports' ? (
            <SurfaceCard className="gap-3">
              <View className="flex-row items-center gap-2">
                <Activity size={20} color={THEME_COLORS.primaryDark} />
                <Text className="text-lg font-bold text-navy flex-1">
                  Key Test Markers &amp; Plain-Language Guide
                </Text>
              </View>

              {labMarkers.map((marker) => {
                const isOutOfRange = marker.status === 'out_of_range';
                const isBorderline = marker.status === 'borderline';
                return (
                  <View
                    key={marker.id}
                    className={`rounded-xl p-3.5 gap-2 border ${
                      isOutOfRange
                        ? 'bg-allergy-bg border-allergy-border'
                        : isBorderline
                          ? 'bg-soft-orange-bg border-soft-orange-border'
                          : 'bg-canvas border-surface-border'
                    }`}
                  >
                    <View className="flex-row items-center justify-between gap-2">
                      <Text className="text-base font-bold text-navy flex-1">
                        {marker.testName}
                      </Text>
                      <View
                        className={`px-2.5 py-1 rounded-full border ${
                          isOutOfRange
                            ? 'bg-surface border-allergy-border'
                            : isBorderline
                              ? 'bg-surface border-soft-orange-border'
                              : 'bg-mint border-primary-border'
                        }`}
                      >
                        <Text
                          className={`text-base font-bold ${
                            isOutOfRange
                              ? 'text-allergy-text'
                              : isBorderline
                                ? 'text-soft-orange-text'
                                : 'text-primary-dark'
                          }`}
                        >
                          {isOutOfRange
                            ? 'Out of Range'
                            : isBorderline
                              ? 'Borderline'
                              : 'Normal'}
                        </Text>
                      </View>
                    </View>

                    <View className="flex-row items-center justify-between gap-2">
                      <Text className="text-base font-bold text-navy">
                        Result: {marker.recordedValue}
                      </Text>
                      <Text className="text-base text-slate-600">
                        Normal: {marker.referenceRange}
                      </Text>
                    </View>

                    <Text className="text-base text-ink leading-6">
                      {marker.explanation}
                    </Text>
                  </View>
                );
              })}

              {flaggedMarkers.length > 0 && onFindSpecialist ? (
                <PrimaryButton
                  label={`Find Specialist for Out-of-Range Markers`}
                  icon={<Stethoscope size={19} color={THEME_COLORS.navy} />}
                  onPress={() => {
                    onClose();
                    onFindSpecialist(recommendedSpecialist);
                  }}
                />
              ) : null}
            </SurfaceCard>
          ) : null}
        </ScrollView>

        {/* Bottom Share / Download Actions */}
        <View className="bg-surface border-t border-surface-border px-4 py-3 flex-row gap-3">
          <PrimaryButton
            label="Share"
            variant="outline"
            icon={<Share2 size={18} color={THEME_COLORS.royal} />}
            onPress={() => void handleShare()}
            className="flex-1"
          />
          <PrimaryButton
            label="Download / Open"
            variant="accent"
            icon={<Download size={18} color="#FFFFFF" />}
            onPress={handleDownloadOrOpen}
            className="flex-1"
          />
        </View>
      </SafeAreaView>
    </Modal>
  );
}
