import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import * as Speech from 'expo-speech';
import {
  Activity,
  AlarmClock,
  AlertOctagon,
  AlertTriangle,
  ArrowLeft,
  BadgePercent,
  Camera,
  CheckCircle2,
  ChevronRight,
  Database,
  Globe,
  Pill,
  Search,
  ShieldCheck,
  Sparkles,
  Square,
  Stethoscope,
  Volume2,
  X,
} from 'lucide-react-native';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';

import {
  PrimaryButton,
  ScreenContainer,
  SurfaceCard,
  THEME_COLORS,
} from '@/components/carevault-ui';
import {
  AppCard,
  EmptyState,
  StatusBadge,
  WarningBanner,
} from '@/components/ui';
import { MedchoiceLogo } from '@/components/medchoice-logo';
import { MedicineDetailContent } from '@/components/medicine-detail-content';
import { MedicineScannerModal } from '@/components/medicine-scanner-modal';
import { MedicineVerdictCard } from '@/components/medicine-verdict-card';
import { PillReminderModal } from '@/components/pill-reminder-modal';
import { useAuth } from '@/context/auth-context';
import { useFamily } from '@/context/family-context';
import { recordRecentMedicine } from '@/lib/ecosystem-store';
import { loadPatientProfile } from '@/lib/health-locker';
import {
  mapCatalogMedicineToVerdict,
  type MedicineVerdict,
  searchMedicineRealtime,
  type VerdictLanguage,
} from '../../services/medicineEngine';
import {
  type BrandResolution,
  checkMedicineCompatibility,
  FALLBACK_MEDICINES,
  fetchMedicineById,
  fetchMedicines,
  getSameSaltAlternatives,
  MEDICINE_FILTER_CHIPS,
  type Medicine,
  type MedicineCategoryChip,
  type SearchMode,
  searchMedicinesUniversal,
} from '../../services/medicines';

type ExplorerTab = 'search' | 'details' | 'checker';

const LIVE_SUGGESTIONS_MEDICINE = [
  'Allegra',
  'Telma',
  'Glycomet',
  'Atorvastatin',
  'Combiflam',
];

const LIVE_SUGGESTIONS_DISEASE = [
  'Fever',
  'Acidity',
  'Allergy',
  'Bacterial Infection',
];

function MedicineCardSkeleton() {
  return (
    <SurfaceCard className="gap-3">
      <View className="flex-row items-center justify-between gap-3">
        <View className="h-6 w-36 rounded-lg bg-slate-200" />
        <View className="h-7 w-24 rounded-full bg-slate-100" />
      </View>
      <View className="h-7 w-52 rounded-full bg-slate-100" />
      <View className="flex-row items-center justify-between gap-3">
        <View className="h-5 flex-1 rounded-lg bg-slate-100" />
        <View className="h-5 w-5 rounded-full bg-slate-100" />
      </View>
    </SurfaceCard>
  );
}

