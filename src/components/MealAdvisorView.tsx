import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Loader2, PlusCircle, UtensilsCrossed } from 'lucide-react';
import { isRequestCanceledError, requestNextMealAdvice } from '../services/geminiApi';
import {
  ESTIMATION_SCALE_LABELS,
  EstimationScale,
  MacroGoals,
  MacroSummary,
  MealAdviceResponse,
  MealAdviceSuggestion,
  MealDraft,
} from '../types/nutrition';
import { inferDefaultMealType } from '../utils/nutrition';
import { ApiModeBadge } from './ApiModeBadge';

interface MealAdvisorViewProps {
  todayKey: string;
  goals: MacroGoals;
  consumed: MacroSummary;
  remaining: MacroSummary;
  todayMealNames: string[];
  estimationScale: EstimationScale;
  usePaidApi: boolean;
  demoMode?: boolean;
  onApplySuggestionToConfirm: (draft: MealDraft) => void;
  onOpenSettings: () => void;
  onOpenApiModeSettings: () => void;
}

const PRESET_PROMPTS = [
  { label: '超商晚餐建議', query: '請給我 7-11 或全家買得到的超商晚餐搭配建議' },
  { label: '自煮高蛋白建議', query: '請給我簡單快速的自煮高蛋白晚餐搭配與克數建議' },
  { label: '外食控醣搭配', query: '晚餐需要外食，請給我控醣且補齊蛋白質的搭配建議' },
  { label: '健身後補充', query: '剛運動完，請給我適合恢復體力且符合剩餘空間的餐點建議' },
];

