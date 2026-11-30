import { assertNoSecrets } from '@rupashree/shared';

export type LlmMode = 'json' | 'plain' | 'fallback';

export type LlmResult = {
  /** Parsed model output, or null when the authored fallback must be used. */
  value: unknown | null;
  /** Actual model reported by the provider. Null on fallback or refused calls. */
  model: string | null;
  /** Provider token usage object. Null when no successful call happened. */
  usage: Record<string, unknown> | null;
  mode: LlmMode;
  durationMs: number;
};

export function aiMode(): 'model' | 'fallback' {
  if (process.env.AI_ENABLED === 'false') return 'fallback';
  if (!process.env.LLM_API_KEY) return 'fallback';
  return 'model';
}

/**
 * One model attempt per suggestion. The JSON -> plain retry only happens when the
 * provider rejects JSON mode with a 400; it is still the same suggestion attempt.
 * The API key is never part of the result.
 */
export async function completeJson(
  system: string,
  user: string,
  secrets: string[],
): Promise<LlmResult> {
  const startedAt = Date.now();
  if (aiMode() === 'fallback') {
    return { value: null, model: null, usage: null, mode: 'fallback', durationMs: 0 };
  }
  assertNoSecrets(`${system}\n${user}`, secrets);
  const base = (process.env.LLM_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
  const model = process.env.LLM_MODEL || 'gpt-4o-mini';
  const key = process.env.LLM_API_KEY as string;
  const withFormat = await callModel(base, key, model, system, user, true);
  if (withFormat.ok) {
    return {
      value: withFormat.value,
      model: withFormat.model,
      usage: withFormat.usage,
      mode: 'json',
      durationMs: Date.now() - startedAt,
    };
  }
  if (withFormat.status !== 400) {
    return {
      value: null,
      model: null,
      usage: null,
      mode: 'fallback',
      durationMs: Date.now() - startedAt,
    };
  }
  const plain = await callModel(base, key, model, system, user, false);
  if (!plain.ok) {
    return {
      value: null,
      model: null,
      usage: null,
      mode: 'fallback',
      durationMs: Date.now() - startedAt,
    };
  }
  return {
    value: plain.value,
    model: plain.model,
    usage: plain.usage,
    mode: 'plain',
    durationMs: Date.now() - startedAt,
  };
}

type CallSuccess = {
  ok: true;
  value: unknown;
  model: string | null;
  usage: Record<string, unknown> | null;
};

async function callModel(
  base: string,
  key: string,
  model: string,
  system: string,
  user: string,
  jsonMode: boolean,
): Promise<CallSuccess | { ok: false; status: number }> {
  try {
    const response = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      signal: AbortSignal.timeout(20_000),
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
      }),
    });
    if (!response.ok) return { ok: false, status: response.status };
    const body = (await response.json()) as {
      model?: unknown;
      usage?: unknown;
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = body.choices?.[0]?.message?.content;
    if (!text) return { ok: false, status: 502 };
    return {
      ok: true,
      value: parseJson(text),
      model: typeof body.model === 'string' && body.model ? body.model : model,
      usage:
        typeof body.usage === 'object' && body.usage
          ? (body.usage as Record<string, unknown>)
          : null,
    };
  } catch {
    return { ok: false, status: 599 };
  }
}

function parseJson(text: string): unknown {
  const trimmed = text
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/```$/, '')
    .trim();
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('Model did not return JSON');
  return JSON.parse(trimmed.slice(start, end + 1));
}
