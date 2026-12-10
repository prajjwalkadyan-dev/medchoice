import AsyncStorage from '@react-native-async-storage/async-storage';
import { scopedUserKey } from '@/lib/local-store';

import {
  extractJsonObject,
  invokeMedchoiceAi,
} from './gemini-client';
import {
  FALLBACK_MEDICINES,
  type Medicine,
  searchMedicinesUniversal,
} from './medicines';

export { extractJsonObject, invokeMedchoiceAi };

export type VerdictLanguage = 'en' | 'hi';

export interface MedicineVerdictAdditionalInfo {
  prescriptionRequired: string;
  dosageForm: string;
  commonSideEffects: string;
  storage: string;
}

export interface MedicineAlternativeItem {
  name: string;
  salt: string;
  strength: string;
  manufacturer: string;
  isGeneric: boolean;
}

export interface MedicineVerdict {
  found: boolean;
  unreadable?: boolean;
  unreadableReason?: string | null;
  brandName?: string;
  genericSalt?: string;
  strength?: string;
  dosageForm?: string;
  rxOrOtc?: string;
  medicineName: string;
  activeSalt: string;
  allergyWarning: string | null;
  treats: string[];
  avoidIf: string[];
  manufacturer: string;
  expiryOrBestBefore: string;
  howToUse: string;
  alternatives?: MedicineAlternativeItem[];
  dataSource?: string;
  lastUpdated?: string;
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
  allergies: string[],
  userId?: string | null
): string | null {
  if (!userId?.trim()) return null;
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
  return scopedUserKey(
    userId,
    `verdict_${normQ}_${lang}_${normA || 'none'}`
  );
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

function splitSaltAndStrength(
  rawSalt: string,
  fallbackName: string
): { salt: string; strength: string } {
  const source = rawSalt || fallbackName;
  const strengthMatch = source.match(
    /\b\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|%)(?:\s*(?:\+|\/)\s*\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|%))?/i
  );
  const strength = strengthMatch ? strengthMatch[0].trim() : 'See pack label';
  const salt = rawSalt
    .replace(
      /\b\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|%)(?:\s*(?:\+|\/)\s*\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|%))?/gi,
      ''
    )
    .replace(/\s{2,}/g, ' ')
    .replace(/\(\s*\)/g, '')
    .trim();
  return {
    salt: salt || rawSalt || 'Consult pharmacist to verify active salt',
    strength,
  };
}

function buildFallbackAlternatives(
  salt: string,
  strength: string,
  brandName: string
): MedicineAlternativeItem[] {
  const lower = `${salt} ${brandName}`.toLowerCase();
  if (lower.includes('paracetamol') || lower.includes('acetaminophen')) {
    return [
      {
        name: 'Paracetamol IP (Jan Aushadhi / Generic)',
        salt: 'Paracetamol',
        strength: strength || '650 mg',
        manufacturer: 'BPPI / Generic',
        isGeneric: true,
      },
      {
        name: 'Calpol 650 / Crocin 650',
        salt: 'Paracetamol',
        strength: strength || '650 mg',
        manufacturer: 'GSK / Haleon',
        isGeneric: false,
      },
    ];
  }
  if (lower.includes('pantoprazole') && lower.includes('domperidone')) {
    return [
      {
        name: 'Pantoprazole + Domperidone Generic SR',
        salt: 'Pantoprazole + Domperidone',
        strength: strength || '40 mg + 30 mg',
        manufacturer: 'Jan Aushadhi / Generic',
        isGeneric: true,
      },
      {
        name: 'Pantocid DSR',
        salt: 'Pantoprazole + Domperidone',
        strength: strength || '40 mg + 30 mg',
        manufacturer: 'Sun Pharma',
        isGeneric: false,
      },
    ];
  }
  if (lower.includes('amoxicillin') || lower.includes('clavulan')) {
    return [
      {
        name: 'Co-Amoxiclav Generic 625',
        salt: 'Amoxicillin + Clavulanic Acid',
        strength: strength || '500 mg + 125 mg',
        manufacturer: 'Standard Generic',
        isGeneric: true,
      },
      {
        name: 'Moxikind-CV 625',
        salt: 'Amoxicillin + Clavulanic Acid',
        strength: strength || '500 mg + 125 mg',
        manufacturer: 'Mankind Pharma',
        isGeneric: false,
      },
    ];
  }
  if (lower.includes('cetirizine')) {
    return [
      {
        name: 'Cetirizine Hydrochloride IP Generic',
        salt: 'Cetirizine',
        strength: strength || '10 mg',
        manufacturer: 'BPPI / Generic',
        isGeneric: true,
      },
      {
        name: 'Cetzine / Okacet 10',
        salt: 'Cetirizine',
        strength: strength || '10 mg',
        manufacturer: 'GSK / Cipla',
        isGeneric: false,
      },
    ];
  }
  if (lower.includes('azithromycin')) {
    return [
      {
        name: 'Azithromycin IP Generic',
        salt: 'Azithromycin',
        strength: strength || '500 mg',
        manufacturer: 'Standard Generic',
        isGeneric: true,
      },
      {
        name: 'Azee 500',
        salt: 'Azithromycin',
        strength: strength || '500 mg',
        manufacturer: 'Cipla',
        isGeneric: false,
      },
    ];
  }
  if (lower.includes('calcium') || lower.includes('vitamin d3')) {
    return [
      {
        name: 'Calcium + Vitamin D3 Generic',
        salt: 'Calcium Carbonate + Vitamin D3',
        strength: strength || '500 mg + 250 IU',
        manufacturer: 'BPPI / Generic',
        isGeneric: true,
      },
      {
        name: 'Cipcal 500',
        salt: 'Calcium Carbonate + Vitamin D3',
        strength: strength || '500 mg + 250 IU',
        manufacturer: 'Cipla',
        isGeneric: false,
      },
    ];
  }
  return [];
}

