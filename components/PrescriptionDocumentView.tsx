import React, { forwardRef, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

export interface PrescriptionSlipMedicine {
  name: string;
  genericSalt?: string;
  dosage: string;
  timing?: string;
  duration?: string;
}

export type PrescriptionSlipVerificationStatus =
  | 'generated'
  | 'pending_verification'
  | 'verified'
  | 'rejected';

export interface PrescriptionSlipData {
  rxCode: string;
  clinicName: string;
  clinicAddress?: string;
  doctorName: string;
  doctorDegrees?: string;
  doctorSpecialty?: string;
  doctorRegNo: string;
  patientName: string;
  patientAge?: number | null;
  patientBloodGroup?: string;
  issuedDate: string;
  diagnosis: string;
  medicines: PrescriptionSlipMedicine[];
  followUpDays?: number | null;
  advice?: string;
  verificationStatus?: PrescriptionSlipVerificationStatus;
  verifiedByDoctorId?: string | null;
  verificationToken?: string | null;
}

function SlipQrMatrix({ value }: { value: string }) {
  const size = 13;
  const cell = 4.5;

  const filledCells = useMemo(() => {
    const cells: { x: number; y: number }[] = [];
    let seed = 2166136261;
    for (let i = 0; i < value.length; i++) {
      seed ^= value.charCodeAt(i);
      seed = Math.imul(seed, 16777619);
    }

    const isFinder = (x: number, y: number) =>
      (x < 4 && y < 4) ||
      (x >= size - 4 && y < 4) ||
      (x < 4 && y >= size - 4);

    const drawFinder = (lx: number, ly: number) =>
      lx === 0 || lx === 3 || ly === 0 || ly === 3 || (lx === 1 && ly === 1);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (isFinder(x, y)) {
          const lx = x >= size - 4 ? x - (size - 4) : x;
          const ly = y >= size - 4 ? y - (size - 4) : y;
          if (drawFinder(lx, ly)) cells.push({ x, y });
        } else {
          const bit = ((seed >> ((x * 7 + y * 11) % 24)) ^ (x * y + 5)) & 1;
          if (bit === 1) cells.push({ x, y });
        }
      }
    }
    return cells;
  }, [value]);

  const dim = size * cell;
  return (
    <Svg width={dim} height={dim} viewBox={`0 0 ${dim} ${dim}`}>
      <Rect x={0} y={0} width={dim} height={dim} fill="#FFFFFF" />
      {filledCells.map((c, i) => (
        <Rect
          key={i}
          x={c.x * cell}
          y={c.y * cell}
          width={cell - 0.5}
          height={cell - 0.5}
          fill="#102A56"
        />
      ))}
    </Svg>
  );
}

export const PrescriptionDocumentView = forwardRef<
  React.ComponentRef<typeof View>,
  { data: PrescriptionSlipData }
