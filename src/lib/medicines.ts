import { readJsonStore } from '@/lib/local-store';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';

export type PrescriptionType = 'OTC' | 'Rx Required';

export type MedicineCategoryChip =
  | 'All'
  | 'Fever & Pain'
  | 'Acidity & Gas'
  | 'Cold & Allergy'
  | 'Antibiotic';

export const MEDICINE_FILTER_CHIPS: MedicineCategoryChip[] = [
  'All',
  'Fever & Pain',
  'Acidity & Gas',
  'Cold & Allergy',
  'Antibiotic',
];

export interface ActiveIngredientDetail {
  name: string;
  role: string;
}

export interface Medicine {
  id: string;
  brandName: string;
  genericSalt: string;
  dosageForm: string;
  manufacturer: string;
  category: string;
  prescriptionType: PrescriptionType;
  summary: string;
  purposeExplanation: string;
  relatedCondition: string;
  whatItCures: string[];
  howItWorks: string[];
  activeIngredients: ActiveIngredientDetail[];
  whoCannotConsume: string[];
  commonSideEffects: string[];
  seriousSideEffects: string[];
  drugInteractions: string[];
  precautions: string[];
  sideEffectsAndTips: string[];
  verifiedLabel: string;
}

export const FALLBACK_MEDICINES: Medicine[] = [
  {
    id: 'dolo-650',
    brandName: 'Dolo 650',
    genericSalt: 'Paracetamol 650 mg',
    dosageForm: 'Oral Tablet',
    manufacturer: 'Micro Labs Ltd (Sample Reference)',
    category: 'Fever & Pain',
    prescriptionType: 'OTC',
    summary: 'Relieves fever, headache, toothache, and everyday body aches.',
    purposeExplanation:
      'Dolo 650 is an analgesic (pain reliever) and antipyretic (fever reducer) commonly used for short-term relief of fever and mild-to-moderate pain.',
    relatedCondition: 'Fever',
    whatItCures: [
      'High or mild fever from viral flu or seasonal colds',
      'Tension headaches, mild migraine, and sinus discomfort',
      'Body aches, joint soreness, and mild toothache',
    ],
    howItWorks: [
      'Acts on the brain’s temperature-regulating center to bring down fever.',
      'Reduces chemical pain signals (prostaglandins) in the nervous system.',
    ],
    activeIngredients: [
      {
        name: 'Paracetamol (Acetaminophen) 650 mg',
        role: 'Reduces fever and relieves mild-to-moderate pain',
      },
    ],
    whoCannotConsume: [
      'People with known allergy to Paracetamol (Acetaminophen)',
      'Patients with severe active liver disease or acute liver failure',
      'Do not combine with other cold or pain tablets that already contain Paracetamol',
    ],
    commonSideEffects: [
      'Mild stomach upset or nausea (usually reduced when taken after food)',
    ],
    seriousSideEffects: [
      'Yellowing of eyes/skin or dark urine (signs of liver strain from excess dose)',
      'Rare severe skin rash, hives, or swelling of face/lips',
    ],
    drugInteractions: [
      'Other Paracetamol-containing cold/flu syrups (risk of accidental overdose)',
      'Regular high doses with blood thinners (e.g., Warfarin) require doctor monitoring',
      'Heavy alcohol intake increases liver risk',
    ],
    precautions: [
      'Pregnancy & Breastfeeding: Generally used short-term under doctor advice; confirm exact dose with your obstetrician.',
      'Liver / Kidney Conditions: Use lower total daily dose only with physician approval.',
      'Leave at least 4 to 6 hours between doses; do not exceed 4 tablets in 24 hours.',
    ],
    sideEffectsAndTips: [
      'Take after a light meal or with a full glass of water',
      'Leave at least 4 to 6 hours between two doses; do not exceed 4 tablets in 24 hours',
    ],
    verifiedLabel: 'Educational sample reference — verify pack insert & doctor advice',
  },
  {
    id: 'pan-d',
    brandName: 'Pan-D',
    genericSalt: 'Pantoprazole 40 mg + Domperidone 30 mg',
    dosageForm: 'Sustained-Release Capsule',
    manufacturer: 'Alkem Laboratories (Sample Reference)',
    category: 'Acidity & Gas',
    prescriptionType: 'Rx Required',
    summary: 'Calms stomach acid, heartburn, bloating, and morning nausea.',
    purposeExplanation:
      'Pan-D combines an acid-reducing proton pump inhibitor with a gut-motility agent to relieve acid reflux, gastritis, and associated nausea.',
    relatedCondition: 'Acidity',
    whatItCures: [
      'Acid reflux, heartburn, and sour burping (GERD)',
      'Upper stomach burning, gas, and heavy bloated feeling',
      'Nausea or vomiting linked to excess stomach acid',
    ],
    howItWorks: [
      'Pantoprazole blocks proton pumps in the stomach lining to lower acid output.',
      'Domperidone helps food move smoothly down the stomach, reducing reflux and nausea.',
    ],
    activeIngredients: [
      {
        name: 'Pantoprazole 40 mg',
        role: 'Proton pump inhibitor that lowers stomach acid production',
      },
      {
        name: 'Domperidone 30 mg (Sustained Release)',
        role: 'Improves upper gut movement and relieves nausea/bloating',
      },
    ],
    whoCannotConsume: [
      'Anyone allergic to Pantoprazole, Domperidone, or similar PPI medicines',
      'People with heart rhythm issues (QT prolongation) or moderate-to-severe liver disease',
      'Patients with stomach blockage or unexplained GI bleeding',
    ],
    commonSideEffects: [
      'Dry mouth, mild headache, or occasional dizziness',
      'Mild stomach cramps or loose stools',
    ],
    seriousSideEffects: [
      'Irregular heartbeat, palpitations, or fainting (seek immediate medical review)',
      'Severe allergic skin reaction or persistent watery diarrhea',
    ],
    drugInteractions: [
      'Antifungals (Ketoconazole) or certain antibiotics (Azithromycin/Erythromycin) may raise heart rhythm risk with Domperidone',
      'May reduce absorption of medicines that need stomach acid (e.g., some iron salts)',
    ],
    precautions: [
      'Pregnancy & Breastfeeding: Avoid self-use; consult your physician before taking.',
      'Long-Term Use: Review with your doctor if needed beyond 4 weeks.',
      'Swallow whole 30–45 minutes before breakfast; do not crush or chew.',
    ],
    sideEffectsAndTips: [
      'Swallow whole 30 to 45 minutes before breakfast on an empty stomach',
      'Do not crush or chew the capsule so the slow-release beads work properly',
    ],
    verifiedLabel: 'Educational sample reference — Rx verification required',
  },
  {
    id: 'augmentin-625',
    brandName: 'Augmentin 625',
    genericSalt: 'Amoxicillin 500 mg + Clavulanic Acid 125 mg',
    dosageForm: 'Film-Coated Tablet',
    manufacturer: 'Information not verified',
    category: 'Antibiotic',
    prescriptionType: 'Rx Required',
    summary: 'Antibiotic for bacterial throat, ear, chest, skin, and urine infections.',
    purposeExplanation:
      'Augmentin 625 is a broad-spectrum penicillin-class antibiotic prescribed strictly for confirmed or strongly suspected bacterial infections.',
    relatedCondition: 'Infection',
    whatItCures: [
      'Bacterial throat, tonsil, sinus, and middle ear infections',
      'Bacterial chest infections and certain skin/soft-tissue infections',
      'Doctor-diagnosed urinary tract infections (UTI)',
    ],
    howItWorks: [
      'Amoxicillin stops bacteria from building protective cell walls.',
      'Clavulanic Acid protects Amoxicillin from bacterial resistance enzymes.',
    ],
    activeIngredients: [
      {
        name: 'Amoxicillin 500 mg',
        role: 'Penicillin-type antibiotic targeting bacterial cell walls',
      },
      {
        name: 'Clavulanic Acid 125 mg',
        role: 'Beta-lactamase inhibitor that prevents bacterial breakdown of Amoxicillin',
      },
    ],
    whoCannotConsume: [
      'Anyone with a Penicillin or Cephalosporin antibiotic allergy',
      'People with past yellowing of eyes (jaundice) or liver reaction linked to Amoxicillin-Clavulanate',
      'Do not use for plain viral colds or flu without a doctor’s prescription',
    ],
    commonSideEffects: [
      'Loose stools, mild nausea, or stomach upset',
      'Oral or vaginal yeast irritation during/after antibiotic course',
    ],
    seriousSideEffects: [
      'Severe allergic reaction (hives, wheezing, lip/throat swelling)',
      'Severe watery or bloody diarrhea, or dark urine / jaundice',
    ],
    drugInteractions: [
      'Blood thinners (Warfarin) — may increase bleeding tendency',
      'Allopurinol — higher chance of skin rash',
      'Calcium/mineral supplements — separate dosing if advised by pharmacist',
    ],
    precautions: [
      'Pregnancy & Breastfeeding: Use only when prescribed by a qualified physician.',
      'Kidney Impairment: Dose adjustment may be needed; inform your doctor.',
      'Always finish the full prescribed duration even after symptoms improve.',
    ],
    sideEffectsAndTips: [
      'Take at the start of a meal to reduce stomach upset',
      'Finish the entire prescribed course even if you start feeling better early',
    ],
    verifiedLabel: 'Prescription-only antibiotic — medical verification required',
  },
  {
    id: 'cetirizine-10',
    brandName: 'Cetirizine 10mg',
    genericSalt: 'Cetirizine Hydrochloride 10 mg',
    dosageForm: 'Oral Tablet',
    manufacturer: 'Information not verified',
    category: 'Cold & Allergy',
    prescriptionType: 'OTC',
    summary: 'Stops sneezing, runny nose, watery eyes, and itchy skin hives.',
    purposeExplanation:
      'Cetirizine 10mg is a second-generation antihistamine that blocks allergy histamine signals to calm sneezing, itching, and hives.',
    relatedCondition: 'Allergy',
    whatItCures: [
      'Seasonal sneezing, runny nose, and itchy watery eyes',
      'Dust, pollen, or pet-triggered nasal allergies',
      'Itchy skin rashes and hives from mild allergic reactions',
    ],
    howItWorks: [
      'Blocks H1 histamine receptors in nasal passages, eyes, and skin.',
      'Reduces swelling, itching, and mucus flow triggered by allergens.',
    ],
    activeIngredients: [
      {
        name: 'Cetirizine Hydrochloride 10 mg',
        role: 'Antihistamine that calms allergy-driven histamine response',
      },
    ],
    whoCannotConsume: [
      'Anyone allergic to Cetirizine or Hydroxyzine antihistamines',
      'Patients with severe kidney failure (requires doctor-adjusted dosing)',
    ],
    commonSideEffects: [
      'Mild drowsiness, tiredness, or dry mouth',
    ],
    seriousSideEffects: [
      'Rare difficulty urinating or paradoxical restlessness',
      'Severe allergic rash or breathing tightness (seek immediate care)',
    ],
    drugInteractions: [
      'Alcohol, sleep medicines, or sedatives increase drowsiness',
      'Other antihistamines or cough syrups (avoid duplicating antihistamines)',
    ],
    precautions: [
      'Pregnancy & Breastfeeding: Consult a physician before taking.',
      'Driving / Machinery: Test your alertness first as mild drowsiness can occur.',
    ],
    sideEffectsAndTips: [
      'Best taken in the evening as it can cause mild drowsiness',
      'Avoid alcohol while taking this medicine',
    ],
    verifiedLabel: 'Educational sample reference — verify pack label',
  },
  {
    id: 'azithral-500',
    brandName: 'Azithral 500',
    genericSalt: 'Azithromycin 500 mg',
    dosageForm: 'Oral Tablet',
    manufacturer: 'Alembic Pharmaceuticals (Sample Reference)',
    category: 'Antibiotic',
    prescriptionType: 'Rx Required',
    summary: 'Once-daily antibiotic for bacterial chest, sinus, and throat infections.',
    purposeExplanation:
      'Azithral 500 is a macrolide antibiotic used for specific bacterial respiratory, sinus, and throat infections under physician supervision.',
    relatedCondition: 'Infection',
    whatItCures: [
      'Bacterial sinusitis, tonsillitis, and persistent throat infections',
      'Lower respiratory and bacterial chest infections',
      'Doctor-diagnosed skin or soft-tissue bacterial infections',
    ],
    howItWorks: [
      'Stops bacteria from manufacturing essential proteins needed to multiply.',
    ],
    activeIngredients: [
      {
        name: 'Azithromycin 500 mg',
        role: 'Macrolide antibiotic targeting bacterial protein synthesis',
      },
    ],
    whoCannotConsume: [
      'People allergic to Azithromycin, Erythromycin, or macrolide antibiotics',
      'Patients with known heart rhythm disorders (QT prolongation) or severe liver disease',
    ],
    commonSideEffects: [
      'Mild nausea, stomach cramps, or loose stools',
    ],
    seriousSideEffects: [
      'Rapid or irregular heartbeat, dizziness, or fainting',
      'Severe abdominal diarrhea or liver injury signs (dark urine, jaundice)',
    ],
    drugInteractions: [
      'Domperidone (e.g., Pan-D) — combined heart rhythm caution',
      'Aluminum/magnesium antacids — separate by at least 2 hours',
      'Blood thinners (Warfarin) — monitor clotting levels',
    ],
    precautions: [
      'Pregnancy & Breastfeeding: Use only if prescribed by a doctor.',
      'Complete the full prescribed days even if fever settles early.',
    ],
    sideEffectsAndTips: [
      'Take at the same time once each day, with or without food',
      'Keep a 2-hour gap from antacids or calcium supplements',
    ],
    verifiedLabel: 'Prescription-only antibiotic — medical verification required',
  },
  {
    id: 'shelcal-500',
    brandName: 'Shelcal 500',
    genericSalt: 'Elemental Calcium 500 mg + Vitamin D3 250 IU',
    dosageForm: 'Film-Coated Tablet',
    manufacturer: 'Torrent Pharmaceuticals (Sample Reference)',
    category: 'Fever & Pain',
    prescriptionType: 'OTC',
    summary: 'Supports strong bones, joint comfort, and daily calcium levels.',
    purposeExplanation:
      'Shelcal 500 is a mineral and vitamin supplement combining Calcium and Vitamin D3 to support bone mineralization and muscle/nerve health.',
    relatedCondition: 'Bone Health',
    whatItCures: [
      'Low dietary calcium and Vitamin D3 deficiency',
      'Bone thinning (osteopenia/osteoporosis) support',
      'Increased calcium demand in seniors or doctor-guided recovery',
    ],
    howItWorks: [
      'Provides elemental calcium to maintain bone density.',
      'Vitamin D3 helps the gut absorb calcium efficiently into the bloodstream.',
    ],
    activeIngredients: [
      {
        name: 'Elemental Calcium 500 mg (from Calcium Carbonate)',
        role: 'Primary mineral building block for bones and teeth',
      },
      {
        name: 'Vitamin D3 (Cholecalciferol) 250 IU',
        role: 'Enhances calcium absorption in the intestine',
      },
    ],
    whoCannotConsume: [
      'People with high blood calcium (hypercalcemia) or calcium kidney stones',
      'Patients with severe kidney disease unless specifically prescribed',
    ],
    commonSideEffects: [
      'Mild constipation, gas, or bloating',
    ],
    seriousSideEffects: [
      'Signs of excess calcium (extreme thirst, frequent urination, confusion)',
    ],
    drugInteractions: [
      'Antibiotics (e.g., Azithromycin, Tetracyclines) & Thyroid tablets — Calcium lowers their absorption; keep a 2-to-4-hour gap',
      'Iron supplements — take at a different meal for better absorption',
    ],
    precautions: [
      'Pregnancy & Breastfeeding: Commonly used, but confirm exact daily dose with your doctor.',
      'Drink plenty of water throughout the day to reduce constipation.',
    ],
    sideEffectsAndTips: [
      'Take right after a meal so your body absorbs calcium better',
      'Keep a 2-hour gap from iron tablets, antibiotics, or thyroid medicines',
    ],
    verifiedLabel: 'Educational sample reference — verify with your doctor',
  },
];

