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

export type InteractionSeverity =
  | 'Severe (Avoid Combination)'
  | 'Moderate (Use With Caution / Doctor Review)'
  | 'Mild (Monitor)'
  | 'None';

export interface MedicineCompatibilityResult {
  score: number;
  status: 'safe' | 'caution' | 'warning';
  severity: InteractionSeverity;
  headline: string;
  explanation: string;
  tips: string[];
  allergyConflicts: string[];
  matchedRule?: string;
}

const ALLERGY_SYNONYMS: Record<string, string[]> = {
  penicillin: ['amoxicillin', 'clavulanic', 'clavulanate', 'augmentin', 'clavam', 'moxikind', 'ampicillin', 'piperacillin', 'beta-lactam'],
  amoxicillin: ['amoxicillin', 'clavulanic', 'augmentin', 'clavam', 'moxikind', 'penicillin'],
  beta_lactam: ['amoxicillin', 'clavulanic', 'augmentin', 'cefixime', 'ceftriaxone', 'cephalexin', 'penicillin'],
  sulfa: ['sulfamethoxazole', 'trimethoprim', 'sulfasalazine', 'cotrimoxazole', 'septran', 'bactrim'],
  paracetamol: ['paracetamol', 'acetaminophen', 'dolo', 'crocin', 'calpol', 'combiflam', 'sumo'],
  acetaminophen: ['paracetamol', 'acetaminophen', 'dolo', 'crocin', 'calpol', 'combiflam'],
  aspirin: ['aspirin', 'acetylsalicylic', 'salicylate', 'nsaid', 'ecosprin', 'disprin', 'ibuprofen', 'diclofenac'],
  macrolide: ['azithromycin', 'azithral', 'azee', 'erythromycin', 'clarithromycin'],
  nsaid: ['ibuprofen', 'diclofenac', 'naproxen', 'aceclofenac', 'ketorolac', 'piroxicam', 'combiflam', 'brufen', 'voveran', 'aspirin', 'ecosprin', 'nimesulide'],
  ibuprofen: ['ibuprofen', 'combiflam', 'brufen', 'nsaid'],
  diclofenac: ['diclofenac', 'voveran', 'volini', 'nsaid'],
  antihistamine: ['cetirizine', 'levocetirizine', 'fexofenadine', 'okacet', 'cetzine', 'allegra', 'montair'],
};

const COMMON_BRAND_SALT_HINTS: Record<string, string> = {
  dolo: 'paracetamol acetaminophen',
  crocin: 'paracetamol acetaminophen',
  calpol: 'paracetamol acetaminophen',
  combiflam: 'ibuprofen paracetamol acetaminophen nsaid',
  brufen: 'ibuprofen nsaid',
  voveran: 'diclofenac nsaid',
  ecosprin: 'aspirin acetylsalicylic acid nsaid antiplatelet',
  augmentin: 'amoxicillin clavulanic acid penicillin beta-lactam',
  clavam: 'amoxicillin clavulanic acid penicillin beta-lactam',
  moxikind: 'amoxicillin clavulanic acid penicillin beta-lactam',
  azithral: 'azithromycin macrolide',
  azee: 'azithromycin macrolide',
  okacet: 'cetirizine antihistamine',
  cetzine: 'cetirizine antihistamine',
  allegra: 'fexofenadine antihistamine',
  montair: 'montelukast levocetirizine antihistamine',
  'pan-d': 'pantoprazole domperidone',
  pantocid: 'pantoprazole',
  omez: 'omeprazole',
  septran: 'sulfamethoxazole trimethoprim sulfa',
  bactrim: 'sulfamethoxazole trimethoprim sulfa',
};

