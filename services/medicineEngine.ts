import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  callGeminiWithFallback,
  extractJsonObject,
} from './gemini-client';
import {
  FALLBACK_MEDICINES,
  type Medicine,
  searchMedicinesUniversal,
} from './medicines';

export { callGeminiWithFallback, extractJsonObject };

export type VerdictLanguage = 'en' | 'hi';

export interface MedicineVerdictAdditionalInfo {
  prescriptionRequired: string;
  dosageForm: string;
  commonSideEffects: string;
  storage: string;
}

export interface MedicineVerdict {
  found: boolean;
  medicineName: string;
  activeSalt: string;
  allergyWarning: string | null;
  treats: string[];
  avoidIf: string[];
  manufacturer: string;
  expiryOrBestBefore: string;
  howToUse: string;
  additionalInfo: MedicineVerdictAdditionalInfo;
}

export interface MedicineEngineResponse {
  verdict: MedicineVerdict | null;
  source: 'gemini_live' | 'gemini_vision' | 'cache' | 'database_fallback';
  error: string | null;
}

const DEFAULT_TEXT_EXPIRY =
  'Check printed date on strip/pack (typically 24 months from mfg)';

function buildCacheKey(
  query: string,
  lang: VerdictLanguage,
  allergies: string[]
): string {
  const normQ = query
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const normA = allergies
    .map((a) => a.trim().toLowerCase())
    .filter(Boolean)
    .sort()
    .join('_');
  return `medchoice_verdict_v2_${normQ}_${lang}_${normA || 'none'}`;
}

export function computeLocalAllergyWarning(
  medicineName: string,
  activeSalt: string,
  avoidIf: string[],
  userAllergies: string[]
): string | null {
  const cleanAllergies = userAllergies.map((a) => a.trim()).filter(Boolean);
  if (cleanAllergies.length === 0) return null;

  const haystack = `${medicineName} ${activeSalt} ${avoidIf.join(' ')}`.toLowerCase();
  const matches = cleanAllergies.filter((allergy) =>
    haystack.includes(allergy.toLowerCase())
  );

  if (matches.length === 0) return null;
  return `Allergy Alert: "${medicineName}" (${activeSalt}) may conflict with your saved allergy profile (${matches.join(', ')}). Do not consume without a doctor's confirmation.`;
}

function normalizeVerdictPayload(
  raw: Record<string, unknown>,
  fallbackName: string,
  userAllergies: string[],
  isCameraScan: boolean
): MedicineVerdict {
  const found = raw.found !== false;
  const medicineName = String(raw.medicineName || fallbackName || 'Unknown Medicine').trim();
  const activeSalt = String(
    raw.activeSalt || 'Consult pharmacist to verify active salt'
  ).trim();

  const treats = Array.isArray(raw.treats)
    ? raw.treats.map(String).map((s) => s.trim()).filter(Boolean)
    : [];

  const avoidIf = Array.isArray(raw.avoidIf)
    ? raw.avoidIf.map(String).map((s) => s.trim()).filter(Boolean)
    : [];

  const additionalRaw =
    raw.additionalInfo && typeof raw.additionalInfo === 'object'
      ? (raw.additionalInfo as Record<string, unknown>)
      : {};

  const deterministicWarning = computeLocalAllergyWarning(
    medicineName,
    activeSalt,
    avoidIf,
    userAllergies
  );

  const modelAllergy =
    typeof raw.allergyWarning === 'string' && raw.allergyWarning.trim()
      ? raw.allergyWarning.trim()
      : null;

  const allergyWarning = deterministicWarning ?? modelAllergy;

  const rawExpiry =
    typeof raw.expiryOrBestBefore === 'string' ? raw.expiryOrBestBefore.trim() : '';
  const expiryOrBestBefore = rawExpiry
    ? rawExpiry
    : isCameraScan
      ? 'Expiry date not clearly visible in photo — inspect the strip foil edge before taking.'
      : DEFAULT_TEXT_EXPIRY;

  return {
    found,
    medicineName,
    activeSalt,
    allergyWarning,
    treats:
      treats.length > 0
        ? treats
        : ['Information not verified — consult a doctor or pharmacist.'],
    avoidIf:
      avoidIf.length > 0
        ? avoidIf
        : ['Anyone with a known allergy to its active salt or excipients.'],
    manufacturer: String(
      raw.manufacturer || 'Verify manufacturer printed on pack'
    ).trim(),
    expiryOrBestBefore,
    howToUse: String(
      raw.howToUse ||
        'Take only as advised by a qualified doctor or as printed on the pack label.'
    ).trim(),
    additionalInfo: {
      prescriptionRequired: String(
        additionalRaw.prescriptionRequired ||
          'Confirm Rx / OTC status with a pharmacist'
      ).trim(),
      dosageForm: String(additionalRaw.dosageForm || 'Tablet / Oral').trim(),
      commonSideEffects: String(
        additionalRaw.commonSideEffects ||
          'Mild stomach upset or drowsiness in some people'
      ).trim(),
      storage: String(
        additionalRaw.storage ||
          'Store in a cool, dry place below 30°C away from sunlight'
      ).trim(),
    },
  };
}

