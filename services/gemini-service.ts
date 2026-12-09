import AsyncStorage from '@react-native-async-storage/async-storage';

import { FALLBACK_MEDICINES } from '@/lib/medicines';
import {
  callGeminiWithFallback,
  extractJsonObject,
} from './gemini-client';

export type MedicineLanguage = 'en' | 'hi';

export interface UniversalMedicineInsight {
  medicine_name: string;
  generic_salt: string;
  drug_class: string;
  cures_and_treats: string[];
  must_not_consume: {
    allergies: string[];
    medical_conditions: string[];
    pregnancy_and_age_warnings: string[];
    avoid_mixing_with: string[];
  };
  how_to_take: string;
  common_side_effects: string[];
  is_valid_medicine: boolean;
}

export interface MedicineLookupResponse {
  result: UniversalMedicineInsight | null;
  fromCache: boolean;
  usedGemini: boolean;
  error: string | null;
}

function normalizeCacheKey(query: string, lang: MedicineLanguage): string {
  const normalized = query
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `medchoice_med_cache_${normalized}_${lang}`;
}

function buildLocalCatalogFallback(
  query: string,
  lang: MedicineLanguage
): UniversalMedicineInsight | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;

  const matched = FALLBACK_MEDICINES.find(
    (m) =>
      m.brandName.toLowerCase().includes(q) ||
      m.genericSalt.toLowerCase().includes(q) ||
      q.includes(m.brandName.toLowerCase().split(' ')[0])
  );
  if (!matched) return null;

  if (lang === 'hi') {
    return {
      medicine_name: matched.brandName,
      generic_salt: matched.genericSalt,
      drug_class: matched.category,
      cures_and_treats: matched.whatItCures,
      must_not_consume: {
        allergies: matched.whoCannotConsume.slice(0, 2),
        medical_conditions: matched.whoCannotConsume.slice(2),
        pregnancy_and_age_warnings: matched.precautions.slice(0, 2),
        avoid_mixing_with: matched.drugInteractions.slice(0, 3),
      },
      how_to_take:
        matched.precautions[0] ||
        'डॉक्टर या फार्मासिस्ट की सलाह के अनुसार भोजन के बाद पानी के साथ लें।',
      common_side_effects: matched.commonSideEffects,
      is_valid_medicine: true,
    };
  }

  return {
    medicine_name: matched.brandName,
    generic_salt: matched.genericSalt,
    drug_class: matched.category,
    cures_and_treats: matched.whatItCures,
    must_not_consume: {
      allergies: matched.whoCannotConsume.slice(0, 2),
      medical_conditions: matched.whoCannotConsume.slice(2),
      pregnancy_and_age_warnings: matched.precautions.slice(0, 2),
      avoid_mixing_with: matched.drugInteractions.slice(0, 3),
    },
    how_to_take:
      matched.precautions[0] ||
      matched.summary ||
      'Take as directed by your doctor or on the medicine pack label.',
    common_side_effects: matched.commonSideEffects,
    is_valid_medicine: true,
  };
}

