import { extractLabMarkersForDocument } from '@/lib/lab-explainer';
import { type HealthDocument } from '@/lib/health-locker';
import { readJsonStore, writeJsonStore } from '@/lib/local-store';
import {
  FALLBACK_MEDICINES,
  type Medicine,
  type PrescriptionType,
} from '@/lib/medicines';
import { invokeMedchoiceAi } from './gemini-client';

export type SearchMode = 'medicine' | 'disease';

export interface BrandResolution {
  matchedBrand: string;
  canonicalQuery: string;
  displaySalt: string;
  category?: string;
}

export interface MedicineSearchOutcome {
  results: Medicine[];
  source: 'local' | 'cache' | 'live_api';
  resolvedBrand?: BrandResolution | null;
  normalizedTerm?: string | null;
  apiError?: string | null;
}

const MEDICINE_CACHE_KEY = 'medchoice_medicine_search_cache_v1';
const QUERY_CACHE_KEY = 'medchoice_query_cache_v1';
const NOT_VERIFIED_TEXT =
  'Information not verified — consult a doctor or pharmacist';

/**
 * Built-in Indian Brand-to-Salt Resolver Dictionary.
 * Maps familiar Indian brand names (and Indian generic aliases like Paracetamol)
 * to OpenFDA-compatible USAN generic names for accurate global label lookup.
 */
export const INDIAN_BRAND_TO_SALT: Record<string, BrandResolution> = {
  dolo: {
    matchedBrand: 'Dolo 650',
    canonicalQuery: 'Acetaminophen',
    displaySalt: 'Paracetamol (Acetaminophen) 650 mg',
    category: 'Fever & Pain',
  },
  crocin: {
    matchedBrand: 'Crocin',
    canonicalQuery: 'Acetaminophen',
    displaySalt: 'Paracetamol (Acetaminophen)',
    category: 'Fever & Pain',
  },
  calpol: {
    matchedBrand: 'Calpol',
    canonicalQuery: 'Acetaminophen',
    displaySalt: 'Paracetamol (Acetaminophen)',
    category: 'Fever & Pain',
  },
  paracetamol: {
    matchedBrand: 'Paracetamol',
    canonicalQuery: 'Acetaminophen',
    displaySalt: 'Paracetamol (Acetaminophen)',
    category: 'Fever & Pain',
  },
  'pan-d': {
    matchedBrand: 'Pan-D',
    canonicalQuery: 'Pantoprazole',
    displaySalt: 'Pantoprazole 40 mg + Domperidone 30 mg',
    category: 'Acidity & Gas',
  },
  pand: {
    matchedBrand: 'Pan-D',
    canonicalQuery: 'Pantoprazole',
    displaySalt: 'Pantoprazole 40 mg + Domperidone 30 mg',
    category: 'Acidity & Gas',
  },
  pantocid: {
    matchedBrand: 'Pantocid',
    canonicalQuery: 'Pantoprazole',
    displaySalt: 'Pantoprazole 40 mg',
    category: 'Acidity & Gas',
  },
  omez: {
    matchedBrand: 'Omez',
    canonicalQuery: 'Omeprazole',
    displaySalt: 'Omeprazole 20 mg',
    category: 'Acidity & Gas',
  },
  gelusil: {
    matchedBrand: 'Gelusil',
    canonicalQuery: 'Simethicone',
    displaySalt: 'Aluminum Hydroxide + Magnesium Hydroxide + Simethicone',
    category: 'Acidity & Gas',
  },
  augmentin: {
    matchedBrand: 'Augmentin',
    canonicalQuery: 'Amoxicillin',
    displaySalt: 'Amoxicillin + Clavulanic Acid',
    category: 'Antibiotic',
  },
  azithral: {
    matchedBrand: 'Azithral',
    canonicalQuery: 'Azithromycin',
    displaySalt: 'Azithromycin',
    category: 'Antibiotic',
  },
  allegra: {
    matchedBrand: 'Allegra',
    canonicalQuery: 'Fexofenadine',
    displaySalt: 'Fexofenadine Hydrochloride',
    category: 'Cold & Allergy',
  },
  okacet: {
    matchedBrand: 'Okacet',
    canonicalQuery: 'Cetirizine',
    displaySalt: 'Cetirizine Hydrochloride 10 mg',
    category: 'Cold & Allergy',
  },
  'montair lc': {
    matchedBrand: 'Montair LC',
    canonicalQuery: 'Montelukast',
    displaySalt: 'Montelukast 10 mg + Levocetirizine 5 mg',
    category: 'Cold & Allergy',
  },
  montair: {
    matchedBrand: 'Montair',
    canonicalQuery: 'Montelukast',
    displaySalt: 'Montelukast Sodium',
    category: 'Cold & Allergy',
  },
  combiflam: {
    matchedBrand: 'Combiflam',
    canonicalQuery: 'Ibuprofen',
    displaySalt: 'Ibuprofen 400 mg + Paracetamol 325 mg',
    category: 'Fever & Pain',
  },
  brufen: {
    matchedBrand: 'Brufen',
    canonicalQuery: 'Ibuprofen',
    displaySalt: 'Ibuprofen',
    category: 'Fever & Pain',
  },
  shelcal: {
    matchedBrand: 'Shelcal 500',
    canonicalQuery: 'Calcium Carbonate',
    displaySalt: 'Elemental Calcium 500 mg + Vitamin D3',
    category: 'Fever & Pain',
  },
  ecosprin: {
    matchedBrand: 'Ecosprin',
    canonicalQuery: 'Aspirin',
    displaySalt: 'Aspirin (Acetylsalicylic Acid)',
    category: 'Fever & Pain',
  },
  telma: {
    matchedBrand: 'Telma',
    canonicalQuery: 'Telmisartan',
    displaySalt: 'Telmisartan',
    category: 'Fever & Pain',
  },
  glycomet: {
    matchedBrand: 'Glycomet',
    canonicalQuery: 'Metformin',
    displaySalt: 'Metformin Hydrochloride',
    category: 'Fever & Pain',
  },
  thyronorm: {
    matchedBrand: 'Thyronorm',
    canonicalQuery: 'Levothyroxine',
    displaySalt: 'Levothyroxine Sodium',
    category: 'Fever & Pain',
  },
  volini: {
    matchedBrand: 'Volini',
    canonicalQuery: 'Diclofenac',
    displaySalt: 'Diclofenac Diethylamine',
    category: 'Fever & Pain',
  },
  betadine: {
    matchedBrand: 'Betadine',
    canonicalQuery: 'Povidone-Iodine',
    displaySalt: 'Povidone-Iodine',
    category: 'Antibiotic',
  },
};

