const PRIMARY_FLASH_MODELS = [
  'gemini-2.5-flash',
  'gemini-3-flash-preview',
  'gemini-flash-latest',
  'gemini-flash-lite-latest',
] as const;

let cachedDiscoveredFlashModels: string[] | null = null;

export function extractJsonObject(rawText: string): Record<string, unknown> {
  const cleaned = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();

  const unwrap = (val: unknown): Record<string, unknown> => {
    if (Array.isArray(val) && val[0] && typeof val[0] === 'object') {
      return val[0] as Record<string, unknown>;
    }
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      return val as Record<string, unknown>;
    }
    throw new Error('JSON response is not an object');
  };

  try {
    return unwrap(JSON.parse(cleaned));
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return unwrap(JSON.parse(cleaned.slice(start, end + 1)));
    }
    throw new Error('Could not parse JSON response');
  }
}

async function discoverFlashModels(apiKey: string): Promise<string[]> {
  if (cachedDiscoveredFlashModels && cachedDiscoveredFlashModels.length > 0) {
    return cachedDiscoveredFlashModels;
  }

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(
        apiKey
      )}`
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      models?: Array<{
        name?: string;
        supportedGenerationMethods?: string[];
      }>;
    };

    const dynamicModels = (data.models ?? [])
      .filter((m) => {
        const name = (m.name ?? '').toLowerCase();
        const methods = m.supportedGenerationMethods ?? [];
        return (
          methods.includes('generateContent') &&
          name.includes('flash') &&
          !name.includes('tts') &&
          !name.includes('image')
        );
      })
      .map((m) => String(m.name).replace(/^models\//, ''))
      .filter((id) => !PRIMARY_FLASH_MODELS.includes(id as never));

    cachedDiscoveredFlashModels = dynamicModels;
    return dynamicModels;
  } catch {
    return [];
  }
}

export async function callGeminiWithFallback(input: {
  parts: Array<Record<string, unknown>>;
  useGoogleSearch?: boolean;
  temperature?: number;
}): Promise<
  | { ok: true; text: string; model: string }
  | { ok: false; error: string; statusCode?: number }
> {
  const apiKey = process.env.EXPO_PUBLIC_GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      error: 'API key missing in app bundle',
    };
  }

  const temp = input.temperature ?? 0.1;
  // Always try standard JSON generateContent first (fast, reliable, avoids Search Grounding 429 limits).
  // Optionally allow googleSearch fallback only if explicitly requested and primary returns empty.
  const attemptConfigs = input.useGoogleSearch
    ? [
        {
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: temp,
          },
        },
        {
          tools: [{ googleSearch: {} }],
          generationConfig: { temperature: temp },
        },
      ]
    : [
        {
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: temp,
          },
        },
      ];

  let lastError = 'Network unreachable';
  let lastStatusCode: number | undefined;

  const tryModels = async (models: readonly string[]) => {
    for (const model of models) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(apiKey)}`;

      for (const extraConfig of attemptConfigs) {
        try {
          const response = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: input.parts }],
              ...extraConfig,
            }),
          });

          if (response.ok) {
            const payload = (await response.json()) as {
              candidates?: Array<{
                content?: { parts?: Array<{ text?: string }> };
              }>;
            };
            const combinedText = (payload.candidates?.[0]?.content?.parts ?? [])
              .map((p) => p.text ?? '')
              .join('\n')
              .trim();
            if (combinedText) {
              return { ok: true as const, text: combinedText, model };
            }
            lastError = `${model} returned an empty response`;
            continue;
          }

          lastStatusCode = response.status;
          lastError = `Code ${response.status} on ${model}`;
          // 404 or 429: advance immediately to next model
          if (response.status === 404 || response.status === 429) {
            break;
          }
        } catch (err) {
          lastError =
            err instanceof Error ? err.message : 'Network connection error';
          break;
        }
      }
    }
    return null;
  };

  const primaryHit = await tryModels(PRIMARY_FLASH_MODELS);
  if (primaryHit) return primaryHit;

  const discovered = await discoverFlashModels(apiKey);
  if (discovered.length > 0) {
    const fallbackHit = await tryModels(discovered);
    if (fallbackHit) return fallbackHit;
  }

  return { ok: false, error: lastError, statusCode: lastStatusCode };
}
