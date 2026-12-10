import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import * as Speech from 'expo-speech';
import {
  AlarmClock,
  ArrowLeft,
  BadgePercent,
  Pill,
  ShieldAlert,
  Square,
  Stethoscope,
  Volume2,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  PrimaryButton,
  SurfaceCard,
  THEME_COLORS,
} from '@/components/carevault-ui';
import { MedicineDetailContent } from '@/components/medicine-detail-content';
import { PillReminderModal } from '@/components/pill-reminder-modal';
import { useAuth } from '@/context/auth-context';
import { useFamily } from '@/context/family-context';
import { recordRecentMedicine } from '@/lib/ecosystem-store';
import {
  DEFAULT_PATIENT_PROFILE,
  loadPatientProfile,
} from '@/lib/health-locker';
import {
  FALLBACK_MEDICINES,
  fetchMedicineById,
  getSameSaltAlternatives,
  type Medicine,
} from '../../../services/medicines';

export default function MedicineDetailScreen() {
  const router = useRouter();
  const { displayName } = useAuth();
  const { activeMemberId, speechLanguage, setSpeechLanguage, seniorMode } =
    useFamily();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const medicineId = typeof id === 'string' ? id : '';

  const [medicine, setMedicine] = useState<Medicine | null>(() =>
    FALLBACK_MEDICINES.find((item) => item.id === medicineId) ?? null
  );
  const [loading, setLoading] = useState(!medicine);
  const [allergies, setAllergies] = useState<string[]>(
    DEFAULT_PATIENT_PROFILE.allergies
  );
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [reminderVisible, setReminderVisible] = useState(false);

  useEffect(() => {
    let active = true;

    async function load() {
      if (!medicineId) {
        setLoading(false);
        return;
      }
      const found = await fetchMedicineById(medicineId);
      if (active) {
        setMedicine(found);
        setLoading(false);
        if (found) {
          void recordRecentMedicine(found.id);
        }
      }
    }

    void load();
    return () => {
      active = false;
      void Speech.stop();
    };
  }, [medicineId]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      async function loadAllergies() {
        const profile = await loadPatientProfile(displayName, activeMemberId);
        if (active) setAllergies(profile.allergies);
      }
      void loadAllergies();
      return () => {
        active = false;
      };
    }, [displayName, activeMemberId])
  );

  function handleBack() {
    void Speech.stop();
    setIsSpeaking(false);
    router.replace('/(patient)/medicines');
  }

  function handleFindDoctors() {
    if (!medicine) return;
    void Speech.stop();
    setIsSpeaking(false);
    router.push({
      pathname: '/(patient)/doctors',
      params: { disease: medicine.relatedCondition },
    });
  }

  async function handleToggleReadAloud() {
    if (!medicine) return;

    if (isSpeaking) {
      await Speech.stop();
      setIsSpeaking(false);
      return;
    }

    const curesText = medicine.whatItCures.join('. ');
    const avoidText = medicine.whoCannotConsume.join('. ');

    const script =
      speechLanguage === 'hi-IN'
        ? `दवा का नाम: ${medicine.brandName}, साल्ट ${medicine.genericSalt}. यह दवा किन समस्याओं में काम आती है: ${curesText}. किसे यह दवा नहीं लेनी चाहिए और सावधानियां: ${avoidText}. कृपया किसी भी दवा को लेने से पहले अपने डॉक्टर से सलाह लें।`
        : `Medicine: ${medicine.brandName}, active ingredient ${medicine.genericSalt}. What it cures: ${curesText}. Who cannot consume it and warnings: ${avoidText}. Please consult your doctor before taking any medicine.`;

    setIsSpeaking(true);
    Speech.speak(script, {
      language: speechLanguage,
      rate: seniorMode ? 0.86 : 0.94,
      onDone: () => setIsSpeaking(false),
      onStopped: () => setIsSpeaking(false),
      onError: () => setIsSpeaking(false),
    });
  }

  return (
    <SafeAreaView edges={['top', 'bottom']} className="flex-1 bg-canvas">
      <View className="px-4 pt-2 pb-2 flex-row items-center justify-between">
        <Pressable
          onPress={handleBack}
          accessibilityRole="button"
          accessibilityLabel="Back to Medicines"
          className="min-h-[48px] flex-row items-center gap-2 pr-4 self-start"
        >
          <ArrowLeft size={22} color={THEME_COLORS.navy} />
          <Text className="text-base font-semibold text-navy">
            Back to Medicines
          </Text>
        </Pressable>
        <Text className="text-base font-bold text-primary-dark">MEDCHOICE</Text>
      </View>

      {loading ? (
        <View className="flex-1 px-4 gap-3">
          <SurfaceCard className="gap-3">
            <View className="h-7 w-44 rounded-lg bg-slate-200" />
            <View className="h-6 w-60 rounded-full bg-slate-100" />
            <View className="h-14 w-full rounded-xl bg-slate-100" />
          </SurfaceCard>
        </View>
      ) : !medicine ? (
        <View className="flex-1 px-4 justify-center">
          <SurfaceCard className="items-center py-8 gap-3">
            <Text className="text-xl font-bold text-navy">
              Medicine not found
            </Text>
            <Text className="text-base text-slate-600 text-center leading-6">
              We could not find details for this medicine. Please go back and pick another one.
            </Text>
            <PrimaryButton
              label="Return to Medicines"
              onPress={() => router.replace('/(patient)/medicines')}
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
            {/* Voice Read-Aloud & Daily Pill Reminder Accessibility Controls */}
            <SurfaceCard className="gap-3 bg-mint border-primary-border">
              <View className="flex-row items-center justify-between gap-2">
                <Text className="text-base font-bold text-navy flex-1">
                  Audio Safety Guide
                </Text>

                {/* English / Hindi Language Toggle */}
                <View className="flex-row bg-surface border border-surface-border rounded-full p-1 gap-1">
                  <Pressable
                    onPress={() => void setSpeechLanguage('en-IN')}
                    className={`px-3 py-1 rounded-full ${
                      speechLanguage === 'en-IN' ? 'bg-navy' : 'bg-transparent'
                    }`}
                  >
                    <Text
                      className={`text-base font-bold ${
                        speechLanguage === 'en-IN'
                          ? 'text-white'
                          : 'text-navy'
                      }`}
                    >
                      EN
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => void setSpeechLanguage('hi-IN')}
                    className={`px-3 py-1 rounded-full ${
                      speechLanguage === 'hi-IN' ? 'bg-navy' : 'bg-transparent'
                    }`}
                  >
                    <Text
                      className={`text-base font-bold ${
                        speechLanguage === 'hi-IN'
                          ? 'text-white'
                          : 'text-navy'
                      }`}
                    >
                      हिंदी
                    </Text>
                  </Pressable>
                </View>
              </View>

              <PrimaryButton
                label={
                  isSpeaking ? 'Stop Reading Aloud' : 'Listen to Safety Guide'
                }
                variant={isSpeaking ? 'subtle-danger' : 'accent'}
                icon={
                  isSpeaking ? (
                    <Square size={18} color={THEME_COLORS.softOrangeText} />
                  ) : (
                    <Volume2 size={20} color="#FFFFFF" />
                  )
                }
                onPress={() => void handleToggleReadAloud()}
              />

              <PrimaryButton
                label="Set Daily Pill Reminder"
                variant="outline"
                icon={<AlarmClock size={20} color={THEME_COLORS.primaryDark} />}
                onPress={() => setReminderVisible(true)}
              />
            </SurfaceCard>

            <MedicineDetailContent
              medicine={medicine}
              patientAllergies={allergies}
              showAlternatives={false}
            />

            {/* Generic & Branded Alternatives Comparison */}
            <SurfaceCard className="gap-3">
              <View className="flex-row items-center gap-2">
                <BadgePercent size={20} color={THEME_COLORS.primaryDark} />
                <Text className="text-lg font-bold text-navy flex-1">
                  Generic & Branded Alternatives
                </Text>
              </View>

              <View className="bg-soft-orange-bg border border-soft-orange-border rounded-xl p-3 flex-row items-start gap-2">
                <ShieldAlert size={18} color={THEME_COLORS.softOrangeText} />
                <Text className="flex-1 text-base font-medium text-soft-orange-text leading-6">
                  Confirm any generic or brand substitution with your prescribing doctor or licensed pharmacist.
                </Text>
              </View>

              {getSameSaltAlternatives(medicine).map((alt) => (
                <View
                  key={alt.id}
                  className="bg-canvas border border-surface-border rounded-xl p-3.5 gap-2"
                >
                  <View className="flex-row items-start justify-between gap-2">
                    <View className="flex-1">
                      <Text className="text-base font-bold text-navy">
                        {alt.brandName}
                      </Text>
                      <Text className="text-base text-slate-600">
                        {alt.manufacturer}
                      </Text>
                    </View>
                    <View className="bg-mint border border-primary-border px-3 py-1 rounded-full">
                      <Text className="text-base font-bold text-primary-dark">
                        Save ~{alt.savingsPercent}%
                      </Text>
                    </View>
                  </View>

                  <View className="flex-row items-center justify-between gap-2 pt-0.5">
                    <View className="flex-row items-center gap-1.5 flex-1">
                      <Pill size={14} color={THEME_COLORS.primaryDark} />
                      <Text className="text-base text-ink flex-1">
                        {alt.saltAndStrength}
                      </Text>
                    </View>
                    <Text className="text-base font-bold text-navy">
                      ~₹{alt.approxMrp}{' '}
                      <Text className="text-slate-500 font-normal line-through">
                        ₹{alt.referenceMrp}
                      </Text>
                    </Text>
                  </View>
                </View>
              ))}
            </SurfaceCard>
          </ScrollView>

          <View className="bg-surface border-t border-surface-border px-4 pt-3 pb-3">
            <PrimaryButton
              label="Find Doctors for This Condition"
              icon={<Stethoscope size={20} color={THEME_COLORS.navy} />}
              onPress={handleFindDoctors}
            />
          </View>

          <PillReminderModal
            visible={reminderVisible}
            onClose={() => setReminderVisible(false)}
            medicineName={medicine.brandName}
          />
        </>
      )}
    </SafeAreaView>
  );
}