export interface SameSaltAlternative {
  id: string;
  brandName: string;
  saltAndStrength: string;
  manufacturer: string;
  approxMrp: number | null;
  referenceMrp: number | null;
  savingsPercent: number | null;
  isEstimatedReference: boolean;
  pricingNote?: string;
  isGeneric: boolean;
}

const CURATED_ALTERNATIVES: Record<
  string,
  Omit<SameSaltAlternative, 'isEstimatedReference'>[]
> = {
  'dolo-650': [
    {
      id: 'alt-calpol-650',
      brandName: 'Calpol 650',
      saltAndStrength: 'Paracetamol 650 mg',
      manufacturer: 'GSK',
      approxMrp: 31,
      referenceMrp: 34,
      savingsPercent: 9,
      isGeneric: false,
    },
    {
      id: 'alt-crocin-650',
      brandName: 'Crocin 650 Advance',
      saltAndStrength: 'Paracetamol 650 mg',
      manufacturer: 'Haleon',
      approxMrp: 32,
      referenceMrp: 34,
      savingsPercent: 6,
      isGeneric: false,
    },
    {
      id: 'alt-jan-para-650',
      brandName: 'Paracetamol IP 650 mg (Generic)',
      saltAndStrength: 'Paracetamol 650 mg',
      manufacturer: 'Jan Aushadhi / Generic',
      approxMrp: 12,
      referenceMrp: 34,
      savingsPercent: 65,
      isGeneric: true,
    },
  ],
  'pan-d': [
    {
      id: 'alt-pantocid-d',
      brandName: 'Pantocid-D SR',
      saltAndStrength: 'Pantoprazole 40 mg + Domperidone 30 mg',
      manufacturer: 'Sun Pharma',
      approxMrp: 198,
      referenceMrp: 215,
      savingsPercent: 8,
      isGeneric: false,
    },
    {
      id: 'alt-pantop-d',
      brandName: 'Pantop-D SR',
      saltAndStrength: 'Pantoprazole 40 mg + Domperidone 30 mg',
      manufacturer: 'Aristo',
      approxMrp: 165,
      referenceMrp: 215,
      savingsPercent: 23,
      isGeneric: false,
    },
    {
      id: 'alt-gen-pand',
      brandName: 'Pantoprazole + Domperidone Generic',
      saltAndStrength: 'Pantoprazole 40 mg + Domperidone 30 mg',
      manufacturer: 'Jan Aushadhi / Generic',
      approxMrp: 48,
      referenceMrp: 215,
      savingsPercent: 78,
      isGeneric: true,
    },
  ],
  'augmentin-625': [
    {
      id: 'alt-clavam-625',
      brandName: 'Clavam 625',
      saltAndStrength: 'Amoxicillin 500 mg + Clavulanic Acid 125 mg',
      manufacturer: 'Alkem',
      approxMrp: 201,
      referenceMrp: 223,
      savingsPercent: 10,
      isGeneric: false,
    },
    {
      id: 'alt-moxikind-625',
      brandName: 'Moxikind-CV 625',
      saltAndStrength: 'Amoxicillin 500 mg + Clavulanic Acid 125 mg',
      manufacturer: 'Mankind',
      approxMrp: 168,
      referenceMrp: 223,
      savingsPercent: 25,
      isGeneric: false,
    },
    {
      id: 'alt-gen-amoxclav',
      brandName: 'Amoxycillin & Clavulanate 625 Generic',
      saltAndStrength: 'Amoxicillin 500 mg + Clavulanic Acid 125 mg',
      manufacturer: 'Jan Aushadhi / Generic',
      approxMrp: 68,
      referenceMrp: 223,
      savingsPercent: 70,
      isGeneric: true,
    },
  ],
  'cetirizine-10': [
    {
      id: 'alt-okacet-10',
      brandName: 'Okacet 10',
      saltAndStrength: 'Cetirizine Hydrochloride 10 mg',
      manufacturer: 'Cipla',
      approxMrp: 19,
      referenceMrp: 24,
      savingsPercent: 21,
      isGeneric: false,
    },
    {
      id: 'alt-cetzine-10',
      brandName: 'Cetzine 10',
      saltAndStrength: 'Cetirizine Hydrochloride 10 mg',
      manufacturer: 'GSK',
      approxMrp: 21,
      referenceMrp: 24,
      savingsPercent: 13,
      isGeneric: false,
    },
    {
      id: 'alt-gen-cetirizine',
      brandName: 'Cetirizine IP 10 mg (Generic)',
      saltAndStrength: 'Cetirizine Hydrochloride 10 mg',
      manufacturer: 'Jan Aushadhi / Generic',
      approxMrp: 6,
      referenceMrp: 24,
      savingsPercent: 75,
      isGeneric: true,
    },
  ],
  'azithral-500': [
    {
      id: 'alt-azee-500',
      brandName: 'Azee 500',
      saltAndStrength: 'Azithromycin 500 mg',
      manufacturer: 'Cipla',
      approxMrp: 118,
      referenceMrp: 132,
      savingsPercent: 11,
      isGeneric: false,
    },
    {
      id: 'alt-azimax-500',
      brandName: 'Azimax 500',
      saltAndStrength: 'Azithromycin 500 mg',
      manufacturer: 'Zydus',
      approxMrp: 108,
      referenceMrp: 132,
      savingsPercent: 18,
      isGeneric: false,
    },
    {
      id: 'alt-gen-azithro',
      brandName: 'Azithromycin 500 mg (Generic)',
      saltAndStrength: 'Azithromycin 500 mg',
      manufacturer: 'Jan Aushadhi / Generic',
      approxMrp: 39,
      referenceMrp: 132,
      savingsPercent: 70,
      isGeneric: true,
    },
  ],
  'shelcal-500': [
    {
      id: 'alt-cipcal-500',
      brandName: 'Cipcal 500',
      saltAndStrength: 'Elemental Calcium 500 mg + Vitamin D3 250 IU',
      manufacturer: 'Cipla',
      approxMrp: 98,
      referenceMrp: 145,
      savingsPercent: 32,
      isGeneric: false,
    },
    {
      id: 'alt-gemcal-500',
      brandName: 'Gemcal D3',
      saltAndStrength: 'Elemental Calcium 500 mg + Vitamin D3',
      manufacturer: 'Alkem',
      approxMrp: 129,
      referenceMrp: 145,
      savingsPercent: 11,
      isGeneric: false,
    },
    {
      id: 'alt-gen-calcium',
      brandName: 'Calcium + Vitamin D3 (Generic)',
      saltAndStrength: 'Elemental Calcium 500 mg + Vitamin D3',
      manufacturer: 'Jan Aushadhi / Generic',
      approxMrp: 35,
      referenceMrp: 145,
      savingsPercent: 76,
      isGeneric: true,
    },
  ],
};

