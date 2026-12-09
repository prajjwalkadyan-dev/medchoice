import {
  callGeminiWithFallback,
  extractJsonObject,
} from './gemini-client';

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
  const apiKey = process.env.EXPO_PUBLIC_GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      medicines: [],
      summary:
        'Live label scanning is unavailable offline. Use the quick sample strips below.',
      usedGemini: false,
      error: 'Missing API key',
    };
  }

  try {
    const prompt =
      'Inspect this photo of a medicine strip, tablet pack, or doctor prescription. Extract ONLY clearly visible medicine brand names or generic drug names. Return strict JSON with shape {"medicines": ["Medicine Name 1"], "summary": "One short plain sentence describing what was read"}. If unreadable, return {"medicines": [], "summary": "Could not read medicine text clearly."}.';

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

    if (!aiRes.ok) {
      return {
        medicines: [],
        summary: 'Unable to scan medicine label cleanly right now.',
        usedGemini: true,
        error: aiRes.error,
      };
    }

    const parsed = extractJsonObject(aiRes.text) as {
      medicines?: unknown;
      summary?: unknown;
    };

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
