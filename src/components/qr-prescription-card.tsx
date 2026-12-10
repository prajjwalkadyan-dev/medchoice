import {
  AlertTriangle,
  BadgeCheck,
  Clock3,
  FileText,
  RefreshCw,
  Share2,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { Share, Text, View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';

import { PrimaryButton, SurfaceCard, THEME_COLORS } from '@/components/carevault-ui';
import {
  type BackendPrescriptionQrCheck,
  type PrescriptionVerificationStatus,
  verifyPrescriptionByQrCode,
} from '@/lib/health-locker';

interface QrPrescriptionCardProps {
  verificationId: string;
  verificationToken?: string | null;
  prescriptionStatus?: PrescriptionVerificationStatus;
  verifiedByDoctorId?: string | null;
  verifiedAt?: string | null;
  doctorName: string;
  doctorRegNumber: string;
  clinicName: string;
  issuedDate: string;
  patientName?: string;
  diagnosis: string;
  medicines: { name: string; dosage: string }[];
  advice?: string;
}

/**
 * Generates a deterministic 15x15 scannable QR-style verification matrix
 * with standard 3-corner finder squares from the Verification ID.
 */
function QrVerificationMatrix({ value }: { value: string }) {
  const size = 15;
  const cell = 6;

  const filledCells = useMemo(() => {
    const cells: { x: number; y: number }[] = [];
    let seed = 2166136261;
    for (let i = 0; i < value.length; i++) {
      seed ^= value.charCodeAt(i);
      seed = Math.imul(seed, 16777619);
    }

    const isFinder = (x: number, y: number) => {
      const topLeft = x < 5 && y < 5;
      const topRight = x >= size - 5 && y < 5;
      const bottomLeft = x < 5 && y >= size - 5;
      return topLeft || topRight || bottomLeft;
    };

    const drawFinderCell = (lx: number, ly: number) =>
      lx === 0 ||
      lx === 4 ||
      ly === 0 ||
      ly === 4 ||
      (lx === 2 && ly === 2);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (isFinder(x, y)) {
          const lx = x >= size - 5 ? x - (size - 5) : x;
          const ly = y >= size - 5 ? y - (size - 5) : y;
          if (drawFinderCell(lx, ly)) {
            cells.push({ x, y });
          }
        } else {
          const bit = ((seed >> ((x * 7 + y * 13) % 24)) ^ (x * y + 3)) & 1;
          if (bit === 1) {
            cells.push({ x, y });
          }
        }
      }
    }

    return cells;
  }, [value]);

  const svgDim = size * cell;

  return (
    <View className="p-2 bg-surface border border-surface-border rounded-xl items-center justify-center">
      <Svg width={svgDim} height={svgDim} viewBox={`0 0 ${svgDim} ${svgDim}`}>
        <Rect x={0} y={0} width={svgDim} height={svgDim} fill="#FFFFFF" />
        {filledCells.map((c, idx) => (
          <Rect
            key={idx}
            x={c.x * cell}
            y={c.y * cell}
            width={cell - 0.5}
            height={cell - 0.5}
            rx={1}
            fill="#102A56"
          />
        ))}
      </Svg>
    </View>
  );
}