export function getSameSaltAlternatives(
  medicine: Medicine
): SameSaltAlternative[] {
  if (CURATED_ALTERNATIVES[medicine.id]) {
    return CURATED_ALTERNATIVES[medicine.id].map((item) => ({
      ...item,
      isEstimatedReference: true,
      pricingNote: 'Estimated Indian strip MRP — confirm price at pharmacy',
    }));
  }

  const salt = medicine.genericSalt || medicine.brandName;
  const baseName = salt.split('(')[0].trim();

  return [
    {
      id: `alt-gen-${medicine.id}`,
      brandName: `${baseName} (Generic Equivalent)`,
      saltAndStrength: salt,
      manufacturer: 'Jan Aushadhi / Generic',
      approxMrp: null,
      referenceMrp: null,
      savingsPercent: null,
      isEstimatedReference: false,
      pricingNote: 'Live MRP unavailable — verify printed strip MRP at pharmacy',
      isGeneric: true,
    },
    {
      id: `alt-std-${medicine.id}`,
      brandName: `${baseName} Standard Brand`,
      saltAndStrength: salt,
      manufacturer: 'Licensed Pharmacy Equivalent',
      approxMrp: null,
      referenceMrp: null,
      savingsPercent: null,
      isEstimatedReference: false,
      pricingNote: 'Confirm strength & brand equivalence with pharmacist',
      isGeneric: false,
    },
  ];
}

export function resolveIndianBrandToSalt(
  rawQuery: string
): BrandResolution | null {
  const clean = rawQuery.trim().toLowerCase();
  if (!clean) return null;

  if (INDIAN_BRAND_TO_SALT[clean]) {
    return INDIAN_BRAND_TO_SALT[clean];
  }

  for (const [key, value] of Object.entries(INDIAN_BRAND_TO_SALT)) {
    if (clean.startsWith(key) || clean.includes(key)) {
      return value;
    }
  }

  return null;
}

/* -------------------------- AsyncStorage Cache -------------------------- */

export async function loadCachedMedicines(): Promise<Record<string, Medicine>> {
  return readJsonStore<Record<string, Medicine>>(MEDICINE_CACHE_KEY, {});
}

export async function getCachedMedicineById(
  id: string
): Promise<Medicine | null> {
  const cache = await loadCachedMedicines();
  return cache[id] ?? null;
}

async function saveMedicinesToCache(items: Medicine[]): Promise<void> {
  if (items.length === 0) return;
  const current = await loadCachedMedicines();
  const next = { ...current };
  for (const item of items) {
    next[item.id] = item;
  }
  await writeJsonStore(MEDICINE_CACHE_KEY, next);
}

async function loadQueryCache(): Promise<Record<string, string[]>> {
  return readJsonStore<Record<string, string[]>>(QUERY_CACHE_KEY, {});
}

async function saveQueryCache(key: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const current = await loadQueryCache();
  await writeJsonStore(QUERY_CACHE_KEY, {
    ...current,
    [key]: ids,
  });
}

/* --------------------- Plain-Language Pointer Parser -------------------- */

function cleanRegulatoryText(raw: string): string {
  return raw
    .replace(/\b\d+(\.\d+)?\s+(INDICATIONS AND USAGE|CONTRAINDICATIONS|WARNINGS AND PRECAUTIONS|ADVERSE REACTIONS|DRUG INTERACTIONS|USE IN SPECIFIC POPULATIONS)\b/gi, '')
    .replace(/^(INDICATIONS AND USAGE|CONTRAINDICATIONS|WARNINGS AND CAUTIONS|WARNINGS|PRECAUTIONS|ADVERSE REACTIONS|DRUG INTERACTIONS|PREGNANCY|NURSING MOTHERS|ACTIVE INGREDIENT)[:\s-]*/i, '')
    .replace(/\[see\s+[^\]]+\]/gi, '')
    .replace(/\(see\s+[^)]+\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractConcisePointers(
  field: unknown,
  maxBullets = 3,
  fallbackText = NOT_VERIFIED_TEXT
): string[] {
  const rawList = Array.isArray(field)
    ? field.filter((v): v is string => typeof v === 'string')
    : typeof field === 'string'
      ? [field]
      : [];

  if (rawList.length === 0) {
    return [fallbackText];
  }

  const combined = cleanRegulatoryText(rawList.join(' '));
  if (!combined) {
    return [fallbackText];
  }

  const sentences = combined
    .split(/(?<=[.!?])\s+(?=[A-Z0-9])|(?:\s*[•●▪]\s*)/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 18 && !/^table\s+\d+/i.test(s));

  const bullets: string[] = [];
  for (const sentence of sentences) {
    const shortened =
      sentence.length > 175
        ? `${sentence.slice(0, 172).replace(/[,\s]+$/, '')}...`
        : sentence;
    if (!bullets.includes(shortened)) {
      bullets.push(shortened);
    }
    if (bullets.length >= maxBullets) break;
  }

  return bullets.length > 0 ? bullets : [fallbackText];
}

function splitSideEffects(adverseField: unknown): {
  common: string[];
  serious: string[];
} {
  const pointers = extractConcisePointers(adverseField, 5);
  if (pointers.length === 1 && pointers[0] === NOT_VERIFIED_TEXT) {
    return {
      common: [NOT_VERIFIED_TEXT],
      serious: [NOT_VERIFIED_TEXT],
    };
  }

  const seriousKeywords =
    /anaphylaxis|severe|fatal|bleeding|jaundice|liver|renal|kidney|arrhythmia|swelling|shortness of breath|stevens-johnson|toxic|suicidal|allergic/i;

  const serious: string[] = [];
  const common: string[] = [];

  for (const p of pointers) {
    if (seriousKeywords.test(p)) {
      serious.push(p);
    } else {
      common.push(p);
    }
  }

  return {
    common: common.length > 0 ? common.slice(0, 3) : [NOT_VERIFIED_TEXT],
    serious: serious.length > 0 ? serious.slice(0, 3) : [NOT_VERIFIED_TEXT],
  };
}

function slugifyId(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || `med-${Date.now()}`
  );
}

