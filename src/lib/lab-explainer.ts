import type { HealthDocument } from '@/lib/health-locker';

export type MarkerStatus = 'normal' | 'borderline' | 'out_of_range';

export interface LabMarkerRow {
  id: string;
  testName: string;
  recordedValue: string;
  referenceRange: string;
  status: MarkerStatus;
  explanation: string;
  specialist: string;
}

export function extractLabMarkersForDocument(
  doc: HealthDocument
): LabMarkerRow[] {
  const hay = `${doc.title} ${doc.summaryText}`.toLowerCase();

  if (hay.includes('cbc') || hay.includes('hemoglobin')) {
    return [
      {
        id: 'm-hb',
        testName: 'Hemoglobin',
        recordedValue: '13.8 g/dL',
        referenceRange: '13.0 – 17.0 g/dL',
        status: 'normal',
        explanation:
          'Measures the oxygen-carrying protein in red blood cells.',
        specialist: 'General Medicine',
      },
      {
        id: 'm-wbc',
        testName: 'WBC Count',
        recordedValue: '7,200 /µL',
        referenceRange: '4,000 – 11,000 /µL',
        status: 'normal',
        explanation:
          'Shows your infection-fighting white blood cell level.',
        specialist: 'General Medicine',
      },
      {
        id: 'm-hba1c',
        testName: 'HbA1c (3-Month Sugar)',
        recordedValue: '5.9%',
        referenceRange: '4.0 – 5.6%',
        status: 'borderline',
        explanation:
          'Reflects average blood sugar over the past 3 months; slightly above normal.',
        specialist: 'General Medicine',
      },
      {
        id: 'm-vitd',
        testName: 'Vitamin D (25-OH)',
        recordedValue: '21 ng/mL',
        referenceRange: '30 – 100 ng/mL',
        status: 'out_of_range',
        explanation:
          'Measures Vitamin D needed for strong bones, immunity, and energy.',
        specialist: 'General Medicine',
      },
    ];
  }

  if (hay.includes('thyroid') || hay.includes('tsh')) {
    return [
      {
        id: 'm-tsh',
        testName: 'TSH',
        recordedValue: '4.8 mIU/L',
        referenceRange: '0.4 – 4.2 mIU/L',
        status: 'out_of_range',
        explanation:
          'Signals how hard your pituitary gland is working to stimulate thyroid hormone.',
        specialist: 'General Medicine',
      },
      {
        id: 'm-t4',
        testName: 'Free T4',
        recordedValue: '1.2 ng/dL',
        referenceRange: '0.8 – 1.8 ng/dL',
        status: 'normal',
        explanation:
          'Measures active thyroid hormone circulating in your bloodstream.',
        specialist: 'General Medicine',
      },
      {
        id: 'm-t3',
        testName: 'Free T3',
        recordedValue: '3.1 pg/mL',
        referenceRange: '2.3 – 4.2 pg/mL',
        status: 'normal',
        explanation:
          'Indicates available thyroid hormone supporting daily metabolism.',
        specialist: 'General Medicine',
      },
    ];
  }

  if (hay.includes('fasting') || hay.includes('sugar') || hay.includes('glucose')) {
    return [
      {
        id: 'm-fbs',
        testName: 'Fasting Blood Sugar',
        recordedValue: '108 mg/dL',
        referenceRange: '70 – 99 mg/dL',
        status: 'borderline',
        explanation:
          'Checks blood sugar after an 8-hour fast; mildly elevated borderline level.',
        specialist: 'General Medicine',
      },
      {
        id: 'm-hba1c-2',
        testName: 'HbA1c',
        recordedValue: '6.4%',
        referenceRange: '4.0 – 5.6%',
        status: 'out_of_range',
        explanation:
          'Tracks 3-month average glucose control and needs regular doctor follow-up.',
        specialist: 'General Medicine',
      },
      {
        id: 'm-vitd-2',
        testName: 'Vitamin D',
        recordedValue: '34 ng/mL',
        referenceRange: '30 – 100 ng/mL',
        status: 'normal',
        explanation:
          'Measures bone-supporting Vitamin D levels in your blood.',
        specialist: 'General Medicine',
      },
    ];
  }

  if (hay.includes('lipid') || hay.includes('cholesterol') || hay.includes('ecg')) {
    return [
      {
        id: 'm-chol',
        testName: 'Total Cholesterol',
        recordedValue: '214 mg/dL',
        referenceRange: '< 200 mg/dL',
        status: 'out_of_range',
        explanation:
          'Measures total blood fats; keeping it under 200 protects heart arteries.',
        specialist: 'Cardiology',
      },
      {
        id: 'm-ldl',
        testName: 'LDL Cholesterol',
        recordedValue: '96 mg/dL',
        referenceRange: '< 100 mg/dL',
        status: 'normal',
        explanation:
          'Tracks "bad" cholesterol that can build up along artery walls.',
        specialist: 'Cardiology',
      },
    ];
  }

  return [
    {
      id: 'm-gen-sugar',
      testName: 'Fasting Blood Sugar',
      recordedValue: '96 mg/dL',
      referenceRange: '70 – 99 mg/dL',
      status: 'normal',
      explanation:
        'Measures overnight resting glucose level in your blood.',
      specialist: 'General Medicine',
    },
    {
      id: 'm-gen-chol',
      testName: 'Total Cholesterol',
      recordedValue: '208 mg/dL',
      referenceRange: '< 200 mg/dL',
      status: 'borderline',
      explanation:
        'Summarizes combined blood cholesterol; mildly above ideal range.',
      specialist: 'Cardiology',
    },
  ];
}