export interface MedicineCompatibilityResult {
  score: number;
  status: 'safe' | 'caution' | 'warning';
  headline: string;
  explanation: string;
  tips: string[];
  allergyConflicts: string[];
}

const ALLERGY_SYNONYMS: Record<string, string[]> = {
  penicillin: ['amoxicillin', 'clavulanic', 'augmentin', 'ampicillin'],
  sulfa: ['sulfamethoxazole', 'trimethoprim', 'sulfasalazine'],
  paracetamol: ['paracetamol', 'acetaminophen', 'dolo'],
  aspirin: ['aspirin', 'salicylate', 'nsaid'],
  macrolide: ['azithromycin', 'azithral', 'erythromycin'],
};

export function findAllergyConflictsForMedicine(
  med: Medicine,
  allergies: string[]
): string[] {
  const haystack = `${med.brandName} ${med.genericSalt} ${med.whoCannotConsume.join(
    ' '
  )}`.toLowerCase();

  const hits: string[] = [];
  for (const allergy of allergies) {
    const clean = allergy.trim().toLowerCase();
    if (!clean) continue;

    const synonyms = Object.entries(ALLERGY_SYNONYMS)
      .filter(([key]) => clean.includes(key))
      .flatMap(([, list]) => list);

    const terms = [clean, ...synonyms];
    if (terms.some((term) => haystack.includes(term))) {
      hits.push(`${med.brandName} conflicts with your "${allergy}" allergy`);
    }
  }
  return hits;
}