interface OpenFdaLabelResult {
  id?: string;
  indications_and_usage?: string[];
  contraindications?: string[];
  warnings_and_cautions?: string[];
  warnings?: string[];
  pregnancy_or_breast_feeding?: string[];
  pregnancy?: string[];
  adverse_reactions?: string[];
  active_ingredient?: string[];
  drug_interactions?: string[];
  dosage_and_administration?: string[];
  mechanism_of_action?: string[];
  clinical_pharmacology?: string[];
  openfda?: {
    brand_name?: string[];
    generic_name?: string[];
    substance_name?: string[];
    dosage_form?: string[];
    route?: string[];
    manufacturer_name?: string[];
    product_type?: string[];
  };
}

export function formatOpenFdaLabelToMedicine(
  label: OpenFdaLabelResult,
  brandHint?: BrandResolution | null
): Medicine {
  const fda = label.openfda ?? {};
  const rawBrand =
    brandHint?.matchedBrand ||
    fda.brand_name?.[0] ||
    fda.generic_name?.[0] ||
    'Medicine Label';
  const genericSalt =
    brandHint?.displaySalt ||
    fda.generic_name?.[0] ||
    fda.substance_name?.[0] ||
    extractConcisePointers(label.active_ingredient, 1)[0] ||
    NOT_VERIFIED_TEXT;

  const dosageForm =
    fda.dosage_form?.[0] || fda.route?.[0] || 'Oral / Standard Form';
  const manufacturer =
    fda.manufacturer_name?.[0] || 'Information not verified';

  const productType = (fda.product_type?.[0] || '').toUpperCase();
  const prescriptionType: PrescriptionType = productType.includes('OTC')
    ? 'OTC'
    : 'Rx Required';

  const whatItCures = extractConcisePointers(label.indications_and_usage, 3);
  const contraindications = extractConcisePointers(
    label.contraindications,
    2,
    ''
  ).filter(Boolean);
  const warnings = extractConcisePointers(
    label.warnings_and_cautions ?? label.warnings,
    2,
    ''
  ).filter(Boolean);
  const pregnancyNotes = extractConcisePointers(
    label.pregnancy_or_breast_feeding ?? label.pregnancy,
    1,
    ''
  ).filter(Boolean);

  const whoCannotConsume = [
    ...contraindications,
    ...warnings,
    ...pregnancyNotes,
  ].slice(0, 4);

  const { common, serious } = splitSideEffects(label.adverse_reactions);
  const drugInteractions = extractConcisePointers(label.drug_interactions, 3);
  const howItWorks = extractConcisePointers(
    label.mechanism_of_action ?? label.clinical_pharmacology,
    2
  );
  const dosageTips = extractConcisePointers(
    label.dosage_and_administration,
    2
  );

  const activeIngredientsRaw =
    fda.substance_name && fda.substance_name.length > 0
      ? fda.substance_name.slice(0, 4).map((name) => ({
          name,
          role: 'Active ingredient listed in OpenFDA drug label',
        }))
      : [
          {
            name: genericSalt,
            role: 'Active pharmaceutical ingredient',
          },
        ];

  const isCombinationProduct =
    activeIngredientsRaw.length > 1 ||
    /\+|\band\b/i.test(genericSalt);

  const combinationCaveat = isCombinationProduct
    ? 'Multi-ingredient combination product: verify every active salt individually against your allergies and existing medicines.'
    : null;

  const mergedPrecautions = [
    ...(combinationCaveat ? [combinationCaveat] : []),
    ...pregnancyNotes,
    ...warnings,
  ].slice(0, 4);

  const uniqueSlug = slugifyId(`${rawBrand}-${genericSalt}`);

  return {
    id: `fda-${uniqueSlug}`,
    brandName: rawBrand,
    genericSalt,
    dosageForm,
    manufacturer,
    category: brandHint?.category || 'Live OpenFDA',
    prescriptionType,
    summary:
      whatItCures[0] !== NOT_VERIFIED_TEXT
        ? whatItCures[0]
        : `${genericSalt} — tap to view verified label details.`,
    purposeExplanation:
      whatItCures[0] !== NOT_VERIFIED_TEXT
        ? whatItCures[0]
        : NOT_VERIFIED_TEXT,
    relatedCondition: brandHint?.category || rawBrand,
    whatItCures,
    howItWorks,
    activeIngredients: activeIngredientsRaw,
    whoCannotConsume:
      whoCannotConsume.length > 0
        ? whoCannotConsume
        : [
            'Contraindication details were incomplete in this OpenFDA label — consult a doctor or pharmacist before use.',
          ],
    commonSideEffects: common,
    seriousSideEffects: serious,
    drugInteractions,
    precautions:
      mergedPrecautions.length > 0 ? mergedPrecautions : [NOT_VERIFIED_TEXT],
    sideEffectsAndTips: dosageTips,
    verifiedLabel: isCombinationProduct
      ? 'OpenFDA Drug Label (Combination product — confirm every ingredient & dose with your doctor)'
      : 'OpenFDA Drug Label (Verify clinical dose with your doctor)',
  };
}

/* --------------------- Live RxNorm & OpenFDA Fetch ---------------------- */