const SALT_GROUPS = {
  nsaid: [
    'ibuprofen',
    'diclofenac',
    'naproxen',
    'aceclofenac',
    'ketorolac',
    'piroxicam',
    'combiflam',
    'brufen',
    'aspirin',
    'ecosprin',
  ],
  anticoagulant: [
    'warfarin',
    'rivaroxaban',
    'apixaban',
    'dabigatran',
    'clopidogrel',
    'heparin',
    'enoxaparin',
  ],
  nitrate: [
    'nitroglycerin',
    'isosorbide',
    'glyceryl trinitrate',
    'sorbitrate',
  ],
  pde5: ['sildenafil', 'tadalafil', 'vardenafil', 'avanafil'],
  paracetamol: ['paracetamol', 'acetaminophen', 'dolo', 'crocin', 'calpol', 'combiflam'],
  alcoholHepatotoxic: [
    'paracetamol',
    'acetaminophen',
    'amoxicillin',
    'clavulanic',
    'atorvastatin',
    'rosuvastatin',
    'isoniazid',
    'methotrexate',
  ],
  macrolide: ['azithromycin', 'azithral', 'erythromycin', 'clarithromycin'],
  domperidone: ['domperidone', 'pan-d', 'pantocid dsr', 'vomistop'],
  calcium: ['calcium', 'shelcal', 'cipcal'],
  antibioticAffectedByCalcium: [
    'azithromycin',
    'azithral',
    'ciprofloxacin',
    'levofloxacin',
    'ofloxacin',
    'doxycycline',
    'tetracycline',
    'amoxicillin',
    'augmentin',
  ],
  sedatingAntihistamine: ['cetirizine', 'levocetirizine', 'chlorpheniramine', 'hydroxyzine', 'diphenhydramine'],
};

function matchesAnySalt(haystack: string, keywords: string[]): boolean {
  const lower = haystack.toLowerCase();
  return keywords.some((kw) => lower.includes(kw));
}

function normalizedPrimarySalt(med: Medicine): string {
  return med.genericSalt
    .toLowerCase()
    .replace(/\b\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|%)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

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
      .filter(([key, list]) => clean.includes(key.replace('_', ' ')) || clean.includes(key) || list.some((s) => clean.includes(s)))
      .flatMap(([, list]) => list);

    const terms = Array.from(new Set([clean, ...synonyms]));
    if (terms.some((term) => haystack.includes(term))) {
      hits.push(`${med.brandName} (${med.genericSalt}) conflicts with "${allergy}"`);
    }
  }
  return hits;
}

export function checkDoctorPrescriptionAllergy(
  meds: { name: string; medicineId?: string; genericSalt?: string }[],
  allergies: string[]
): string | null {
  if (!Array.isArray(allergies) || allergies.length === 0 || meds.length === 0) {
    return null;
  }

  for (const med of meds) {
    const medLower = med.name.trim().toLowerCase();
    const catalogItem = FALLBACK_MEDICINES.find(
      (m) =>
        m.id === med.medicineId ||
        m.brandName.toLowerCase() === medLower ||
        m.genericSalt.toLowerCase().includes(medLower)
    );
    const brandHintSalts = Object.entries(COMMON_BRAND_SALT_HINTS)
      .filter(([brand]) => medLower.includes(brand))
      .map(([, saltText]) => saltText)
      .join(' ');

    const haystack = [
      med.name,
      med.genericSalt ?? '',
      catalogItem?.genericSalt ?? '',
      brandHintSalts,
      catalogItem?.whoCannotConsume.join(' ') ?? '',
    ]
      .join(' ')
      .toLowerCase();

    for (const rawAllergy of allergies) {
      const clean = rawAllergy.trim().toLowerCase();
      if (!clean) continue;

      const synonyms = Object.entries(ALLERGY_SYNONYMS)
        .filter(
          ([key, list]) =>
            clean.includes(key.replace('_', ' ')) ||
            clean.includes(key) ||
            list.some((s) => clean.includes(s))
        )
        .flatMap(([, list]) => list);

      const terms = Array.from(new Set([clean, ...synonyms]));
      if (terms.some((term) => haystack.includes(term))) {
        const saltNote =
          catalogItem?.genericSalt || med.genericSalt || brandHintSalts || 'active ingredient';
        return `${med.name} (${saltNote.trim()}) conflicts with patient's listed allergy: "${rawAllergy.trim()}".`;
      }
    }
  }

  return null;
}