function normalizeVerdictPayload(
  raw: Record<string, unknown>,
  fallbackName: string,
  userAllergies: string[],
  isCameraScan: boolean
): MedicineVerdict {
  const unreadable = raw.unreadable === true;
  const found = !unreadable && raw.found !== false;
  const unreadableReason =
    typeof raw.unreadableReason === 'string' && raw.unreadableReason.trim()
      ? raw.unreadableReason.trim()
      : unreadable
        ? 'The label text is blurry, glared, or missing active salt details. Hold the strip flat in bright light and retake the photo.'
        : null;

  const medicineName = String(raw.medicineName || fallbackName || 'Unknown Medicine').trim();
  const activeSalt = String(
    raw.activeSalt || 'Consult pharmacist to verify active salt'
  ).trim();
  const parsed = splitSaltAndStrength(activeSalt, medicineName);
  const brandName = String(
    raw.brandName ||
      medicineName
        .replace(/\s+\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|%).*$/i, '')
        .trim() ||
      medicineName
  ).trim();
  const genericSalt = String(raw.genericSalt || parsed.salt).trim();
  const strength = String(raw.strength || parsed.strength).trim();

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

  const dosageForm = String(
    raw.dosageForm || additionalRaw.dosageForm || 'Tablet / Oral'
  ).trim();
  const rxRaw = String(
    raw.rxOrOtc ||
      additionalRaw.prescriptionRequired ||
      'Confirm Rx / OTC status with a pharmacist'
  ).trim();
  const rxOrOtc = /\botc\b|over-the-counter/i.test(rxRaw)
    ? 'OTC — Over-the-Counter'
    : /\brx\b|prescription/i.test(rxRaw)
      ? 'Rx — Prescription Required'
      : rxRaw;

  const rawAlternatives = Array.isArray(raw.alternatives)
    ? raw.alternatives
        .map((item: any) => ({
          name: String(item?.name || '').trim(),
          salt: String(item?.salt || genericSalt).trim(),
          strength: String(item?.strength || strength).trim(),
          manufacturer: String(item?.manufacturer || 'Standard Generic').trim(),
          isGeneric: Boolean(item?.isGeneric),
        }))
        .filter((item: MedicineAlternativeItem) => item.name.length > 0)
        .slice(0, 4)
    : [];

  const alternatives =
    rawAlternatives.length > 0
      ? rawAlternatives
      : buildFallbackAlternatives(genericSalt, strength, brandName);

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
    unreadable,
    unreadableReason,
    brandName,
    genericSalt,
    strength,
    dosageForm,
    rxOrOtc,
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
    alternatives,
    dataSource: String(
      raw.dataSource ||
        (isCameraScan
          ? 'MEDCHOICE Label Scanner & Pharmacology Reference'
          : 'MEDCHOICE Clinical Pharmacology Reference')
    ).trim(),
    lastUpdated: String(
      raw.lastUpdated || new Date().toISOString().slice(0, 10)
    ).trim(),
    additionalInfo: {
      prescriptionRequired: rxOrOtc,
      dosageForm,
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
  const parsed = splitSaltAndStrength(med.genericSalt, med.brandName);
  const brandName = med.brandName
    .replace(/\s+\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|%).*$/i, '')
    .trim();
  const rxOrOtc =
    med.prescriptionType === 'Rx Required'
      ? 'Rx — Prescription Required'
      : 'OTC — Over-the-Counter';

  return {
    found: true,
    unreadable: false,
    unreadableReason: null,
    brandName: brandName || med.brandName,
    genericSalt: parsed.salt,
    strength: parsed.strength,
    dosageForm: med.dosageForm,
    rxOrOtc,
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
    alternatives: buildFallbackAlternatives(
      parsed.salt,
      parsed.strength,
      med.brandName
    ),
    dataSource: med.verifiedLabel || 'MEDCHOICE Verified Medicine Catalog',
    lastUpdated: '2026-12-10',
    additionalInfo: {
      prescriptionRequired: rxOrOtc,
      dosageForm: med.dosageForm,
      commonSideEffects: med.commonSideEffects.slice(0, 3).join(', '),
      storage: 'Store in a cool, dry place below 30°C away from sunlight',
    },
  };
}

