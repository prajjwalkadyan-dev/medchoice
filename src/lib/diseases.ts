export interface DiseaseGuide {
  id: string;
  name: string;
  overview: string;
  simpleExplanation: string;
  symptoms: string[];
  causesAndRisks: string[];
  diagnostics: string[];
  treatments: string[];
  specializations: string[];
  whenToSeekCare: string[];
  linkedMedicineIds: string[];
}

export const FALLBACK_DISEASES: DiseaseGuide[] = [
  {
    id: 'viral-fever',
    name: 'Seasonal Viral Fever',
    overview:
      'A short-term rise in body temperature caused by common seasonal viral infections.',
    simpleExplanation:
      'When your immune system detects a flu or respiratory virus, it raises your body temperature to help fight it off. Most mild viral fevers settle within 3 to 5 days with rest and fluids.',
    symptoms: [
      'Body temperature above 100.4°F (38°C) with chills',
      'Fatigue, mild headache, and muscle or joint aches',
      'Sore throat, runny nose, or mild dry cough',
    ],
    causesAndRisks: [
      'Airborne droplets from seasonal flu or respiratory viruses',
      'Close indoor contact, seasonal weather changes, or low immunity',
    ],
    diagnostics: [
      'Physical checkup by a physician and thermometer tracking',
      'Complete Blood Count (CBC) or rapid viral/dengue screening if fever lasts over 3 days',
    ],
    treatments: [
      'Adequate bed rest and frequent oral hydration (water, ORS, soups)',
      'Doctor-guided fever control medicines and throat soothing care',
    ],
    specializations: ['General Medicine', 'ENT'],
    whenToSeekCare: [
      'Fever stays above 102°F or lasts longer than 3 days',
      'Breathing difficulty, severe confusion, chest pain, or persistent vomiting',
    ],
    linkedMedicineIds: ['dolo-650', 'cetirizine-10'],
  },
  {
    id: 'acid-reflux-gerd',
    name: 'Acid Reflux & Gastritis (GERD)',
    overview:
      'Stomach acid flowing upward into the food pipe, causing heartburn and bloating.',
    simpleExplanation:
      'A muscular ring at the top of your stomach normally keeps acid down. When it relaxes too often or your stomach produces extra acid, you feel burning in the chest or throat after meals.',
    symptoms: [
      'Burning chest discomfort (heartburn) after meals or when lying flat',
      'Sour taste in the mouth, burping, and upper-belly bloating',
      'Morning nausea or feeling full very quickly',
    ],
    causesAndRisks: [
      'Irregular meal timings, spicy/fried foods, caffeine, or lying down right after eating',
      'Frequent painkiller use, stress, smoking, or excess body weight',
    ],
    diagnostics: [
      'Clinical symptom review by a General Physician or Gastroenterologist',
      'Upper GI endoscopy or H. pylori testing if symptoms are frequent or long-standing',
    ],
    treatments: [
      'Smaller, earlier dinners and staying upright for 2 to 3 hours after eating',
      'Acid-suppressing medications prescribed by a doctor',
    ],
    specializations: ['Gastroenterology', 'General Medicine'],
    whenToSeekCare: [
      'Trouble swallowing, unintended weight loss, or vomiting blood/dark stools',
      'Chest pain accompanied by sweating or arm/jaw discomfort (seek emergency care)',
    ],
    linkedMedicineIds: ['pan-d'],
  },
  {
    id: 'allergic-rhinitis',
    name: 'Allergic Rhinitis & Skin Allergy',
    overview:
      'An immune overreaction to harmless triggers such as pollen, dust mites, or certain foods.',
    simpleExplanation:
      'Your body mistakes everyday triggers like house dust or pollen for threats and releases histamine, leading to sneezing, itchy eyes, or raised skin hives.',
    symptoms: [
      'Repeated sneezing, watery runny nose, and itchy nose or eyes',
      'Raised itchy red patches (hives) or dry eczema flare-ups on skin',
    ],
    causesAndRisks: [
      'Dust mites, pollen, pet dander, weather shifts, or specific food/drug triggers',
      'Family history of allergies, asthma, or sensitive skin',
    ],
    diagnostics: [
      'Clinical allergy history review by a Physician, ENT, or Dermatologist',
      'Skin prick test or specific IgE blood panel when triggers are unclear',
    ],
    treatments: [
      'Avoiding confirmed allergens and using saline nasal rinses',
      'Non-sedating or mild antihistamines and gentle barrier skincare',
    ],
    specializations: ['ENT', 'Dermatology', 'General Medicine'],
    whenToSeekCare: [
      'Swelling of lips, tongue, or throat, wheezing, or sudden dizziness (medical emergency)',
    ],
    linkedMedicineIds: ['cetirizine-10'],
  },
  {
    id: 'bacterial-respiratory',
    name: 'Bacterial Throat & Sinus Infection',
    overview:
      'A localized infection of the tonsils, sinuses, or airways caused by bacteria rather than a virus.',
    simpleExplanation:
      'Unlike plain viral colds, bacterial infections involve targeted bacterial growth that a doctor confirms before deciding whether an antibiotic course is genuinely needed.',
    symptoms: [
      'Severe throat pain when swallowing and swollen neck glands',
      'Thick nasal discharge, facial pressure around cheeks/forehead, or ear ache',
      'Persistent fever that worsens instead of improving',
    ],
    causesAndRisks: [
      'Bacterial colonization following a viral cold or sinus blockage',
      'Poor ventilation, smoking exposure, or untreated dental/sinus issues',
    ],
    diagnostics: [
      'Throat/ear physical exam and sinus evaluation by an ENT or Physician',
      'Throat swab culture or CBC blood test when indicated',
    ],
    treatments: [
      'Doctor-prescribed targeted antibiotic course (never self-medicate antibiotics)',
      'Warm saline gargles, steam inhalation, and rest',
    ],
    specializations: ['ENT', 'General Medicine'],
    whenToSeekCare: [
      'High fever, difficulty breathing or opening mouth, or severe ear pain',
    ],
    linkedMedicineIds: ['augmentin-625', 'azithral-500'],
  },
  {
    id: 'hypertension-heart',
    name: 'High Blood Pressure (Hypertension)',
    overview:
      'Consistently elevated pressure of blood against artery walls, often without early symptoms.',
    simpleExplanation:
      'Blood pressure measures how hard your heart works to pump blood through vessels. Keeping it in a healthy range protects your heart, brain, and kidneys over the long term.',
    symptoms: [
      'Often has no noticeable symptoms ("silent condition")',
      'Occasional morning headache, dizziness, or mild shortness of breath when very high',
    ],
    causesAndRisks: [
      'High salt intake, low physical activity, chronic stress, and family history',
      'Diabetes, kidney conditions, or sleep apnea',
    ],
    diagnostics: [
      'Repeated seated blood pressure readings over multiple visits or home BP log',
      'ECG, lipid profile, kidney function, and fasting sugar checks',
    ],
    treatments: [
      'Low-sodium heart-healthy diet, daily brisk walking, and weight management',
      'Regular daily blood-pressure medicines prescribed and monitored by your doctor',
    ],
    specializations: ['Cardiology', 'General Medicine'],
    whenToSeekCare: [
      'Reading above 180/120 mmHg, chest tightness, sudden weakness, or blurred vision',
    ],
    linkedMedicineIds: [],
  },
];

export function searchDiseases(query: string): DiseaseGuide[] {
  const q = query.trim().toLowerCase();
  if (!q) return FALLBACK_DISEASES;
  return FALLBACK_DISEASES.filter(
    (d) =>
      d.name.toLowerCase().includes(q) ||
      d.overview.toLowerCase().includes(q) ||
      d.symptoms.some((s) => s.toLowerCase().includes(q)) ||
      d.specializations.some((sp) => sp.toLowerCase().includes(q))
  );
}