export default function PatientMedicinesScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ q?: string; openId?: string }>();
  const { user, displayName } = useAuth();
  const { activeMemberId, seniorMode, bodyTextClass, speechLanguage } =
    useFamily();
  const userId = user?.id ?? null;

  const [activeTab, setActiveTab] = useState<ExplorerTab>('search');
  const [scannerVisible, setScannerVisible] = useState(false);
  const [searchMode, setSearchMode] = useState<SearchMode>('medicine');
  const [medicines, setMedicines] = useState<Medicine[]>(FALLBACK_MEDICINES);
  const [searchResults, setSearchResults] =
    useState<Medicine[]>(FALLBACK_MEDICINES);
  const [loading, setLoading] = useState(true);
  const [liveSearching, setLiveSearching] = useState(false);
  const [searchSource, setSearchSource] = useState<
    'local' | 'cache' | 'live_api'
  >('local');
  const [resolvedBrand, setResolvedBrand] = useState<BrandResolution | null>(
    null
  );
  const [normalizedTerm, setNormalizedTerm] = useState<string | null>(null);
  const [apiNotice, setApiNotice] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [selectedChip, setSelectedChip] =
    useState<MedicineCategoryChip>('All');

  const [detailMedicineId, setDetailMedicineId] = useState<string>(
    FALLBACK_MEDICINES[0].id
  );

  const [medAId, setMedAId] = useState<string>(FALLBACK_MEDICINES[0].id);
  const [medBId, setMedBId] = useState<string>(FALLBACK_MEDICINES[1].id);
  const [patientAllergies, setPatientAllergies] = useState<string[]>([]);

  // Universal Real-Time Medicine Verdict + English | हिंदी State
  const [medLang, setMedLang] = useState<VerdictLanguage>('en');
  const [aiLookingUp, setAiLookingUp] = useState(false);
  const [aiVerdict, setAiVerdict] = useState<MedicineVerdict | null>(null);
  const [aiSourceTag, setAiSourceTag] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const lastLookupKeyRef = useRef<string>('');
  const [openedCardState, setOpenedCardState] = useState<{
    verdict: MedicineVerdict;
    medicine?: Medicine;
    sourceLabel: string;
  } | null>(null);
  const [isSpeakingVerdict, setIsSpeakingVerdict] = useState(false);
  const [reminderMedName, setReminderMedName] = useState<string | null>(null);

  function openMedicineCardVerdict(item: Medicine) {
    setDetailMedicineId(item.id);
    void recordRecentMedicine(item.id);
    const verdict = mapCatalogMedicineToVerdict(item, patientAllergies);
    setOpenedCardState({
      verdict,
      medicine: item,
      sourceLabel: 'MEDCHOICE Clinical Verdict',
    });
  }

  function closeOpenedVerdict() {
    void Speech.stop();
    setIsSpeakingVerdict(false);
    setOpenedCardState(null);
  }

  async function toggleSpeakVerdict(verdict: MedicineVerdict) {
    if (isSpeakingVerdict) {
      await Speech.stop();
      setIsSpeakingVerdict(false);
      return;
    }

    const script =
      medLang === 'hi' || speechLanguage === 'hi-IN'
        ? `${verdict.medicineName}. सक्रिय घटक: ${verdict.activeSalt}. यह इलाज करती है: ${verdict.treats.join(', ')}. किसे नहीं लेनी चाहिए: ${verdict.avoidIf.join(', ')}.`
        : `${verdict.medicineName}. Active salt: ${verdict.activeSalt}. What it treats: ${verdict.treats.join(', ')}. Who should not consume it: ${verdict.avoidIf.join(', ')}.`;

    setIsSpeakingVerdict(true);
    Speech.speak(script, {
      language: medLang === 'hi' ? 'hi-IN' : speechLanguage,
      rate: 0.9,
      onDone: () => setIsSpeakingVerdict(false),
      onStopped: () => setIsSpeakingVerdict(false),
      onError: () => setIsSpeakingVerdict(false),
    });
  }

  useEffect(() => {
    if (!openedCardState) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      closeOpenedVerdict();
      return true;
    });
    return () => {
      sub.remove();
    };
  }, [openedCardState]);

  useEffect(() => {
    const incomingOpenId =
      typeof params.openId === 'string' ? params.openId.trim() : '';
    const incomingQ = typeof params.q === 'string' ? params.q.trim() : '';

    if (incomingOpenId) {
      let active = true;
      void (async () => {
        const found =
          medicines.find((m) => m.id === incomingOpenId) ??
          (await fetchMedicineById(incomingOpenId));
        if (!active) return;
        if (found) {
          openMedicineCardVerdict(found);
          return;
        }
        if (incomingQ) {
          setActiveTab('search');
          setSearchMode('medicine');
          setQuery(incomingQ);
          void runLiveMedicineLookup(incomingQ);
        }
      })();
      return () => {
        active = false;
      };
    }

    if (incomingQ) {
      let active = true;
      queueMicrotask(() => {
        if (!active) return;
        setActiveTab('search');
        setSearchMode('medicine');
        setQuery(incomingQ);
        void runLiveMedicineLookup(incomingQ);
      });
      return () => {
        active = false;
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.openId, params.q]);

  async function runLiveMedicineLookup(
    targetQuery?: string,
    overrideLang?: VerdictLanguage
  ) {
    const q = (targetQuery ?? query).trim();
    const lang = overrideLang ?? medLang;
    if (!q) return;

    lastLookupKeyRef.current = `${q.toLowerCase()}__${lang}`;
    setAiLookingUp(true);
    setAiError(null);
    const res = await searchMedicineRealtime(q, patientAllergies, lang, userId);
    setAiLookingUp(false);

    if (res.error && !res.verdict) {
      setAiVerdict(null);
      setAiError(res.error);
      return;
    }

    setAiVerdict(res.verdict);
    setAiSourceTag(
      res.source === 'cache'
        ? 'Saved Offline'
        : 'MEDCHOICE Clinical Verdict'
    );
  }

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      const { medicines: loaded } = await fetchMedicines();
      if (active) {
        setMedicines(loaded);
        setSearchResults(loaded);
        setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      async function loadAllergies() {
        const profile = await loadPatientProfile(
          displayName,
          activeMemberId,
          userId
        );
        if (active) setPatientAllergies(profile.allergies);
      }
      void loadAllergies();
      return () => {
        active = false;
      };
    }, [displayName, activeMemberId, userId])
  );

  // Multi-layer Universal Medicine Search Engine (Local -> Brand Resolver -> RxNorm/OpenFDA -> AsyncStorage Cache)
  useEffect(() => {
    let active = true;
    const trimmed = query.trim();

    if (!trimmed) {
      queueMicrotask(() => {
        if (!active) return;
        setSearchResults(medicines);
        setSearchSource('local');
        setResolvedBrand(null);
        setNormalizedTerm(null);
        setApiNotice(null);
        setLiveSearching(false);
      });
      return () => {
        active = false;
      };
    }

    // Show immediate local matches while debouncing remote RxNorm/OpenFDA call
    const timer = setTimeout(async () => {
      if (!active) return;
      if (trimmed.length >= 3) {
        setLiveSearching(true);
      }

      const outcome = await searchMedicinesUniversal(trimmed, searchMode);
      if (!active) return;

      setSearchResults(outcome.results);
      setSearchSource(outcome.source);
      setResolvedBrand(outcome.resolvedBrand ?? null);
      setNormalizedTerm(outcome.normalizedTerm ?? null);
      setApiNotice(outcome.apiError ?? null);
      setLiveSearching(false);

      if (outcome.results.length > 0) {
        setMedicines((prev) => {
          const map = new Map<string, Medicine>();
          for (const m of prev) map.set(m.id, m);
          for (const m of outcome.results) map.set(m.id, m);
          return Array.from(map.values());
        });
      }
    }, 380);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, searchMode, medicines.length]);

  // Automatic 500ms debounced Clinical Verdict lookup (no extra button tap needed)
  useEffect(() => {
    const trimmed = query.trim();
    if (searchMode !== 'medicine' || trimmed.length < 3) return;
    const lookupKey = `${trimmed.toLowerCase()}__${medLang}`;
    if (lastLookupKeyRef.current === lookupKey) return;

    const timer = setTimeout(() => {
      void runLiveMedicineLookup(trimmed, medLang);
    }, 500);

    return () => {
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, searchMode, medLang]);

  const displayedMedicines = useMemo(() => {
    if (searchMode === 'disease' || query.trim().length > 0) {
      if (selectedChip === 'All') return searchResults;
      return searchResults.filter(
        (item) =>
          item.category.toLowerCase() === selectedChip.toLowerCase() ||
          item.id.startsWith('fda-')
      );
    }

    if (selectedChip === 'All') return searchResults;
    return searchResults.filter(
      (item) => item.category.toLowerCase() === selectedChip.toLowerCase()
    );
  }, [searchResults, selectedChip, searchMode, query]);

  const selectedDetailMedicine = useMemo(() => {
    return (
      medicines.find((m) => m.id === detailMedicineId) ?? medicines[0] ?? null
    );
  }, [medicines, detailMedicineId]);

  const medA = useMemo(
    () => medicines.find((m) => m.id === medAId) ?? medicines[0],
    [medicines, medAId]
  );
  const medB = useMemo(
    () => medicines.find((m) => m.id === medBId) ?? medicines[1] ?? medicines[0],
    [medicines, medBId]
  );

  const compatibility = useMemo(() => {
    if (!medA || !medB) return null;
    return checkMedicineCompatibility(medA, medB, patientAllergies, medLang);
  }, [medA, medB, patientAllergies, medLang]);

  if (openedCardState) {
    const sameSaltAlts = openedCardState.medicine
      ? getSameSaltAlternatives(openedCardState.medicine)
      : [];

    return (
      <ScreenContainer>
        <View className="flex-row items-center justify-between gap-2 pb-1">
          <Pressable
            onPress={closeOpenedVerdict}
            accessibilityRole="button"
            accessibilityLabel="Back to Search"
            className="min-h-[48px] flex-row items-center gap-2 pr-3"
          >
            <ArrowLeft size={22} color={THEME_COLORS.navy} />
            <Text className="text-base font-bold text-navy">
              Back to Search
            </Text>
          </Pressable>

          <View className="flex-row bg-surface border border-surface-border rounded-xl p-1 gap-1">
            <Pressable
              onPress={() => {
                setMedLang('en');
                if (openedCardState.medicine) {
                  setOpenedCardState({
                    verdict: mapCatalogMedicineToVerdict(
                      openedCardState.medicine,
                      patientAllergies
                    ),
                    medicine: openedCardState.medicine,
                    sourceLabel: 'MEDCHOICE Clinical Verdict',
                  });
                }
              }}
              className={`px-2.5 py-1 rounded-lg ${
                medLang === 'en' ? 'bg-navy' : 'bg-transparent'
              }`}
            >
              <Text
                className={`text-base font-bold ${
                  medLang === 'en' ? 'text-white' : 'text-navy'
                }`}
              >
                English
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setMedLang('hi');
                void searchMedicineRealtime(
                  openedCardState.verdict.medicineName,
                  patientAllergies,
                  'hi',
                  userId
                ).then((res) => {
                  if (res.verdict) {
                    setOpenedCardState((prev) =>
                      prev
                        ? {
                            ...prev,
                            verdict: res.verdict as MedicineVerdict,
                            sourceLabel: 'MEDCHOICE Clinical Verdict',
                          }
                        : prev
                    );
                  }
                });
              }}
              className={`px-2.5 py-1 rounded-lg ${
                medLang === 'hi' ? 'bg-navy' : 'bg-transparent'
              }`}
            >
              <Text
                className={`text-base font-bold ${
                  medLang === 'hi' ? 'text-white' : 'text-navy'
                }`}
              >
                हिंदी
              </Text>
            </Pressable>
          </View>
        </View>

        <View className="flex-row gap-2.5">
          <Pressable
            onPress={() => void toggleSpeakVerdict(openedCardState.verdict)}
            className={`flex-1 min-h-[48px] rounded-xl px-3 flex-row items-center justify-center gap-2 border ${
              isSpeakingVerdict
                ? 'bg-allergy-bg border-allergy-border'
                : 'bg-mint border-primary-border'
            }`}
          >
            {isSpeakingVerdict ? (
              <Square size={17} color={THEME_COLORS.warningText} />
            ) : (
              <Volume2 size={18} color={THEME_COLORS.navy} />
            )}
            <Text className="text-base font-bold text-navy">
              {isSpeakingVerdict ? 'Stop Audio' : 'Listen'}
            </Text>
          </Pressable>

          <Pressable
            onPress={() =>
              setReminderMedName(openedCardState.verdict.medicineName)
            }
            className="flex-1 min-h-[48px] rounded-xl px-3 bg-surface border border-surface-border flex-row items-center justify-center gap-2"
          >
            <AlarmClock size={18} color={THEME_COLORS.primaryDark} />
            <Text className="text-base font-bold text-navy">Pill Reminder</Text>
          </Pressable>
        </View>

        <MedicineVerdictCard
          verdict={openedCardState.verdict}
          sourceLabel={openedCardState.sourceLabel}
          language={medLang}
          hideAlternatives={sameSaltAlts.length > 0}
          onFindDoctors={(condition) => {
            closeOpenedVerdict();
            router.push({
              pathname: '/(patient)/doctors',
              params: { disease: condition },
            });
          }}
        />

        {sameSaltAlts.length > 0 ? (
          <SurfaceCard className="gap-3">
            <View className="flex-row items-center gap-2">
              <BadgePercent size={20} color={THEME_COLORS.primaryDark} />
              <Text className="text-lg font-bold text-navy flex-1">
                Generic &amp; Branded Alternatives
              </Text>
            </View>
            {sameSaltAlts.map((alt) => (
              <View
                key={alt.id}
                className="bg-canvas border border-surface-border rounded-xl p-3 flex-row items-center justify-between gap-2"
              >
                <View className="flex-1">
                  <Text className="text-base font-bold text-navy">
                    {alt.brandName} {alt.isGeneric ? '(Generic)' : ''}
                  </Text>
                  <Text className="text-sm text-slate-600">
                    {alt.manufacturer} • {alt.saltAndStrength}
                  </Text>
                </View>
                <View className="items-end">
                  <Text className="text-base font-extrabold text-primary-dark">
                    {alt.approxMrp !== null
                      ? `~₹${alt.approxMrp}${alt.isEstimatedReference ? ' (Est.)' : ''}`
                      : 'Verify MRP'}
                  </Text>
                  <Text className="text-xs text-slate-500">
                    {alt.savingsPercent !== null
                      ? `Ref. diff ~${alt.savingsPercent}%`
                      : 'Check pharmacy strip'}
                  </Text>
                </View>
              </View>
            ))}
            <Text className="text-sm text-slate-500">
              Confirm with your doctor or pharmacist before switching brands.
            </Text>
          </SurfaceCard>
        ) : null}

        <PillReminderModal
          visible={Boolean(reminderMedName)}
          onClose={() => setReminderMedName(null)}
          medicineName={reminderMedName || openedCardState.verdict.medicineName}
        />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer>
      {/* Header */}
      <View className="flex-row items-center justify-between gap-2 pb-1">
        <View className="flex-1">
          <MedchoiceLogo size="sm" />
          <Text className="text-2xl font-bold text-navy mt-1 tracking-tight">
            Medicine Search Engine
          </Text>
          <Text className="text-base text-slate-600 leading-6">
            Instant safety verdict, active salts &amp; personal allergy check for any medicine
          </Text>
        </View>

        <View className="items-end gap-2">
          <Pressable
            onPress={() => router.push('/(patient)/diseases')}
            className="min-h-[40px] px-3 rounded-xl bg-mint border border-primary-border flex-row items-center gap-1.5"
          >
            <Activity size={17} color={THEME_COLORS.primaryDark} />
            <Text className="text-base font-bold text-navy">Diseases</Text>
          </Pressable>

          {/* English | हिंदी Language Toggle */}
          <View className="flex-row bg-surface border border-surface-border rounded-xl p-1 gap-1">
            <Pressable
              onPress={() => {
                setMedLang('en');
                if (query.trim() && (aiVerdict || aiLookingUp)) {
                  void runLiveMedicineLookup(query, 'en');
                }
              }}
              className={`px-2.5 py-1 rounded-lg ${
                medLang === 'en' ? 'bg-navy' : 'bg-transparent'
              }`}
            >
              <Text
                className={`text-base font-bold ${
                  medLang === 'en' ? 'text-white' : 'text-navy'
                }`}
              >
                English
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setMedLang('hi');
                if (query.trim() && (aiVerdict || aiLookingUp)) {
                  void runLiveMedicineLookup(query, 'hi');
                }
              }}
              className={`px-2.5 py-1 rounded-lg ${
                medLang === 'hi' ? 'bg-navy' : 'bg-transparent'
              }`}
            >
              <Text
                className={`text-base font-bold ${
                  medLang === 'hi' ? 'text-white' : 'text-navy'
                }`}
              >
                हिंदी
              </Text>
            </Pressable>
          </View>
        </View>
      </View>

      {/* Clean 3-Tab Switcher */}
      <View className="bg-surface border border-surface-border rounded-2xl p-1.5 flex-row gap-1">
        {(
          [
            { key: 'search', label: 'Search' },
            { key: 'details', label: 'Medicine Details' },
            { key: 'checker', label: 'Interaction Checker' },
          ] as const
        ).map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <Pressable
              key={tab.key}
              onPress={() => setActiveTab(tab.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: isActive }}
              className={`flex-1 min-h-[48px] px-2 rounded-xl items-center justify-center ${
                isActive ? 'bg-navy' : 'bg-transparent'
              }`}
            >
              <Text
                numberOfLines={2}
                className={`text-base font-semibold text-center leading-5 ${
                  isActive ? 'text-white' : 'text-navy'
                }`}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* TAB 1: UNIVERSAL MEDICINE & DISEASE SEARCH */}
      {activeTab === 'search' ? (
        <View className="gap-3">
          {/* Search Mode Toggle: Medicine / Salt vs Disease / Symptom */}
          <View className="flex-row bg-surface border border-surface-border rounded-xl p-1 gap-1.5">
            <Pressable
              onPress={() => setSearchMode('medicine')}
              className={`flex-1 min-h-[44px] rounded-lg flex-row items-center justify-center gap-1.5 ${
                searchMode === 'medicine' ? 'bg-primary' : 'bg-transparent'
              }`}
            >
              <Pill size={16} color={THEME_COLORS.navy} />
              <Text className="text-base font-bold text-navy">
                Medicine / Salt
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setSearchMode('disease')}
              className={`flex-1 min-h-[44px] rounded-lg flex-row items-center justify-center gap-1.5 ${
                searchMode === 'disease' ? 'bg-primary' : 'bg-transparent'
              }`}
            >
              <Activity size={16} color={THEME_COLORS.navy} />
              <Text className="text-base font-bold text-navy">
                Disease / Symptom
              </Text>
            </Pressable>
          </View>

          {/* Search Input + Camera Scan Icon + Submit Any Medicine */}
          <View className="flex-row items-center gap-2">
            <View
              className={`flex-1 ${
                seniorMode ? 'min-h-[58px] border-2' : 'min-h-[52px] border'
              } bg-surface border-surface-border rounded-full px-3.5 flex-row items-center gap-2`}
            >
              <Search size={20} color={THEME_COLORS.primaryDark} />
              <TextInput
                value={query}
                onChangeText={(txt) => {
                  setQuery(txt);
                  if (!txt.trim()) {
                    lastLookupKeyRef.current = '';
                    setAiVerdict(null);
                    setAiError(null);
                  }
                }}
                onSubmitEditing={() => void runLiveMedicineLookup(query)}
                placeholder={
                  searchMode === 'medicine'
                    ? 'Any brand or salt (Dolo 650, Combiflam)...'
                    : 'Try "Fever", "Acidity", "Allergy"...'
                }
                placeholderTextColor="#64748B"
                returnKeyType="search"
                className={`flex-1 ${
                  seniorMode ? 'text-[20px]' : 'text-base'
                } text-ink py-3`}
              />
              {query.length > 0 ? (
                <Pressable
                  onPress={() => {
                    setQuery('');
                    lastLookupKeyRef.current = '';
                    setAiVerdict(null);
                    setAiError(null);
                  }}
                  className="w-8 h-8 rounded-full bg-slate-100 items-center justify-center"
                >
                  <X size={17} color={THEME_COLORS.textSecondary} />
                </Pressable>
              ) : null}
              <Pressable
                onPress={() => setScannerVisible(true)}
                accessibilityRole="button"
                accessibilityLabel="Scan medicine strip or prescription"
                className="w-9 h-9 rounded-full bg-mint border border-primary-border items-center justify-center"
              >
                <Camera size={18} color={THEME_COLORS.navy} />
              </Pressable>
            </View>

            {query.trim().length > 0 ? (
              <Pressable
                onPress={() => void runLiveMedicineLookup(query)}
                accessibilityRole="button"
                accessibilityLabel="Search medicine"
                className="min-h-[52px] px-4 rounded-full bg-navy flex-row items-center justify-center gap-1.5 active:opacity-90"
              >
                {aiLookingUp ? (
                  <ActivityIndicator size="small" color="#16C6B1" />
                ) : (
                  <>
                    <Search size={17} color="#FFFFFF" />
                    <Text className="text-base font-bold text-white">
                      Search
                    </Text>
                  </>
                )}
              </Pressable>
            ) : null}
          </View>

          {aiLookingUp ? (
            <SurfaceCard className="bg-mint border-primary-border flex-row items-center gap-3">
              <ActivityIndicator color={THEME_COLORS.navy} />
              <Text className="text-base font-semibold text-navy flex-1">
                {medLang === 'hi'
                  ? `"${query.trim()}" के लिए क्लिनिकल सुरक्षा डेटाबेस जाँचा जा रहा है...`
                  : 'Checking clinical safety database...'}
              </Text>
            </SurfaceCard>
          ) : null}

          {aiError ? (
            <WarningBanner
              tone="interaction"
              title="Clinical Lookup Notice"
              message={aiError}
            />
          ) : null}

          {/* Universal Medicine Verdict (Header -> Treats -> Avoid If -> Mfg/Expiry -> How to Use -> Additional Info) */}
          {aiVerdict ? (
            <MedicineVerdictCard
              verdict={aiVerdict}
              sourceLabel={aiSourceTag ?? undefined}
              language={medLang}
              onFindDoctors={(condition) =>
                router.push({
                  pathname: '/(patient)/doctors',
                  params: { disease: condition },
                })
              }
            />
          ) : null}

          {/* Live Database Search Indicator */}
          {liveSearching ? (
            <View className="bg-mint border border-primary-border rounded-xl px-3.5 py-2.5 flex-row items-center gap-2.5">
              <ActivityIndicator size="small" color={THEME_COLORS.navy} />
              <Text className="text-base font-semibold text-navy flex-1">
                Live Database Search — Querying RxNorm &amp; OpenFDA...
              </Text>
            </View>
          ) : null}

          {/* Indian Brand-to-Salt Resolution Banner */}
          {resolvedBrand && query.trim().length > 0 ? (
            <View className="bg-mint border border-primary-border rounded-xl px-3.5 py-2.5 flex-row items-center gap-2">
              <Sparkles size={17} color={THEME_COLORS.primaryDark} />
              <Text className="text-base font-semibold text-navy flex-1">
                Indian Brand Resolved: {resolvedBrand.matchedBrand} →{' '}
                {resolvedBrand.displaySalt}
              </Text>
            </View>
          ) : null}

          {normalizedTerm && query.trim().length > 0 ? (
            <View className="bg-surface border border-surface-border rounded-xl px-3.5 py-2 flex-row items-center gap-2">
              <Globe size={16} color={THEME_COLORS.primaryDark} />
              <Text className="text-base text-ink flex-1">
                RxNorm matched ingredient:{' '}
                <Text className="font-bold">{normalizedTerm}</Text>
              </Text>
            </View>
          ) : null}

          {apiNotice ? (
            <View className="bg-soft-orange-bg border border-soft-orange-border rounded-xl px-3.5 py-2.5">
              <Text className="text-base text-soft-orange-text">
                {apiNotice}
              </Text>
            </View>
          ) : null}

          {/* Quick Try Pills (Brands / Salts or Symptoms) */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerClassName="flex-row gap-2 py-0.5"
          >
            {searchMode === 'medicine' ? (
              <>
                {MEDICINE_FILTER_CHIPS.map((chip) => {
                  const isActive =
                    selectedChip === chip && query.trim().length === 0;
                  return (
                    <Pressable
                      key={chip}
                      onPress={() => {
                        setQuery('');
                        setSelectedChip(chip);
                      }}
                      className={`min-h-[44px] px-4 rounded-full items-center justify-center border ${
                        isActive
                          ? 'bg-navy border-navy'
                          : 'bg-surface border-surface-border'
                      }`}
                    >
                      <Text
                        className={`text-base font-bold ${
                          isActive ? 'text-white' : 'text-navy'
                        }`}
                      >
                        {chip}
                      </Text>
                    </Pressable>
                  );
                })}
                {LIVE_SUGGESTIONS_MEDICINE.map((term) => (
                  <Pressable
                    key={term}
                    onPress={() => {
                      setQuery(term);
                      void runLiveMedicineLookup(term);
                    }}
                    className="min-h-[44px] px-4 rounded-full items-center justify-center border bg-mint border-primary-border"
                  >
                    <Text className="text-base font-semibold text-navy">
                      + {term}
                    </Text>
                  </Pressable>
                ))}
              </>
            ) : (
              LIVE_SUGGESTIONS_DISEASE.map((symptom) => {
                const active =
                  query.trim().toLowerCase() === symptom.toLowerCase();
                return (
                  <Pressable
                    key={symptom}
                    onPress={() => setQuery(active ? '' : symptom)}
                    className={`min-h-[44px] px-4 rounded-full items-center justify-center border ${
                      active
                        ? 'bg-navy border-navy'
                        : 'bg-mint border-primary-border'
                    }`}
                  >
                    <Text
                      className={`text-base font-bold ${
                        active ? 'text-white' : 'text-navy'
                      }`}
                    >
                      {symptom}
                    </Text>
                  </Pressable>
                );
              })
            )}
          </ScrollView>

          {/* Source Indicator Pill */}
          {query.trim().length > 0 && !liveSearching && searchSource !== 'local' ? (
            <View className="flex-row items-center gap-2">
              <Database size={15} color={THEME_COLORS.textMuted} />
              <Text className="text-base text-slate-600">
                {searchSource === 'live_api'
                  ? 'Synced to MEDCHOICE offline safety cache'
                  : 'Loaded instantly from offline cache'}
              </Text>
            </View>
          ) : null}

          {loading ? (
            <View className="gap-3">
              <MedicineCardSkeleton />
              <MedicineCardSkeleton />
              <MedicineCardSkeleton />
            </View>
          ) : (
            <View className="gap-3">
              {displayedMedicines.map((item) => {
                const isOtc = item.prescriptionType === 'OTC';
                const isLiveFda = item.id.startsWith('fda-');

                return (
                  <AppCard
                    key={item.id}
                    level="primary"
                    onPress={() => openMedicineCardVerdict(item)}
                    accessibilityLabel={`View safety guide for ${item.brandName}`}
                  >
                    <View className="flex-row items-center justify-between gap-2">
                      <Text className="text-[18px] font-bold text-[#0F294A] flex-1">
                        {item.brandName}
                      </Text>
                      <StatusBadge
                        label={item.prescriptionType}
                        variant={isOtc ? 'otc' : 'rx'}
                      />
                    </View>

                    <View className="flex-row flex-wrap items-center gap-2">
                      <View
                        style={{
                          maxWidth: '100%',
                          alignSelf: 'flex-start',
                          borderRadius: 10,
                          paddingHorizontal: 10,
                          paddingVertical: 6,
                        }}
                        className="flex-row items-center gap-1.5 bg-canvas border border-surface-border"
                      >
                        <Pill size={15} color="#0D9488" />
                        <Text
                          numberOfLines={2}
                          ellipsizeMode="tail"
                          style={{ flexShrink: 1 }}
                          className="text-base font-medium text-ink"
                        >
                          {item.genericSalt}
                        </Text>
                      </View>

                      {isLiveFda ? (
                        <StatusBadge
                          label="OpenFDA Label"
                          variant="verified"
                          icon={<Globe size={13} color="#0B6B5F" />}
                        />
                      ) : null}
                    </View>

                    <Text className="text-sm font-medium text-slate-600">
                      {item.dosageForm} • {item.manufacturer}
                    </Text>

                    <View className="flex-row items-center justify-between gap-3 pt-0.5">
                      <Text
                        numberOfLines={2}
                        className={`flex-1 ${bodyTextClass}`}
                      >
                        {item.summary}
                      </Text>
                      <ChevronRight size={22} color={THEME_COLORS.textMuted} />
                    </View>
                  </AppCard>
                );
              })}

              {displayedMedicines.length === 0 &&
              !liveSearching &&
              !aiLookingUp &&
              !aiVerdict ? (
                <EmptyState
                  icon={<Pill size={26} color="#0D9488" />}
                  title={`No catalog matches for "${query.trim()}"`}
                  description="Check the spelling on your medicine strip, clear your search filter, or scan the pack with your camera."
                  actionLabel={query.trim() ? 'Clear Search' : 'Scan Medicine Strip'}
                  onActionPress={() => {
                    if (query.trim()) {
                      setQuery('');
                      setSelectedChip('All');
                    } else {
                      setScannerVisible(true);
                    }
                  }}
                />
              ) : null}
            </View>
          )}
        </View>
      ) : null}

      {/* TAB 2: MEDICINE DETAILS (10 SECTIONS) */}
      {activeTab === 'details' && selectedDetailMedicine ? (
        <View className="gap-3">
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerClassName="flex-row gap-2 py-0.5"
          >
            {medicines.map((med) => {
              const active = med.id === selectedDetailMedicine.id;
              return (
                <Pressable
                  key={med.id}
                  onPress={() => {
                    setDetailMedicineId(med.id);
                    void recordRecentMedicine(med.id);
                  }}
                  className={`min-h-[46px] px-4 rounded-full border items-center justify-center ${
                    active
                      ? 'bg-primary border-primary'
                      : 'bg-surface border-surface-border'
                  }`}
                >
                  <Text className="text-base font-bold text-navy">
                    {med.brandName}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <MedicineDetailContent
            medicine={selectedDetailMedicine}
            patientAllergies={patientAllergies}
          />

          <PrimaryButton
            label="Find Doctors for This Condition"
            icon={<Stethoscope size={20} color={THEME_COLORS.navy} />}
            onPress={() =>
              router.push({
                pathname: '/(patient)/doctors',
                params: { disease: selectedDetailMedicine.relatedCondition },
              })
            }
          />
        </View>
      ) : null}

      {/* TAB 3: MEDICINE COMPARISON & INTERACTION CHECKER */}
      {activeTab === 'checker' && compatibility && medA && medB ? (
        <View className="gap-3">
          <SurfaceCard className="bg-allergy-bg border-allergy-border gap-2">
            <View className="flex-row items-center justify-between gap-2">
              <View className="flex-row items-center gap-2 flex-1">
                <AlertOctagon size={20} color={THEME_COLORS.warningText} />
                <Text className="text-base font-bold text-allergy-text">
                  Cross-Checking Your Saved Allergies
                </Text>
              </View>
              <Pressable onPress={() => router.push('/(patient)/profile')}>
                <Text className="text-base font-bold text-navy underline">
                  Edit
                </Text>
              </Pressable>
            </View>
            <Text className="text-base text-allergy-text font-medium">
              {patientAllergies.length > 0
                ? patientAllergies.join('  •  ')
                : 'No allergies saved in Profile'}
            </Text>
          </SurfaceCard>

          <SurfaceCard className="gap-3">
            <View className="flex-row items-center gap-2">
              <Sparkles size={20} color={THEME_COLORS.primaryDark} />
              <Text className="text-lg font-bold text-navy">
                Compare &amp; Check Two Medicines
              </Text>
            </View>

            <View className="gap-2">
              <Text className="text-base font-semibold text-ink">
                Medicine 1: {medA.brandName}
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerClassName="flex-row gap-2"
              >
                {medicines.map((med) => {
                  const active = med.id === medAId;
                  return (
                    <Pressable
                      key={`a-${med.id}`}
                      onPress={() => setMedAId(med.id)}
                      className={`min-h-[44px] px-3.5 rounded-full border items-center justify-center ${
                        active
                          ? 'bg-navy border-navy'
                          : 'bg-canvas border-surface-border'
                      }`}
                    >
                      <Text
                        className={`text-base font-semibold ${
                          active ? 'text-white' : 'text-ink'
                        }`}
                      >
                        {med.brandName}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            <View className="gap-2 pt-1">
              <Text className="text-base font-semibold text-ink">
                Medicine 2: {medB.brandName}
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerClassName="flex-row gap-2"
              >
                {medicines.map((med) => {
                  const active = med.id === medBId;
                  return (
                    <Pressable
                      key={`b-${med.id}`}
                      onPress={() => setMedBId(med.id)}
                      className={`min-h-[44px] px-3.5 rounded-full border items-center justify-center ${
                        active
                          ? 'bg-primary border-primary'
                          : 'bg-canvas border-surface-border'
                      }`}
                    >
                      <Text className="text-base font-bold text-ink">
                        {med.brandName}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          </SurfaceCard>

          <SurfaceCard
            className={`gap-3.5 ${
              compatibility.status === 'safe'
                ? 'bg-mint border-primary-border'
                : compatibility.status === 'caution'
                  ? 'bg-soft-orange-bg border-soft-orange-border'
                  : 'bg-allergy-bg border-allergy-border'
            }`}
          >
            <View className="flex-row items-center justify-between gap-2">
              <View
                style={{ borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4 }}
                className={
                  compatibility.severity.startsWith('Severe')
                    ? 'bg-red-700'
                    : compatibility.severity.startsWith('Moderate')
                      ? 'bg-amber-700'
                      : compatibility.severity.startsWith('Mild')
                        ? 'bg-slate-700'
                        : 'bg-primary-dark'
                }
              >
                <Text className="text-xs font-extrabold text-white">
                  {compatibility.severity === 'None'
                    ? 'Severity: None Flagged'
                    : `Severity: ${compatibility.severity}`}
                </Text>
              </View>

              <View className="flex-row bg-white/80 border border-surface-border rounded-lg p-0.5 gap-1">
                <Pressable
                  onPress={() => setMedLang('en')}
                  className={`px-2 py-0.5 rounded-md ${
                    medLang === 'en' ? 'bg-navy' : 'bg-transparent'
                  }`}
                >
                  <Text
                    className={`text-xs font-bold ${
                      medLang === 'en' ? 'text-white' : 'text-navy'
                    }`}
                  >
                    EN
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setMedLang('hi')}
                  className={`px-2 py-0.5 rounded-md ${
                    medLang === 'hi' ? 'bg-navy' : 'bg-transparent'
                  }`}
                >
                  <Text
                    className={`text-xs font-bold ${
                      medLang === 'hi' ? 'text-white' : 'text-navy'
                    }`}
                  >
                    हिंदी
                  </Text>
                </Pressable>
              </View>
            </View>

            <View className="flex-row items-center justify-between gap-2">
              <View className="flex-row items-center gap-2 flex-1">
                {compatibility.status === 'safe' ? (
                  <ShieldCheck size={24} color={THEME_COLORS.primaryDark} />
                ) : (
                  <AlertTriangle
                    size={24}
                    color={
                      compatibility.status === 'caution'
                        ? THEME_COLORS.softOrangeText
                        : THEME_COLORS.warningText
                    }
                  />
                )}
                <Text
                  className={`text-xl font-bold flex-1 ${
                    compatibility.status === 'safe'
                      ? 'text-primary-dark'
                      : compatibility.status === 'caution'
                        ? 'text-soft-orange-text'
                        : 'text-allergy-text'
                  }`}
                >
                  {compatibility.headline}
                </Text>
              </View>
              <Text className="text-lg font-bold text-navy">
                {compatibility.score}/100
              </Text>
            </View>

            <View className="h-3.5 w-full rounded-full bg-white/80 overflow-hidden border border-surface-border">
              <View
                style={{
                  width: `${compatibility.score}%`,
                  backgroundColor:
                    compatibility.status === 'safe'
                      ? '#16C6B1'
                      : compatibility.status === 'caution'
                        ? '#FFB86B'
                        : '#DC2626',
                }}
                className="h-full rounded-full"
              />
            </View>

            <Text className="text-base text-ink leading-6">
              {compatibility.explanation}
            </Text>

            <View className="bg-surface rounded-xl p-3.5 gap-2 border border-surface-border">
              <Text className="text-base font-bold text-navy">
                Verification &amp; Guidance
              </Text>
              {compatibility.tips.map((tip, idx) => (
                <View key={idx} className="flex-row items-start gap-2">
                  <View className="pt-1">
                    <CheckCircle2 size={16} color={THEME_COLORS.primaryDark} />
                  </View>
                  <Text className="flex-1 text-base text-ink leading-6">
                    {tip}
                  </Text>
                </View>
              ))}
            </View>
          </SurfaceCard>

          <SurfaceCard className="gap-3">
            <Text className="text-lg font-bold text-navy">
              Side-by-Side Medicine Comparison
            </Text>
            <Text className="text-base text-soft-orange-text bg-soft-orange-bg border border-soft-orange-border rounded-xl p-3 leading-6">
              Never assume two medicines are interchangeable without a doctor or pharmacist verifying your dose and diagnosis.
            </Text>

            {(
              [
                {
                  label: 'Active Ingredients',
                  left: medA.genericSalt,
                  right: medB.genericSalt,
                },
                {
                  label: 'Dosage Form',
                  left: medA.dosageForm,
                  right: medB.dosageForm,
                },
                {
                  label: 'Approved Uses',
                  left: medA.whatItCures[0] ?? 'Information not verified',
                  right: medB.whatItCures[0] ?? 'Information not verified',
                },
                {
                  label: 'Key Contraindication',
                  left: medA.whoCannotConsume[0] ?? 'Information not verified',
                  right: medB.whoCannotConsume[0] ?? 'Information not verified',
                },
                {
                  label: 'Common Side Effect',
                  left: medA.commonSideEffects[0] ?? 'Information not verified',
                  right: medB.commonSideEffects[0] ?? 'Information not verified',
                },
                {
                  label: 'Key Interaction',
                  left: medA.drugInteractions[0] ?? 'Information not verified',
                  right: medB.drugInteractions[0] ?? 'Information not verified',
                },
              ] as const
            ).map((row) => (
              <View
                key={row.label}
                className="bg-canvas border border-surface-border rounded-xl p-3 gap-2"
              >
                <Text className="text-base font-bold text-navy">
                  {row.label}
                </Text>
                <View className="flex-row gap-2.5">
                  <View className="flex-1 bg-surface border border-surface-border rounded-lg p-2.5">
                    <Text className="text-base font-bold text-navy">
                      {medA.brandName}
                    </Text>
                    <Text className="text-base text-slate-700 mt-0.5 leading-5">
                      {row.left}
                    </Text>
                  </View>
                  <View className="flex-1 bg-surface border border-surface-border rounded-lg p-2.5">
                    <Text className="text-base font-bold text-primary-dark">
                      {medB.brandName}
                    </Text>
                    <Text className="text-base text-slate-700 mt-0.5 leading-5">
                      {row.right}
                    </Text>
                  </View>
                </View>
              </View>
            ))}
          </SurfaceCard>
        </View>
      ) : null}
      <MedicineScannerModal
        visible={scannerVisible}
        onClose={() => setScannerVisible(false)}
      />
    </ScreenContainer>
  );
}