export async function searchMedicineRealtime(
  rawQuery: string,
  userAllergies: string[] = [],
  language: VerdictLanguage = 'en',
  userId?: string | null
): Promise<MedicineEngineResponse> {
  const query = rawQuery.trim();
  if (!query) {
    return {
      verdict: null,
      source: 'database_fallback',
      error: 'Enter a medicine brand name or generic salt to search.',
    };
  }

  const cacheKey = buildCacheKey(query, language, userAllergies, userId);
  if (cacheKey) {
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
  }

  let lastErrMsg =
    'MEDCHOICE live clinical database is temporarily unreachable. Please check your connection and try again.';
  let lastErrCode: number | undefined;
  let parsedSuccessfully = false;

  const edgeRes = await invokeMedchoiceAi<Record<string, unknown>>(
    'medicine_search',
    {
      query,
      userAllergies,
      language,
      schema: 'verdict',
    }
  );

  if (edgeRes.ok) {
    try {
      const verdict = normalizeVerdictPayload(
        edgeRes.data,
        query,
        userAllergies,
        false
      );
      parsedSuccessfully = true;
      if (verdict.found && cacheKey) {
        void AsyncStorage.setItem(cacheKey, JSON.stringify(verdict)).catch(
          () => {}
        );
      }
      return { verdict, source: 'gemini_live', error: null };
    } catch {
      parsedSuccessfully = false;
    }
  } else {
    lastErrMsg = edgeRes.error;
    lastErrCode = edgeRes.statusCode;
  }

  // Offline local catalog + RxNorm/OpenFDA fallback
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
    error: parsedSuccessfully
      ? 'Could not parse medicine information. Please refine the name and try again.'
      : lastErrCode === 401
        ? lastErrMsg
        : lastErrCode
          ? `MEDCHOICE live clinical database is temporarily unreachable (Code ${lastErrCode}). Please try again.`
          : lastErrMsg,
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

  const edgeRes = await invokeMedchoiceAi<Record<string, unknown>>(
    'scan_label',
    {
      base64Image,
      mimeType,
      userAllergies,
      language,
      mode: 'verdict',
    }
  );

  if (edgeRes.ok) {
    try {
      const verdict = normalizeVerdictPayload(
        edgeRes.data,
        'Scanned Medicine',
        userAllergies,
        true
      );
      const looksUncertain =
        verdict.unreadable ||
        !verdict.found ||
        !verdict.genericSalt ||
        /unknown medicine|scanned medicine|consult pharmacist/i.test(
          `${verdict.medicineName} ${verdict.activeSalt}`
        );
      if (looksUncertain) {
        return {
          verdict: {
            ...verdict,
            found: false,
            unreadable: true,
            unreadableReason:
              verdict.unreadableReason ||
              'The medicine strip or label was too blurry, glared, or cropped to confirm the active salt reliably. Hold the pack flat in bright light and retake the photo.',
          },
          source: 'gemini_vision',
          error: null,
        };
      }
      return { verdict, source: 'gemini_vision', error: null };
    } catch {
      return {
        verdict: {
          ...normalizeVerdictPayload(
            { found: false, unreadable: true },
            'Scanned Medicine',
            userAllergies,
            true
          ),
          unreadable: true,
          unreadableReason:
            'Could not read the active salt or brand name clearly from the photo. Please hold the medicine strip flat in bright light and try again.',
        },
        source: 'gemini_vision',
        error: null,
      };
    }
  }

  return {
    verdict: null,
    source: 'gemini_vision',
    error:
      edgeRes.statusCode === 401
        ? edgeRes.error
        : edgeRes.statusCode
          ? `Unable to scan medicine label cleanly right now (Code ${edgeRes.statusCode}). Please take a closer photo or pick a sample below.`
          : 'Unable to scan medicine label cleanly right now. Please take a closer photo or pick a sample below.',
  };
}
