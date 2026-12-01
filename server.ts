import 'dotenv/config';
import express, { Request, Response } from 'express';
import { createServer as createHttpServer } from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import {
  executeWithRouteFallback,
  formatFullGeminiError,
  isClientAbortError,
  ResolvedGeminiRoute,
  resolveGeminiRoute,
} from './src/server/geminiRouting';
import {
  buildAnalyzeFoodSystemInstruction,
  buildMealAdviceSystemInstruction,
  finalizeFoodAnalysisResponse,
  normalizeEstimationScale,
  RawFoodAnalysisPayload,
} from './src/server/foodAnalysisCalc';
import {
  getAppRuntimeConfig,
  getDemoRateLimitConfig,
  isDemoModeEnabled,
  SlidingWindowRateLimiter,
} from './src/server/demoGuard';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getAiClientForRoute(route: ResolvedGeminiRoute): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: route.apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function createClientAbortBridge(res: Response): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const controller = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) {
      controller.abort();
    }
  };
  res.on('close', onClose);
  return {
    signal: controller.signal,
    cleanup: () => {
      res.off('close', onClose);
    },
  };
}

async function generateContentForRoute(
  ai: GoogleGenAI,
  route: ResolvedGeminiRoute,
  params: {
    contents: Parameters<GoogleGenAI['models']['generateContent']>[0]['contents'];
    config: Parameters<GoogleGenAI['models']['generateContent']>[0]['config'];
    clientSignal?: AbortSignal;
  }
) {
  const result = await executeWithRouteFallback(
    route,
    async ({ model, thinkingConfig, abortSignal }) => {
      const requestConfig = {
        ...params.config,
        ...(thinkingConfig ? { thinkingConfig } : {}),
        abortSignal,
      };

      return ai.models.generateContent({
        model,
        contents: params.contents,
        config: requestConfig,
      });
    },
    {
      clientSignal: params.clientSignal,
      onTransientRetry: (model) => {
        console.warn(`Transient Gemini error on ${model} (${route.mode}), retrying...`);
      },
      onTimeout: (model, timeoutMs) => {
        console.warn(
          `Gemini attempt timed out on ${model} (${route.mode}) after ${timeoutMs}ms, aborting...`
        );
      },
      onDowngrade: (fromModel, toModel) => {
        console.warn(
          `Fallback triggered on ${fromModel} (${route.mode}), switching to ${toModel}...`
        );
      },
    }
  );

  return result.response;
}

function normalizeNumber(val: unknown, fallback = 0, decimals = 1): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return fallback;
  const factor = Math.pow(10, decimals);
  return Math.round(num * factor) / factor;
}

function parseJsonPayload<T>(rawText: string): T {
  const trimmed = rawText.trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(unfenced) as T;
}

