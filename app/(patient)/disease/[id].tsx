import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardList,
  Info,
  Pill,
  ShieldAlert,
  Stethoscope,
} from 'lucide-react-native';
import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  PrimaryButton,
  SurfaceCard,
  THEME_COLORS,
} from '@/components/carevault-ui';
import { FALLBACK_DISEASES } from '@/lib/diseases';
import { FALLBACK_MEDICINES } from '@/lib/medicines';

export default function DiseaseDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const disease = FALLBACK_DISEASES.find((d) => d.id === id);

  const linkedMedicines = disease
    ? FALLBACK_MEDICINES.filter((m) =>
        disease.linkedMedicineIds.includes(m.id)
      )
    : [];

  return (
    <SafeAreaView edges={['top', 'bottom']} className="flex-1 bg-canvas">
      <View className="px-4 pt-2 pb-2 flex-row items-center justify-between">
        <Pressable
          onPress={() =>
            router.canGoBack()
              ? router.back()
              : router.replace('/(patient)/diseases')
          }
          className="min-h-[48px] flex-row items-center gap-2 pr-3"
        >
          <ArrowLeft size={22} color={THEME_COLORS.navy} />
          <Text className="text-base font-semibold text-navy">
            Back to Conditions
          </Text>
        </Pressable>
        <Text className="text-base font-bold text-primary-dark">MEDCHOICE</Text>
      </View>

      {!disease ? (
        <View className="flex-1 px-4 justify-center">
          <SurfaceCard className="items-center py-8 gap-3">
            <Text className="text-xl font-bold text-navy">
              Condition guide not found
            </Text>
            <PrimaryButton
              label="Return to Disease Explorer"
              onPress={() => router.replace('/(patient)/diseases')}
            />
          </SurfaceCard>
        </View>
      ) : (
        <>
          <ScrollView
            className="flex-1"
            contentContainerClassName="px-4 pt-1 pb-6 gap-3"
            showsVerticalScrollIndicator={false}
          >
            {/* Overview & Simple Explanation */}
            <SurfaceCard className="gap-3">
              <Text className="text-2xl font-bold text-navy">
                {disease.name}
              </Text>
              <Text className="text-base font-semibold text-primary-dark leading-6">
                {disease.overview}
              </Text>
              <Text className="text-base text-ink leading-6">
                {disease.simpleExplanation}
              </Text>
              <View className="bg-soft-orange-bg border border-soft-orange-border rounded-xl p-3 flex-row items-start gap-2">
                <ShieldAlert size={18} color={THEME_COLORS.softOrangeText} />
                <Text className="flex-1 text-base text-soft-orange-text leading-6">
                  Educational overview only — symptom information is not a confirmed medical diagnosis.
                </Text>
              </View>
            </SurfaceCard>

            {/* Common Signs & Symptoms */}
            <SurfaceCard className="gap-2.5">
              <View className="flex-row items-center gap-2">
                <Info size={19} color={THEME_COLORS.navy} />
                <Text className="text-lg font-bold text-navy">
                  Common Signs &amp; Symptoms
                </Text>
              </View>
              {disease.symptoms.map((item, idx) => (
                <Text key={idx} className="text-base text-ink leading-6">
                  • {item}
                </Text>
              ))}
            </SurfaceCard>

            {/* Causes & Risk Factors */}
            <SurfaceCard className="gap-2.5">
              <Text className="text-lg font-bold text-navy">
                Causes &amp; Risk Factors
              </Text>
              {disease.causesAndRisks.map((item, idx) => (
                <Text key={idx} className="text-base text-ink leading-6">
                  • {item}
                </Text>
              ))}
            </SurfaceCard>

            {/* Available Diagnostic Methods */}
            <SurfaceCard className="gap-2.5">
              <View className="flex-row items-center gap-2">
                <ClipboardList size={19} color={THEME_COLORS.primaryDark} />
                <Text className="text-lg font-bold text-navy">
                  Available Diagnostic Methods
                </Text>
              </View>
              {disease.diagnostics.map((item, idx) => (
                <Text key={idx} className="text-base text-ink leading-6">
                  • {item}
                </Text>
              ))}
            </SurfaceCard>

            {/* Common Treatment Approaches */}
            <View className="bg-mint border border-primary-border rounded-2xl p-4 gap-2.5">
              <Text className="text-lg font-bold text-primary-dark">
                Common Treatment Approaches
              </Text>
              {disease.treatments.map((item, idx) => (
                <View key={idx} className="flex-row items-start gap-2">
                  <View className="pt-1">
                    <CheckCircle2 size={17} color={THEME_COLORS.primaryDark} />
                  </View>
                  <Text className="flex-1 text-base text-ink leading-6">
                    {item}
                  </Text>
                </View>
              ))}
            </View>

            {/* Linked Medically Supported Medicines */}
            {linkedMedicines.length > 0 ? (
              <SurfaceCard className="gap-3">
                <Text className="text-lg font-bold text-navy">
                  Commonly Linked Medicines (Educational)
                </Text>
                <View className="flex-row flex-wrap gap-2">
                  {linkedMedicines.map((med) => (
                    <Pressable
                      key={med.id}
                      onPress={() =>
                        router.push({
                          pathname: '/(patient)/medicine/[id]',
                          params: { id: med.id },
                        })
                      }
                      className="min-h-[44px] bg-mint border border-primary-border px-3.5 rounded-full flex-row items-center gap-1.5"
                    >
                      <Pill size={16} color={THEME_COLORS.primaryDark} />
                      <Text className="text-base font-semibold text-navy">
                        {med.brandName}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </SurfaceCard>
            ) : null}

            {/* When Professional Medical Attention Is Needed */}
            <View className="bg-allergy-bg border border-allergy-border rounded-2xl p-4 gap-2.5">
              <View className="flex-row items-center gap-2">
                <AlertTriangle size={20} color={THEME_COLORS.warningText} />
                <Text className="text-lg font-bold text-allergy-text">
                  When to Seek Medical Attention
                </Text>
              </View>
              {disease.whenToSeekCare.map((item, idx) => (
                <Text
                  key={idx}
                  className="text-base text-allergy-text leading-6"
                >
                  • {item}
                </Text>
              ))}
            </View>
          </ScrollView>

          <View className="bg-surface border-t border-surface-border px-4 py-3">
            <PrimaryButton
              label={`Find ${disease.specializations[0]} Doctors`}
              icon={<Stethoscope size={20} color={THEME_COLORS.navy} />}
              onPress={() =>
                router.push({
                  pathname: '/(patient)/doctors',
                  params: { disease: disease.specializations[0] },
                })
              }
            />
          </View>
        </>
      )}
    </SafeAreaView>
  );
}