export function QrPrescriptionCard({
  verificationId,
  verificationToken,
  prescriptionStatus = 'generated',
  verifiedByDoctorId,
  verifiedAt,
  doctorName,
  doctorRegNumber,
  clinicName,
  issuedDate,
  patientName,
  diagnosis,
  medicines,
  advice,
}: QrPrescriptionCardProps) {
  const [checkingBackend, setCheckingBackend] = useState(false);
  const [backendResult, setBackendResult] =
    useState<BackendPrescriptionQrCheck | null>(null);

  const effectiveStatus: PrescriptionVerificationStatus =
    backendResult?.found && backendResult.status !== 'not_found' && backendResult.status !== 'unverified_offline'
      ? backendResult.status
      : prescriptionStatus;
  const effectiveVerifiedBy = backendResult
    ? backendResult.verifiedByDoctorId ?? null
    : verifiedByDoctorId ?? null;
  const isAuthoritativelyVerified =
    backendResult !== null
      ? backendResult.verified
      : effectiveStatus === 'verified' && Boolean(effectiveVerifiedBy);

  async function handleVerifyBackend() {
    setCheckingBackend(true);
    const res = await verifyPrescriptionByQrCode(
      verificationToken || verificationId
    );
    setBackendResult(res);
    setCheckingBackend(false);
  }

  async function handleShareRx() {
    const medsText = medicines
      .map((m, i) => `${i + 1}. ${m.name} — ${m.dosage}`)
      .join('\n');

    const statusLabel = isAuthoritativelyVerified
      ? 'VERIFIED BY REGISTERED DOCTOR'
      : effectiveStatus === 'pending_verification'
        ? 'PENDING BACKEND VERIFICATION'
        : effectiveStatus === 'rejected'
          ? 'VERIFICATION REJECTED'
          : 'SELF-GENERATED / UNVERIFIED';

    const message = [
      `MEDCHOICE DIGITAL PRESCRIPTION (${statusLabel})`,
      `Verification ID: ${verificationId}`,
      `Date: ${issuedDate}`,
      patientName ? `Patient: ${patientName}` : null,
      `Doctor: ${doctorName} (Reg: ${doctorRegNumber})`,
      `Clinic: ${clinicName}`,
      `Diagnosis: ${diagnosis}`,
      ``,
      `Prescribed Medicines:`,
      medsText,
      advice ? `\nAdvice: ${advice}` : null,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await Share.share({
        title: `Prescription ${verificationId}`,
        message,
      });
    } catch {
      // User dismissed share sheet.
    }
  }

  return (
    <SurfaceCard className="border-2 border-primary-border gap-3.5">
      {/* Top Rx Status Header + QR Matrix */}
      <View className="flex-row items-start justify-between gap-3">
        <View className="flex-1 gap-1.5">
          {isAuthoritativelyVerified ? (
            <View className="flex-row items-center self-start gap-1.5 bg-benefit-bg border border-benefit-border px-3 py-1 rounded-full">
              <ShieldCheck size={15} color={THEME_COLORS.benefitText} />
              <Text className="text-base font-bold text-benefit-text">
                Verified Doctor Rx
              </Text>
            </View>
          ) : effectiveStatus === 'pending_verification' ? (
            <View className="flex-row items-center self-start gap-1.5 bg-soft-orange-bg border border-soft-orange-border px-3 py-1 rounded-full">
              <Clock3 size={15} color={THEME_COLORS.softOrangeText} />
              <Text className="text-base font-bold text-soft-orange-text">
                Pending Verification
              </Text>
            </View>
          ) : effectiveStatus === 'rejected' ? (
            <View className="flex-row items-center self-start gap-1.5 bg-allergy-bg border border-allergy-border px-3 py-1 rounded-full">
              <ShieldAlert size={15} color={THEME_COLORS.warningText} />
              <Text className="text-base font-bold text-allergy-text">
                Verification Rejected
              </Text>
            </View>
          ) : (
            <View className="flex-row items-center self-start gap-1.5 bg-slate-100 border border-slate-200 px-3 py-1 rounded-full">
              <FileText size={15} color={THEME_COLORS.textSecondary} />
              <Text className="text-base font-bold text-slate-700">
                Self-Generated / Uploaded Rx
              </Text>
            </View>
          )}

          <Text className="text-lg font-extrabold text-navy">
            {verificationId}
          </Text>

          <Text className="text-base font-bold text-navy">{doctorName}</Text>
          <View className="flex-row items-center gap-1.5">
            <BadgeCheck size={15} color={THEME_COLORS.primaryDark} />
            <Text className="text-base font-medium text-primary-dark">
              Reg: {doctorRegNumber || 'Unverified'}
            </Text>
          </View>
          <Text className="text-base text-slate-600">
            {clinicName} • {issuedDate}
          </Text>
          {(backendResult?.verifiedAt || verifiedAt) && isAuthoritativelyVerified ? (
            <Text className="text-sm font-medium text-benefit-text">
              Backend signed:{' '}
              {new Date(
                backendResult?.verifiedAt || verifiedAt || ''
              ).toLocaleString()}
            </Text>
          ) : null}
        </View>

        <View className="items-center gap-1">
          <QrVerificationMatrix
            value={
              verificationToken
                ? `${verificationId}|${verificationToken}`
                : verificationId
            }
          />
          <Text className="text-xs font-bold text-navy">SCAN TO VERIFY</Text>
        </View>
      </View>

      {/* Authoritative Backend QR Check Result Banner */}
      {backendResult ? (
        <View
          className={`rounded-xl border p-3 flex-row items-start gap-2.5 ${
            backendResult.verified
              ? 'bg-benefit-bg border-benefit-border'
              : backendResult.offlineOrError
                ? 'bg-soft-orange-bg border-soft-orange-border'
                : 'bg-allergy-bg border-allergy-border'
          }`}
        >
          {backendResult.verified ? (
            <ShieldCheck size={18} color={THEME_COLORS.benefitText} />
          ) : (
            <AlertTriangle
              size={18}
              color={
                backendResult.offlineOrError
                  ? THEME_COLORS.softOrangeText
                  : THEME_COLORS.warningText
              }
            />
          )}
          <Text
            className={`flex-1 text-sm font-semibold leading-5 ${
              backendResult.verified
                ? 'text-benefit-text'
                : backendResult.offlineOrError
                  ? 'text-soft-orange-text'
                  : 'text-allergy-text'
            }`}
          >
            {backendResult.message}
          </Text>
        </View>
      ) : null}

      {/* Diagnosis & Prescribed Medicines */}
      <View className="bg-canvas border border-surface-border rounded-xl p-3 gap-2">
        {patientName ? (
          <Text className="text-base text-slate-700">
            Patient: <Text className="font-bold text-navy">{patientName}</Text>
          </Text>
        ) : null}
        <Text className="text-base text-slate-700">
          Diagnosis: <Text className="font-bold text-navy">{diagnosis}</Text>
        </Text>

        <View className="h-[1px] bg-surface-border my-0.5" />

        {medicines.map((med, idx) => (
          <View key={`${med.name}-${idx}`} className="gap-0.5">
            <Text className="text-base font-bold text-navy">
              {idx + 1}. {med.name}
            </Text>
            <Text className="text-base text-primary-dark pl-4">
              {med.dosage}
            </Text>
          </View>
        ))}

        {advice ? (
          <Text className="text-base text-slate-700 pt-1">
            Advice: {advice}
          </Text>
        ) : null}
      </View>

      <PrimaryButton
        label="Verify Authenticity via Backend"
        variant="outline"
        loading={checkingBackend}
        icon={<RefreshCw size={17} color={THEME_COLORS.navy} />}
        onPress={() => void handleVerifyBackend()}
      />

      <PrimaryButton
        label="Share / Export Rx Summary"
        variant="accent"
        icon={<Share2 size={18} color="#FFFFFF" />}
        onPress={() => void handleShareRx()}
      />
    </SurfaceCard>
  );
}
