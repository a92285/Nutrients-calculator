import { ThinkingLevel } from '@google/genai';
import { isDemoModeEnabled } from './demoGuard';

export type GeminiFeature = 'analyze-food' | 'meal-advice';
export type GeminiApiMode = 'free' | 'paid';

export const FREE_PRIMARY_MODEL = 'gemini-4-hydrogen';
export const FREE_FALLBACK_MODELS = ['gemini-3.8-flash', 'gemini-3.5-flash-lite'] as const;

export const FREE_ANALYZE_MODEL = FREE_PRIMARY_MODEL;
export const FREE_ADVISOR_MODEL = FREE_PRIMARY_MODEL;

export const PAID_ANALYZE_MODEL = 'gemini-4-hydrogen';
export const PAID_ADVISOR_MODEL = 'gemini-4-neon';

export interface ResolvedGeminiRoute {
  mode: GeminiApiMode;
  isDemo: boolean;
  apiKeyEnvVar: 'FREE_GEMINI_API_KEY' | 'PAID_GEMINI_API_KEY' | 'DEMO_GEMINI_API_KEY';
  apiKey: string;
  model: string;
  fallbackModels?: string[];
  thinkingConfig?: {
    thinkingLevel: ThinkingLevel;
  };
}

export function resolveGeminiRoute(
  feature: GeminiFeature,
  usePaidApi: unknown,
  env: Record<string, string | undefined> = process.env
): ResolvedGeminiRoute {
  // Public Demo Mode: ALWAYS force standard free-tier routing with an isolated DEMO_GEMINI_API_KEY
  if (isDemoModeEnabled(env)) {
    const demoApiKey = (env.DEMO_GEMINI_API_KEY || '').trim();
    if (!demoApiKey) {
      throw new Error(
        '公開展示模式（DEMO_MODE=true）尚未設定 DEMO_GEMINI_API_KEY，請於伺服器環境變數填入獨立的展示用免費金鑰。'
      );
    }

    if (feature === 'analyze-food') {
      return {
        mode: 'free',
        isDemo: true,
        apiKeyEnvVar: 'DEMO_GEMINI_API_KEY',
        apiKey: demoApiKey,
        model: FREE_ANALYZE_MODEL,
        fallbackModels: [...FREE_FALLBACK_MODELS],
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.LOW,
        },
      };
    }

    return {
      mode: 'free',
      isDemo: true,
      apiKeyEnvVar: 'DEMO_GEMINI_API_KEY',
      apiKey: demoApiKey,
      model: FREE_ADVISOR_MODEL,
      fallbackModels: [...FREE_FALLBACK_MODELS],
    };
  }

  const isPaid = usePaidApi === true;

  if (!isPaid) {
    const apiKey = (env.FREE_GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      throw new Error('尚未設定 FREE_GEMINI_API_KEY，請確認 Settings > Secrets 中的環境變數設定。');
    }

    if (feature === 'analyze-food') {
      return {
        mode: 'free',
        isDemo: false,
        apiKeyEnvVar: 'FREE_GEMINI_API_KEY',
        apiKey,
        model: FREE_ANALYZE_MODEL,
        fallbackModels: [...FREE_FALLBACK_MODELS],
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.LOW,
        },
      };
    }

    return {
      mode: 'free',
      isDemo: false,
      apiKeyEnvVar: 'FREE_GEMINI_API_KEY',
      apiKey,
      model: FREE_ADVISOR_MODEL,
      fallbackModels: [...FREE_FALLBACK_MODELS],
    };
  }

  const paidApiKey = (env.PAID_GEMINI_API_KEY || '').trim();
  if (!paidApiKey) {
    throw new Error(
      '尚未設定 PAID_GEMINI_API_KEY，請確認 Settings > Secrets 中已新增 PAID_GEMINI_API_KEY 環境變數。'
    );
  }

  if (feature === 'analyze-food') {
    return {
      mode: 'paid',
      isDemo: false,
      apiKeyEnvVar: 'PAID_GEMINI_API_KEY',
      apiKey: paidApiKey,
      model: PAID_ANALYZE_MODEL,
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.LOW,
      },
    };
  }

  return {
    mode: 'paid',
    isDemo: false,
    apiKeyEnvVar: 'PAID_GEMINI_API_KEY',
    apiKey: paidApiKey,
    model: PAID_ADVISOR_MODEL,
  };
}

