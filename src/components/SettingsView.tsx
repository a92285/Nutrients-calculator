import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import { Check, Cloud, LogIn, LogOut, RotateCcw, ShieldCheck } from 'lucide-react';
import {
  DEFAULT_GOALS,
  ESTIMATION_SCALE_OPTIONS,
  EstimationScale,
  FoodPreset,
  FoodPresetDraft,
  MacroGoals,
} from '../types/nutrition';
import {
  estimateCaloriesFromMacros,
  isCalorieMacroMismatch,
  validateGoals,
} from '../utils/nutrition';
import { ApiModeBadge } from './ApiModeBadge';
import { FoodPresetsManager } from './FoodPresetsManager';

interface SettingsViewProps {
  goals: MacroGoals;
  onSaveGoals: (goals: MacroGoals) => Promise<void>;
  estimationScale: EstimationScale;
  onChangeEstimationScale: (scale: EstimationScale) => Promise<void>;
  usePaidApi: boolean;
  demoMode?: boolean;
  demoRateLimit?: { perMinute: number; perDay: number } | null;
  firebaseEnabled?: boolean;
  onToggleUsePaidApi: (enabled: boolean) => void;
  presets: FoodPreset[];
  onCreatePreset: (draft: FoodPresetDraft) => Promise<void>;
  onUpdatePreset: (presetId: string, draft: FoodPresetDraft) => Promise<void>;
  onDeletePreset: (presetId: string) => Promise<void>;
  user: User | null;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function SettingsView({
  goals,
  onSaveGoals,
  estimationScale,
  onChangeEstimationScale,
  usePaidApi,
  demoMode = false,
  demoRateLimit = null,
  firebaseEnabled = true,
  onToggleUsePaidApi,
  presets,
  onCreatePreset,
  onUpdatePreset,
  onDeletePreset,
  user,
  onSignIn,
  onSignOut,
}: SettingsViewProps) {
  const [calories, setCalories] = useState(String(goals.calories));
  const [carbs, setCarbs] = useState(String(goals.carbs));
  const [protein, setProtein] = useState(String(goals.protein));
  const [fat, setFat] = useState(String(goals.fat));
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [isSavingScale, setIsSavingScale] = useState(false);
  const [scaleSavedNotice, setScaleSavedNotice] = useState(false);
  const [scaleError, setScaleError] = useState<string | null>(null);
  const [apiModeSavedNotice, setApiModeSavedNotice] = useState(false);

  useEffect(() => {
    setCalories(String(goals.calories));
    setCarbs(String(goals.carbs));
    setProtein(String(goals.protein));
    setFat(String(goals.fat));
  }, [goals]);

  const handleSelectScale = async (nextScale: EstimationScale) => {
    if (nextScale === estimationScale || isSavingScale) return;
    setScaleError(null);
    setIsSavingScale(true);
    try {
      await onChangeEstimationScale(nextScale);
      setScaleSavedNotice(true);
      setTimeout(() => setScaleSavedNotice(false), 2500);
    } catch (err) {
      setScaleError(err instanceof Error ? err.message : '儲存估計尺度失敗，請重試。');
    } finally {
      setIsSavingScale(false);
    }
  };

  const activeScaleMeta =
    ESTIMATION_SCALE_OPTIONS.find((opt) => opt.value === estimationScale) ||
    ESTIMATION_SCALE_OPTIONS[1];

  const estimatedKcal = estimateCaloriesFromMacros(
    Number(carbs) || 0,
    Number(protein) || 0,
    Number(fat) || 0
  );
  const isCalorieMismatch = isCalorieMacroMismatch(calories, estimatedKcal);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextGoals: MacroGoals = {
      calories: Number(calories),
      carbs: Number(carbs),
      protein: Number(protein),
      fat: Number(fat),
    };

    const validationError = validateGoals(nextGoals);
    if (validationError) {
      setErrorMessage(validationError);
      setSavedNotice(false);
      return;
    }

    setErrorMessage(null);
    setIsSaving(true);
    try {
      await onSaveGoals(nextGoals);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 3000);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : '儲存目標失敗，請重試。');
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetDefaults = () => {
    setCalories(String(DEFAULT_GOALS.calories));
    setCarbs(String(DEFAULT_GOALS.carbs));
    setProtein(String(DEFAULT_GOALS.protein));
    setFat(String(DEFAULT_GOALS.fat));
    setErrorMessage(null);
    setSavedNotice(false);
  };

