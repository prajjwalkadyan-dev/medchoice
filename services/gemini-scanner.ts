import { invokeMedchoiceAi } from './gemini-client';

export interface GeminiScanResult {
  medicines: string[];
  summary: string;
  usedGemini: boolean;
  error?: string;
}

export const SAMPLE_STRIP_SCANS = [
  {
    id: 'sample-dolo',
    label: 'Dolo 650 Strip',
    subtitle: 'Paracetamol 650 mg Tablet',
    query: 'Dolo 650',
  },
  {
    id: 'sample-pand',
    label: 'Pan-D Capsule',
    subtitle: 'Pantoprazole + Domperidone',
    query: 'Pan-D',
  },
  {
    id: 'sample-augmentin',
    label: 'Augmentin 625 Rx',
    subtitle: 'Amoxicillin + Clavulanate',
    query: 'Augmentin 625',
  },
  {
    id: 'sample-allegra',
    label: 'Allegra 120 Strip',
    subtitle: 'Fexofenadine Hydrochloride',
    query: 'Allegra',
  },
];

export async function scanMedicineImageWithGemini(
  base64Image: string,
  mimeType = 'image/jpeg'
): Promise<GeminiScanResult> {
  if (!base64Image) {
    return {
      medicines: [],
      summary: 'No image data captured.',
      usedGemini: false,
    };
  }

  try {
    const aiRes = await invokeMedchoiceAi<{
      medicines?: unknown;
      summary?: unknown;
    }>('scan_label', {
      base64Image,
      mimeType,
      mode: 'names_only',
    });

    if (!aiRes.ok) {
      return {
        medicines: [],
        summary: aiRes.error,
        usedGemini: true,
        error: aiRes.error,
      };
    }

    const parsed = aiRes.data;

    const medicines = Array.isArray(parsed.medicines)
      ? parsed.medicines
          .map((m) => (typeof m === 'string' ? m.trim() : ''))
          .filter(Boolean)
      : [];

    return {
      medicines,
      summary:
        typeof parsed.summary === 'string' && parsed.summary.trim()
          ? parsed.summary.trim()
          : 'Scan completed.',
      usedGemini: true,
    };
  } catch {
    return {
      medicines: [],
      summary:
        'MEDCHOICE live clinical database is temporarily unreachable. You can pick a sample strip below or search manually.',
      usedGemini: false,
      error: 'Network or parse failure',
    };
  }
}
