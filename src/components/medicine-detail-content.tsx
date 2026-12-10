import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  FlaskConical,
  Info,
  Pill,
  ShieldAlert,
} from 'lucide-react-native';
import React from 'react';
import { Text, View } from 'react-native';

import { SurfaceCard, THEME_COLORS } from '@/components/carevault-ui';
import { useOptionalFamily } from '@/context/family-context';
import {
  findAllergyConflictsForMedicine,
  type Medicine,
} from '@/lib/medicines';
import { getSameSaltAlternatives } from '../../services/medicine-search-engine';

interface MedicineDetailContentProps {
  medicine: Medicine;
  patientAllergies?: string[];
  showAlternatives?: boolean;
}

function extractStrengthFromSalt(saltText: string): string {
  const match = saltText.match(
    /\b\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|%)(?:\s*(?:\+|\/)\s*\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|%))?/i
  );
  return match ? match[0].trim() : 'See pack label';
}

function stripStrengthFromText(text: string): string {
  const cleaned = text
    .replace(
      /\b\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|%)(?:\s*(?:\+|\/)\s*\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|%))?/gi,
      ''
    )
    .replace(/\s{2,}/g, ' ')
    .replace(/\(\s*\)/g, '')
    .trim();
  return cleaned || text;
}

export function MedicineDetailContent({
  medicine,
  patientAllergies = [],
  showAlternatives = true,
}: MedicineDetailContentProps) {
  const family = useOptionalFamily();
  const seniorMode = Boolean(family?.seniorMode);
  const pointerTextClass = seniorMode
    ? 'text-[20px] leading-7'
    : 'text-base leading-6';

  const isOtc = medicine.prescriptionType === 'OTC';
  const allergyHits = findAllergyConflictsForMedicine(
    medicine,
    patientAllergies
  );
  const displayBrand = stripStrengthFromText(medicine.brandName);
  const displaySalt = stripStrengthFromText(medicine.genericSalt);
  const displayStrength = extractStrengthFromSalt(
    `${medicine.genericSalt} ${medicine.brandName}`
  );
  const alternatives = showAlternatives ? getSameSaltAlternatives(medicine) : [];

  return (
    <View className="gap-3">
      {/* Known Allergy Conflict Highlight */}
      {allergyHits.length > 0 ? (
        <View className="bg-allergy-bg border-2 border-allergy-border rounded-2xl p-4 gap-2">
          <View className="flex-row items-center gap-2">
            <AlertOctagon size={21} color={THEME_COLORS.warningText} />
            <Text className="text-lg font-bold text-allergy-text">
              Known Allergy Conflict Detected
            </Text>
          </View>
          <Text className={`font-semibold text-allergy-text ${pointerTextClass}`}>
            {allergyHits.join('. ')}. Do not take without your doctor&apos;s approval.
          </Text>
        </View>
      ) : null}

      {/* Header + Separated Identity Fields + Disclaimer */}
      <SurfaceCard className="gap-3">
        <View className="flex-row items-start justify-between gap-3">
          <View className="flex-1">
            <Text className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Brand Name
            </Text>
            <Text className="text-2xl font-bold text-navy tracking-tight mt-0.5">
              {displayBrand}
            </Text>
            <Text className="text-sm text-slate-600 mt-0.5">
              Manufacturer: {medicine.manufacturer}
            </Text>
          </View>

          <View
            className={`px-3 py-1 rounded-full border ${
              isOtc
                ? 'bg-mint border-primary-border'
                : 'bg-soft-orange-bg border-soft-orange-border'
            }`}
          >
            <Text
              className={`text-sm font-bold ${
                isOtc ? 'text-primary-dark' : 'text-soft-orange-text'
              }`}
            >
              {isOtc ? 'OTC' : 'Rx Required'}
            </Text>
          </View>
        </View>

        <View className="flex-row flex-wrap gap-2">
          <View className="flex-1 min-w-[46%] bg-canvas border border-surface-border rounded-xl p-2.5 gap-0.5">
            <Text className="text-xs font-bold text-slate-500">Generic Salt</Text>
            <Text className="text-sm font-bold text-navy mt-0.5">
              {displaySalt}
            </Text>
          </View>
          <View className="flex-1 min-w-[46%] bg-canvas border border-surface-border rounded-xl p-2.5 gap-0.5">
            <Text className="text-xs font-bold text-slate-500">Strength</Text>
            <Text className="text-sm font-bold text-navy mt-0.5">
              {displayStrength}
            </Text>
          </View>
          <View className="flex-1 min-w-[46%] bg-canvas border border-surface-border rounded-xl p-2.5 gap-0.5">
            <Text className="text-xs font-bold text-slate-500">Formulation</Text>
            <Text className="text-sm font-bold text-navy mt-0.5">
              {medicine.dosageForm}
            </Text>
          </View>
          <View className="flex-1 min-w-[46%] bg-canvas border border-surface-border rounded-xl p-2.5 gap-0.5">
            <Text className="text-xs font-bold text-slate-500">
              Rx / OTC Status
            </Text>
            <Text className="text-sm font-bold text-navy mt-0.5">
              {isOtc ? 'OTC — Over-the-Counter' : 'Rx — Prescription Required'}
            </Text>
          </View>
        </View>

        <View className="bg-soft-orange-bg border border-soft-orange-border rounded-xl p-3 flex-row items-start gap-2.5">
          <ShieldAlert size={18} color={THEME_COLORS.softOrangeText} />
          <Text className={`flex-1 text-soft-orange-text ${pointerTextClass}`}>
            Clinical Guidance: Educational medicine information only — does not replace a doctor&apos;s or pharmacist&apos;s advice.
          </Text>
        </View>
      </SurfaceCard>

      {/* 1. What Is This Medicine? */}
      <SurfaceCard className="gap-2">
        <Text className="text-lg font-bold text-navy">
          1. What Is This Medicine?
        </Text>
        <Text className={`text-ink ${pointerTextClass}`}>
          {medicine.purposeExplanation}
        </Text>
      </SurfaceCard>

      {/* 2. What Does It Treat? */}
      <View className="bg-mint border border-primary-border rounded-2xl p-4 gap-2.5">
        <Text className="text-lg font-bold text-primary-dark">
          2. What Does It Treat?
        </Text>
        {medicine.whatItCures.map((bullet, idx) => (
          <View key={idx} className="flex-row items-start gap-2.5">
            <View className="pt-1">
              <CheckCircle2 size={18} color={THEME_COLORS.primaryDark} />
            </View>
            <Text className={`flex-1 text-ink ${pointerTextClass}`}>
              {bullet}
            </Text>
          </View>
        ))}
      </View>

      {/* 3. How Does It Work? */}
      <SurfaceCard className="gap-2.5">
        <View className="flex-row items-center gap-2">
          <Clock size={19} color={THEME_COLORS.navy} />
          <Text className="text-lg font-bold text-navy">
            3. How Does It Work?
          </Text>
        </View>
        {medicine.howItWorks.map((point, idx) => (
          <Text key={idx} className={`text-ink ${pointerTextClass}`}>
            • {point}
          </Text>
        ))}
      </SurfaceCard>

      {/* 4. Active Ingredients */}
      <SurfaceCard className="gap-2.5">
        <View className="flex-row items-center gap-2">
          <FlaskConical size={19} color={THEME_COLORS.primaryDark} />
          <Text className="text-lg font-bold text-navy">
            4. Active Ingredients &amp; Roles
          </Text>
        </View>
        {medicine.activeIngredients.map((ing) => (
          <View
            key={ing.name}
            className="bg-canvas border border-surface-border rounded-xl p-3 gap-1"
          >
            <View className="flex-row items-center gap-1.5">
              <Pill size={15} color={THEME_COLORS.primaryDark} />
              <Text className="text-base font-bold text-navy">{ing.name}</Text>
            </View>
            <Text className={`text-slate-700 ${pointerTextClass}`}>
              {ing.role}
            </Text>
          </View>
        ))}
      </SurfaceCard>

      {/* 5. Who Should Avoid It or Seek Medical Advice? */}
      <View className="bg-allergy-bg border border-allergy-border rounded-2xl p-4 gap-2.5">
        <Text className="text-lg font-bold text-allergy-text">
          5. Who Should Avoid It &amp; Allergy Contraindications
        </Text>
        {medicine.whoCannotConsume.map((bullet, idx) => (
          <View key={idx} className="flex-row items-start gap-2.5">
            <View className="pt-1">
              <AlertTriangle size={18} color={THEME_COLORS.warningText} />
            </View>
            <Text className={`flex-1 text-allergy-text ${pointerTextClass}`}>
              {bullet}
            </Text>
          </View>
        ))}
      </View>

      {/* 6. Possible Side Effects (Common vs Serious) */}
      <SurfaceCard className="gap-3">
        <Text className="text-lg font-bold text-navy">
          6. Possible Side Effects
        </Text>
        <View className="bg-canvas border border-surface-border rounded-xl p-3 gap-1.5">
          <Text className="text-base font-bold text-navy">
            Common Side Effects
          </Text>
          {medicine.commonSideEffects.map((item, idx) => (
            <Text key={idx} className={`text-ink ${pointerTextClass}`}>
              • {item}
            </Text>
          ))}
        </View>

        <View className="bg-allergy-bg border border-allergy-border rounded-xl p-3 gap-1.5">
          <Text className="text-base font-bold text-allergy-text">
            Serious Side Effects (Seek Urgent Care)
          </Text>
          {medicine.seriousSideEffects.map((item, idx) => (
            <Text key={idx} className={`text-allergy-text ${pointerTextClass}`}>
              • {item}
            </Text>
          ))}
        </View>
      </SurfaceCard>

      {/* 7. Drug Interactions */}
      <View className="bg-soft-orange-bg border border-soft-orange-border rounded-2xl p-4 gap-2.5">
        <Text className="text-lg font-bold text-soft-orange-text">
          7. Possible Drug Interactions
        </Text>
        {medicine.drugInteractions.map((item, idx) => (
          <Text key={idx} className={`text-soft-orange-text ${pointerTextClass}`}>
            • {item}
          </Text>
        ))}
      </View>

      {/* 8. Important Precautions */}
      <SurfaceCard className="gap-2.5">
        <View className="flex-row items-center gap-2">
          <Info size={19} color={THEME_COLORS.primaryDark} />
          <Text className="text-lg font-bold text-navy">
            8. Important Precautions (Requires Verification)
          </Text>
        </View>
        {medicine.precautions.map((item, idx) => (
          <Text key={idx} className={`text-ink ${pointerTextClass}`}>
            • {item}
          </Text>
        ))}
      </SurfaceCard>

      {/* 9. Generic & Branded Alternatives Comparison */}
      {alternatives.length > 0 ? (
        <SurfaceCard className="gap-2.5">
          <Text className="text-lg font-bold text-navy">
            9. Generic & Branded Alternatives
          </Text>
          <View className="gap-2">
            {alternatives.map((alt) => (
              <View
                key={alt.id}
                className="bg-canvas border border-surface-border rounded-xl p-3 flex-row items-center justify-between gap-2"
              >
                <View className="flex-1">
                  <Text className="text-base font-bold text-navy">
                    {alt.brandName}
                  </Text>
                  <Text className="text-sm text-slate-600 mt-0.5">
                    {alt.saltAndStrength} • {alt.manufacturer}
                  </Text>
                </View>
                <View className="bg-mint border border-primary-border px-2.5 py-1 rounded-full">
                  <Text className="text-xs font-extrabold text-primary-dark">
                    {alt.approxMrp !== null
                      ? `~₹${alt.approxMrp}${alt.isEstimatedReference ? ' est.' : ''}`
                      : 'Check strip MRP'}
                  </Text>
                </View>
              </View>
            ))}
          </View>
          <Text className="text-xs font-semibold text-soft-orange-text leading-5">
            Confirm any generic or brand substitution with your prescribing doctor or licensed pharmacist.
          </Text>
        </SurfaceCard>
      ) : null}

      {/* 10. Data Source & Last Updated Metadata Footer */}
      <SurfaceCard className="bg-canvas border-surface-border gap-1.5">
        <Text className="text-xs font-bold text-navy">
          Data Source & Clinical Governance
        </Text>
        <Text className="text-xs text-slate-600 leading-5">
          Source: {medicine.verifiedLabel || 'MEDCHOICE Verified Medicine Catalog'} • Last Updated: 2026-12-10
        </Text>
        <Text className="text-xs text-slate-500 leading-5">
          Medicine information does not replace a doctor&apos;s or pharmacist&apos;s advice.
        </Text>
      </SurfaceCard>
    </View>
  );
}