export function checkMedicineCompatibility(
  medA: Medicine,
  medB: Medicine,
  patientAllergies: string[]
): MedicineCompatibilityResult {
  const allergyConflicts = [
    ...findAllergyConflictsForMedicine(medA, patientAllergies),
    ...findAllergyConflictsForMedicine(medB, patientAllergies),
  ];

  if (allergyConflicts.length > 0) {
    return {
      score: 18,
      status: 'warning',
      headline: 'Known Allergy Conflict Warning',
      explanation: `${allergyConflicts.join(
        '. '
      )}. Do not take these medicines without immediate verification from your doctor.`,
      tips: [
        'Show your saved allergy profile to your doctor for a safer alternative.',
        'Do not assume any substitute medicine is interchangeable without medical verification.',
      ],
      allergyConflicts,
    };
  }

  const ids = new Set([medA.id, medB.id]);
  if (medA.id === medB.id) {
    return {
      score: 40,
      status: 'warning',
      headline: 'Duplicate Salt Caution',
      explanation: `You selected ${medA.brandName} twice. Taking duplicate doses of ${medA.genericSalt} increases side-effect and overdose risk.`,
      tips: ['Pick two distinct medicines to check compatibility.'],
      allergyConflicts: [],
    };
  }

  if (
    ids.has('shelcal-500') &&
    (ids.has('azithral-500') || ids.has('augmentin-625'))
  ) {
    return {
      score: 68,
      status: 'caution',
      headline: 'Possible Interaction — Spacing Required',
      explanation: `${medA.brandName} and ${medB.brandName} require timing separation because Calcium can lower antibiotic absorption if swallowed together.`,
      tips: [
        'Keep at least a 2-hour gap between Calcium (Shelcal 500) and your antibiotic.',
        'Verify exact schedule with your prescribing doctor or pharmacist.',
      ],
      allergyConflicts: [],
    };
  }

  if (ids.has('pan-d') && ids.has('azithral-500')) {
    return {
      score: 62,
      status: 'caution',
      headline: 'Possible Interaction — Doctor Verification Needed',
      explanation: `Pan-D (Domperidone) and Azithral 500 (Azithromycin) together require medical verification due to potential heart-rhythm sensitivity in some patients.`,
      tips: [
        'Confirm with your doctor before taking both in the same treatment plan.',
        'Report any dizziness or palpitations immediately.',
      ],
      allergyConflicts: [],
    };
  }

  return {
    score: 88,
    status: 'safe',
    headline: 'No Major Recorded Interaction Found',
    explanation: `In our sample reference database, no direct conflict was flagged between ${medA.brandName} and ${medB.brandName}. However, personal health factors always require professional verification.`,
    tips: [
      'Follow each medicine’s meal timing (for example, Pan-D before breakfast and Dolo 650 after food).',
      'Never assume medicines are safe or interchangeable without confirming with your doctor.',
    ],
    allergyConflicts: [],
  };
}