export function mapCatalogMedicineToVerdict(
  med: Medicine,
  userAllergies: string[]
): MedicineVerdict {
  const treats = med.whatItCures.slice(0, 4);
  const avoidIf = med.whoCannotConsume.slice(0, 5);
  const allergyWarning = computeLocalAllergyWarning(
    med.brandName,
    med.genericSalt,
    avoidIf,
    userAllergies
  );

  return {
    found: true,
    medicineName: med.brandName,
    activeSalt: med.genericSalt,
    allergyWarning,
    treats,
    avoidIf,
    manufacturer: med.manufacturer,
    expiryOrBestBefore: DEFAULT_TEXT_EXPIRY,
    howToUse:
      med.precautions[0] ||
      med.summary ||
      'Follow your doctor’s prescribed schedule and read the package label.',
    additionalInfo: {
      prescriptionRequired:
        med.prescriptionType === 'Rx Required'
          ? 'Prescription Required (Rx)'
          : 'Over-the-Counter (OTC)',
      dosageForm: med.dosageForm,
      commonSideEffects: med.commonSideEffects.slice(0, 3).join(', '),
      storage: 'Store in a cool, dry place below 30°C away from sunlight',
    },
  };
}

function buildSchemaPrompt(params: {
  mode: 'search' | 'camera';
  queryOrInstruction: string;
  userAllergies: string[];
  language: VerdictLanguage;
}): string {
  const langRule =
    params.language === 'hi'
      ? 'Write treats, avoidIf, howToUse, additionalInfo.commonSideEffects, and additionalInfo.storage in simple everyday Hindi (Devanagari script), while keeping medicineName, activeSalt, and manufacturer clear.'
      : 'Write all descriptions in clean, jargon-free plain English.';

  const expiryRule =
    params.mode === 'camera'
      ? 'Carefully inspect the image for printed EXP / Expiry / Use Before / Best Before date and place the exact date found (or "Not clearly visible on this side of strip/pack — check foil edge" if unreadable) in "expiryOrBestBefore".'
      : `Set "expiryOrBestBefore" to "${DEFAULT_TEXT_EXPIRY}".`;

  return `You are a clinical pharmacology assistant for MEDCHOICE.
${params.queryOrInstruction}
User's saved allergies: ${
    params.userAllergies.length > 0 ? params.userAllergies.join(', ') : 'None saved'
  }.
${langRule}
${expiryRule}

Return ONLY valid JSON matching this EXACT schema (no markdown fences, no commentary):
{
  "found": true,
  "medicineName": "Brand Name & Strength",
  "activeSalt": "Generic salt composition",
  "allergyWarning": "Warning ONLY if activeSalt conflicts with userAllergies, otherwise null",
  "treats": [
    "Plain-English disease or symptom 1",
    "Plain-English disease or symptom 2"
  ],
  "avoidIf": [
    "Who should not consume 1 (e.g., allergies, pregnancy, children)",
    "Who should not consume 2 (e.g., liver/kidney disease, alcohol)"
  ],
  "manufacturer": "Company / Pharmaceutical manufacturer name",
  "expiryOrBestBefore": "string",
  "howToUse": "Clear, simple instructions on how to take/apply it (e.g., with or after food, water, general adult usage)",
  "additionalInfo": {
    "prescriptionRequired": "Prescription Required (Rx) or Over-the-Counter (OTC)",
    "dosageForm": "Tablet / Capsule / Syrup / Ointment / Drops",
    "commonSideEffects": "2-3 common mild side effects in plain English",
    "storage": "e.g., Store in a cool, dry place below 30°C away from sunlight"
  }
}
If this is NOT a real medicine or the photo has no readable medicine pack/prescription, set "found": false.`;
}