export function MealAdvisorView({
  todayKey,
  goals,
  consumed,
  remaining,
  todayMealNames,
  estimationScale,
  usePaidApi,
  demoMode = false,
  onApplySuggestionToConfirm,
  onOpenSettings,
  onOpenApiModeSettings,
}: MealAdvisorViewProps) {
  const abortControllerRef = useRef<AbortController | null>(null);
  const [query, setQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [cancelNotice, setCancelNotice] = useState<string | null>(null);
  const [advice, setAdvice] = useState<MealAdviceResponse | null>(null);
  const [lastQuery, setLastQuery] = useState('');

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!isLoading) {
      setElapsedSeconds(0);
      return;
    }

    setElapsedSeconds(0);
    const intervalId = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [isLoading]);

  const handleCancelAdvisor = () => {
    if (!abortControllerRef.current) return;
    abortControllerRef.current.abort();
  };

  const runAdvisor = async (promptText: string) => {
    if (isLoading) return;

    const trimmed = promptText.trim();
    if (!trimmed) {
      setErrorMessage('請輸入您的需求，或點選上方任一快捷建議按鈕。');
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setErrorMessage(null);
    setCancelNotice(null);
    setIsLoading(true);
    setLastQuery(trimmed);

    try {
      const result = await requestNextMealAdvice(
        {
          query: trimmed,
          remaining,
          consumed,
          goals,
          todayMeals: todayMealNames,
          estimationScale,
          usePaidApi,
        },
        { signal: controller.signal }
      );
      setAdvice(result);
    } catch (err) {
      if (isRequestCanceledError(err)) {
        setCancelNotice('已取消本次規劃，您的提問內容已保留，隨時可重新查詢。');
      } else {
        setErrorMessage(err instanceof Error ? err.message : '無法取得建議，請稍後再試。');
      }
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
        setIsLoading(false);
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runAdvisor(query);
  };

  const handleUseSuggestion = (suggestion: MealAdviceSuggestion) => {
    const itemsText = suggestion.items.map((it) => `${it.name}（${it.portion}）`).join('、');
    onApplySuggestionToConfirm({
      dateKey: todayKey,
      name: suggestion.title,
      note: itemsText,
      portionSummary: suggestion.reason,
      mealType: inferDefaultMealType(),
      calories: suggestion.calories,
      carbs: suggestion.carbs,
      protein: suggestion.protein,
      fat: suggestion.fat,
      hasPhoto: false,
    });
  };

  const budgetCards = [
    { label: '剩餘熱量', value: remaining.calories, unit: 'kcal' },
    { label: '剩餘蛋白質', value: remaining.protein, unit: 'g' },
    { label: '剩餘脂肪', value: remaining.fat, unit: 'g' },
    { label: '剩餘碳水', value: remaining.carbs, unit: 'g' },
  ];

  return (
    <div className="space-y-6">
      {/* Exact Remaining Budget Snapshot sent to Gemini */}
      <section
        aria-label="今日目前精準剩餘空間"
        className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4"
      >
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900">下一餐搭配顧問</h1>
              <ApiModeBadge
                usePaidApi={usePaidApi}
                demoMode={demoMode}
                onClick={onOpenApiModeSettings}
              />
            </div>
            <p className="text-xs text-slate-500">
              估計尺度：
              <button
                type="button"
                onClick={onOpenSettings}
                className="font-medium text-slate-700 hover:text-emerald-700 underline decoration-slate-300 underline-offset-4 transition-colors"
              >
                {ESTIMATION_SCALE_LABELS[estimationScale]}
              </button>
            </p>
          </div>
          <p className="text-sm text-slate-600 mt-1">
            提問時系統會自動帶入您今天目前精準的剩餘熱量、三大營養素與估計尺度，規劃具體份量搭配。
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
          {budgetCards.map((item) => {
            const isOver = item.value < 0;
            return (
              <div key={item.label} className="rounded-xl bg-slate-50 px-3.5 py-3">
                <p className="text-xs text-slate-500">
                  {isOver ? item.label.replace('剩餘', '已超標') : item.label}
                </p>
                <p
                  className={`text-lg sm:text-xl font-bold font-numeric mt-0.5 ${
                    isOver ? 'text-red-600' : 'text-slate-900'
                  }`}
                >
                  {isOver ? `+${Math.abs(item.value)}` : item.value}
                  <span className="text-xs font-normal text-slate-500 ml-1">{item.unit}</span>
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Preset Quick Actions & Custom Prompt Input */}
      <section
        aria-label="詢問下一餐搭配"
        className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4"
      >
        <div className="space-y-2">
          <p className="text-xs font-semibold text-slate-700">一鍵快捷詢問</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {PRESET_PROMPTS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                disabled={isLoading}
                onClick={() => {
                  setQuery(preset.query);
                  void runAdvisor(preset.query);
                }}
                className="min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-300 hover:text-emerald-900 text-xs sm:text-sm font-medium text-slate-800 transition-colors text-left flex items-center justify-between gap-2 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
              >
                <span className="truncate">{preset.label}</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 pt-2 border-t border-slate-100">
          <label htmlFor="advisor-query-input" className="block text-xs font-semibold text-slate-700">
            自訂條件詢問（例如想吃的餐廳類型、預算、手邊食材）
          </label>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              id="advisor-query-input"
              type="text"
              maxLength={400}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                if (errorMessage) setErrorMessage(null);
                if (cancelNotice) setCancelNotice(null);
              }}
              placeholder="例如：冰箱有鮭魚、豆腐跟高麗菜，晚餐怎麼配最剛好？"
              className="flex-1 min-h-[48px] rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
            <div className="flex items-stretch gap-2 shrink-0">
              <button
                type="submit"
                disabled={isLoading}
                className="flex-1 sm:flex-none min-h-[48px] px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-65 inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                    <span>
                      規劃搭配中...{elapsedSeconds >= 3 ? ` (${elapsedSeconds}s)` : ''}
                    </span>
                  </>
                ) : (
                  <>
                    <UtensilsCrossed className="w-4 h-4" aria-hidden="true" />
                    <span>取得搭配建議</span>
                  </>
                )}
              </button>

              {isLoading && (
                <button
                  type="button"
                  onClick={handleCancelAdvisor}
                  className="min-h-[48px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500"
                >
                  取消
                </button>
              )}
            </div>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs sm:text-sm text-red-700 whitespace-pre-wrap break-words"
            >
              {errorMessage}
            </div>
          )}

          {cancelNotice && !errorMessage && !isLoading && (
            <div
              role="status"
              className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs sm:text-sm text-slate-700"
            >
              {cancelNotice}
            </div>
          )}
        </form>
      </section>

      {/* AI Advice Results */}
      {isLoading && (
        <section
          aria-live="polite"
          className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 text-sm font-medium text-slate-700">
              <Loader2 className="w-4 h-4 animate-spin text-emerald-600 shrink-0" aria-hidden="true" />
              <span>
                正在依據您今日剩餘空間規劃「{lastQuery}」...
                {elapsedSeconds >= 3 ? ` (${elapsedSeconds}s)` : ''}
              </span>
            </div>
            <button
              type="button"
              onClick={handleCancelAdvisor}
              className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              取消規劃
            </button>
          </div>
          {elapsedSeconds >= 10 && (
            <p className="text-xs text-slate-500 leading-relaxed">
              {usePaidApi && !demoMode
                ? '高精度模型正在進行營養素配比規劃，通常需要 15～40 秒，請稍候或隨時點擊「取消」重試。'
                : '模型回應較慢或雲端服務喚醒中，系統會自動切換備用路線，您也可隨時點擊「取消」重試。'}
            </p>
          )}
          <div className="space-y-3 animate-pulse">
            <div className="h-4 bg-slate-100 rounded w-3/4" />
            <div className="h-24 bg-slate-100 rounded-xl" />
            <div className="h-24 bg-slate-100 rounded-xl" />
          </div>
        </section>
      )}

      {!isLoading && advice && (
        <section aria-label="推薦搭配方案" className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="space-y-1.5">
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                為您量身規劃的下一餐建議
              </h2>
              <p className="text-sm text-slate-700 leading-relaxed">{advice.summary}</p>
            </div>

            <div className="divide-y divide-slate-200 border-t border-slate-200">
              {advice.suggestions.map((suggestion, idx) => (
                <article key={`${suggestion.title}-${idx}`} className="py-5 first:pt-4 last:pb-1 space-y-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-base font-bold text-slate-900">
                      0{idx + 1}. {suggestion.title}
                    </h3>
                    <span className="text-sm font-bold text-emerald-700 font-numeric whitespace-nowrap">
                      約 {suggestion.calories} kcal
                    </span>
                  </div>

                  <p className="text-xs sm:text-sm text-slate-600 font-numeric">
                    蛋白質 {suggestion.protein}g · 脂肪 {suggestion.fat}g · 碳水 {suggestion.carbs}g
                  </p>

                  <ul className="space-y-1.5 text-sm text-slate-800">
                    {suggestion.items.map((item, iIdx) => (
                      <li
                        key={`${item.name}-${iIdx}`}
                        className="flex items-baseline justify-between gap-3 py-1 border-b border-slate-100 last:border-b-0"
                      >
                        <span>{item.name}</span>
                        <span className="text-xs sm:text-sm font-medium text-slate-600 font-numeric shrink-0">
                          {item.portion}
                        </span>
                      </li>
                    ))}
                  </ul>

                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                    {suggestion.reason}
                  </p>

                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => handleUseSuggestion(suggestion)}
                      className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors"
                    >
                      <PlusCircle className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                      <span>吃這個！帶入確認卡片</span>
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