export function checkMedicineCompatibility(
  medA: Medicine,
  medB: Medicine,
  patientAllergies: string[],
  lang: 'en' | 'hi' = 'en'
): MedicineCompatibilityResult {
  const isHi = lang === 'hi';
  const textA = `${medA.brandName} ${medA.genericSalt}`.toLowerCase();
  const textB = `${medB.brandName} ${medB.genericSalt}`.toLowerCase();

  const allergyConflicts = [
    ...findAllergyConflictsForMedicine(medA, patientAllergies),
    ...findAllergyConflictsForMedicine(medB, patientAllergies),
  ];

  if (allergyConflicts.length > 0) {
    return {
      score: 12,
      status: 'warning',
      severity: 'Severe (Avoid Combination)',
      matchedRule: 'USER_ALLERGY_CONFLICT',
      headline: isHi
        ? 'गंभीर एलर्जी चेतावनी — इसे न लें'
        : 'Severe (Avoid Combination) — Allergy Conflict',
      explanation: isHi
        ? `${allergyConflicts.join('. ')}. डॉक्टर से सुरक्षित विकल्प पूछे बिना इनमें से कोई दवा न लें।`
        : `${allergyConflicts.join('. ')}. Do not take these medicines without immediate verification from your doctor.`,
      tips: isHi
        ? [
            'डॉक्टर को अपनी एलर्जी प्रोफ़ाइल दिखाएं ताकि सुरक्षित विकल्प दिया जा सके।',
            'किसी भी विकल्प को डॉक्टर की पुष्टि के बिना न बदलें।',
          ]
        : [
            'Show your saved allergy profile to your doctor for a safer alternative.',
            'Do not assume any substitute medicine is safe without medical verification.',
          ],
      allergyConflicts,
    };
  }

  const saltA = normalizedPrimarySalt(medA);
  const saltB = normalizedPrimarySalt(medB);
  const sharedParacetamol =
    matchesAnySalt(textA, SALT_GROUPS.paracetamol) &&
    matchesAnySalt(textB, SALT_GROUPS.paracetamol);

  if (medA.id === medB.id || (saltA && saltB && saltA === saltB) || sharedParacetamol) {
    return {
      score: 25,
      status: 'warning',
      severity: 'Severe (Avoid Combination)',
      matchedRule: 'DUPLICATE_ACTIVE_SALT',
      headline: isHi
        ? 'गंभीर सावधानी — दोहरी समान सॉल्ट (Duplicate Salt)'
        : 'Severe (Avoid Combination) — Duplicate Active Salt',
      explanation: isHi
        ? `${medA.brandName} और ${medB.brandName} दोनों में समान सक्रिय तत्व (${medA.genericSalt}) मौजूद हैं। एक साथ लेने से ओवरडोज़ और लिवर/अंगों पर अतिरिक्त दबाव का खतरा बढ़ता है।`
        : `${medA.brandName} and ${medB.brandName} share overlapping active salts (${medA.genericSalt}). Taking duplicate active ingredients raises the risk of overdose and organ toxicity.`,
      tips: isHi
        ? [
            'समान सॉल्ट वाली दो दवाएँ एक साथ न लें।',
            'यदि दोनों लिखी गई हैं तो तुरंत डॉक्टर या फार्मासिस्ट से पुष्टि करें।',
          ]
        : [
            'Avoid taking two medicines containing the same active salt together.',
            'Confirm with your doctor or pharmacist before doubling any dose.',
          ],
      allergyConflicts: [],
    };
  }

  const isNitratePde5 =
    (matchesAnySalt(textA, SALT_GROUPS.nitrate) &&
      matchesAnySalt(textB, SALT_GROUPS.pde5)) ||
    (matchesAnySalt(textB, SALT_GROUPS.nitrate) &&
      matchesAnySalt(textA, SALT_GROUPS.pde5));

  if (isNitratePde5) {
    return {
      score: 10,
      status: 'warning',
      severity: 'Severe (Avoid Combination)',
      matchedRule: 'NITRATE_PDE5_INTERACTION',
      headline: isHi
        ? 'गंभीर अंतःक्रिया — नाइट्रेट + PDE5 (लगातार न लें)'
        : 'Severe (Avoid Combination) — Nitrates + PDE5 Inhibitor',
      explanation: isHi
        ? `${medA.brandName} और ${medB.brandName} एक साथ लेने से ब्लड प्रेशर खतरनाक स्तर तक गिर सकता है। इस संयोजन से पूरी तरह बचें।`
        : `Combining ${medA.brandName} and ${medB.brandName} can cause a dangerous, life-threatening drop in blood pressure. Avoid taking these together.`,
      tips: isHi
        ? [
            'इमरजेंसी की स्थिति में डॉक्टर को सभी वर्तमान दवाओं के नाम तुरंत बताएं।',
            'इस संयोजन को डॉक्टर की प्रत्यक्ष सलाह के बिना कभी न लें।',
          ]
        : [
            'Never combine nitrates and PDE5 inhibitors within 24–48 hours of each other.',
            'Consult your cardiologist or prescribing physician for safe alternatives.',
          ],
      allergyConflicts: [],
    };
  }

  const isNsaidAnticoagulant =
    (matchesAnySalt(textA, SALT_GROUPS.nsaid) &&
      matchesAnySalt(textB, SALT_GROUPS.anticoagulant)) ||
    (matchesAnySalt(textB, SALT_GROUPS.nsaid) &&
      matchesAnySalt(textA, SALT_GROUPS.anticoagulant));

  if (isNsaidAnticoagulant) {
    return {
      score: 18,
      status: 'warning',
      severity: 'Severe (Avoid Combination)',
      matchedRule: 'NSAID_ANTICOAGULANT_BLEEDING',
      headline: isHi
        ? 'गंभीर अंतःक्रिया — रक्तस्राव का बढ़ा जोखिम'
        : 'Severe (Avoid Combination) — NSAID + Blood Thinner',
      explanation: isHi
        ? `${medA.brandName} और ${medB.brandName} साथ लेने से पेट और शरीर में गंभीर रक्तस्राव (bleeding) का जोखिम काफी बढ़ जाता है।`
        : `Taking an NSAID alongside an anticoagulant or antiplatelet (${medA.brandName} + ${medB.brandName}) significantly raises internal and gastrointestinal bleeding risk.`,
      tips: isHi
        ? [
            'डॉक्टर की सलाह के बिना दर्द निवारक NSAID दवा और खून पतला करने वाली दवा साथ न लें।',
            'गहरे रंग का मल, चक्कर या असामान्य रक्तस्राव होने पर तुरंत डॉक्टर से मिलें।',
          ]
        : [
            'Avoid combining NSAID painkillers with blood thinners unless closely supervised by your doctor.',
            'Watch for signs of bleeding such as dark stools, bruising, or dizziness.',
          ],
      allergyConflicts: [],
    };
  }

  const isMacrolideDomperidone =
    (matchesAnySalt(textA, SALT_GROUPS.macrolide) &&
      matchesAnySalt(textB, SALT_GROUPS.domperidone)) ||
    (matchesAnySalt(textB, SALT_GROUPS.macrolide) &&
      matchesAnySalt(textA, SALT_GROUPS.domperidone));

  if (isMacrolideDomperidone) {
    return {
      score: 52,
      status: 'caution',
      severity: 'Moderate (Use With Caution / Doctor Review)',
      matchedRule: 'MACROLIDE_DOMPERIDONE_QT',
      headline: isHi
        ? 'मध्यम सावधानी — डॉक्टर की समीक्षा ज़रूरी'
        : 'Moderate (Use With Caution / Doctor Review)',
      explanation: isHi
        ? `${medA.brandName} और ${medB.brandName} एक साथ लेने पर कुछ रोगियों में दिल की धड़कन (QT interval) की संवेदनशीलता बढ़ सकती है।`
        : `${medA.brandName} and ${medB.brandName} together require medical review because macrolides with domperidone can increase heart-rhythm (QT) sensitivity in some patients.`,
      tips: isHi
        ? [
            'दोनों दवाएँ एक ही समय पर शुरू करने से पहले अपने डॉक्टर से पुष्टि करें।',
            'चक्कर आने या दिल की धड़कन तेज होने पर तुरंत चिकित्सकीय सलाह लें।',
          ]
        : [
            'Confirm with your doctor before taking both in the same treatment plan.',
            'Report any dizziness, fainting, or palpitations immediately.',
          ],
      allergyConflicts: [],
    };
  }

  const bothNsaid =
    matchesAnySalt(textA, SALT_GROUPS.nsaid) &&
    matchesAnySalt(textB, SALT_GROUPS.nsaid);

  if (bothNsaid) {
    return {
      score: 20,
      status: 'warning',
      severity: 'Severe (Avoid Combination)',
      matchedRule: 'DUPLICATE_NSAID_CLASS',
      headline: isHi
        ? 'गंभीर सावधानी — दोहरी NSAID दर्द निवारक दवाएँ'
        : 'Severe (Avoid Combination) — Duplicate NSAID Painkillers',
      explanation: isHi
        ? `${medA.brandName} और ${medB.brandName} दोनों NSAID वर्ग की दवाएँ हैं। एक साथ लेने से पेट में अल्सर, रक्तस्राव और किडनी पर दबाव का जोखिम बढ़ता है।`
        : `${medA.brandName} and ${medB.brandName} are both NSAIDs. Combining two NSAIDs raises stomach bleeding and kidney injury risk without added benefit.`,
      tips: isHi
        ? [
            'डॉक्टर की स्पष्ट सलाह के बिना दो NSAID दवाएँ साथ न लें।',
            'पेट में जलन, काला मल या सूजन होने पर डॉक्टर से मिलें।',
          ]
        : [
            'Do not take two NSAID painkillers together unless explicitly directed by a doctor.',
            'Consult your pharmacist about single-agent alternatives.',
          ],
      allergyConflicts: [],
    };
  }

  const isParacetamolAnticoagulant =
    (matchesAnySalt(textA, SALT_GROUPS.paracetamol) &&
      matchesAnySalt(textB, SALT_GROUPS.anticoagulant)) ||
    (matchesAnySalt(textB, SALT_GROUPS.paracetamol) &&
      matchesAnySalt(textA, SALT_GROUPS.anticoagulant));

  if (isParacetamolAnticoagulant) {
    return {
      score: 62,
      status: 'caution',
      severity: 'Moderate (Use With Caution / Doctor Review)',
      matchedRule: 'ANTICOAGULANT_PARACETAMOL_INR',
      headline: isHi
        ? 'मध्यम सावधानी — नियमित उपयोग पर INR / थक्के की निगरानी'
        : 'Moderate (Use With Caution) — Monitor Blood Clotting',
      explanation: isHi
        ? `${medA.brandName} और ${medB.brandName} साथ में कई दिनों तक लेने से खून पतला करने वाली दवा का असर (INR) बढ़ सकता है।`
        : `Repeated or high doses of Paracetamol with an anticoagulant (${medA.brandName} + ${medB.brandName}) can raise INR and bleeding tendency over several days.`,
      tips: isHi
        ? [
            'आवश्यकता पड़ने पर कम खुराक और सीमित समय तक ही उपयोग करें।',
            'नियमित लेने की जरूरत हो तो अपने डॉक्टर से INR जांच पूछें।',
          ]
        : [
            'Keep Paracetamol at the lowest effective dose and consult your doctor if needed for more than 2–3 days.',
          ],
      allergyConflicts: [],
    };
  }

  const isCalciumAntibiotic =
    (matchesAnySalt(textA, SALT_GROUPS.calcium) &&
      matchesAnySalt(textB, SALT_GROUPS.antibioticAffectedByCalcium)) ||
    (matchesAnySalt(textB, SALT_GROUPS.calcium) &&
      matchesAnySalt(textA, SALT_GROUPS.antibioticAffectedByCalcium));

  if (isCalciumAntibiotic) {
    return {
      score: 64,
      status: 'caution',
      severity: 'Moderate (Use With Caution / Doctor Review)',
      matchedRule: 'CALCIUM_ANTIBIOTIC_SPACING',
      headline: isHi
        ? 'मध्यम सावधानी — समय का अंतराल रखें (2 घंटे)'
        : 'Moderate (Use With Caution / Doctor Review) — Spacing Required',
      explanation: isHi
        ? `${medA.brandName} और ${medB.brandName} एक साथ निगलने से कैल्शियम एंटीबायोटिक के अवशोषण को कम कर सकता है।`
        : `${medA.brandName} and ${medB.brandName} require timing separation because calcium supplements can reduce antibiotic absorption when swallowed together.`,
      tips: isHi
        ? [
            'कैल्शियम और एंटीबायोटिक के बीच कम से कम 2 से 3 घंटे का अंतर रखें।',
            'सही खुराक समय की पुष्टि अपने डॉक्टर या फार्मासिस्ट से करें।',
          ]
        : [
            'Keep at least a 2–3 hour gap between Calcium and your antibiotic.',
            'Verify the exact daily schedule with your doctor or pharmacist.',
          ],
      allergyConflicts: [],
    };
  }

  const hasAlcoholHepaticRisk =
    matchesAnySalt(textA, SALT_GROUPS.alcoholHepatotoxic) ||
    matchesAnySalt(textB, SALT_GROUPS.alcoholHepatotoxic);

  const hasSedationRisk =
    matchesAnySalt(textA, SALT_GROUPS.sedatingAntihistamine) ||
    matchesAnySalt(textB, SALT_GROUPS.sedatingAntihistamine);

  if (hasAlcoholHepaticRisk || hasSedationRisk) {
    return {
      score: 76,
      status: 'caution',
      severity: 'Mild (Monitor)',
      matchedRule: hasAlcoholHepaticRisk
        ? 'HEPATIC_ALCOHOL_MONITOR'
        : 'SEDATION_MONITOR',
      headline: isHi
        ? 'हल्की सावधानी — निगरानी और परहेज़ रखें'
        : 'Mild (Monitor) — Lifestyle & Hepatic Precaution',
      explanation: isHi
        ? `${medA.brandName} और ${medB.brandName} के बीच कोई गंभीर सीधी प्रतिक्रिया नहीं मिली, लेकिन लिवर की सुरक्षा और नींद/सुस्ती से बचने के लिए शराब से दूर रहें और लक्षणों की निगरानी करें।`
        : `No high-risk direct drug conflict was flagged between ${medA.brandName} and ${medB.brandName}, however monitor for drowsiness or liver strain and avoid alcohol completely during treatment.`,
      tips: isHi
        ? [
            'दवा चलने के दौरान शराब (alcohol) से पूरी तरह बचें।',
            'यदि पहले से लिवर रोग या अत्यधिक सुस्ती हो तो डॉक्टर से सलाह लें।',
          ]
        : [
            'Avoid alcohol completely to protect liver health and prevent excess drowsiness.',
            'Consult your doctor if you have pre-existing liver or kidney conditions.',
          ],
      allergyConflicts: [],
    };
  }

  return {
    score: 90,
    status: 'safe',
    severity: 'None',
    matchedRule: 'NO_DIRECT_RULE_HIT',
    headline: isHi
      ? 'कोई ज्ञात प्रत्यक्ष अंतःक्रिया नहीं मिली'
      : 'No Known Direct Salt Interaction Found',
    explanation: isHi
      ? `हमारे क्लिनिकल नियम इंजन में ${medA.brandName} और ${medB.brandName} के बीच कोई प्रत्यक्ष टकराव नहीं मिला। फिर भी व्यक्तिगत स्वास्थ्य स्थिति के अनुसार डॉक्टर से पुष्टि करें।`
      : `In our deterministic salt rule check, no direct conflict was flagged between ${medA.brandName} and ${medB.brandName}. Personal health factors still require professional verification.`,
    tips: isHi
      ? [
          'भोजन से पहले या बाद की सही समय-सारणी का पालन करें।',
          'अपने डॉक्टर की सलाह के बिना कोई भी दवा न बदलें।',
        ]
      : [
          'Follow each medicine’s meal timing (before vs. after food) carefully.',
          'Never assume medicines are interchangeable without confirming with your doctor.',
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
