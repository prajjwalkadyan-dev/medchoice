import {
  AlertOctagon,
  AlertTriangle,
  Building2,
  Calendar,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Info,
  Pill,
  ShieldAlert,
  Stethoscope,
} from 'lucide-react-native';
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import {
  PrimaryButton,
  SurfaceCard,
  THEME_COLORS,
} from '@/components/carevault-ui';
import {
  AppCard,
  SectionHeader,
  StatusBadge,
  WarningBanner,
} from '@/components/ui';
import type { MedicineVerdict } from '../../services/medicineEngine';

interface MedicineVerdictCardProps {
  verdict: MedicineVerdict;
  sourceLabel?: string;
  language?: 'en' | 'hi';
  onFindDoctors?: (condition: string) => void;
  onRetryScan?: () => void;
  hideAlternatives?: boolean;
}

export function MedicineVerdictCard({
  verdict,
  sourceLabel,
  language = 'en',
  onFindDoctors,
  onRetryScan,
  hideAlternatives = false,
}: MedicineVerdictCardProps) {
  const [showAdditional, setShowAdditional] = useState(true);

  if (verdict.unreadable) {
    return (
      <View className="gap-3">
        <WarningBanner
          tone="interaction"
          title={
            language === 'hi'
              ? 'दवा का लेबल साफ़ पढ़ा नहीं जा सका'
              : 'Label Could Not Be Read Safely'
          }
          message={
            verdict.unreadableReason ||
            'Blurry text, glare, or missing active salt composition detected. Hold the strip flat in bright light and retake the photo clearly.'
          }
          actionLabel={
            onRetryScan
              ? language === 'hi'
                ? 'दोबारा साफ़ फोटो लें'
                : 'Retake Clear Photo'
              : undefined
          }
          onActionPress={onRetryScan}
        />
      </View>
    );
  }

  if (!verdict.found) {
    return (
      <WarningBanner
        tone="interaction"
        title="Medicine Not Recognized"
        message="Could not identify a verified medicine from that query or image. Check the spelling on the strip or take a clearer close-up photo."
      />
    );
  }

  const rxText = verdict.rxOrOtc || verdict.additionalInfo.prescriptionRequired;
  const isOtc = /\botc\b|over-the-counter/i.test(rxText);
  const displayBrand = verdict.brandName || verdict.medicineName;
  const displaySalt = verdict.genericSalt || verdict.activeSalt;
  const displayStrength = verdict.strength || 'See pack label';
  const displayForm = verdict.dosageForm || verdict.additionalInfo.dosageForm;

  return (
    <View className="gap-3">
      {/* 1. Identity & Allergy Alert Header Card */}
      <AppCard level="primary" className="border-primary-border">
        <View className="flex-row items-start justify-between gap-2">
          <View className="flex-1">
            <Text className="text-xs font-bold uppercase tracking-wider text-slate-500">
              {language === 'hi' ? 'ब्रांड नाम (Brand Name)' : 'Brand Name'}
            </Text>
            <Text className="text-xl font-extrabold text-[#0F294A] mt-0.5">
              {displayBrand}
            </Text>
          </View>
          <View className="items-end gap-1.5">
            <StatusBadge
              label={isOtc ? 'OTC' : 'Rx Required'}
              variant={isOtc ? 'otc' : 'rx'}
            />
            {sourceLabel ? (
              <StatusBadge label={sourceLabel} variant="neutral" />
            ) : null}
          </View>
        </View>

        <View className="flex-row flex-wrap gap-2">
          <View className="flex-1 min-w-[46%] bg-canvas border border-surface-border rounded-xl p-2.5 gap-0.5">
            <Text className="text-xs font-bold text-slate-500">
              {language === 'hi' ? 'सक्रिय सॉल्ट (Generic Salt)' : 'Generic Salt'}
            </Text>
            <View className="flex-row items-center gap-1.5 mt-0.5">
              <Pill size={14} color="#0D9488" />
              <Text
                numberOfLines={2}
                ellipsizeMode="tail"
                style={{ flexShrink: 1 }}
                className="text-sm font-bold text-[#0F294A]"
              >
                {displaySalt}
              </Text>
            </View>
          </View>

          <View className="flex-1 min-w-[46%] bg-canvas border border-surface-border rounded-xl p-2.5 gap-0.5">
            <Text className="text-xs font-bold text-slate-500">
              {language === 'hi' ? 'क्षमता (Strength)' : 'Strength'}
            </Text>
            <Text className="text-sm font-bold text-[#0F294A] mt-0.5">
              {displayStrength}
            </Text>
          </View>

          <View className="flex-1 min-w-[46%] bg-canvas border border-surface-border rounded-xl p-2.5 gap-0.5">
            <Text className="text-xs font-bold text-slate-500">
              {language === 'hi' ? 'प्रकार (Formulation)' : 'Formulation'}
            </Text>
            <Text className="text-sm font-bold text-[#0F294A] mt-0.5">
              {displayForm}
            </Text>
          </View>

          <View className="flex-1 min-w-[46%] bg-canvas border border-surface-border rounded-xl p-2.5 gap-0.5">
            <Text className="text-xs font-bold text-slate-500">
              {language === 'hi' ? 'प्रिस्क्रिप्शन स्थिति' : 'Rx / OTC Status'}
            </Text>
            <Text className="text-sm font-bold text-[#0F294A] mt-0.5">
              {isOtc ? 'OTC — Over-the-Counter' : 'Rx — Prescription Required'}
            </Text>
          </View>
        </View>

        {verdict.allergyWarning ? (
          <WarningBanner
            tone="allergy"
            title="Allergy Conflict Alert"
            message={verdict.allergyWarning}
          />
        ) : null}
      </AppCard>

      {/* 2. GREEN BOX: What It Cures & Treats */}
      <View
        style={{ backgroundColor: '#ECFDF5', borderColor: '#6EE7B7' }}
        className="border-2 rounded-2xl p-4 gap-2.5"
      >
        <View className="flex-row items-center gap-2">
          <CheckCircle2 size={21} color="#065F46" />
          <Text
            style={{ color: '#065F46' }}
            className="text-lg font-extrabold flex-1"
          >
            {language === 'hi'
              ? 'यह किस बीमारी / लक्षण का इलाज करती है'
              : 'What It Cures & Treats'}
          </Text>
        </View>
        {verdict.treats.map((use, idx) => (
          <View key={`treat-${idx}`} className="flex-row items-start gap-2">
            <CheckCircle2 size={17} color="#059669" />
            <Text
              style={{ color: '#065F46' }}
              className="text-base font-medium leading-6 flex-1"
            >
              {use}
            </Text>
          </View>
        ))}
      </View>

      {/* 3. RED BOX: Who Should NOT Consume It */}
      <View className="bg-allergy-bg border-2 border-allergy-border rounded-2xl p-4 gap-2.5">
        <View className="flex-row items-center gap-2">
          <AlertTriangle size={21} color={THEME_COLORS.warningText} />
          <Text className="text-lg font-extrabold text-allergy-text flex-1">
            {language === 'hi'
              ? 'किसे यह दवा नहीं लेनी चाहिए'
              : 'Who Should NOT Consume It'}
          </Text>
        </View>
        {verdict.avoidIf.map((warn, idx) => (
          <View key={`avoid-${idx}`} className="flex-row items-start gap-2">
            <AlertTriangle size={16} color={THEME_COLORS.warningText} />
            <Text className="text-base font-medium text-allergy-text leading-6 flex-1">
              {warn}
            </Text>
          </View>
        ))}
      </View>

      {/* 4. Manufacturer & Expiry / Best Before Card */}
      <SurfaceCard className="gap-3">
        <View className="flex-row items-start gap-2.5">
          <View className="w-9 h-9 rounded-xl bg-mint border border-primary-border items-center justify-center">
            <Building2 size={18} color={THEME_COLORS.navy} />
          </View>
          <View className="flex-1">
            <Text className="text-sm font-bold text-slate-500">
              {language === 'hi' ? 'निर्माता (Manufacturer)' : 'Manufacturer'}
            </Text>
            <Text className="text-base font-bold text-navy mt-0.5">
              {verdict.manufacturer}
            </Text>
          </View>
        </View>

        <View className="h-[1px] bg-surface-border" />

        <View className="flex-row items-start gap-2.5">
          <View className="w-9 h-9 rounded-xl bg-soft-orange-bg border border-soft-orange-border items-center justify-center">
            <Calendar size={18} color={THEME_COLORS.softOrangeText} />
          </View>
          <View className="flex-1">
            <Text className="text-sm font-bold text-slate-500">
              {language === 'hi'
                ? 'समाप्ति तिथि (Expiry / Best Before)'
                : 'Expiry / Best Before'}
            </Text>
            <Text className="text-base font-semibold text-ink mt-0.5 leading-6">
              {verdict.expiryOrBestBefore}
            </Text>
          </View>
        </View>
      </SurfaceCard>

      {/* 5. How to Use Card */}
      <SurfaceCard className="gap-2">
        <View className="flex-row items-center gap-2">
          <Clock size={19} color={THEME_COLORS.primaryDark} />
          <Text className="text-lg font-bold text-navy">
            {language === 'hi' ? 'उपयोग कैसे करें (How to Use)' : 'How to Use'}
          </Text>
        </View>
        <Text className="text-base text-ink leading-6">{verdict.howToUse}</Text>
      </SurfaceCard>

      {/* 6. Additional Info Card */}
      <SurfaceCard className="gap-3">
        <Pressable
          onPress={() => setShowAdditional((prev) => !prev)}
          className="flex-row items-center justify-between gap-2"
        >
          <View className="flex-row items-center gap-2">
            <Info size={19} color={THEME_COLORS.navy} />
            <Text className="text-lg font-bold text-navy">
              {language === 'hi' ? 'अतिरिक्त जानकारी' : 'Additional Information'}
            </Text>
          </View>
          {showAdditional ? (
            <ChevronUp size={20} color={THEME_COLORS.navy} />
          ) : (
            <ChevronDown size={20} color={THEME_COLORS.navy} />
          )}
        </Pressable>

        {showAdditional ? (
          <View className="gap-2.5 pt-1">
            <View className="bg-canvas border border-surface-border rounded-xl p-3 gap-1">
              <Text className="text-sm font-bold text-slate-500">
                Prescription Status
              </Text>
              <Text className="text-base font-semibold text-navy">
                {verdict.additionalInfo.prescriptionRequired}
              </Text>
            </View>

            <View className="bg-canvas border border-surface-border rounded-xl p-3 gap-1">
              <Text className="text-sm font-bold text-slate-500">
                Dosage Form
              </Text>
              <Text className="text-base font-semibold text-navy">
                {verdict.additionalInfo.dosageForm}
              </Text>
            </View>

            <View className="bg-canvas border border-surface-border rounded-xl p-3 gap-1">
              <Text className="text-sm font-bold text-slate-500">
                Common Mild Side Effects
              </Text>
              <Text className="text-base text-ink leading-6">
                {verdict.additionalInfo.commonSideEffects}
              </Text>
            </View>

            <View className="bg-canvas border border-surface-border rounded-xl p-3 gap-1">
              <Text className="text-sm font-bold text-slate-500">Storage</Text>
              <Text className="text-base text-ink leading-6">
                {verdict.additionalInfo.storage}
              </Text>
            </View>
          </View>
        ) : null}
      </SurfaceCard>

      {/* 7. Generic & Branded Alternatives Comparison */}
      {!hideAlternatives && verdict.alternatives && verdict.alternatives.length > 0 ? (
        <AppCard level="primary">
          <SectionHeader
            title={
              language === 'hi'
                ? 'समान सॉल्ट जेनेरिक और ब्रांडेड विकल्प'
                : 'Generic & Branded Alternatives'
            }
          />
          <View className="gap-2">
            {verdict.alternatives.map((alt, idx) => (
              <View
                key={`alt-${idx}-${alt.name}`}
                className="bg-canvas border border-surface-border rounded-xl p-3 flex-row items-center justify-between gap-2"
              >
                <View className="flex-1">
                  <Text className="text-base font-bold text-[#0F294A]">{alt.name}</Text>
                  <Text className="text-sm text-slate-600 mt-0.5">
                    {alt.salt} • {alt.strength}
                  </Text>
                  <Text className="text-xs text-slate-500 mt-0.5">
                    {alt.manufacturer}
                  </Text>
                </View>
                <StatusBadge
                  label={alt.isGeneric ? 'Generic' : 'Branded'}
                  variant={alt.isGeneric ? 'verified' : 'neutral'}
                />
              </View>
            ))}
          </View>
          <WarningBanner
            tone="interaction"
            message={
              language === 'hi'
                ? 'किसी भी दवा के ब्रांड या जेनेरिक विकल्प में बदलाव करने से पहले अपने डॉक्टर या फार्मासिस्ट से अवश्य पुष्टि करें।'
                : 'Always confirm any generic or brand substitution with your prescribing doctor or licensed pharmacist.'
            }
          />
        </AppCard>
      ) : null}

      {/* 8. Data Source, Last Updated & Clinical Guidance Footer */}
      <AppCard level="secondary">
        <View className="flex-row items-center gap-2">
          <ShieldAlert size={17} color="#0F294A" />
          <Text className="text-sm font-bold text-[#0F294A] flex-1">
            {language === 'hi' ? 'क्लिनिकल मार्गदर्शन और स्रोत' : 'Clinical Guidance & Data Source'}
          </Text>
        </View>
        <Text className="text-xs text-slate-600 leading-5">
          {language === 'hi'
            ? 'दवा की यह जानकारी केवल शैक्षिक संदर्भ के लिए है और डॉक्टर या फार्मासिस्ट की सलाह का स्थान नहीं लेती।'
            : 'Medicine information is provided for educational reference only and does not replace a doctor’s or pharmacist’s advice.'}
        </Text>
        <Text className="text-xs font-semibold text-slate-500">
          Source: {verdict.dataSource || 'MEDCHOICE Clinical Pharmacology Reference'} • Updated:{' '}
          {verdict.lastUpdated || '2026-12-10'}
        </Text>
      </AppCard>

      {/* 9. Find Doctors CTA */}
      {onFindDoctors ? (
        <PrimaryButton
          label="Find Doctors for This Condition"
          icon={<Stethoscope size={19} color={THEME_COLORS.navy} />}
          onPress={() => onFindDoctors(verdict.treats[0] || verdict.medicineName)}
        />
      ) : null}
    </View>
  );
}
