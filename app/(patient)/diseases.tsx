import { useRouter } from 'expo-router';
import {
  Activity,
  ArrowLeft,
  ChevronRight,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import {
  ScreenContainer,
  SurfaceCard,
  THEME_COLORS,
} from '@/components/carevault-ui';
import { MedchoiceLogo } from '@/components/medchoice-logo';
import { searchDiseases } from '@/lib/diseases';

export default function DiseaseExplorerScreen() {
  const router = useRouter();
  const [query, setQuery] = useState('');

  const diseases = useMemo(() => searchDiseases(query), [query]);

  return (
    <ScreenContainer>
      <View className="flex-row items-center justify-between pb-1">
        <Pressable
          onPress={() =>
            router.canGoBack()
              ? router.back()
              : router.replace('/(patient)/home')
          }
          className="min-h-[48px] flex-row items-center gap-2 pr-3"
        >
          <ArrowLeft size={22} color={THEME_COLORS.navy} />
          <Text className="text-base font-semibold text-navy">Back</Text>
        </Pressable>
        <MedchoiceLogo size="sm" />
      </View>

      <View className="gap-1">
        <Text className="text-2xl font-bold text-navy tracking-tight">
          Disease &amp; Condition Explorer
        </Text>
        <Text className="text-base text-ink opacity-80 leading-6">
          Search by disease name or symptom for plain-language educational guides.
        </Text>
      </View>

      {/* Educational Disclaimer */}
      <View className="bg-soft-orange-bg border border-soft-orange-border rounded-2xl p-3.5 flex-row items-start gap-2.5">
        <ShieldAlert size={19} color={THEME_COLORS.softOrangeText} />
        <Text className="flex-1 text-base font-medium text-soft-orange-text leading-6">
          Symptom searches are educational and not a confirmed diagnosis. Always consult a qualified doctor.
        </Text>
      </View>

      {/* Search Bar */}
      <View className="min-h-[52px] bg-surface border border-surface-border rounded-full px-4 flex-row items-center gap-3">
        <Search size={20} color={THEME_COLORS.primaryDark} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search disease or symptom (e.g., Fever, Heartburn, Sneezing)..."
          placeholderTextColor="#64748B"
          className="flex-1 text-base text-ink py-3"
        />
        {query.length > 0 ? (
          <Pressable
            onPress={() => setQuery('')}
            className="w-9 h-9 rounded-full bg-slate-100 items-center justify-center"
          >
            <X size={18} color={THEME_COLORS.textSecondary} />
          </Pressable>
        ) : null}
      </View>

      <View className="gap-3">
        {diseases.map((disease) => (
          <Pressable
            key={disease.id}
            onPress={() =>
              router.push({
                pathname: '/(patient)/disease/[id]',
                params: { id: disease.id },
              })
            }
            className="bg-surface border border-surface-border rounded-2xl p-4 gap-2.5 active:bg-slate-50"
          >
            <View className="flex-row items-center justify-between gap-2">
              <View className="flex-row items-center gap-2.5 flex-1">
                <View className="w-10 h-10 rounded-xl bg-mint border border-primary-border items-center justify-center">
                  <Activity size={20} color={THEME_COLORS.primaryDark} />
                </View>
                <Text className="text-lg font-bold text-navy flex-1">
                  {disease.name}
                </Text>
              </View>
              <ChevronRight size={20} color={THEME_COLORS.textMuted} />
            </View>

            <Text className="text-base text-ink opacity-85 leading-6">
              {disease.overview}
            </Text>

            <View className="flex-row flex-wrap gap-2">
              {disease.specializations.map((spec) => (
                <View
                  key={spec}
                  className="bg-mint border border-primary-border px-3 py-1 rounded-full"
                >
                  <Text className="text-base font-semibold text-primary-dark">
                    {spec}
                  </Text>
                </View>
              ))}
            </View>
          </Pressable>
        ))}

        {diseases.length === 0 ? (
          <SurfaceCard className="items-center py-6 gap-2">
            <Text className="text-lg font-bold text-navy">
              No matching conditions found
            </Text>
            <Text className="text-base text-slate-600 text-center">
              Try searching &ldquo;Fever&rdquo;, &ldquo;Acidity&rdquo;, &ldquo;Allergy&rdquo;, or &ldquo;Blood Pressure&rdquo;.
            </Text>
          </SurfaceCard>
        ) : null}
      </View>
    </ScreenContainer>
  );
}