export async function lookupAnyMedicineWithGemini(
  rawQuery: string,
  language: MedicineLanguage = 'en'
): Promise<MedicineLookupResponse> {
  const query = rawQuery.trim();
  if (!query) {
    return {
      result: null,
      fromCache: false,
      usedGemini: false,
      error: 'Please enter a medicine name or generic salt to search.',
    };
  }

  const cacheKey = normalizeCacheKey(query, language);

  // 1. Return instantaneous AsyncStorage cached result when available
  try {
    const cachedRaw = await AsyncStorage.getItem(cacheKey);
    if (cachedRaw) {
      const parsed = JSON.parse(cachedRaw) as UniversalMedicineInsight;
      if (parsed && parsed.medicine_name) {
        return {
          result: parsed,
          fromCache: true,
          usedGemini: true,
          error: null,
        };
      }
    }
  } catch {
    // Ignore cache read error and proceed to Gemini
  }

  const apiKey = process.env.EXPO_PUBLIC_GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const localHit = buildLocalCatalogFallback(query, language);
    if (localHit) {
      return {
        result: localHit,
        fromCache: false,
        usedGemini: false,
        error: null,
      };
    }
    return {
      result: null,
      fromCache: false,
      usedGemini: false,
      error:
        'MEDCHOICE live clinical database is temporarily unreachable. Please check your connection and try again.',
    };
  }

  try {
    const languageRule =
      language === 'hi'
        ? 'Write ALL descriptive text values (drug_class, cures_and_treats, must_not_consume arrays, how_to_take, common_side_effects) in simple, everyday Hindi (Devanagari script) that non-technical Indian families can easily read. Keep medicine_name and generic_salt clear with English/Latin generic salt included.'
        : 'Write ALL descriptive text values in clear, simple, jargon-free English.';

    const prompt = `You are a clinical pharmacology educator for MEDCHOICE.
Identify this medicine query (it may be an Indian brand name like Dolo 650, Combiflam, Azithral 500, Pan-D, a global brand, a generic salt, or have minor spelling typos): "${query}".
If this is NOT a real medicine, vitamin/supplement, or pharmaceutical drug, set "is_valid_medicine": false.
${languageRule}

Return STRICT JSON matching this exact schema:
{
  "medicine_name": "Corrected Brand / Medicine Name",
  "generic_salt": "Exact Active Ingredients & Strengths",
  "drug_class": "Short drug category",
  "cures_and_treats": ["Simple condition 1", "Simple condition 2", "Simple condition 3"],
  "must_not_consume": {
    "allergies": ["Specific salt/excipient allergy warning"],
    "medical_conditions": ["Liver, kidney, heart, ulcer, or chronic disease restrictions"],
    "pregnancy_and_age_warnings": ["Pregnancy, breastfeeding, infant/child/elderly cautions"],
    "avoid_mixing_with": ["Key medicines or alcohol/substances to avoid mixing"]
  },
  "how_to_take": "1 concise sentence on before/after food & timing",
  "common_side_effects": ["Side effect 1", "Side effect 2", "Side effect 3"],
  "is_valid_medicine": true
}`;

    const aiRes = await callGeminiWithFallback({
      parts: [{ text: prompt }],
      useGoogleSearch: false,
      temperature: 0.15,
    });

    if (!aiRes.ok) {
      const localHit = buildLocalCatalogFallback(query, language);
      if (localHit) {
        return {
          result: localHit,
          fromCache: false,
          usedGemini: false,
          error: null,
        };
      }
      return {
        result: null,
        fromCache: false,
        usedGemini: false,
        error:
          aiRes.error === 'API key missing in app bundle'
            ? 'API key missing in app bundle'
            : aiRes.statusCode
              ? `MEDCHOICE live clinical database is temporarily unreachable (Code ${aiRes.statusCode}). Please try again.`
              : `MEDCHOICE live clinical database is temporarily unreachable (${aiRes.error}). Please try again.`,
      };
    }

    const parsed = extractJsonObject(
      aiRes.text
    ) as Partial<UniversalMedicineInsight>;
    const normalizedResult: UniversalMedicineInsight = {
      medicine_name: String(parsed.medicine_name || query),
      generic_salt: String(parsed.generic_salt || 'Consult pharmacist to verify active salt'),
      drug_class: String(parsed.drug_class || 'Medicine'),
      cures_and_treats: Array.isArray(parsed.cures_and_treats)
        ? parsed.cures_and_treats.map(String).filter(Boolean)
        : [],
      must_not_consume: {
        allergies: Array.isArray(parsed.must_not_consume?.allergies)
          ? parsed.must_not_consume.allergies.map(String).filter(Boolean)
          : [],
        medical_conditions: Array.isArray(
          parsed.must_not_consume?.medical_conditions
        )
          ? parsed.must_not_consume.medical_conditions
              .map(String)
              .filter(Boolean)
          : [],
        pregnancy_and_age_warnings: Array.isArray(
          parsed.must_not_consume?.pregnancy_and_age_warnings
        )
          ? parsed.must_not_consume.pregnancy_and_age_warnings
              .map(String)
              .filter(Boolean)
          : [],
        avoid_mixing_with: Array.isArray(
          parsed.must_not_consume?.avoid_mixing_with
        )
          ? parsed.must_not_consume.avoid_mixing_with
              .map(String)
              .filter(Boolean)
          : [],
      },
      how_to_take: String(
        parsed.how_to_take ||
          'Take strictly as advised by a qualified doctor or pharmacist.'
      ),
      common_side_effects: Array.isArray(parsed.common_side_effects)
        ? parsed.common_side_effects.map(String).filter(Boolean)
        : [],
      is_valid_medicine: parsed.is_valid_medicine !== false,
    };

    if (normalizedResult.is_valid_medicine) {
      try {
        await AsyncStorage.setItem(cacheKey, JSON.stringify(normalizedResult));
      } catch {
        // Best-effort offline cache
      }
    }

    return {
      result: normalizedResult,
      fromCache: false,
      usedGemini: true,
      error: null,
    };
  } catch {
    const localHit = buildLocalCatalogFallback(query, language);
    if (localHit) {
      return {
        result: localHit,
        fromCache: false,
        usedGemini: false,
        error: null,
      };
    }
    return {
      result: null,
      fromCache: false,
      usedGemini: false,
      error: 'Network error while searching medicine. Showing local matches below.',
    };
  }
}