function normalizeStringArray(value: unknown, fallback: string[]): string[] {
  if (Array.isArray(value)) {
    const items = value
      .map((entry) => (typeof entry === 'string' ? entry.trim() : ''))
      .filter(Boolean);
    return items.length > 0 ? items : fallback;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    return value
      .split(/\n|•|;/)
      .map((part) => part.trim())
      .filter(Boolean);
  }
  return fallback;
}

function normalizeRow(row: Record<string, unknown>): Medicine {
  const rxRaw = row.prescription_type ?? row.prescriptionType ?? row.is_otc;
  let prescriptionType: PrescriptionType = 'Rx Required';
  if (rxRaw === 'OTC' || rxRaw === true) {
    prescriptionType = 'OTC';
  } else if (typeof rxRaw === 'string' && rxRaw.toLowerCase().includes('otc')) {
    prescriptionType = 'OTC';
  }

  const genericSalt = String(
    row.generic_salt ?? row.genericSalt ?? row.salt ?? 'Information not verified'
  );

  return {
    id: String(row.id ?? row.slug ?? Math.random().toString(36).slice(2)),
    brandName: String(row.brand_name ?? row.brandName ?? row.name ?? 'Medicine'),
    genericSalt,
    dosageForm: String(row.dosage_form ?? row.dosageForm ?? 'Oral Form'),
    manufacturer: String(row.manufacturer ?? 'Information not verified'),
    category: String(row.category ?? 'Fever & Pain'),
    prescriptionType,
    summary: String(
      row.summary ??
        row.purpose_summary ??
        'Tap to view full usage and safety guide.'
    ),
    purposeExplanation: String(
      row.purpose_summary ??
        row.summary ??
        'Information not verified — please consult a doctor or pharmacist.'
    ),
    relatedCondition: String(
      row.related_condition ?? row.relatedCondition ?? row.category ?? 'General'
    ),
    whatItCures: normalizeStringArray(row.what_it_cures ?? row.whatItCures, [
      'Information not verified — consult your doctor for approved uses.',
    ]),
    howItWorks: normalizeStringArray(row.how_it_works ?? row.howItWorks, [
      'Information not verified.',
    ]),
    activeIngredients: [{ name: genericSalt, role: 'Active pharmaceutical ingredient' }],
    whoCannotConsume: normalizeStringArray(
      row.who_cannot_consume ?? row.whoCannotConsume,
      ['Avoid if allergic to any listed salt or active ingredient.']
    ),
    commonSideEffects: normalizeStringArray(
      row.common_side_effects ?? row.commonSideEffects,
      ['Information not verified.']
    ),
    seriousSideEffects: normalizeStringArray(
      row.serious_side_effects ?? row.seriousSideEffects,
      ['Seek urgent medical care for breathing trouble, rash, or swelling.']
    ),
    drugInteractions: normalizeStringArray(
      row.drug_interactions ?? row.drugInteractions,
      ['Information not verified — verify all current medicines with your doctor.']
    ),
    precautions: normalizeStringArray(row.precautions, [
      'Confirm safety during pregnancy, breastfeeding, or liver/kidney conditions.',
    ]),
    sideEffectsAndTips: normalizeStringArray(
      row.side_effects_and_tips ?? row.side_effects_tips ?? row.sideEffectsAndTips,
      ['Follow the dosage guidance printed on the pack or your prescription.']
    ),
    verifiedLabel: String(
      row.verified_source ?? 'Database entry — verify with your physician'
    ),
  };
}

