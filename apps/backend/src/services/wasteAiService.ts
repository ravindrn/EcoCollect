import { z } from 'zod';
import { env } from '../config/env.js';

// Validate the response returned by Python AI.
const monthlyRefreshResponseSchema = z.object({
  message: z.string(),
  run_id: z.number().int().positive(),
  created: z.boolean(),
  forecast_month: z.string().regex(
    /^\d{4}-(0[1-9]|1[0-2])$/,
  ),
});

export type MonthlyRefreshResponse = z.infer<
  typeof monthlyRefreshResponseSchema
>;

// Standard error codes for AI communication.
export type WasteAiErrorCode =
  | 'AI_NOT_CONFIGURED'
  | 'AI_UNAUTHORIZED'
  | 'AI_TIMEOUT'
  | 'AI_UNAVAILABLE'
  | 'AI_REFRESH_FAILED'
  | 'AI_INVALID_RESPONSE';

export class WasteAiError extends Error {
  constructor(
    public readonly code: WasteAiErrorCode,
    message: string,
    public readonly upstreamStatus?: number,
  ) {
    super(message);
    this.name = 'WasteAiError';
  }
}

/**
 * Generate or reuse a monthly forecast through
 * the authenticated Python AI endpoint.
 */
export async function refreshMonthlyForecast():
  Promise<MonthlyRefreshResponse> {

  const apiKey = env.AI_INTERNAL_API_KEY;

  if (!apiKey) {
    throw new WasteAiError(
      'AI_NOT_CONFIGURED',
      'AI internal API key is not configured',
    );
  }

  const url =
    `${env.AI_SERVICE_BASE_URL}/internal/forecasts/monthly/refresh`;

  const signal = AbortSignal.timeout(
    env.AI_REFRESH_TIMEOUT_MS,
  );

  try {
    const response = await fetch(url, {
      method: 'POST',

      headers: {
        'X-Internal-API-Key': apiKey,
        Accept: 'application/json',
      },

      signal,
      redirect: 'error',
    });

    if (!response.ok) {
      if (
        response.status === 401 ||
        response.status === 403
      ) {
        throw new WasteAiError(
          'AI_UNAUTHORIZED',
          'AI service rejected authentication',
          response.status,
        );
      }

      if (response.status === 503) {
        throw new WasteAiError(
          'AI_UNAVAILABLE',
          'AI service is temporarily unavailable',
          response.status,
        );
      }

      throw new WasteAiError(
        'AI_REFRESH_FAILED',
        'Monthly forecast refresh failed',
        response.status,
      );
    }

    let payload: unknown;

    try {
      payload = await response.json();
    } catch (error) {
      if (signal.aborted) {
        throw error;
      }

      throw new WasteAiError(
        'AI_INVALID_RESPONSE',
        'AI service returned invalid JSON',
      );
    }

    const parsed =
      monthlyRefreshResponseSchema.safeParse(payload);

    if (!parsed.success) {
      throw new WasteAiError(
        'AI_INVALID_RESPONSE',
        'AI service returned an unexpected response',
      );
    }

    return parsed.data;

  } catch (error) {
    if (error instanceof WasteAiError) {
      throw error;
    }

    if (signal.aborted) {
      throw new WasteAiError(
        'AI_TIMEOUT',
        'AI refresh timed out; forecast completion is unconfirmed',
      );
    }

    throw new WasteAiError(
      'AI_UNAVAILABLE',
      'Unable to communicate with the AI service',
    );
  }
}

export async function readWasteForecast<T>(path: string, schema: z.ZodType<T>): Promise<T> {
  const signal = AbortSignal.timeout(env.AI_REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(`${env.AI_SERVICE_BASE_URL}${path}`, { signal, redirect: 'error', headers: { Accept: 'application/json' } });
    if (!response.ok) throw new WasteAiError('AI_UNAVAILABLE', 'Saved forecast unavailable', response.status);
    const parsed = schema.safeParse(await response.json());
    if (!parsed.success) throw new WasteAiError('AI_INVALID_RESPONSE', 'Invalid AI response');
    return parsed.data;
  } catch (error) {
    if (error instanceof WasteAiError) throw error;
    throw new WasteAiError(signal.aborted ? 'AI_TIMEOUT' : 'AI_UNAVAILABLE', 'Unable to read AI forecast');
  }
}
