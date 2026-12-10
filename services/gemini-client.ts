import { isSupabaseConfigured, supabase } from './supabase';

export type MedchoiceAiAction =
  | 'medicine_search'
  | 'scan_label'
  | 'analyze_report'
  | 'explain_prescription';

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

export async function invokeMedchoiceAi<T = Record<string, unknown>>(
  action: MedchoiceAiAction,
  payload: Record<string, unknown>
): Promise<
  | { ok: true; data: T; grounded?: boolean }
  | { ok: false; error: string; statusCode?: number }
> {
  if (!isSupabaseConfigured) {
    return {
      ok: false,
      error: 'MEDCHOICE cloud connection is not configured.',
    };
  }

  try {
    const { data, error } = await supabase.functions.invoke<{
      data?: T;
      grounded?: boolean;
      error?: string;
      code?: number;
    }>('medchoice-ai', {
      body: { action, payload },
    });

    if (error) {
      const ctx = (error as { context?: { status?: number } }).context;
      const statusCode =
        typeof ctx?.status === 'number' ? ctx.status : undefined;

      if (statusCode === 401) {
        return {
          ok: false,
          statusCode: 401,
          error:
            'Please sign in with your MEDCHOICE account to access live clinical lookups.',
        };
      }

      return {
        ok: false,
        statusCode,
        error: statusCode
          ? `MEDCHOICE live clinical database is temporarily unreachable (Code ${statusCode}). Please try again.`
          : 'MEDCHOICE live clinical database is temporarily unreachable. Please check your connection and try again.',
      };
    }

    if (!data?.data) {
      return {
        ok: false,
        statusCode: typeof data?.code === 'number' ? data.code : undefined,
        error:
          data?.error ||
          'MEDCHOICE live clinical database returned an empty response.',
      };
    }

    return {
      ok: true,
      data: data.data,
      grounded: Boolean(data.grounded),
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'MEDCHOICE live clinical database is temporarily unreachable.',
    };
  }
}