export async function fetchMedicines(): Promise<{
  medicines: Medicine[];
  source: 'supabase' | 'fallback';
}> {
  const cachedMap = await readJsonStore<Record<string, Medicine>>(
    'medchoice_medicine_search_cache_v1',
    {}
  );
  const cachedList = Object.values(cachedMap);

  if (!isSupabaseConfigured) {
    return {
      medicines: [...FALLBACK_MEDICINES, ...cachedList],
      source: 'fallback',
    };
  }

  try {
    const { data, error } = await supabase
      .from('medicines')
      .select('*')
      .order('brand_name', { ascending: true });

    if (error || !data || data.length === 0) {
      return {
        medicines: [...FALLBACK_MEDICINES, ...cachedList],
        source: 'fallback',
      };
    }

    return {
      medicines: data.map((row) => normalizeRow(row as Record<string, unknown>)),
      source: 'supabase',
    };
  } catch {
    return {
      medicines: [...FALLBACK_MEDICINES, ...cachedList],
      source: 'fallback',
    };
  }
}

export async function fetchMedicineById(id: string): Promise<Medicine | null> {
  const localMatch = FALLBACK_MEDICINES.find((item) => item.id === id);
  if (localMatch) return localMatch;

  const cachedMap = await readJsonStore<Record<string, Medicine>>(
    'medchoice_medicine_search_cache_v1',
    {}
  );
  if (cachedMap[id]) {
    return cachedMap[id];
  }

  if (!isSupabaseConfigured) {
    return null;
  }

  try {
    const { data, error } = await supabase
      .from('medicines')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (!error && data) {
      return normalizeRow(data as Record<string, unknown>);
    }
  } catch {
    // Fall back to null if network or table is unavailable.
  }

  return null;
}