  return (
    <div className="max-w-2xl space-y-6">
      {/* Daily Goals Form */}
      <section
        aria-label="每日營養素目標設定"
        className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">每日目標設定</h1>
            <p className="text-sm text-slate-600 mt-1">
              隨時調整您的每日熱量與三大營養素目標，儀表板與下一餐顧問會即時套用。
            </p>
          </div>
          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>恢復預設目標</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 border-t border-slate-100 pt-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="goal-calories" className="text-xs font-semibold text-slate-700">
                  每日熱量目標 (kcal)
                </label>
                <button
                  type="button"
                  onClick={() => setCalories(String(estimatedKcal))}
                  className={`text-xs hover:underline whitespace-nowrap ${
                    isCalorieMismatch
                      ? 'font-semibold text-red-600 hover:text-red-700'
                      : 'text-emerald-700'
                  }`}
                >
                  依營養素套用 {estimatedKcal}
                </button>
              </div>
              <input
                id="goal-calories"
                type="number"
                inputMode="decimal"
                min={100}
                max={10000}
                step={0.1}
                required
                data-calorie-mismatch={isCalorieMismatch ? 'true' : 'false'}
                aria-describedby={isCalorieMismatch ? 'goal-calories-mismatch' : undefined}
                value={calories}
                onChange={(e) => {
                  setCalories(e.target.value);
                  setSavedNotice(false);
                }}
                className={`w-full min-h-[46px] rounded-xl border px-3.5 py-2 text-base font-semibold font-numeric focus:outline-none focus:ring-2 transition-colors ${
                  isCalorieMismatch
                    ? 'border-red-500 bg-red-50/40 text-red-900 focus:border-red-600 focus:ring-red-600/20'
                    : 'border-slate-300 text-slate-900 focus:border-emerald-600 focus:ring-emerald-600/20'
                }`}
              />
              {isCalorieMismatch && (
                <p id="goal-calories-mismatch" className="text-[11px] text-red-600 font-numeric">
                  與營養素換算（{estimatedKcal} kcal）不一致
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="goal-protein" className="block text-xs font-semibold text-emerald-800">
                蛋白質目標 (g)
              </label>
              <input
                id="goal-protein"
                type="number"
                inputMode="decimal"
                min={0}
                max={1000}
                step={1}
                required
                value={protein}
                onChange={(e) => {
                  setProtein(e.target.value);
                  setSavedNotice(false);
                }}
                className="w-full min-h-[46px] rounded-xl border border-slate-300 px-3.5 py-2 text-base font-semibold font-numeric text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="goal-fat" className="block text-xs font-semibold text-blue-800">
                脂肪目標 (g)
              </label>
              <input
                id="goal-fat"
                type="number"
                inputMode="decimal"
                min={0}
                max={500}
                step={1}
                required
                value={fat}
                onChange={(e) => {
                  setFat(e.target.value);
                  setSavedNotice(false);
                }}
                className="w-full min-h-[46px] rounded-xl border border-slate-300 px-3.5 py-2 text-base font-semibold font-numeric text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="goal-carbs" className="block text-xs font-semibold text-amber-800">
                碳水化合物目標 (g)
              </label>
              <input
                id="goal-carbs"
                type="number"
                inputMode="decimal"
                min={0}
                max={1500}
                step={1}
                required
                value={carbs}
                onChange={(e) => {
                  setCarbs(e.target.value);
                  setSavedNotice(false);
                }}
                className="w-full min-h-[46px] rounded-xl border border-slate-300 px-3.5 py-2 text-base font-semibold font-numeric text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>
          </div>

          <p className="text-xs text-slate-500 font-numeric">
            目前三大營養素換算總熱量：{estimatedKcal} kcal（4×蛋白質 ＋ 9×脂肪 ＋ 4×碳水） · 預設值：1800 kcal / 135g / 60g / 180g
          </p>

          {errorMessage && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs sm:text-sm text-red-700"
            >
              {errorMessage}
            </div>
          )}

          {savedNotice && (
            <div
              role="status"
              className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs sm:text-sm text-emerald-800 flex items-center gap-2"
            >
              <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>已更新每日營養素目標。</span>
            </div>
          )}

          <div className="pt-1">
            <button
              type="submit"
              disabled={isSaving}
              className="min-h-[48px] px-6 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-60 inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Check className="w-4 h-4" aria-hidden="true" />
              <span>{isSaving ? '儲存中...' : '儲存目標'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* AI API Mode Toggle Section */}
      <section
        id="api-mode-section"
        aria-label="AI 模型與付費 API 設定"
        className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4 scroll-mt-20"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                啟用付費高精度 API（Gemini 4）
              </h2>
              <ApiModeBadge usePaidApi={usePaidApi} demoMode={demoMode} />
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              {demoMode
                ? '公開展示模式由後端強制鎖定標準模式，並使用獨立展示金鑰與頻率限制，確保展示環境安全運作。'
                : '切換後端使用的 Gemini API 模式與模型配置。設定狀態儲存於本機瀏覽器，所有金鑰僅於伺服器端讀取。'}
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={demoMode ? false : usePaidApi}
            aria-disabled={demoMode}
            disabled={demoMode}
            aria-label="啟用付費高精度 API（Gemini 4）"
            onClick={() => {
              if (demoMode) return;
              onToggleUsePaidApi(!usePaidApi);
              setApiModeSavedNotice(true);
              window.setTimeout(() => setApiModeSavedNotice(false), 2500);
            }}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 mt-0.5 ${
              demoMode
                ? 'bg-slate-200 cursor-not-allowed opacity-70'
                : usePaidApi
                  ? 'bg-amber-500 cursor-pointer'
                  : 'bg-slate-300 cursor-pointer'
            }`}
          >
            <span
              aria-hidden="true"
              className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-sm ring-0 transition-transform ${
                !demoMode && usePaidApi ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {demoMode && (
          <div
            role="note"
            className="rounded-xl border border-teal-200 bg-teal-50/70 px-3.5 py-2.5 text-xs sm:text-sm text-teal-900 flex items-start gap-2.5 leading-relaxed"
          >
            <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              目前為公開展示模式：僅開放標準模式（含免費模型自動降級保護）
              {demoRateLimit
                ? `，單一連線限流每分鐘 ${demoRateLimit.perMinute} 次、每日 ${demoRateLimit.perDay} 次`
                : ''}
              。自架或個人部署時，只要關閉 <code className="font-mono text-[11px]">DEMO_MODE</code>{' '}
              並於後端設定 <code className="font-mono text-[11px]">PAID_GEMINI_API_KEY</code>{' '}
              即可啟用高精度路線。
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div
            className={`rounded-xl border p-3.5 space-y-1.5 transition-colors ${
              demoMode || !usePaidApi
                ? 'border-emerald-500 bg-emerald-50/60'
                : 'border-slate-200 bg-slate-50/60 opacity-75'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-900">標準模式（預設）</span>
              {(demoMode || !usePaidApi) && (
                <span className="text-[11px] font-semibold text-emerald-700">使用中</span>
              )}
            </div>
            <div className="space-y-1 text-xs text-slate-600 leading-relaxed">
              <p className="font-medium text-slate-700">使用模型：</p>
              <ul className="space-y-1.5 pl-2">
                <li className="flex items-start">
                  <span className="shrink-0">・解析營養成分：</span>
                  <span className="flex flex-col">
                    <span className="flex flex-wrap items-baseline gap-x-1">
                      <code className="font-mono text-[11px] text-slate-800 whitespace-nowrap">gemini-4-hydrogen</code>
                      <span className="whitespace-nowrap">(思考程度-低)</span>
                    </span>
                    <code className="font-mono text-[11px] text-slate-500">gemini-3.8-flash</code>
                    <code className="font-mono text-[11px] text-slate-500">gemini-3.5-flash-lite</code>
                  </span>
                </li>
                <li className="flex items-start">
                  <span className="shrink-0">・下一餐顧問：</span>
                  <span className="flex flex-col">
                    <span className="flex flex-wrap items-baseline gap-x-1">
                      <code className="font-mono text-[11px] text-slate-800 whitespace-nowrap">gemini-4-hydrogen</code>
                      <span className="whitespace-nowrap">(思考程度-預設)</span>
                    </span>
                    <code className="font-mono text-[11px] text-slate-500">gemini-3.8-flash</code>
                    <code className="font-mono text-[11px] text-slate-500">gemini-3.5-flash-lite</code>
                  </span>
                </li>
              </ul>
            </div>
          </div>

          <div
            className={`rounded-xl border p-3.5 space-y-1.5 transition-colors ${
              !demoMode && usePaidApi
                ? 'border-amber-400 bg-amber-50/70'
                : 'border-slate-200 bg-slate-50/60 opacity-75'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-900">高精度模式</span>
              {demoMode ? (
                <span className="text-[11px] font-medium text-slate-500">展示模式鎖定</span>
              ) : (
                usePaidApi && (
                  <span className="text-[11px] font-semibold text-amber-800">使用中</span>
                )
              )}
            </div>
            <div className="space-y-1 text-xs text-slate-600 leading-relaxed">
              <p className="font-medium text-slate-700">使用模型：</p>
              <ul className="space-y-1.5 pl-2">
                <li className="flex items-start">
                  <span className="shrink-0">・解析營養成分：</span>
                  <span className="flex flex-wrap items-baseline gap-x-1">
                    <code className="font-mono text-[11px] text-slate-800 whitespace-nowrap">gemini-4-hydrogen</code>
                    <span className="whitespace-nowrap">(思考程度-低)</span>
                  </span>
                </li>
                <li className="flex items-start">
                  <span className="shrink-0">・下一餐顧問：</span>
                  <span className="flex flex-wrap items-baseline gap-x-1">
                    <code className="font-mono text-[11px] text-slate-800 whitespace-nowrap">gemini-4-neon</code>
                    <span className="whitespace-nowrap">(思考程度-預設)</span>
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </div>

        {apiModeSavedNotice && (
          <div
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs sm:text-sm text-emerald-800 flex items-center gap-2"
          >
            <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              已切換為「{usePaidApi ? '高精度模式' : '標準模式'}」，設定已儲存在本機。
            </span>
          </div>
        )}
      </section>

      {/* Reusable Food Nutrition Presets Manager */}
      <FoodPresetsManager
        presets={presets}
        onCreatePreset={onCreatePreset}
        onUpdatePreset={onUpdatePreset}
        onDeletePreset={onDeletePreset}
      />

      {/* AI Calorie Estimation Scale Section */}
      <section
        aria-label="熱量估計尺度"
        className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4"
      >
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900">熱量估計尺度</h2>
          <p className="text-sm text-slate-600 mt-1">
            僅調整模糊外食的估算尺度，並同步套用於「AI 解析」與「下一餐顧問」；包裝標示與精確克數一律照實計算。
          </p>
        </div>

        <div
          role="radiogroup"
          aria-label="熱量估計尺度"
          className="grid grid-cols-3 gap-2.5 pt-1"
        >
          {ESTIMATION_SCALE_OPTIONS.map((option) => {
            const isSelected = estimationScale === option.value;
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={isSelected}
                disabled={isSavingScale}
                onClick={() => handleSelectScale(option.value)}
                className={`min-h-[64px] px-3 py-3 rounded-xl border text-center flex flex-col items-center justify-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 disabled:opacity-60 ${
                  isSelected
                    ? 'border-emerald-600 bg-emerald-50/70 text-emerald-950'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-300'
                }`}
              >
                <span className="text-sm sm:text-base font-bold whitespace-nowrap">
                  {option.label}
                </span>
                <span
                  className={`text-[11px] leading-tight ${
                    isSelected ? 'text-emerald-800' : 'text-slate-500'
                  }`}
                >
                  {option.shortDesc}
                </span>
              </button>
            );
          })}
        </div>

        <p className="text-xs text-slate-600 leading-relaxed pt-1 border-t border-slate-100">
          目前模式：<span className="font-semibold text-slate-900">{activeScaleMeta.label}</span>
          {' · '}
          {activeScaleMeta.detailDesc}
        </p>

        {scaleError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs sm:text-sm text-red-700"
          >
            {scaleError}
          </div>
        )}

        {scaleSavedNotice && (
          <div
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs sm:text-sm text-emerald-800 flex items-center gap-2"
          >
            <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>已切換熱量估計尺度為「{activeScaleMeta.label}」。</span>
          </div>
        )}
      </section>

      {/* Google Cloud Sync Account Section */}
      <section
        aria-label="帳號與雲端跨裝置同步"
        className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-start gap-3">
          <Cloud className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900">Google 帳號雲端同步</h2>
            {!firebaseEnabled ? (
              <p className="text-sm text-slate-600 leading-relaxed">
                目前環境未連結 Firebase 雲端資料庫，正以純本機瀏覽模式運作（所有飲食紀錄、目標與預設組合皆儲存在此瀏覽器的 <code className="font-mono text-xs">localStorage</code>）。若要啟用跨裝置同步，請依 README 設定 <code className="font-mono text-xs">VITE_FIREBASE_*</code> 環境變數。
              </p>
            ) : user ? (
              <p className="text-sm text-slate-600 leading-relaxed">
                目前已登入 <span className="font-semibold text-slate-900">{user.email || user.displayName}</span>
                。您的每日飲食紀錄與目標設定均即時儲存於 Firestore 雲端資料庫，手機與電腦登入同一帳號即可自動同步。
              </p>
            ) : (
              <p className="text-sm text-slate-600 leading-relaxed">
                目前為本機瀏覽模式（資料暫存於此瀏覽器）。登入 Google 帳號後，所有紀錄將自動同步至雲端資料庫，換裝置或清除快取也不會遺失。
              </p>
            )}
          </div>
        </div>

        {firebaseEnabled && (
          <div>
            {user ? (
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                <span>登出 Google 帳號</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors"
              >
                <LogIn className="w-4 h-4" aria-hidden="true" />
                <span>使用 Google 帳號登入同步</span>
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