const GROUNDED_SEARCH_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-4-hydrogen',
  'gemini-2.5-flash-lite',
] as const;

async function callGroundedSearch(
  apiKey: string,
  prompt: string
): Promise<
  | { ok: true; verdictText: string }
  | { ok: false; error: string; statusCode?: number }
> {
  let lastError = 'Grounded lookup unavailable';
  let lastStatus: number | undefined;

  for (const model of GROUNDED_SEARCH_MODELS) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(apiKey)}`;

      // Do NOT include responseMimeType with googleSearch (triggers HTTP 400)
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          tools: [{ googleSearch: {} }],
        }),
      });

      if (response.ok) {
        const payload = (await response.json()) as {
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string }> };
          }>;
        };
        const text = (payload.candidates?.[0]?.content?.parts ?? [])
          .map((p) => p.text ?? '')
          .join('\n')
          .trim();

        if (text) {
          return { ok: true, verdictText: text };
        }
        lastError = `Empty response from ${model}`;
        continue;
      }

      lastStatus = response.status;
      lastError = `Code ${response.status} on ${model}`;
      if (response.status === 404) {
        continue;
      }
      // On 429 / quota / other non-200 errors, stop grounded attempts and fall back immediately
      break;
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Network error';
      break;
    }
  }

  return { ok: false, error: lastError, statusCode: lastStatus };
}

export async function searchMedicineRealtime(
  rawQuery: string,
  userAllergies: string[] = [],
  language: VerdictLanguage = 'en'
): Promise<MedicineEngineResponse> {
  const query = rawQuery.trim();
  if (!query) {
    return {
      verdict: null,
      source: 'database_fallback',
      error: 'Enter a medicine brand name or generic salt to search.',
    };
  }

  const cacheKey = buildCacheKey(query, language, userAllergies);
  try {
    const cachedRaw = await AsyncStorage.getItem(cacheKey);
    if (cachedRaw) {
      const parsed = JSON.parse(cachedRaw) as MedicineVerdict;
      if (parsed && parsed.medicineName) {
        return { verdict: parsed, source: 'cache', error: null };
      }
    }
  } catch {
    // Ignore cache miss
  }

  const prompt = buildSchemaPrompt({
    mode: 'search',
    queryOrInstruction: `Identify and verify this medicine query (could be a newly launched 2025–2026 brand, Indian brand like Tofajak, Dolo 650, Combiflam, Pan-D, a global brand, generic salt, or have minor typos): "${query}". Return ONLY a raw JSON object starting with { and ending with } with NO markdown fences.`,
    userAllergies,
    language,
  });

  const apiKey = process.env.EXPO_PUBLIC_GEMINI_API_KEY?.trim();
  let lastErrMsg = 'API key missing in app bundle';
  let lastErrCode: number | undefined;
  let parsedSuccessfully = false;

  if (apiKey) {
    // 1. Primary Call: Grounded Live Search (tools: [{ googleSearch: {} }], no responseMimeType)
    const groundedRes = await callGroundedSearch(apiKey, prompt);
    if (groundedRes.ok) {
      try {
        const jsonObj = extractJsonObject(groundedRes.verdictText);
        const verdict = normalizeVerdictPayload(
          jsonObj,
          query,
          userAllergies,
          false
        );
        parsedSuccessfully = true;
        if (verdict.found) {
          void AsyncStorage.setItem(cacheKey, JSON.stringify(verdict)).catch(
            () => {}
          );
        }
        return { verdict, source: 'gemini_live', error: null };
      } catch {
        // Malformed grounded text -> proceed seamlessly to ungrounded fallback
      }
    } else {
      lastErrMsg = groundedRes.error;
      lastErrCode = groundedRes.statusCode;
    }

    // 2. Automatic Ungrounded JSON Fallback (gemini-2.5-flash with responseMimeType: application/json)
    const fallbackRes = await callGeminiWithFallback({
      parts: [{ text: prompt }],
      useGoogleSearch: false,
      temperature: 0.1,
    });

    if (fallbackRes.ok) {
      try {
        const jsonObj = extractJsonObject(fallbackRes.text);
        const verdict = normalizeVerdictPayload(
          jsonObj,
          query,
          userAllergies,
          false
        );
        parsedSuccessfully = true;
        if (verdict.found) {
          void AsyncStorage.setItem(cacheKey, JSON.stringify(verdict)).catch(
            () => {}
          );
        }
        return { verdict, source: 'gemini_live', error: null };
      } catch {
        parsedSuccessfully = false;
      }
    } else {
      lastErrMsg = fallbackRes.error;
      lastErrCode = fallbackRes.statusCode;
    }
  }

  // 3. Offline local catalog + RxNorm/OpenFDA fallback
  const qLower = query.toLowerCase();
  const localExact = FALLBACK_MEDICINES.find(
    (m) =>
      m.brandName.toLowerCase().includes(qLower) ||
      m.genericSalt.toLowerCase().includes(qLower)
  );
  if (localExact) {
    const verdict = mapCatalogMedicineToVerdict(localExact, userAllergies);
    return { verdict, source: 'database_fallback', error: null };
  }

  try {
    const universal = await searchMedicinesUniversal(query, 'medicine');
    if (universal.results[0]) {
      const verdict = mapCatalogMedicineToVerdict(
        universal.results[0],
        userAllergies
      );
      return { verdict, source: 'database_fallback', error: null };
    }
  } catch {
    // Ignore fallback network failure
  }

  return {
    verdict: null,
    source: 'gemini_live',
    error: !apiKey
      ? 'API key missing in app bundle'
      : parsedSuccessfully
        ? 'Could not parse medicine information. Please refine the name and try again.'
        : lastErrCode
          ? `MEDCHOICE live clinical database is temporarily unreachable (Code ${lastErrCode}). Please try again.`
          : `MEDCHOICE live clinical database is temporarily unreachable (${lastErrMsg}). Please try again.`,
  };
}

export async function identifyMedicineFromImage(
  base64Image: string,
  mimeType = 'image/jpeg',
  userAllergies: string[] = [],
  language: VerdictLanguage = 'en'
): Promise<MedicineEngineResponse> {
  if (!base64Image) {
    return {
      verdict: null,
      source: 'gemini_vision',
      error: 'No image data provided.',
    };
  }

  const prompt = buildSchemaPrompt({
    mode: 'camera',
    queryOrInstruction:
      'Inspect this photo of a medicine strip, bottle, carton, or doctor prescription. Identify the medicine brand, strength, generic active salt, manufacturer, and printed Expiry / Best Before date.',
    userAllergies,
    language,
  });

  const aiRes = await callGeminiWithFallback({
    parts: [
      { text: prompt },
      {
        inlineData: {
          mimeType,
          data: base64Image,
        },
      },
    ],
    useGoogleSearch: false,
    temperature: 0.1,
  });

  if (aiRes.ok) {
    try {
      const jsonObj = extractJsonObject(aiRes.text);
      const verdict = normalizeVerdictPayload(
        jsonObj,
        'Scanned Medicine',
        userAllergies,
        true
      );
      return { verdict, source: 'gemini_vision', error: null };
    } catch {
      return {
        verdict: null,
        source: 'gemini_vision',
        error: 'Could not read medicine details clearly from the photo.',
      };
    }
  }

  return {
    verdict: null,
    source: 'gemini_vision',
    error:
      aiRes.error === 'API key missing in app bundle'
        ? 'API key missing in app bundle'
        : aiRes.statusCode
          ? `Unable to scan medicine label cleanly right now (Code ${aiRes.statusCode}). Please take a closer photo or pick a sample below.`
          : 'Unable to scan medicine label cleanly right now. Please take a closer photo or pick a sample below.',
  };
}
