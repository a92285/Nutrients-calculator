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
      // Fall through to raw text
    }
    return `HTTP ${response.status} ${response.statusText}: ${rawText}`;
  }
  return `${fallbackMessage} (HTTP ${response.status} ${response.statusText})`;
}

export async function analyzeFoodWithGemini(payload: {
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
}): Promise<FoodAnalysisResult> {
  const response = await fetch('/api/analyze-food', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...payload,
      usePaidApi: Boolean(payload.usePaidApi),
      currentHour: new Date().getHours(),
    }),
  });

  if (!response.ok) {
    const errorMsg = await parseApiError(response, '食物營養分析失敗');
    throw new Error(errorMsg);
  }
  return (await response.json()) as FoodAnalysisResult;
}

export async function requestNextMealAdvice(payload: {
  query: string;
  remaining: MacroSummary;
  consumed: MacroSummary;
  goals: MacroGoals;
  todayMeals: string[];
  estimationScale?: EstimationScale;
  usePaidApi?: boolean;
}): Promise<MealAdviceResponse> {
  const response = await fetch('/api/meal-advice', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...payload,
      usePaidApi: Boolean(payload.usePaidApi),
    }),
  });

  if (!response.ok) {
    const errorMsg = await parseApiError(response, '無法取得下一餐搭配建議');
    throw new Error(errorMsg);
  }
  return (await response.json()) as MealAdviceResponse;
}