export function isServiceUnavailableError(error: unknown): boolean {
  const status =
    error && typeof error === 'object' && 'status' in error
      ? Number((error as { status?: unknown }).status)
      : NaN;
  if (status === 503) return true;

  const raw = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return (
    raw.includes('503') ||
    raw.includes('unavailable') ||
    raw.includes('overloaded') ||
    raw.includes('high demand') ||
    raw.includes('service unavailable')
  );
}

export function isNetworkTransientError(error: unknown): boolean {
  const raw = error instanceof Error ? error.message : String(error);
  return raw.includes('ETIMEDOUT') || raw.includes('ECONNRESET');
}

export function isTransientGeminiError(error: unknown): boolean {
  return isServiceUnavailableError(error) || isNetworkTransientError(error);
}

export function isRateLimitError(error: unknown): boolean {
  const status =
    error && typeof error === 'object' && 'status' in error
      ? Number((error as { status?: unknown }).status)
      : NaN;
  if (status === 429) return true;

  const raw = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return (
    raw.includes('429') ||
    raw.includes('resource_exhausted') ||
    raw.includes('too many requests') ||
    raw.includes('rate limit') ||
    raw.includes('rate_limit') ||
    raw.includes('quota exceeded') ||
    raw.includes('quota')
  );
}

export function isDowngradeableFreeTierError(error: unknown): boolean {
  return isRateLimitError(error) || isServiceUnavailableError(error);
}

export interface RouteExecutionResult<T> {
  response: T;
  usedModel: string;
  downgradedFrom?: string;
}

export interface RouteExecutionError extends Error {
  usedModel?: string;
  downgradedFrom?: string;
  originalError?: unknown;
}

export async function executeWithRouteFallback<T>(
  route: ResolvedGeminiRoute,
  invoke: (attempt: {
    model: string;
    thinkingConfig?: { thinkingLevel: ThinkingLevel };
  }) => Promise<T>,
  options?: {
    sleepFn?: (ms: number) => Promise<void>;
    onDowngrade?: (fromModel: string, toModel: string, error: unknown) => void;
    onTransientRetry?: (model: string, error: unknown) => void;
  }
): Promise<RouteExecutionResult<T>> {
  const sleepFn =
    options?.sleepFn ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));

  const runWithTransientRetry = async (
    model: string,
    thinkingConfig: { thinkingLevel: ThinkingLevel } | undefined,
    retryOn503: boolean
  ): Promise<T> => {
    const delays = [0, 700];
    let lastError: unknown;
    for (const delayMs of delays) {
      if (delayMs > 0) {
        await sleepFn(delayMs);
      }
      try {
        return await invoke({ model, thinkingConfig });
      } catch (error) {
        lastError = error;
        const shouldRetry = retryOn503
          ? isTransientGeminiError(error)
          : isNetworkTransientError(error);
        if (!shouldRetry) {
          throw error;
        }
        options?.onTransientRetry?.(model, error);
      }
    }
    throw lastError;
  };

  if (route.mode !== 'free' || !route.fallbackModels || route.fallbackModels.length === 0) {
    const response = await runWithTransientRetry(route.model, route.thinkingConfig, true);
    return { response, usedModel: route.model };
  }

  const attempts: Array<{ model: string; thinkingConfig?: { thinkingLevel: ThinkingLevel } }> = [
    { model: route.model, thinkingConfig: route.thinkingConfig },
    ...route.fallbackModels.map((model) => ({ model })),
  ];

  const downgradedModels: string[] = [];

  for (let i = 0; i < attempts.length; i += 1) {
    const current = attempts[i];
    const next = attempts[i + 1];

    try {
      // On intermediate attempts in free mode, downgrade directly on 429 or 503 rather than stalling on same model
      const response = await runWithTransientRetry(current.model, current.thinkingConfig, false);
      return {
        response,
        usedModel: current.model,
        ...(downgradedModels.length > 0 ? { downgradedFrom: downgradedModels.join(' -> ') } : {}),
      };
    } catch (error) {
      if (next && isDowngradeableFreeTierError(error)) {
        downgradedModels.push(current.model);
        options?.onDowngrade?.(current.model, next.model, error);
        await sleepFn(300);
        continue;
      }

      if (downgradedModels.length > 0) {
        const downgradedFrom = downgradedModels.join(' -> ');
        const wrapped: RouteExecutionError =
          error instanceof Error
            ? Object.assign(error, {
                usedModel: current.model,
                downgradedFrom,
                originalError: error,
              })
            : Object.assign(new Error(String(error)), {
                usedModel: current.model,
                downgradedFrom,
                originalError: error,
              });
        throw wrapped;
      }

      throw error;
    }
  }

  throw new Error('無可用的 Gemini 模型路線。');
}