async function fetchWithTimeout(url: string, timeoutMs = 8000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function resolveWithRxNorm(term: string): Promise<string | null> {
  try {
    const url = `https://rxnav.nlm.nih.gov/REST/approximateTerm.json?term=${encodeURIComponent(
      term
    )}&maxEntries=5`;
    const res = await fetchWithTimeout(url, 6000);
    if (!res.ok) return null;
    const json = (await res.json()) as {
      approximateGroup?: {
        candidate?: { name?: string; rxcui?: string; score?: string }[];
      };
    };
    const firstCandidate = json?.approximateGroup?.candidate?.find(
      (c) => typeof c.name === 'string' && c.name.trim().length > 0
    );
    if (!firstCandidate?.name) return null;

    // Extract clean ingredient/word token if RxNorm returns a multi-word dose string
    const cleaned = firstCandidate.name
      .replace(/\b\d+(\.\d+)?\s*(mg|mcg|g|ml|%)\b/gi, '')
      .replace(/\b(oral|tablet|capsule|solution|extended|release)\b/gi, '')
      .trim();
    return cleaned.split(/\s+/).slice(0, 2).join(' ') || null;
  } catch {
    return null;
  }
}

async function queryOpenFdaByDrug(
  term: string
): Promise<OpenFdaLabelResult[]> {
  const clean = term.replace(/"/g, '').trim();
  if (!clean) return [];

  const queries = [
    `openfda.generic_name:"${clean}"+openfda.brand_name:"${clean}"`,
    `openfda.generic_name:${clean.split(/\s+/)[0]}+openfda.brand_name:${clean.split(/\s+/)[0]}`,
  ];

  for (const searchExpr of queries) {
    try {
      const url = `https://api.fda.gov/drug/label.json?search=${encodeURIComponent(
        searchExpr
      )}&limit=5`;
      const res = await fetchWithTimeout(url, 8000);
      if (!res.ok) continue;
      const json = (await res.json()) as { results?: OpenFdaLabelResult[] };
      if (Array.isArray(json.results) && json.results.length > 0) {
        return json.results;
      }
    } catch {
      // Try fallback search expression or return empty.
    }
  }

  return [];
}

async function queryOpenFdaByDisease(
  symptomOrDisease: string
): Promise<OpenFdaLabelResult[]> {
  const clean = symptomOrDisease.replace(/"/g, '').trim();
  if (!clean) return [];

  const symptomAliases: Record<string, string> = {
    acidity: 'heartburn OR "acid reflux" OR gastroesophageal',
    'acidity & gas': 'heartburn OR gastroesophageal',
    fever: 'fever OR antipyretic',
    allergy: 'allergic rhinitis OR antihistamine',
    'bacterial infection': 'bacterial infections',
  };

  const expr =
    symptomAliases[clean.toLowerCase()] ?? `"${clean}"`;
  const searchExpr = `indications_and_usage:(${expr})`;

  try {
    const url = `https://api.fda.gov/drug/label.json?search=${encodeURIComponent(
      searchExpr
    )}&limit=5`;
    const res = await fetchWithTimeout(url, 8000);
    if (!res.ok) return [];
    const json = (await res.json()) as { results?: OpenFdaLabelResult[] };
    return Array.isArray(json.results) ? json.results : [];
  } catch {
    return [];
  }
}

function filterLocalCatalog(
  catalog: Medicine[],
  rawQuery: string,
  mode: SearchMode
): Medicine[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return catalog;

  return catalog.filter((item) => {
    if (mode === 'disease') {
      return (
        item.relatedCondition.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.whatItCures.some((line) => line.toLowerCase().includes(q))
      );
    }
    return (
      item.brandName.toLowerCase().includes(q) ||
      item.genericSalt.toLowerCase().includes(q) ||
      item.dosageForm.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q) ||
      item.summary.toLowerCase().includes(q)
    );
  });
}

function deduplicateMedicines(list: Medicine[]): Medicine[] {
  const seen = new Set<string>();
  const out: Medicine[] = [];
  for (const item of list) {
    const key = `${item.brandName.toLowerCase()}::${item.genericSalt.toLowerCase()}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push(item);
    }
  }
  return out;
}

/**
 * Multi-Layer Universal Medicine Search Pipeline:
 * 1. Local Verified & Cached AsyncStorage Store
 * 2. Indian Brand-to-Salt Resolver
 * 3. Live RxNorm (spelling normalization) + OpenFDA Drug Label API
 * 4. Plain-Language Pointer Formatter + Offline Cache Persistence
 */
export async function searchMedicinesUniversal(
  rawQuery: string,
  mode: SearchMode = 'medicine'
): Promise<MedicineSearchOutcome> {
  const trimmed = rawQuery.trim();
  const cachedMap = await loadCachedMedicines();
  const combinedLocal = deduplicateMedicines([
    ...FALLBACK_MEDICINES,
    ...Object.values(cachedMap),
  ]);

  if (!trimmed) {
    return {
      results: FALLBACK_MEDICINES,
      source: 'local',
    };
  }

  const resolvedBrand =
    mode === 'medicine' ? resolveIndianBrandToSalt(trimmed) : null;

  const localMatches = filterLocalCatalog(combinedLocal, trimmed, mode);
  const brandMatches = resolvedBrand
    ? filterLocalCatalog(combinedLocal, resolvedBrand.matchedBrand, 'medicine')
    : [];
  const saltMatches = resolvedBrand
    ? filterLocalCatalog(
        combinedLocal,
        resolvedBrand.canonicalQuery,
        'medicine'
      )
    : [];

  const mergedLocal = deduplicateMedicines([
    ...localMatches,
    ...brandMatches,
    ...saltMatches,
  ]);

  // If this exact query was already cached from a previous live fetch, serve fast offline!
  const queryKey = `${mode}::${trimmed.toLowerCase()}`;
  const queryCache = await loadQueryCache();
  const cachedQueryIds = queryCache[queryKey];
  if (cachedQueryIds && cachedQueryIds.length > 0) {
    const cachedHits = cachedQueryIds
      .map((id) => cachedMap[id])
      .filter((m): m is Medicine => Boolean(m));
    if (cachedHits.length > 0) {
      return {
        results: deduplicateMedicines([...mergedLocal, ...cachedHits]),
        source: 'cache',
        resolvedBrand,
      };
    }
  }

  // If query is very short (< 3 chars), avoid noisy remote calls
  if (trimmed.length < 3) {
    return {
      results: mergedLocal,
      source: 'local',
      resolvedBrand,
    };
  }

  // Live API Lookup (RxNorm normalization + OpenFDA Drug Label)
  try {
    let fdaLabels: OpenFdaLabelResult[] = [];
    let normalizedTerm: string | null = null;

    if (mode === 'disease') {
      fdaLabels = await queryOpenFdaByDisease(trimmed);
    } else {
      const targetTerm = resolvedBrand?.canonicalQuery || trimmed;
      fdaLabels = await queryOpenFdaByDrug(targetTerm);

      if (fdaLabels.length === 0) {
        normalizedTerm = await resolveWithRxNorm(targetTerm);
        if (normalizedTerm) {
          fdaLabels = await queryOpenFdaByDrug(normalizedTerm);
        }
      }
    }

    if (fdaLabels.length > 0) {
      const formatted = fdaLabels.map((lbl, idx) =>
        formatOpenFdaLabelToMedicine(lbl, idx === 0 ? resolvedBrand : null)
      );
      await saveMedicinesToCache(formatted);
      await saveQueryCache(
        queryKey,
        formatted.map((m) => m.id)
      );

      return {
        results: deduplicateMedicines([...mergedLocal, ...formatted]),
        source: 'live_api',
        resolvedBrand,
        normalizedTerm,
      };
    }

    return {
      results: mergedLocal,
      source: 'local',
      resolvedBrand,
      normalizedTerm,
    };
  } catch {
    return {
      results: mergedLocal,
      source: 'local',
      resolvedBrand,
      apiError:
        'Live medical database unreachable right now. Showing local and cached medicines.',
    };
  }
}

/* -------------------------------------------------------------------------- */
/* AI Lab Report Analyzer (Gemini 2.5 Flash + Bilingual Offline Fallback)     */
/* -------------------------------------------------------------------------- */

export interface AnalyzedLabMarker {
  parameter: string;
  value: string;
  normalRange: string;
  status: 'Normal' | 'High' | 'Low';
  explanation: string;
}

export interface ExtractedLabValue {
  testName: string;
  measuredValue: string;
  unit: string;
  referenceRange: string;
}

export interface OutOfRangeComparison {
  testName: string;
  flag: 'Normal' | 'High' | 'Low';
  comparisonNote: string;
}

export interface TerminologyGuideEntry {
  term: string;
  meaning: string;
}

export interface LabAnalysisResult {
  overallStatus: 'Normal' | 'Attention Needed';
  summary: string;
  extractedValues: ExtractedLabValue[];
  outOfRangeComparisons: OutOfRangeComparison[];
  terminologyGuide: TerminologyGuideEntry[];
  markers: AnalyzedLabMarker[];
  recommendedSpecialist: string;
  questionsForDoctor: string[];
  disclaimer: string;
  usedGemini: boolean;
}

function splitValueAndUnit(raw: string): { measuredValue: string; unit: string } {
  const clean = String(raw || '').trim();
  const match = clean.match(/^([<>~]?\s*[\d.,-]+)\s*(.*)$/);
  if (match) {
    return {
      measuredValue: match[1].trim() || clean,
      unit: match[2].trim() || '-',
    };
  }
  return { measuredValue: clean || '-', unit: '-' };
}

function buildFallbackLabAnalysis(
  input: {
    title: string;
    summaryText?: string;
    document?: HealthDocument;
  },
  language: 'en-IN' | 'hi-IN'
): LabAnalysisResult {
  const isHindi = language === 'hi-IN';

  if (input.document) {
    const extracted = extractLabMarkersForDocument(input.document);
    const markers: AnalyzedLabMarker[] = extracted.map((m) => {
      const status: 'Normal' | 'High' | 'Low' =
        m.status === 'normal'
          ? 'Normal'
          : m.testName.toLowerCase().includes('vitamin') ||
              m.recordedValue.toLowerCase().includes('low')
            ? 'Low'
            : 'High';

      return {
        parameter: m.testName,
        value: m.recordedValue,
        normalRange: m.referenceRange,
        status,
        explanation: isHindi
          ? status === 'Normal'
            ? `${m.testName} सामान्य सीमा के भीतर है।`
            : `${m.testName} सामान्य स्तर से अलग है — डॉक्टर से इस रिपोर्ट पर चर्चा करें।`
          : m.explanation,
      };
    });

    const extractedValues: ExtractedLabValue[] = markers.map((m) => {
      const parsed = splitValueAndUnit(m.value);
      return {
        testName: m.parameter,
        measuredValue: parsed.measuredValue,
        unit: parsed.unit,
        referenceRange: m.normalRange || 'Not printed',
      };
    });

    const outOfRangeComparisons: OutOfRangeComparison[] = markers.map((m) => ({
      testName: m.parameter,
      flag: m.status,
      comparisonNote: isHindi
        ? m.status === 'Normal'
          ? `मान (${m.value}) प्रयोगशाला की संदर्भ सीमा (${m.normalRange}) के भीतर है।`
          : `मान (${m.value}) प्रयोगशाला की संदर्भ सीमा (${m.normalRange}) से ${
              m.status === 'High' ? 'अधिक' : 'कम'
            } है।`
        : m.status === 'Normal'
          ? `Measured value (${m.value}) falls within the printed range (${m.normalRange}).`
          : `Measured value (${m.value}) is ${m.status.toLowerCase()} compared to the printed range (${m.normalRange}).`,
    }));

    const terminologyGuide: TerminologyGuideEntry[] = markers.map((m) => ({
      term: m.parameter,
      meaning: m.explanation,
    }));

    const hasAttention = markers.some((m) => m.status !== 'Normal');
    const specialist =
      extracted.find((m) => m.status !== 'normal')?.specialist ||
      'General Medicine';

    return {
      overallStatus: hasAttention ? 'Attention Needed' : 'Normal',
      summary: isHindi
        ? hasAttention
          ? `आपकी "${input.title}" रिपोर्ट में निकाले गए मानों में से 1–2 मान छपी हुई संदर्भ सीमा से बाहर हैं। यह कोई निदान नहीं है — कृपया अपने डॉक्टर से समीक्षा कराएं।`
          : `आपकी "${input.title}" रिपोर्ट के निकाले गए प्रमुख मान छपी हुई संदर्भ सीमा के भीतर हैं। यह केवल शैक्षिक तुलना है, चिकित्सीय निदान नहीं।`
        : hasAttention
          ? `Extracted values in "${input.title}" show ${
              markers.filter((m) => m.status !== 'Normal').length
            } marker(s) outside the printed lab reference range. This is a value comparison only — not a medical diagnosis.`
          : `All extracted markers in "${input.title}" match the printed lab reference ranges. This summary does not replace a doctor’s clinical review.`,
      extractedValues,
      outOfRangeComparisons,
      terminologyGuide,
      markers,
      recommendedSpecialist: specialist,
      questionsForDoctor: isHindi
        ? [
            'क्या इन आउट-ऑफ-रेंज मानों के लिए किसी अतिरिक्त जांच या जीवनशैली बदलाव की आवश्यकता है?',
            'क्या मुझे अगले 3 महीने में यह जांच दोबारा करानी चाहिए?',
            'मेरी वर्तमान दवाओं के साथ इनमें से कौन सा मान सबसे अधिक महत्वपूर्ण है?',
          ]
        : [
            'Do any out-of-range values require follow-up testing or dietary adjustments?',
            'When should I repeat this lab test to track my progress?',
            'How do these reference-range flags fit with my symptoms and current medicines?',
          ],
      disclaimer: isHindi
        ? 'यह केवल रिपोर्ट के मान, संदर्भ सीमा की तुलना और शब्दों का सरल अर्थ दिखाता है। यह कोई चिकित्सीय निदान या उपचार सलाह नहीं है।'
        : 'Extracted values, reference-range comparison, and terminology guide only — NOT a medical diagnosis or treatment recommendation.',
      usedGemini: false,
    };
  }

  return {
    overallStatus: 'Attention Needed',
    summary: isHindi
      ? 'मानों की तुलना: हीमोग्लोबिन संदर्भ सीमा के भीतर है, जबकि विटामिन D छपी हुई सीमा से कम है। यह केवल मानों का तुलनात्मक सारांश है — कृपया डॉक्टर से समीक्षा कराएं।'
      : 'Reference Comparison: Hemoglobin falls within the printed range, while Vitamin D is below the printed reference range. This is not a medical diagnosis.',
    extractedValues: [
      {
        testName: 'Hemoglobin',
        measuredValue: '13.6',
        unit: 'g/dL',
        referenceRange: '13.0 – 17.0 g/dL',
      },
      {
        testName: 'Vitamin D (25-OH)',
        measuredValue: '21',
        unit: 'ng/mL',
        referenceRange: '30 – 100 ng/mL',
      },
    ],
    outOfRangeComparisons: [
      {
        testName: 'Hemoglobin',
        flag: 'Normal',
        comparisonNote: isHindi
          ? 'मान (13.6 g/dL) संदर्भ सीमा (13.0 – 17.0 g/dL) के भीतर है।'
          : 'Measured value (13.6 g/dL) is within printed range (13.0 – 17.0 g/dL).',
      },
      {
        testName: 'Vitamin D (25-OH)',
        flag: 'Low',
        comparisonNote: isHindi
          ? 'मान (21 ng/mL) संदर्भ सीमा (30 – 100 ng/mL) से कम है।'
          : 'Measured value (21 ng/mL) is below printed range (30 – 100 ng/mL).',
      },
    ],
    terminologyGuide: [
      {
        term: 'Hemoglobin',
        meaning: isHindi
          ? 'लाल रक्त कोशिकाओं में मौजूद वह प्रोटीन जो शरीर में ऑक्सीजन पहुंचाता है।'
          : 'Measures oxygen-carrying protein in red blood cells.',
      },
      {
        term: 'Vitamin D (25-OH)',
        meaning: isHindi
          ? 'हड्डियों, मांसपेशियों और प्रतिरक्षा प्रणाली के स्वास्थ्य से जुड़ा प्रमुख विटामिन स्तर।'
          : 'Reflects Vitamin D stores needed for bone health, muscle function, and immunity.',
      },
    ],
    markers: [
      {
        parameter: 'Hemoglobin',
        value: '13.6 g/dL',
        normalRange: '13.0 – 17.0 g/dL',
        status: 'Normal',
        explanation: isHindi
          ? 'रक्त में ऑक्सीजन ले जाने वाले प्रोटीन का स्तर सामान्य है।'
          : 'Measures oxygen-carrying protein in red blood cells.',
      },
      {
        parameter: 'Vitamin D (25-OH)',
        value: '21 ng/mL',
        normalRange: '30 – 100 ng/mL',
        status: 'Low',
        explanation: isHindi
          ? 'हड्डियों की मजबूती और ऊर्जा के लिए विटामिन D थोड़ा कम है।'
          : 'Important for bone strength, muscle comfort, and immune support.',
      },
    ],
    recommendedSpecialist: 'General Medicine',
    questionsForDoctor: isHindi
      ? [
          'क्या मुझे विटामिन D सप्लीमेंट लेने की आवश्यकता है?',
          'धूप और आहार से इसे कैसे सुधारा जा सकता है?',
        ]
      : [
          'Should I discuss Vitamin D intake and follow-up testing at my visit?',
          'How soon should I recheck my levels?',
        ],
    disclaimer: isHindi
      ? 'यह केवल रिपोर्ट के मान, संदर्भ सीमा की तुलना और शब्दों का सरल अर्थ दिखाता है। यह कोई चिकित्सीय निदान या उपचार सलाह नहीं है।'
      : 'Extracted values, reference-range comparison, and terminology guide only — NOT a medical diagnosis or treatment recommendation.',
    usedGemini: false,
  };
}

export async function analyzeLabReport(
  input: {
    title: string;
    summaryText?: string;
    imageBase64?: string | null;
    mimeType?: string;
    document?: HealthDocument;
  },
  language: 'en-IN' | 'hi-IN' = 'en-IN'
): Promise<LabAnalysisResult> {
  const fallback = buildFallbackLabAnalysis(input, language);

  try {
    const recordedContext =
      fallback.markers.length > 0 && !input.imageBase64
        ? fallback.markers
            .map(
              (m) =>
                `${m.parameter}: ${m.value} (Normal: ${m.normalRange}, ${m.status})`
            )
            .join('; ')
        : '';

    const aiRes = await invokeMedchoiceAi<Partial<LabAnalysisResult>>(
      'analyze_report',
      {
        title: input.title,
        summaryText: input.summaryText ?? '',
        recordedContext,
        imageBase64: input.imageBase64 ?? null,
        mimeType: input.mimeType || 'image/jpeg',
        language,
      }
    );

    if (!aiRes.ok) {
      return fallback;
    }

    const parsed = aiRes.data;
    const markers = Array.isArray(parsed.markers)
      ? parsed.markers
          .filter((m) => m && m.parameter)
          .map((m) => ({
            parameter: String(m.parameter),
            value: String(m.value || 'Recorded'),
            normalRange: String(m.normalRange || 'Verify with lab'),
            status: (m.status === 'High' || m.status === 'Low'
              ? m.status
              : 'Normal') as 'Normal' | 'High' | 'Low',
            explanation: String(
              m.explanation || 'Diagnostic lab parameter recorded in report.'
            ),
          }))
      : fallback.markers;

    const finalMarkers = markers.length > 0 ? markers : fallback.markers;

    const extractedValues: ExtractedLabValue[] =
      Array.isArray(parsed.extractedValues) && parsed.extractedValues.length > 0
        ? parsed.extractedValues
            .filter((item) => item && item.testName)
            .map((item) => ({
              testName: String(item.testName),
              measuredValue: String(item.measuredValue || '-'),
              unit: String(item.unit || '-'),
              referenceRange: String(item.referenceRange || 'Not printed'),
            }))
        : finalMarkers.map((m) => {
            const split = splitValueAndUnit(m.value);
            return {
              testName: m.parameter,
              measuredValue: split.measuredValue,
              unit: split.unit,
              referenceRange: m.normalRange || 'Not printed',
            };
          });

    const outOfRangeComparisons: OutOfRangeComparison[] =
      Array.isArray(parsed.outOfRangeComparisons) &&
      parsed.outOfRangeComparisons.length > 0
        ? parsed.outOfRangeComparisons
            .filter((item) => item && item.testName)
            .map((item) => ({
              testName: String(item.testName),
              flag: (item.flag === 'High' || item.flag === 'Low'
                ? item.flag
                : 'Normal') as 'Normal' | 'High' | 'Low',
              comparisonNote: String(
                item.comparisonNote ||
                  'Compared against printed lab reference range.'
              ),
            }))
        : finalMarkers.map((m) => ({
            testName: m.parameter,
            flag: m.status,
            comparisonNote:
              m.status === 'Normal'
                ? `Measured value (${m.value}) is within printed range (${m.normalRange}).`
                : `Measured value (${m.value}) is ${m.status.toLowerCase()} compared to printed range (${m.normalRange}).`,
          }));

    const terminologyGuide: TerminologyGuideEntry[] =
      Array.isArray(parsed.terminologyGuide) && parsed.terminologyGuide.length > 0
        ? parsed.terminologyGuide
            .filter((item) => item && item.term)
            .map((item) => ({
              term: String(item.term),
              meaning: String(
                item.meaning || 'Diagnostic laboratory measurement.'
              ),
            }))
        : finalMarkers.map((m) => ({
            term: m.parameter,
            meaning: m.explanation,
          }));

    return {
      overallStatus:
        parsed.overallStatus === 'Normal' ? 'Normal' : 'Attention Needed',
      summary: parsed.summary || fallback.summary,
      extractedValues,
      outOfRangeComparisons,
      terminologyGuide,
      markers: finalMarkers,
      recommendedSpecialist:
        parsed.recommendedSpecialist || fallback.recommendedSpecialist,
      questionsForDoctor:
        Array.isArray(parsed.questionsForDoctor) &&
        parsed.questionsForDoctor.length > 0
          ? parsed.questionsForDoctor.map(String).slice(0, 4)
          : fallback.questionsForDoctor,
      disclaimer: fallback.disclaimer,
      usedGemini: true,
    };
  } catch {
    return fallback;
  }
}

/* -------------------------------------------------------------------------- */
/* AI Prescription Plain-Language Explainer (English & Hindi)                 */
/* -------------------------------------------------------------------------- */

export interface PrescriptionExplanationResult {
  ok: boolean;
  overview: string;
  medicinePointers: { name: string; plainMeaning: string; timingTip: string }[];
  followUpNote: string;
  disclaimer: string;
  usedGemini: boolean;
  error?: string;
}

export async function explainPrescriptionInSimpleLanguage(
  input: {
    prescriptionId: string;
  },
  language: 'en-IN' | 'hi-IN' = 'en-IN'
): Promise<PrescriptionExplanationResult> {
  const isHindi = language === 'hi-IN';
  const disclaimer = isHindi
    ? 'यह केवल शैक्षिक स्पष्टीकरण है — खुराक में कोई भी बदलाव अपने डॉक्टर से पूछे बिना न करें।'
    : 'Educational explanation only — never adjust prescribed doses without consulting your doctor.';

  const failResult = (error: string): PrescriptionExplanationResult => ({
    ok: false,
    overview: '',
    medicinePointers: [],
    followUpNote: '',
    disclaimer,
    usedGemini: false,
    error,
  });

  if (!input.prescriptionId?.trim()) {
    return failResult(
      isHindi
        ? 'सत्यापित प्रिस्क्रिप्शन आईडी आवश्यक है।'
        : 'A verified prescription identifier is required before generating an explanation.'
    );
  }

  try {
    const aiRes = await invokeMedchoiceAi<
      Partial<PrescriptionExplanationResult>
    >('explain_prescription', {
      prescriptionId: input.prescriptionId.trim(),
      language,
    });

    if (!aiRes.ok) {
      return failResult(
        aiRes.error ||
          (isHindi
            ? 'इस प्रिस्क्रिप्शन की व्याख्या केवल सत्यापित डॉक्टर रिकॉर्ड उपलब्ध होने पर ही संभव है।'
            : 'Prescription explanation requires an authorized, backend-verified doctor prescription.')
      );
    }

    const parsed = aiRes.data;
    const overview = String(parsed.overview || '').trim();
    const pointers = Array.isArray(parsed.medicinePointers)
      ? parsed.medicinePointers
          .map((item) => ({
            name: String(item.name || '').trim(),
            plainMeaning: String(item.plainMeaning || '').trim(),
            timingTip: String(item.timingTip || '').trim(),
          }))
          .filter((item) => item.name.length > 0)
      : [];

    if (!overview && pointers.length === 0) {
      return failResult(
        isHindi
          ? 'सत्यापित प्रिस्क्रिप्शन सारांश प्राप्त नहीं हो सका।'
          : 'Could not generate a validated explanation for this prescription right now.'
      );
    }

    return {
      ok: true,
      overview,
      medicinePointers: pointers,
      followUpNote: String(parsed.followUpNote || '').trim(),
      disclaimer,
      usedGemini: true,
    };
  } catch {
    return failResult(
      isHindi
        ? 'नेटवर्क त्रुटि — सत्यापित प्रिस्क्रिप्शन की जांच नहीं हो सकी।'
        : 'Network error while verifying prescription authorization.'
    );
  }
}
