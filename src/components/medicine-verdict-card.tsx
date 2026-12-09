import {
  AlertOctagon,
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Info,
  Pill,
  Stethoscope,
} from 'lucide-react-native';
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import {
  PrimaryButton,
  SurfaceCard,
  THEME_COLORS,
} from '@/components/carevault-ui';
import type { MedicineVerdict } from '../../services/medicineEngine';

interface MedicineVerdictCardProps {
  verdict: MedicineVerdict;
  sourceLabel?: string;
  language?: 'en' | 'hi';
  onFindDoctors?: (condition: string) => void;
}

export function MedicineVerdictCard({
  verdict,
  sourceLabel,
  language = 'en',
  onFindDoctors,
}: MedicineVerdictCardProps) {
  const [showAdditional, setShowAdditional] = useState(true);

  if (!verdict.found) {
    return (
      <SurfaceCard className="bg-soft-orange-bg border-soft-orange-border gap-2">
        <Text className="text-lg font-bold text-soft-orange-text">
          Medicine Not Recognized
        </Text>
        <Text className="text-base text-soft-orange-text leading-6">
          Could not identify a verified medicine from that query or image. Check the spelling on the strip or take a clearer close-up photo.
        </Text>
      </SurfaceCard>
    );
  }

  return (
    <View className="gap-3">
      {/* 1. Identity & Allergy Alert Header Card */}
      <SurfaceCard className="gap-3 border-2 border-primary-border">
        <View className="flex-row items-start justify-between gap-2">
          <Text className="text-xl font-extrabold text-navy flex-1">
            {verdict.medicineName}
          </Text>
          {sourceLabel ? (
            <View
              style={{
                borderRadius: 10,
                paddingHorizontal: 10,
                paddingVertical: 5,
                alignSelf: 'flex-start',
              }}
              className="bg-mint border border-primary-border"
            >
              <Text className="text-sm font-bold text-primary-dark">
                {sourceLabel}
              </Text>
            </View>
          ) : null}
        </View>

        <View
          style={{
            maxWidth: '100%',
            alignSelf: 'flex-start',
            borderRadius: 10,
            paddingHorizontal: 10,
            paddingVertical: 6,
          }}
          className="bg-canvas border border-surface-border flex-row items-center gap-1.5"
        >
          <Pill size={15} color={THEME_COLORS.primaryDark} />
          <Text
            numberOfLines={2}
            ellipsizeMode="tail"
            style={{ flexShrink: 1 }}
            className="text-base font-bold text-navy"
          >
            {verdict.activeSalt}
          </Text>
        </View>

        {verdict.allergyWarning ? (
          <View className="bg-allergy-bg border-2 border-allergy-border rounded-xl p-3 flex-row items-start gap-2">
            <AlertOctagon size={20} color={THEME_COLORS.warningText} />
            <Text className="text-base font-bold text-allergy-text leading-6 flex-1">
              {verdict.allergyWarning}
            </Text>
          </View>
        ) : null}
      </SurfaceCard>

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

      {/* 7. Find Doctors CTA */}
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