function redactSecrets(text: string, secretValues: string[]): string {
  let output = text;
  for (const secret of secretValues) {
    const trimmed = secret.trim();
    if (trimmed.length >= 6) {
      output = output.split(trimmed).join('[REDACTED_API_KEY]');
    }
  }
  return output;
}

function extractRawErrorDetails(error: unknown): {
  status?: number;
  message: string;
  usedModel?: string;
  downgradedFrom?: string;
} {
  if (error instanceof Error) {
    const errRecord = error as RouteExecutionError & {
      status?: unknown;
      code?: unknown;
      details?: unknown;
      cause?: unknown;
    };
    const status =
      typeof errRecord.status === 'number' && errRecord.status >= 400 && errRecord.status <= 599
        ? errRecord.status
        : undefined;
    const parts: string[] = [];
    if (error.message) {
      parts.push(error.message);
    }
    if (errRecord.details !== undefined) {
      try {
        const serialized =
          typeof errRecord.details === 'string'
            ? errRecord.details
            : JSON.stringify(errRecord.details);
        if (serialized && !error.message.includes(serialized)) {
          parts.push(serialized);
        }
      } catch {
        // ignore non-serializable details
      }
    }
    if (errRecord.cause instanceof Error && errRecord.cause.message) {
      if (!error.message.includes(errRecord.cause.message)) {
        parts.push(`Cause: ${errRecord.cause.message}`);
      }
    }
    return {
      status,
      message: parts.join(' | ') || String(error),
      usedModel: errRecord.usedModel,
      downgradedFrom: errRecord.downgradedFrom,
    };
  }

  if (error && typeof error === 'object') {
    const record = error as Record<string, unknown>;
    const status =
      typeof record.status === 'number' && record.status >= 400 && record.status <= 599
        ? record.status
        : undefined;
    try {
      return { status, message: JSON.stringify(error) };
    } catch {
      return { status, message: String(error) };
    }
  }

  return { message: String(error) };
}

export function formatFullGeminiError(
  error: unknown,
  context?: {
    mode?: GeminiApiMode;
    model?: string;
    secretValuesToRedact?: string[];
  }
): { status: number; message: string } {
  const {
    status: extractedStatus,
    message: rawMessage,
    usedModel,
    downgradedFrom,
  } = extractRawErrorDetails(error);
  const redacted = redactSecrets(rawMessage, context?.secretValuesToRedact || []);

  let status = extractedStatus ?? 502;
  if (
    redacted.includes('尚未設定 FREE_GEMINI_API_KEY') ||
    redacted.includes('尚未設定 PAID_GEMINI_API_KEY') ||
    redacted.includes('尚未設定 DEMO_GEMINI_API_KEY')
  ) {
    status = 500;
  } else if (!extractedStatus) {
    if (
      redacted.includes('400') ||
      redacted.includes('INVALID_ARGUMENT') ||
      redacted.includes('API_KEY_INVALID')
    ) {
      status = 400;
    } else if (redacted.includes('401') || redacted.includes('UNAUTHENTICATED')) {
      status = 401;
    } else if (redacted.includes('403') || redacted.includes('PERMISSION_DENIED')) {
      status = 403;
    } else if (redacted.includes('404') || redacted.includes('NOT_FOUND')) {
      status = 404;
    } else if (redacted.includes('429') || redacted.includes('RESOURCE_EXHAUSTED')) {
      status = 429;
    } else if (redacted.includes('503') || redacted.includes('UNAVAILABLE')) {
      status = 503;
    }
  }

  const effectiveModel = usedModel || context?.model;
  if (effectiveModel) {
    const modeLabel = context?.mode === 'paid' ? '高精度模式' : '標準模式';
    const modelLabel = downgradedFrom
      ? `${downgradedFrom} 限流降級 -> ${effectiveModel}`
      : effectiveModel;
    return {
      status,
      message: `[${modeLabel} · ${modelLabel}] ${redacted}`,
    };
  }

  return {
    status,
    message: redacted,
  };
}
