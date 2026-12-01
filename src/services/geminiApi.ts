import {
  EstimationScale,
  FoodAnalysisResult,
  MacroGoals,
  MacroSummary,
  MealAdviceResponse,
} from '../types/nutrition';

export interface AppRuntimeConfig {
  demoMode: boolean;
  paidApiAllowed: boolean;
  rateLimit: {
    perMinute: number;
    perDay: number;
  } | null;
}

export const DEFAULT_APP_RUNTIME_CONFIG: AppRuntimeConfig = {
  demoMode: false,
  paidApiAllowed: true,
  rateLimit: null,
};

export async function fetchAppRuntimeConfig(): Promise<AppRuntimeConfig> {
  try {
    const response = await fetch('/api/app-config', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      return DEFAULT_APP_RUNTIME_CONFIG;
    }
    const data = (await response.json()) as Partial<AppRuntimeConfig>;
    const demoMode = Boolean(data.demoMode);
    return {
      demoMode,
      paidApiAllowed: data.paidApiAllowed !== undefined ? Boolean(data.paidApiAllowed) : !demoMode,
      rateLimit:
        data.rateLimit &&
        typeof data.rateLimit.perMinute === 'number' &&
        typeof data.rateLimit.perDay === 'number'
          ? {
              perMinute: data.rateLimit.perMinute,
              perDay: data.rateLimit.perDay,
            }
          : null,
    };
  } catch {
    return DEFAULT_APP_RUNTIME_CONFIG;
  }
}

export interface CompressedImage {
  base64: string;
  mimeType: string;
  previewUrl: string;
}

export async function compressImageFile(file: File, maxDimension = 1024): Promise<CompressedImage> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('無法讀取所選圖片，請重新選擇。'));
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) {
        reject(new Error('圖片內容為空，請重新選擇。'));
        return;
      }

      const img = new Image();
      img.onerror = () => {
        // Fallback: pass original base64 if browser cannot decode into canvas (e.g. HEIC)
        const parts = dataUrl.split(',');
        const mimeMatch = parts[0]?.match(/data:(.*?);base64/);
        resolve({
          base64: parts[1] || '',
          mimeType: mimeMatch?.[1] || file.type || 'image/jpeg',
          previewUrl: dataUrl,
        });
      };
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          const parts = dataUrl.split(',');
          resolve({
            base64: parts[1] || '',
            mimeType: file.type || 'image/jpeg',
            previewUrl: dataUrl,
          });
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const compressedUrl = canvas.toDataURL('image/jpeg', 0.8);
        const base64 = compressedUrl.split(',')[1] || '';
        resolve({
          base64,
          mimeType: 'image/jpeg',
          previewUrl: compressedUrl,
        });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export const AI_REQUEST_TIMEOUT_MS = 65_000;
export const PAID_ADVISOR_REQUEST_TIMEOUT_MS = 105_000;

export interface AiRequestOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

export class RequestCanceledError extends Error {
  readonly code = 'REQUEST_CANCELED';

  constructor(message = '已取消本次分析請求。') {
    super(message);
    this.name = 'RequestCanceledError';
  }
}

export function isRequestCanceledError(error: unknown): boolean {
  if (error instanceof RequestCanceledError) return true;
  if (!error || typeof error !== 'object') return false;
  const record = error as { code?: unknown; name?: unknown };
  return record.code === 'REQUEST_CANCELED';
}

function isLikelyHtmlResponse(text: string): boolean {
  const trimmed = text.trimStart().toLowerCase();
  return trimmed.startsWith('<!doctype') || trimmed.startsWith('<html') || trimmed.startsWith('<body');
}