function getSecretsToRedact(): string[] {
  return [
    process.env.FREE_GEMINI_API_KEY,
    process.env.PAID_GEMINI_API_KEY,
    process.env.DEMO_GEMINI_API_KEY,
  ].filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '12mb' }));

  const demoMode = isDemoModeEnabled();
  const demoRateLimiter = demoMode
    ? new SlidingWindowRateLimiter(getDemoRateLimitConfig())
    : null;

  const enforceDemoRateLimit = (req: Request, res: Response): boolean => {
    if (!demoRateLimiter) return true;
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const decision = demoRateLimiter.consume(clientIp);
    if (!decision.allowed) {
      if (decision.retryAfterSeconds) {
        res.setHeader('Retry-After', String(decision.retryAfterSeconds));
      }
      res.status(429).json({
        error: decision.message || '請求次數過於頻繁，請稍後再試。',
        retryAfterSeconds: decision.retryAfterSeconds,
      });
      return false;
    }
    return true;
  };

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.get('/api/app-config', (_req: Request, res: Response) => {
    res.json(getAppRuntimeConfig());
  });

  app.post('/api/analyze-food', async (req: Request, res: Response) => {
    if (!enforceDemoRateLimit(req, res)) return;
    const clientAbort = createClientAbortBridge(res);
    let route: ResolvedGeminiRoute | undefined;
    try {
      const {
        note,
        imageBase64,
        imageMimeType,
        currentHour,
        estimationScale,
        matchedPresets,
        usePaidApi,
      } = req.body as {
        note?: string;
        imageBase64?: string;
        imageMimeType?: string;
        currentHour?: number;
        estimationScale?: 'relaxed' | 'standard' | 'conservative';
        usePaidApi?: boolean;
        matchedPresets?: Array<{
          name: string;
          calories: number;
          carbs: number;
          protein: number;
          fat: number;
          note?: string;
        }>;
      };

      const trimmedNote = typeof note === 'string' ? note.trim().slice(0, 800) : '';
      const hasImage =
        typeof imageBase64 === 'string' &&
        imageBase64.length > 20 &&
        typeof imageMimeType === 'string' &&
        /^image\/(jpeg|jpg|png|webp|heic|heif)$/i.test(imageMimeType);

      if (!trimmedNote && !hasImage) {
        res.status(400).json({ error: '請上傳食物照片或輸入文字備註後再進行分析。' });
        return;
      }

      const scale = normalizeEstimationScale(estimationScale);

      const sanitizedPresets = Array.isArray(matchedPresets)
        ? matchedPresets
            .slice(0, 8)
            .filter((p) => p && typeof p.name === 'string' && p.name.trim().length > 0)
            .map((p) => ({
              name: p.name.trim().slice(0, 80),
              calories: normalizeNumber(p.calories, 0, 1),
              carbs: normalizeNumber(p.carbs, 0, 1),
              protein: normalizeNumber(p.protein, 0, 1),
              fat: normalizeNumber(p.fat, 0, 1),
              note: typeof p.note === 'string' ? p.note.trim().slice(0, 160) : '',
            }))
        : [];

      const presetInstruction =
        sanitizedPresets.length > 0
          ? [
              '【使用者自訂預設食物組合】若文字備註中出現以下組合名稱，請將該項標註為 source_type: "label"，嚴格使用其指定營養素與 label_kcal（若有註明份數或比例請按比例換算），再與其他食物分項列出：',
              ...sanitizedPresets.map(
                (p) =>
                  `- 「${p.name}」：label_kcal=${p.calories}、carbs_g=${p.carbs}、protein_g=${p.protein}、fat_g=${p.fat}${p.note ? `（內容：${p.note}）` : ''}`
              ),
            ].join('\n')
          : '';

      route = resolveGeminiRoute('analyze-food', usePaidApi);
      const ai = getAiClientForRoute(route);

      const parts: Array<
        { inlineData: { mimeType: string; data: string } } | { text: string }
      > = [];

      if (hasImage && imageBase64 && imageMimeType) {
        parts.push({
          inlineData: {
            mimeType: imageMimeType,
            data: imageBase64,
          },
        });
      }

      const hourHint =
        typeof currentHour === 'number' && Number.isFinite(currentHour)
          ? `目前時間約為 ${Math.floor(currentHour)} 點。`
          : '';

      const userPromptText = [
        presetInstruction,
        hourHint,
        trimmedNote
          ? `使用者文字備註：${trimmedNote}`
          : '使用者未提供額外文字備註，請直接辨識照片中的各項食物與合理份量。',
      ]
        .filter(Boolean)
        .join('\n');

      parts.push({ text: userPromptText });

      const response = await generateContentForRoute(ai, route, {
        contents: { parts },
        clientSignal: clientAbort.signal,
        config: {
          systemInstruction: buildAnalyzeFoodSystemInstruction(scale),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              name: {
                type: Type.STRING,
                description: '簡潔明確的餐點名稱（繁體中文，40字以內）',
              },
              mealType: {
                type: Type.STRING,
                enum: ['breakfast', 'lunch', 'dinner', 'snack'],
                description: '推測餐別：breakfast、lunch、dinner 或 snack',
              },
              items: {
                type: Type.ARRAY,
                description: '拆解後的單項食物明細（至少 1 項）',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: {
                      type: Type.STRING,
                      description: '單項食物名稱（繁體中文）',
                    },
                    source_type: {
                      type: Type.STRING,
                      enum: ['label', 'exact', 'estimated'],
                      description:
                        '來源分類：label=包裝標示/官網數據/預設組合；exact=精確克數原型食材；estimated=外食照片/模糊份量/未標示用油菜餚',
                    },
                    protein_g: {
                      type: Type.NUMBER,
                      description: '蛋白質克數（g，非負數）',
                    },
                    fat_g: {
                      type: Type.NUMBER,
                      description: '脂肪克數（g，非負數）',
                    },
                    carbs_g: {
                      type: Type.NUMBER,
                      description: '碳水化合物克數（g，非負數）',
                    },
                    label_kcal: {
                      type: Type.NUMBER,
                      nullable: true,
                      description:
                        '僅在 source_type 為 label 且有明確標示熱量時填入標示熱量（kcal）；exact 與 estimated 一律為 null',
                    },
                    assumption: {
                      type: Type.STRING,
                      description: '此單項的關鍵份量、用油或條件假設（繁體中文，40字以內）',
                    },
                  },
                  required: [
                    'name',
                    'source_type',
                    'protein_g',
                    'fat_g',
                    'carbs_g',
                    'label_kcal',
                    'assumption',
                  ],
                },
              },
              summary_note: {
                type: Type.STRING,
                description: '簡短統整本次餐點的整體份量與關鍵估計假設（繁體中文，120字以內）',
              },
            },
            required: ['name', 'mealType', 'items', 'summary_note'],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: '模型未回傳有效的營養分析結果，請再試一次。' });
        return;
      }

      const parsed = parseJsonPayload<RawFoodAnalysisPayload>(rawText);
      const finalized = finalizeFoodAnalysisResponse(parsed);

      res.json(finalized);
    } catch (error) {
      if (isClientAbortError(error) || res.writableEnded) {
        console.info('Client aborted /api/analyze-food request before completion.');
        return;
      }
      console.error('Error in /api/analyze-food:', error);
      const formatted = formatFullGeminiError(error, {
        mode: route?.mode,
        model: route?.model,
        secretValuesToRedact: getSecretsToRedact(),
      });
      res.status(formatted.status).json({ error: formatted.message });
    } finally {
      clientAbort.cleanup();
    }
  });

  app.post('/api/meal-advice', async (req: Request, res: Response) => {
    if (!enforceDemoRateLimit(req, res)) return;
    const clientAbort = createClientAbortBridge(res);
    let route: ResolvedGeminiRoute | undefined;
    try {
      const { query, remaining, consumed, goals, todayMeals, estimationScale, usePaidApi } =
        req.body as {
          query?: string;
          remaining?: { calories: number; carbs: number; protein: number; fat: number };
          consumed?: { calories: number; carbs: number; protein: number; fat: number };
          goals?: { calories: number; carbs: number; protein: number; fat: number };
          todayMeals?: string[];
          estimationScale?: 'relaxed' | 'standard' | 'conservative';
          usePaidApi?: boolean;
        };

      const trimmedQuery = typeof query === 'string' ? query.trim().slice(0, 400) : '';
      if (!trimmedQuery) {
        res.status(400).json({ error: '請輸入您想詢問的下一餐需求或點選快捷建議。' });
        return;
      }
      if (!remaining || !consumed || !goals) {
        res.status(400).json({ error: '缺少今日營養素剩餘資料，無法產生搭配建議。' });
        return;
      }

      const scale = normalizeEstimationScale(estimationScale);

      route = resolveGeminiRoute('meal-advice', usePaidApi);
      const ai = getAiClientForRoute(route);

      const mealsList =
        Array.isArray(todayMeals) && todayMeals.length > 0
          ? todayMeals.slice(0, 12).join('、')
          : '尚無紀錄';

      const prompt = [
        `【每日目標】熱量 ${goals.calories} kcal｜碳水 ${goals.carbs}g｜蛋白質 ${goals.protein}g｜脂肪 ${goals.fat}g`,
        `【今日已攝取】熱量 ${consumed.calories} kcal｜碳水 ${consumed.carbs}g｜蛋白質 ${consumed.protein}g｜脂肪 ${consumed.fat}g`,
        `【目前精準剩餘空間】熱量 ${remaining.calories} kcal｜碳水 ${remaining.carbs}g｜蛋白質 ${remaining.protein}g｜脂肪 ${remaining.fat}g`,
        `【今日已吃過的餐點】${mealsList}`,
        `【使用者本餐需求】${trimmedQuery}`,
        '',
        '請依系統規則設計 3 個具體可行、份量清楚的搭配方案。',
      ].join('\n');

      const response = await generateContentForRoute(ai, route, {
        contents: prompt,
        clientSignal: clientAbort.signal,
        config: {
          systemInstruction: buildMealAdviceSystemInstruction(
            scale,
            Number(remaining.calories) || 0,
            Number(remaining.protein) || 0
          ),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: {
                type: Type.STRING,
                description: '針對今日剩餘營養素缺口的一句重點分析與建議策略（繁體中文）',
              },
              suggestions: {
                type: Type.ARRAY,
                description: '2 到 3 個具體食物搭配方案',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING, description: '方案名稱（簡潔有吸引力）' },
                    items: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          name: { type: Type.STRING, description: '具體食物品項' },
                          portion: { type: Type.STRING, description: '明確份量（如 1 份 110g、半條、400ml）' },
                        },
                        required: ['name', 'portion'],
                      },
                    },
                    calories: { type: Type.NUMBER },
                    carbs: { type: Type.NUMBER },
                    protein: { type: Type.NUMBER },
                    fat: { type: Type.NUMBER },
                    reason: { type: Type.STRING, description: '為何此組合適合目前剩餘空間的簡短說明' },
                  },
                  required: ['title', 'items', 'calories', 'carbs', 'protein', 'fat', 'reason'],
                },
              },
            },
            required: ['summary', 'suggestions'],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: '模型未回傳有效的搭配建議，請再試一次。' });
        return;
      }

      const parsed = parseJsonPayload<{
        summary?: unknown;
        suggestions?: Array<Record<string, unknown>>;
      }>(rawText);
      res.json({
        summary: String(parsed.summary || '').slice(0, 400),
        suggestions: Array.isArray(parsed.suggestions)
          ? parsed.suggestions.slice(0, 4).map((s: Record<string, unknown>) => ({
              title: String(s.title || '推薦搭配').slice(0, 80),
              items: Array.isArray(s.items)
                ? s.items.slice(0, 8).map((it: Record<string, unknown>) => ({
                    name: String(it.name || '').slice(0, 80),
                    portion: String(it.portion || '').slice(0, 60),
                  }))
                : [],
              calories: normalizeNumber(s.calories, 0, 1),
              carbs: normalizeNumber(s.carbs, 0, 1),
              protein: normalizeNumber(s.protein, 0, 1),
              fat: normalizeNumber(s.fat, 0, 1),
              reason: String(s.reason || '').slice(0, 260),
            }))
          : [],
      });
    } catch (error) {
      if (isClientAbortError(error) || res.writableEnded) {
        console.info('Client aborted /api/meal-advice request before completion.');
        return;
      }
      console.error('Error in /api/meal-advice:', error);
      const formatted = formatFullGeminiError(error, {
        mode: route?.mode,
        model: route?.model,
        secretValuesToRedact: getSecretsToRedact(),
      });
      res.status(formatted.status).json({ error: formatted.message });
    } finally {
      clientAbort.cleanup();
    }
  });

  const httpServer = createHttpServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server: httpServer },
        watch: process.env.DISABLE_HMR === 'true' ? null : undefined,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
