import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  AlertOctagon,
  Calendar,
  CheckCircle2,
  ClipboardPlus,
  FileText,
  History,
  KeyRound,
  Lock,
  Pill,
  Plus,
  Search,
  Trash2,
  UserRound,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';

import {
  FormField,
  PrimaryButton,
  ScreenContainer,
  StatusBadge,
  SurfaceCard,
  THEME_COLORS,
} from '@/components/carevault-ui';
import { DoctorApprovalGate } from '@/components/doctor-approval-gate';
import { DocumentViewerModal } from '@/components/locker-modals';
import { QrPrescriptionCard } from '@/components/qr-prescription-card';
import { VitalsSummaryCard } from '@/components/vitals-card';
import { useAuth } from '@/context/auth-context';
import {
  generateAndUploadPrescriptionFiles,
  PrescriptionDocumentView,
  type PrescriptionSlipData,
} from '../../services/prescription-generator';
import {
  type ClinicSetupProfile,
  DEFAULT_CLINIC_SETUP,
  DEFAULT_DOCTOR_QUEUE,
  type DoctorQueueAppointment,
  getActiveQueuePatientId,
  loadClinicSetup,
  loadDoctorQueue,
  saveDoctorQueue,
} from '@/lib/doctor-portal';
import {
  attachPrescriptionFiles,
  DEFAULT_PATIENT_VITALS,
  doctorFetchConsentedRecords,
  formatReadableDate,
  generatePrescriptionVerificationId,
  type HealthDocument,
  type MedicalHistoryEntry,
  type PatientVitals,
  redeemDoctorPinSession,
  resolveMedicineId,
  saveDoctorPrescriptionToLocker,
} from '@/lib/health-locker';
import {
  checkDoctorPrescriptionAllergy,
  FALLBACK_MEDICINES,
} from '@/lib/medicines';

interface RxMedicineItem {
  id: string;
  name: string;
  dosage: string;
  medicineId?: string;
}

const DOSAGE_PRESETS = [
  '1-0-1 After Food for 5 Days',
  '1-0-0 Before Breakfast for 14 Days',
  '0-0-1 At Bedtime for 5 Days',
] as const;