async function parseApiError(response: Response, fallbackMessage: string): Promise<string> {
  const rawText = await response.text().catch(() => '');
  if (rawText) {
    try {
      const parsed = JSON.parse(rawText) as { error?: unknown; message?: unknown };
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        return parsed.error;
      }
      if (typeof parsed.message === 'string' && parsed.message.trim()) {
        return parsed.message;
      }
    } catch {
      // Fall through to non-JSON handling
    }

    if (response.status === 504) {
      return `${fallbackMessage}：伺服器回應超時（HTTP 504），可能是 AI 模型暫時壅塞或免費伺服器正在喚醒，請直接再試一次。`;
    }
    if (response.status === 502 || response.status === 503) {
      return `${fallbackMessage}：伺服器暫時忙碌或正在啟動中（HTTP ${response.status}），請稍候幾秒後再試一次。`;
    }
    if (isLikelyHtmlResponse(rawText)) {
      return `${fallbackMessage} (HTTP ${response.status} ${response.statusText})`;
    }

    const compactText = rawText.trim().slice(0, 300);
    return `HTTP ${response.status} ${response.statusText}: ${compactText}`;
  }
  if (response.status === 504) {
    return `${fallbackMessage}：伺服器回應超時（HTTP 504），請直接再試一次。`;
  }
  return `${fallbackMessage} (HTTP ${response.status} ${response.statusText})`;
}

async function fetchJsonWithTimeout<T>(
  url: string,
  init: RequestInit,
  options: {
    signal?: AbortSignal;
    timeoutMs?: number;
    fallbackMessage: string;
  }
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? AI_REQUEST_TIMEOUT_MS;
  const externalSignal = options.signal;

  if (externalSignal?.aborted) {
    throw new RequestCanceledError();
  }

  const controller = new AbortController();
  let didTimeout = false;
  let didCallerAbort = false;

  const onExternalAbort = () => {
    didCallerAbort = true;
    controller.abort();
  };

  if (externalSignal) {
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timeoutId = window.setTimeout(() => {
    didTimeout = true;
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetch(url, {
      ...init,
      signal: controller.signal,
    });

    if (!response.ok) {
      const errorMsg = await parseApiError(response, options.fallbackMessage);
      throw new Error(errorMsg);
    }

    return (await response.json()) as T;
  } catch (err) {
    if (didCallerAbort || externalSignal?.aborted) {
      throw new RequestCanceledError();
    }
    if (didTimeout) {
      const seconds = Math.max(1, Math.round(timeoutMs / 1000));
      throw new Error(
        `AI 伺服器回應超時（超過 ${seconds} 秒），可能是模型暫時壅塞或免費伺服器正在喚醒。您的輸入內容已保留，請直接再試一次。`
      );
    }
    if (err instanceof TypeError) {
      throw new Error('無法連線至伺服器，請確認網路連線正常後再試一次。');
    }
    throw err;
  } finally {
    window.clearTimeout(timeoutId);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export async function analyzeFoodWithGemini(
  payload: {
    note?: string;
    imageBase64?: string;
    imageMimeType?: string;
    estimationScale?: EstimationScale;
    usePaidApi?: boolean;
    matchedPresets?: Array<{
      name: string;
      calories: number;
      carbs: number;
      protein: number;
      fat: number;
      note?: string;
    }>;
  },
  options?: AiRequestOptions
): Promise<FoodAnalysisResult> {
  return fetchJsonWithTimeout<FoodAnalysisResult>(
    '/api/analyze-food',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        usePaidApi: Boolean(payload.usePaidApi),
        currentHour: new Date().getHours(),
      }),
    },
    {
      signal: options?.signal,
      timeoutMs: options?.timeoutMs,
      fallbackMessage: '食物營養分析失敗',
    }
  );
}

export async function requestNextMealAdvice(
  payload: {
    query: string;
    remaining: MacroSummary;
    consumed: MacroSummary;
    goals: MacroGoals;
    todayMeals: string[];
    estimationScale?: EstimationScale;
    usePaidApi?: boolean;
  },
  options?: AiRequestOptions
): Promise<MealAdviceResponse> {
  return fetchJsonWithTimeout<MealAdviceResponse>(
    '/api/meal-advice',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        usePaidApi: Boolean(payload.usePaidApi),
      }),
    },
    {
      signal: options?.signal,
      timeoutMs:
        options?.timeoutMs ??
        (payload.usePaidApi ? PAID_ADVISOR_REQUEST_TIMEOUT_MS : AI_REQUEST_TIMEOUT_MS),
      fallbackMessage: '無法取得下一餐搭配建議',
    }
  );
}