>(function PrescriptionDocumentView({ data }, ref) {
  return (
    <View ref={ref} collapsable={false} style={styles.sheet}>
      {/* Official Deep Navy Header */}
      <View style={styles.headerBanner}>
        <View style={styles.headerTop}>
          <View style={styles.logoBadge}>
            <Svg width={26} height={26} viewBox="0 0 24 24" fill="none">
              <Path
                d="M12 2.2L4.2 5.4V11.3C4.2 16.4 7.5 20.9 12 22.3C16.5 20.9 19.8 16.4 19.8 11.3V5.4L12 2.2Z"
                fill="#16C6B1"
                fillOpacity={0.2}
                stroke="#16C6B1"
                strokeWidth="1.5"
              />
              <Rect x="10.4" y="6.8" width="3.2" height="10.4" rx="1" fill="#16C6B1" />
              <Rect x="6.8" y="10.4" width="10.4" height="3.2" rx="1" fill="#16C6B1" />
            </Svg>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.brandTitle}>MEDCHOICE DIGITAL RX</Text>
            <Text style={styles.clinicTitle}>{data.clinicName}</Text>
            {data.clinicAddress ? (
              <Text style={styles.clinicAddress}>{data.clinicAddress}</Text>
            ) : null}
          </View>
        </View>

        <View style={styles.doctorRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.doctorName}>{data.doctorName}</Text>
            <Text style={styles.doctorMeta}>
              {[data.doctorDegrees, data.doctorSpecialty]
                .filter(Boolean)
                .join(' • ') || 'Registered Medical Practitioner'}
            </Text>
          </View>
          <View style={styles.regPill}>
            <Text style={styles.regText}>Reg: {data.doctorRegNo}</Text>
          </View>
        </View>
      </View>

      {/* Patient Strip */}
      <View style={styles.patientStrip}>
        <View style={{ flex: 1 }}>
          <Text style={styles.stripLabel}>PATIENT</Text>
          <Text style={styles.stripValue}>
            {data.patientName}
            {data.patientAge ? ` (${data.patientAge} yrs)` : ''}
            {data.patientBloodGroup ? ` • Blood ${data.patientBloodGroup}` : ''}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={styles.stripLabel}>RX CODE • DATE</Text>
          <Text style={styles.rxCodeValue}>
            {data.rxCode} • {data.issuedDate}
          </Text>
        </View>
      </View>

      {/* Clinical Diagnosis */}
      <View style={styles.diagnosisBox}>
        <Text style={styles.sectionLabel}>DIAGNOSIS / CLINICAL IMPRESSION</Text>
        <Text style={styles.diagnosisText}>{data.diagnosis}</Text>
      </View>

      {/* Rx Medicines Table */}
      <View style={styles.medSection}>
        <Text style={styles.rxSymbol}>℞ Prescribed Medicines</Text>
        {data.medicines.map((med, idx) => (
          <View key={`${med.name}-${idx}`} style={styles.medRow}>
            <Text style={styles.medNumber}>{idx + 1}.</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.medName}>
                {med.name}{' '}
                {med.genericSalt ? (
                  <Text style={styles.medSalt}>({med.genericSalt})</Text>
                ) : null}
              </Text>
              <Text style={styles.medDetails}>
                Dosage: {med.dosage}
                {med.timing ? ` • ${med.timing}` : ''}
                {med.duration ? ` • ${med.duration}` : ''}
              </Text>
            </View>
          </View>
        ))}
      </View>

      {/* Advice & Follow-up */}
      <View style={styles.adviceBox}>
        <Text style={styles.sectionLabel}>ADVICE &amp; FOLLOW-UP</Text>
        <Text style={styles.adviceText}>
          {data.advice ||
            `Follow up after ${data.followUpDays ?? 5} days or earlier if symptoms worsen.`}
        </Text>
      </View>

      {/* Footer & QR Verification */}
      <View style={styles.footer}>
        <View style={{ flex: 1 }}>
          <Text style={styles.stampTitle}>
            {data.verificationStatus === 'verified' && data.verifiedByDoctorId
              ? 'Digitally Signed via MEDCHOICE Verified Partner Portal'
              : data.verificationStatus === 'pending_verification'
                ? 'Pending Verification — Awaiting Backend Doctor Sign-off'
                : 'Self-Generated Digital Slip (Not Backend Verified)'}
          </Text>
          <Text style={styles.stampSub}>
            Verify Rx ID: {data.rxCode} • Reg: {data.doctorRegNo}
          </Text>
        </View>
        <SlipQrMatrix
          value={
            data.verificationToken
              ? `${data.rxCode}|${data.verificationToken}`
              : `${data.rxCode}|${data.doctorRegNo}`
          }
        />
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  sheet: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DCE4EE',
    borderRadius: 12,
    overflow: 'hidden',
    width: 360,
  },
  headerBanner: {
    backgroundColor: '#102A56',
    padding: 14,
    gap: 10,
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  logoBadge: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#173A73',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitle: {
    color: '#16C6B1',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  clinicTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  clinicAddress: {
    color: '#CBD5E1',
    fontSize: 11,
  },
  doctorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.16)',
    paddingTop: 8,
  },
  doctorName: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  doctorMeta: {
    color: '#E9F8F6',
    fontSize: 11,
  },
  regPill: {
    backgroundColor: 'rgba(22, 198, 177, 0.2)',
    borderWidth: 1,
    borderColor: '#16C6B1',
    borderRadius: 99,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  regText: {
    color: '#E9F8F6',
    fontSize: 11,
    fontWeight: '700',
  },
  patientStrip: {
    backgroundColor: '#E9F8F6',
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#BCEEE7',
  },
  stripLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#0B7E71',
  },
  stripValue: {
    fontSize: 12,
    fontWeight: '700',
    color: '#102A56',
    marginTop: 2,
  },
  rxCodeValue: {
    fontSize: 12,
    fontWeight: '800',
    color: '#102A56',
    marginTop: 2,
  },
  diagnosisBox: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 6,
  },
  sectionLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 0.5,
  },
  diagnosisText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#172B4D',
    marginTop: 2,
  },
  medSection: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    gap: 6,
  },
  rxSymbol: {
    fontSize: 14,
    fontWeight: '800',
    color: '#102A56',
    marginBottom: 2,
  },
  medRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    backgroundColor: '#F4F7FA',
    borderRadius: 8,
    padding: 8,
  },
  medNumber: {
    fontSize: 12,
    fontWeight: '800',
    color: '#102A56',
  },
  medName: {
    fontSize: 12,
    fontWeight: '700',
    color: '#102A56',
  },
  medSalt: {
    fontSize: 11,
    fontWeight: '500',
    color: '#475569',
  },
  medDetails: {
    fontSize: 11,
    color: '#0B7E71',
    fontWeight: '600',
    marginTop: 2,
  },
  adviceBox: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  adviceText: {
    fontSize: 12,
    color: '#172B4D',
    marginTop: 2,
  },
  footer: {
    backgroundColor: '#F4F7FA',
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: '#DCE4EE',
  },
  stampTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: '#102A56',
  },
  stampSub: {
    fontSize: 10,
    color: '#475569',
    marginTop: 2,
  },
});