export default function DoctorPatientViewScreen() {
  const {
    displayName,
    user,
    profile,
    doctorApplication,
    refreshAuthProfile,
    isSuperAdmin,
  } = useAuth();
  const { section } = useLocalSearchParams<{ section?: string }>();

  const [clinicSetup, setClinicSetup] =
    useState<ClinicSetupProfile>(DEFAULT_CLINIC_SETUP);
  const [setupLoaded, setSetupLoaded] = useState(false);
  const [queue, setQueue] =
    useState<DoctorQueueAppointment[]>(DEFAULT_DOCTOR_QUEUE);
  const [selectedPatient, setSelectedPatient] =
    useState<DoctorQueueAppointment>(DEFAULT_DOCTOR_QUEUE[0]);
  const [allergies, setAllergies] = useState<string[]>([]);
  const [vitals, setVitals] = useState<PatientVitals>(DEFAULT_PATIENT_VITALS);
  const [historyItems, setHistoryItems] = useState<MedicalHistoryEntry[]>([]);
  const [documents, setDocuments] = useState<HealthDocument[]>([]);
  const [pinEntry, setPinEntry] = useState('');

  const [lockerSubTab, setLockerSubTab] = useState<'history' | 'reports'>(
    section === 'reports' ? 'reports' : 'history'
  );

  useEffect(() => {
    if (section === 'reports') {
      setLockerSubTab('reports');
    } else if (section === 'records') {
      setLockerSubTab('history');
    }
  }, [section]);
  const [viewingDoc, setViewingDoc] = useState<HealthDocument | null>(null);

  // Prescription Form State
  const [diagnosis, setDiagnosis] = useState('');
  const [medicineQuery, setMedicineQuery] = useState('');
  const [dosageInput, setDosageInput] = useState<string>(DOSAGE_PRESETS[0]);
  const [rxMedicines, setRxMedicines] = useState<RxMedicineItem[]>([]);
  const [adviceNotes, setAdviceNotes] = useState('');
  const [savingRx, setSavingRx] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [lastIssuedRx, setLastIssuedRx] = useState<HealthDocument | null>(null);
  const [draftRxCode, setDraftRxCode] = useState(() =>
    generatePrescriptionVerificationId()
  );
  const rxSlipRef = useRef<React.ComponentRef<typeof View> | null>(null);

  const loadAllSharedData = useCallback(async () => {
    const [loadedClinic, loadedQueue, activeId] = await Promise.all([
      loadClinicSetup(displayName),
      loadDoctorQueue(),
      getActiveQueuePatientId(),
    ]);

    const currentPatient =
      loadedQueue.find((p) => p.id === activeId) ?? loadedQueue[0];

    setClinicSetup(loadedClinic);
    setSetupLoaded(true);
    setQueue(loadedQueue);
    setSelectedPatient(currentPatient);

    const targetPatientUid =
      currentPatient.patientUserId ||
      (/^[0-9a-f-]{36}$/i.test(currentPatient.id) ? currentPatient.id : null);
    const targetMemberSlug = currentPatient.familyMemberSlug || 'self';

    if (targetPatientUid && currentPatient.historyShared) {
      const consented = await doctorFetchConsentedRecords(
        targetPatientUid,
        targetMemberSlug
      );
      if (consented.ok) {
        setAllergies(
          consented.allergies ?? currentPatient.allergiesOverride ?? []
        );
        if (consented.vitals) setVitals(consented.vitals);
        setHistoryItems(consented.history);
        setDocuments(consented.documents);
        return;
      }
    }

    setAllergies(currentPatient.allergiesOverride ?? []);
    setVitals(DEFAULT_PATIENT_VITALS);
    setHistoryItems([]);
    setDocuments([]);
  }, [displayName]);

  useFocusEffect(
    useCallback(() => {
      void loadAllSharedData();
    }, [loadAllSharedData])
  );

  const catalogMatches = useMemo(() => {
    const q = medicineQuery.trim().toLowerCase();
    if (!q) return FALLBACK_MEDICINES;
    return FALLBACK_MEDICINES.filter(
      (m) =>
        m.brandName.toLowerCase().includes(q) ||
        m.genericSalt.toLowerCase().includes(q)
    );
  }, [medicineQuery]);

  const [slipMetaOverride, setSlipMetaOverride] = useState<{
    rxCode?: string;
    verificationToken?: string | null;
    verificationStatus?: 'generated' | 'pending_verification' | 'verified' | 'rejected';
    verifiedByDoctorId?: string | null;
  } | null>(null);

  const allergyWarningClash = useMemo(() => {
    const candidateMeds = [
      ...rxMedicines,
      ...(medicineQuery.trim()
        ? [{ name: medicineQuery.trim(), medicineId: resolveMedicineId(medicineQuery.trim()) }]
        : []),
    ];
    return checkDoctorPrescriptionAllergy(candidateMeds, allergies);
  }, [allergies, medicineQuery, rxMedicines]);

  async function handleUnlockPatientInline() {
    if (!/^\d{6}$/.test(pinEntry.trim())) {
      Alert.alert('Invalid PIN', 'Enter a 6-digit Health Locker PIN.');
      return;
    }
    const redeemRes = await redeemDoctorPinSession(
      pinEntry.trim(),
      user?.id ?? null
    );
    if (!redeemRes.ok || !redeemRes.patientId) {
      Alert.alert(
        'PIN Unlock Denied',
        redeemRes.error ||
          'Invalid, expired, revoked, or unauthorized Health Locker PIN.'
      );
      return;
    }

    const memberSlug = redeemRes.familyMemberSlug || 'self';
    const consented = await doctorFetchConsentedRecords(
      redeemRes.patientId,
      memberSlug
    );
    if (consented.ok) {
      setHistoryItems(consented.history);
      setDocuments(consented.documents);
      if (consented.vitals) setVitals(consented.vitals);
      if (consented.allergies) setAllergies(consented.allergies);
    }

    const updatedPatient: DoctorQueueAppointment = {
      ...selectedPatient,
      id: redeemRes.patientId,
      patientUserId: redeemRes.patientId,
      familyMemberSlug: memberSlug,
      patientName: consented.patientName || redeemRes.patientName || selectedPatient.patientName,
      bloodGroup: consented.bloodGroup || redeemRes.bloodGroup || selectedPatient.bloodGroup,
      age: consented.age ?? redeemRes.age ?? selectedPatient.age,
      allergiesOverride: consented.allergies ?? redeemRes.allergies ?? selectedPatient.allergiesOverride,
      historyShared: true,
    };

    const updatedQueue = queue.map((item) =>
      item.id === selectedPatient.id ? updatedPatient : item
    );
    setQueue(updatedQueue);
    setSelectedPatient(updatedPatient);
    await saveDoctorQueue(updatedQueue);
    setPinEntry('');
  }

  function handleAddCatalogMedicine(name: string, medicineId?: string) {
    const cleanName = name.trim();
    if (!cleanName) return;
    setRxMedicines((prev) => [
      ...prev,
      {
        id: `rx-med-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        dosage: dosageInput.trim() || DOSAGE_PRESETS[0],
        medicineId: medicineId ?? resolveMedicineId(cleanName),
      },
    ]);
    setMedicineQuery('');
    setSavedBanner(false);
  }

  function handleRemoveRxMedicine(id: string) {
    setRxMedicines((prev) => prev.filter((item) => item.id !== id));
  }

  async function handleSaveAndSendRx() {
    if (!diagnosis.trim()) {
      Alert.alert(
        'Diagnosis Required',
        'Please enter the diagnosis or condition treated.'
      );
      return;
    }

    const medsToSave =
      rxMedicines.length > 0
        ? rxMedicines
        : medicineQuery.trim()
          ? [
              {
                id: 'temp',
                name: medicineQuery.trim(),
                dosage: dosageInput.trim() || DOSAGE_PRESETS[0],
                medicineId: resolveMedicineId(medicineQuery.trim()),
              },
            ]
          : [];

    if (medsToSave.length === 0) {
      Alert.alert(
        'Add Medicine',
        'Please select or type at least one prescribed medicine.'
      );
      return;
    }

    setSavingRx(true);
    const activeDocName =
      doctorApplication?.full_name || clinicSetup.doctorName;
    const activeRegNo =
      doctorApplication?.medical_reg_number || clinicSetup.registrationNumber;
    const activeClinicName =
      doctorApplication?.clinic_name || clinicSetup.clinicName;

    const targetPatientUid =
      selectedPatient.patientUserId ||
      (/^[0-9a-f-]{36}$/i.test(selectedPatient.id)
        ? selectedPatient.id
        : null);
    const targetMemberSlug = selectedPatient.familyMemberSlug || 'self';

    // Step 1: Atomically create & verify the DB prescription row first so QR encodes real DB token
    const savedRx = await saveDoctorPrescriptionToLocker({
      rxCode: draftRxCode,
      doctorName: activeDocName,
      doctorRegNumber: activeRegNo,
      doctorUserId: user?.id ?? null,
      doctorApplicationId: doctorApplication?.id ?? null,
      patientUserId: targetPatientUid,
      memberId: targetMemberSlug,
      patientName: selectedPatient.patientName,
      clinicName: activeClinicName,
      diagnosis: diagnosis.trim(),
      prescribedMedicines: medsToSave.map((m) => ({
        name: m.name,
        dosage: m.dosage,
        medicineId: m.medicineId,
      })),
      adviceNotes: adviceNotes.trim(),
    });

    const authoritativeStatus =
      savedRx.prescriptionStatus === 'verified' ||
      savedRx.prescriptionStatus === 'pending_verification' ||
      savedRx.prescriptionStatus === 'rejected'
        ? savedRx.prescriptionStatus
        : 'generated';

    setSlipMetaOverride({
      rxCode: draftRxCode,
      verificationToken: savedRx.verificationToken,
      verificationStatus: authoritativeStatus,
      verifiedByDoctorId: savedRx.verifiedByDoctorId,
    });

    const slipData: PrescriptionSlipData = {
      rxCode: draftRxCode,
      clinicName: activeClinicName,
      clinicAddress:
        doctorApplication?.clinic_address || clinicSetup.address || '',
      doctorName: activeDocName,
      doctorDegrees: doctorApplication?.degrees || clinicSetup.degrees,
      doctorSpecialty: doctorApplication?.specialty || clinicSetup.specialty,
      doctorRegNo: activeRegNo,
      patientName: selectedPatient.patientName,
      patientAge: selectedPatient.age,
      patientBloodGroup: selectedPatient.bloodGroup,
      issuedDate: new Date().toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }),
      diagnosis: diagnosis.trim(),
      medicines: medsToSave.map((m) => ({
        name: m.name,
        dosage: m.dosage,
      })),
      advice: adviceNotes.trim() || undefined,
      verificationStatus: authoritativeStatus,
      verifiedByDoctorId: savedRx.verifiedByDoctorId,
      verificationToken: savedRx.verificationToken,
    };

    // Wait a frame so offscreen <PrescriptionDocumentView> flushes the DB-generated verificationToken into its ISO QR
    await new Promise((resolve) => setTimeout(resolve, 90));
    const uploaded = await generateAndUploadPrescriptionFiles({
      data: slipData,
      viewRef: rxSlipRef,
      patientId: targetPatientUid || selectedPatient.id,
    });

    let finalRxDoc = savedRx.rxDocument;
    if (uploaded.pdfUrl || uploaded.jpgUrl) {
      await attachPrescriptionFiles({
        prescriptionRowId: savedRx.prescriptionRowId,
        patientUserId: targetPatientUid ?? user?.id ?? null,
        memberId: targetMemberSlug,
        documentId: savedRx.rxDocument.id,
        pdfUrl: uploaded.pdfUrl,
        jpgUrl: uploaded.jpgUrl,
      });
      finalRxDoc = {
        ...savedRx.rxDocument,
        pdfUrl: uploaded.pdfUrl ?? savedRx.rxDocument.pdfUrl ?? null,
        jpgUrl: uploaded.jpgUrl ?? savedRx.rxDocument.jpgUrl ?? null,
        fileUrl: uploaded.pdfUrl || uploaded.jpgUrl || savedRx.rxDocument.fileUrl,
      };
    }

    await loadAllSharedData();
    setSavingRx(false);
    setSlipMetaOverride(null);
    setDraftRxCode(generatePrescriptionVerificationId());
    setDiagnosis('');
    setMedicineQuery('');
    setRxMedicines([]);
    setAdviceNotes('');
    setLastIssuedRx(finalRxDoc);
    setSavedBanner(true);
  }

  const isApprovedDoctor =
    isSuperAdmin ||
    ((profile?.role === 'doctor' || profile?.role === 'clinic') &&
      doctorApplication?.verification_status === 'verified' &&
      Boolean(doctorApplication?.medical_reg_number?.trim()));

  if (!setupLoaded) {
    return (
      <ScreenContainer>
        <View className="py-12 items-center justify-center">
          <ActivityIndicator size="large" color={THEME_COLORS.primaryDark} />
        </View>
      </ScreenContainer>
    );
  }

  if (!isApprovedDoctor) {
    return (
      <DoctorApprovalGate
        application={doctorApplication}
        onRefresh={async () => {
          await refreshAuthProfile();
          await loadAllSharedData();
        }}
      />
    );
  }

  return (
    <ScreenContainer>
      {/* Header */}
      <View className="gap-0.5 pb-1">
        <Text className="text-base font-bold text-accent tracking-wide">
          MEDCHOICE • PATIENT CARE
        </Text>
        <Text className="text-2xl font-bold text-royal tracking-tight">
          Consultation &amp; Rx
        </Text>
      </View>

      {/* 1. Patient Snapshot & Allergy Alert Banner */}
      <SurfaceCard className="gap-3">
        <View className="flex-row items-center justify-between gap-3">
          <View className="flex-row items-center gap-3 flex-1">
            <View className="w-14 h-14 rounded-2xl bg-accent-soft border border-accent-border items-center justify-center">
              <UserRound size={28} color={THEME_COLORS.royal} />
            </View>
            <View className="flex-1">
              <Text className="text-xl font-bold text-royal">
                {selectedPatient.patientName}
              </Text>
              <Text className="text-base text-slate-600">
                {selectedPatient.age} yrs • {selectedPatient.gender} • Blood{' '}
                {selectedPatient.bloodGroup}
              </Text>
            </View>
          </View>
          <StatusBadge
            label={selectedPatient.historyShared ? 'Consented' : 'PIN Locked'}
            variant={selectedPatient.historyShared ? 'benefit' : 'warning'}
          />
        </View>

        {/* High-Visibility Allergy Alert Banner (#FEF2F2) */}
        <View className="bg-allergy-bg border border-allergy-border rounded-xl p-3.5 gap-1.5">
          <View className="flex-row items-center gap-2">
            <AlertOctagon size={20} color={THEME_COLORS.warningText} />
            <Text className="text-base font-bold text-allergy-text">
              Known Medicine &amp; Food Allergies
            </Text>
          </View>
          <Text className="text-base font-semibold text-allergy-text leading-6">
            {allergies.length > 0
              ? allergies.join('  •  ')
              : 'No known allergies reported'}
          </Text>
        </View>
      </SurfaceCard>

      {/* Latest Vitals Summary (Consented) */}
      {selectedPatient.historyShared ? (
        <VitalsSummaryCard vitals={vitals} title="Patient Latest Vitals" />
      ) : null}

      {/* 2. Consented Health Locker Viewer */}
      <SurfaceCard className="gap-3">
        <Text className="text-xl font-bold text-royal">
          Patient Health Locker
        </Text>

        {!selectedPatient.historyShared ? (
          <View className="bg-amber-50 border border-amber-200 rounded-xl p-4 gap-3">
            <View className="flex-row items-center gap-2">
              <Lock size={20} color="#B45309" />
              <Text className="text-base font-bold text-amber-900">
                PIN Required to View History
              </Text>
            </View>
            <Text className="text-base text-amber-900 leading-6">
              Enter the patient&apos;s 6-digit Health Locker PIN to view past illnesses and lab reports.
            </Text>
            <View className="flex-row gap-2">
              <TextInput
                value={pinEntry}
                onChangeText={setPinEntry}
                keyboardType="number-pad"
                maxLength={6}
                placeholder="6-digit PIN"
                placeholderTextColor="#92400E"
                className="flex-1 min-h-[48px] bg-surface border border-amber-300 rounded-xl px-3.5 text-base font-bold text-royal"
              />
              <Pressable
                onPress={() => void handleUnlockPatientInline()}
                className="min-h-[48px] px-4 rounded-xl bg-accent flex-row items-center gap-1.5"
              >
                <KeyRound size={18} color="#FFFFFF" />
                <Text className="text-base font-semibold text-white">
                  Unlock
                </Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <>
            {/* Two Clean Sub-Tabs */}
            <View className="bg-canvas border border-surface-border rounded-2xl p-1 flex-row gap-1.5">
              <Pressable
                onPress={() => setLockerSubTab('history')}
                className={`flex-1 min-h-[48px] rounded-xl px-2 flex-row items-center justify-center gap-1.5 ${
                  lockerSubTab === 'history' ? 'bg-royal' : 'bg-transparent'
                }`}
              >
                <History
                  size={17}
                  color={lockerSubTab === 'history' ? '#FFFFFF' : THEME_COLORS.royal}
                />
                <Text
                  numberOfLines={2}
                  className={`text-base font-semibold text-center ${
                    lockerSubTab === 'history' ? 'text-white' : 'text-royal'
                  }`}
                >
                  Past Illnesses &amp; Medicines
                </Text>
              </Pressable>

              <Pressable
                onPress={() => setLockerSubTab('reports')}
                className={`flex-1 min-h-[48px] rounded-xl px-2 flex-row items-center justify-center gap-1.5 ${
                  lockerSubTab === 'reports' ? 'bg-royal' : 'bg-transparent'
                }`}
              >
                <FileText
                  size={17}
                  color={lockerSubTab === 'reports' ? '#FFFFFF' : THEME_COLORS.royal}
                />
                <Text
                  numberOfLines={2}
                  className={`text-base font-semibold text-center ${
                    lockerSubTab === 'reports' ? 'text-white' : 'text-royal'
                  }`}
                >
                  Diagnostic Reports
                </Text>
              </Pressable>
            </View>

            {lockerSubTab === 'history' ? (
              <View className="gap-2.5">
                {historyItems.map((entry) => (
                  <View
                    key={entry.id}
                    className="bg-canvas border border-surface-border rounded-xl p-3.5 gap-2"
                  >
                    <View className="flex-row items-start justify-between gap-2">
                      <Text className="flex-1 text-base font-bold text-royal">
                        {entry.conditionName}
                      </Text>
                      <View className="flex-row items-center gap-1">
                        <Calendar size={14} color={THEME_COLORS.textSecondary} />
                        <Text className="text-base text-slate-600">
                          {formatReadableDate(entry.diagnosedDate)}
                        </Text>
                      </View>
                    </View>

                    <View className="flex-row flex-wrap gap-1.5">
                      {entry.medicinesUsed.map((med, idx) => (
                        <View
                          key={`${entry.id}-${idx}`}
                          className="bg-primary-soft border border-primary-border px-3 py-1 rounded-full flex-row items-center gap-1"
                        >
                          <Pill size={14} color={THEME_COLORS.primary} />
                          <Text className="text-base font-medium text-primary-dark">
                            {med.name}
                          </Text>
                        </View>
                      ))}
                    </View>

                    <Text className="text-base text-slate-700 leading-6">
                      {entry.doctorNotes}
                    </Text>
                  </View>
                ))}
              </View>
            ) : (
              <View className="gap-2.5">
                {documents.map((doc) => (
                  <Pressable
                    key={doc.id}
                    onPress={() => setViewingDoc(doc)}
                    className="bg-canvas border border-surface-border rounded-xl p-3.5 flex-row items-center justify-between gap-3 active:bg-slate-100"
                  >
                    <View className="flex-1">
                      <Text className="text-base font-bold text-royal">
                        {doc.title}
                      </Text>
                      <Text className="text-base text-slate-600">
                        {doc.issuerName} • {formatReadableDate(doc.documentDate)}
                      </Text>
                    </View>
                    <Text className="text-base font-semibold text-accent">
                      View
                    </Text>
                  </Pressable>
                ))}
              </View>
            )}
          </>
        )}
      </SurfaceCard>

      {/* 3. Write Digital Prescription Card */}
      <SurfaceCard className="gap-4">
        <View className="flex-row items-center gap-2">
          <ClipboardPlus size={22} color={THEME_COLORS.primary} />
          <Text className="text-xl font-bold text-royal">
            Write Digital Prescription
          </Text>
        </View>

        <FormField
          label="Diagnosis / Condition Treated *"
          placeholder="e.g., Acute Viral Pharyngitis"
          value={diagnosis}
          onChangeText={(val) => {
            setDiagnosis(val);
            setSavedBanner(false);
          }}
        />

        {/* Medicine Search + Quick-Add Catalog Pills */}
        <View className="gap-2">
          <Text className="text-base font-semibold text-slate-800">
            Prescribed Medicines
          </Text>

          <View className="min-h-[50px] bg-canvas border border-surface-border rounded-xl px-3.5 flex-row items-center gap-2.5">
            <Search size={18} color={THEME_COLORS.textMuted} />
            <TextInput
              value={medicineQuery}
              onChangeText={setMedicineQuery}
              placeholder="Search catalog or type medicine name..."
              placeholderTextColor="#64748B"
              className="flex-1 text-base text-slate-900 py-2.5"
            />
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerClassName="flex-row gap-2 py-0.5"
          >
            {catalogMatches.map((med) => (
              <Pressable
                key={med.id}
                onPress={() =>
                  handleAddCatalogMedicine(med.brandName, med.id)
                }
                className="min-h-[44px] bg-primary-soft border border-primary-border px-3.5 rounded-full flex-row items-center gap-1.5"
              >
                <Plus size={15} color={THEME_COLORS.primary} />
                <Text className="text-base font-semibold text-primary-dark">
                  {med.brandName}
                </Text>
              </Pressable>
            ))}
          </ScrollView>

          {/* Dosage Input + Quick Chips */}
          <FormField
            label="Dosage Instructions"
            placeholder="1-0-1 After Food for 5 Days"
            value={dosageInput}
            onChangeText={setDosageInput}
          />

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerClassName="flex-row gap-2"
          >
            {DOSAGE_PRESETS.map((preset) => (
              <Pressable
                key={preset}
                onPress={() => setDosageInput(preset)}
                className={`min-h-[40px] px-3 rounded-full border items-center justify-center ${
                  dosageInput === preset
                    ? 'bg-accent border-accent'
                    : 'bg-canvas border-surface-border'
                }`}
              >
                <Text
                  className={`text-base font-medium ${
                    dosageInput === preset ? 'text-white' : 'text-slate-700'
                  }`}
                >
                  {preset}
                </Text>
              </Pressable>
            ))}
          </ScrollView>

          {medicineQuery.trim().length > 0 ? (
            <PrimaryButton
              label={`Add "${medicineQuery.trim()}" to Prescription`}
              variant="outline"
              icon={<Plus size={18} color={THEME_COLORS.primary} />}
              onPress={() => handleAddCatalogMedicine(medicineQuery)}
            />
          ) : null}
        </View>

        {/* Added Rx Medicines List */}
        {rxMedicines.length > 0 ? (
          <View className="gap-2">
            <Text className="text-base font-semibold text-royal">
              Medicines in This Prescription ({rxMedicines.length})
            </Text>
            {rxMedicines.map((item) => (
              <View
                key={item.id}
                className="bg-benefit-bg border border-benefit-border rounded-xl p-3 flex-row items-center justify-between gap-2"
              >
                <View className="flex-1">
                  <Text className="text-base font-bold text-benefit-text">
                    {item.name}
                  </Text>
                  <Text className="text-base text-benefit-text">
                    {item.dosage}
                  </Text>
                </View>
                <Pressable
                  onPress={() => handleRemoveRxMedicine(item.id)}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${item.name}`}
                  className="w-10 h-10 rounded-full bg-surface items-center justify-center"
                >
                  <Trash2 size={18} color={THEME_COLORS.warningText} />
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}

        {allergyWarningClash ? (
          <View className="bg-allergy-bg border border-allergy-border rounded-xl p-3 flex-row items-start gap-2">
            <AlertOctagon size={18} color={THEME_COLORS.warningText} />
            <Text className="flex-1 text-base font-semibold text-allergy-text">
              Safety Alert: {allergyWarningClash}
            </Text>
          </View>
        ) : null}

        <FormField
          label="Doctor Advice / Follow-up Notes"
          placeholder="e.g., Warm salt water gargles twice daily. Review after 5 days."
          multiline
          value={adviceNotes}
          onChangeText={setAdviceNotes}
        />

        {savedBanner ? (
          <View className="bg-benefit-bg border border-benefit-border rounded-xl p-3.5 flex-row items-center gap-2.5">
            <CheckCircle2 size={20} color={THEME_COLORS.benefitText} />
            <Text className="flex-1 text-base font-semibold text-benefit-text">
              {lastIssuedRx?.prescriptionStatus === 'verified' &&
              lastIssuedRx?.verifiedByDoctorId
                ? "Verified by backend and saved to Patient's Health Vault!"
                : 'Saved locally (Pending backend doctor verification).'}
            </Text>
          </View>
        ) : null}

        <PrimaryButton
          label="Save & Send to Patient Health Locker"
          variant="primary"
          loading={savingRx}
          onPress={() => void handleSaveAndSendRx()}
        />
      </SurfaceCard>

      {lastIssuedRx && lastIssuedRx.verificationId ? (
        <QrPrescriptionCard
          verificationId={lastIssuedRx.verificationId}
          verificationToken={lastIssuedRx.verificationToken}
          prescriptionStatus={lastIssuedRx.prescriptionStatus ?? 'generated'}
          verifiedByDoctorId={lastIssuedRx.verifiedByDoctorId}
          verifiedAt={lastIssuedRx.verifiedAt}
          doctorName={lastIssuedRx.doctorName || clinicSetup.doctorName}
          doctorRegNumber={
            lastIssuedRx.doctorRegNumber || clinicSetup.registrationNumber
          }
          clinicName={lastIssuedRx.issuerName}
          issuedDate={formatReadableDate(lastIssuedRx.documentDate)}
          patientName={selectedPatient.patientName}
          diagnosis={lastIssuedRx.diagnosisText || 'Consultation Prescription'}
          medicines={lastIssuedRx.prescribedItems || []}
          advice={lastIssuedRx.adviceText}
        />
      ) : null}

      <DocumentViewerModal
        document={viewingDoc}
        actorId={user?.id ?? null}
        onClose={() => setViewingDoc(null)}
      />

      <View
        style={{ position: 'absolute', left: -9999, top: 0 }}
        pointerEvents="none"
      >
        <PrescriptionDocumentView
          ref={rxSlipRef}
          data={{
            rxCode: slipMetaOverride?.rxCode || draftRxCode,
            clinicName: doctorApplication?.clinic_name || clinicSetup.clinicName,
            clinicAddress:
              doctorApplication?.clinic_address || clinicSetup.address || '',
            doctorName: doctorApplication?.full_name || clinicSetup.doctorName,
            doctorDegrees: doctorApplication?.degrees || clinicSetup.degrees,
            doctorSpecialty:
              doctorApplication?.specialty || clinicSetup.specialty,
            doctorRegNo:
              doctorApplication?.medical_reg_number ||
              clinicSetup.registrationNumber,
            patientName: selectedPatient.patientName,
            patientAge: selectedPatient.age,
            patientBloodGroup: selectedPatient.bloodGroup,
            issuedDate: new Date().toLocaleDateString('en-IN', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
            }),
            diagnosis: diagnosis.trim() || 'Clinical Consultation',
            medicines: rxMedicines.map((m) => ({
              name: m.name,
              dosage: m.dosage,
            })),
            verificationStatus:
              slipMetaOverride?.verificationStatus ||
              (doctorApplication?.verification_status === 'verified' && user?.id
                ? 'verified'
                : 'generated'),
            verifiedByDoctorId:
              slipMetaOverride?.verifiedByDoctorId !== undefined
                ? slipMetaOverride.verifiedByDoctorId
                : doctorApplication?.verification_status === 'verified' && user?.id
                  ? user.id
                  : null,
            verificationToken: slipMetaOverride?.verificationToken ?? null,
            advice: adviceNotes.trim() || undefined,
          }}
        />
      </View>
    </ScreenContainer>
  );
}
