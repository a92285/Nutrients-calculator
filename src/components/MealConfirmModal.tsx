import React, { useEffect, useMemo, useState } from 'react';
import { Bookmark, Check, Loader2, Plus, X } from 'lucide-react';
import {
  FoodAnalysisItem,
  FoodPreset,
  FoodPresetDraft,
  MEAL_TYPE_OPTIONS,
  MealDraft,
  MealType,
} from '../types/nutrition';
import {
  estimateCaloriesFromMacros,
  findMatchingPresetsInText,
  isCalorieMacroMismatch,
  sumMealItems,
  validateMealDraft,
} from '../utils/nutrition';
import { MealItemsEditor } from './MealItemsEditor';

interface MealConfirmModalProps {
  draft: MealDraft | null;
  mode: 'confirm-ai' | 'manual' | 'edit';
  isSaving: boolean;
  presets: FoodPreset[];
  onClose: () => void;
  onConfirm: (draft: MealDraft, saveAsPreset?: FoodPresetDraft) => Promise<void>;
  onOpenPresetSettings: () => void;
}

export function MealConfirmModal({
  draft,
  mode,
  isSaving,
  presets,
  onClose,
  onConfirm,
  onOpenPresetSettings,
}: MealConfirmModalProps) {
  const [selectedPresetId, setSelectedPresetId] = useState('');
  const [name, setName] = useState('');
  const [mealType, setMealType] = useState<MealType>('lunch');
  const [dateKey, setDateKey] = useState('');
  const [calories, setCalories] = useState('0');
  const [carbs, setCarbs] = useState('0');
  const [protein, setProtein] = useState('0');
  const [fat, setFat] = useState('0');
  const [note, setNote] = useState('');
  const [portionSummary, setPortionSummary] = useState('');
  const [items, setItems] = useState<FoodAnalysisItem[]>([]);
  const [showItemsSection, setShowItemsSection] = useState(false);
  const [saveAsPreset, setSaveAsPreset] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (!draft) return;
    const initialItems = draft.items ? [...draft.items] : [];
    setSelectedPresetId('');
    setName(draft.name);
    setMealType(draft.mealType);
    setDateKey(draft.dateKey);
    setCalories(String(draft.calories));
    setCarbs(String(draft.carbs));
    setProtein(String(draft.protein));
    setFat(String(draft.fat));
    setNote(draft.note);
    setPortionSummary(draft.portionSummary);
    setItems(initialItems);
    setShowItemsSection(initialItems.length > 0);
    setSaveAsPreset(false);
    setValidationError(null);
  }, [draft]);

  const nameMatches = useMemo(() => {
    if (mode !== 'manual' || !name.trim() || presets.length === 0) return [];
    return findMatchingPresetsInText(name, presets).filter((p) => p.id !== selectedPresetId);
  }, [mode, name, presets, selectedPresetId]);

  if (!draft) return null;

  const parsedCarbs = Number(carbs) || 0;
  const parsedProtein = Number(protein) || 0;
  const parsedFat = Number(fat) || 0;
  const estimatedKcal = estimateCaloriesFromMacros(parsedCarbs, parsedProtein, parsedFat);
  const isCalorieMismatch = isCalorieMacroMismatch(calories, estimatedKcal);

  const applyPreset = (preset: FoodPreset) => {
    setSelectedPresetId(preset.id);
    setName(preset.name);
    setMealType(preset.mealType);
    setCalories(String(preset.calories));
    setCarbs(String(preset.carbs));
    setProtein(String(preset.protein));
    setFat(String(preset.fat));
    setNote(preset.note);
    setPortionSummary(`套用預設組合：${preset.name}`);
    setItems([]);
    setShowItemsSection(false);
    setValidationError(null);
  };

  const handleChangeItems = (nextItems: FoodAnalysisItem[]) => {
    setItems(nextItems);
    const totals = sumMealItems(nextItems);
    setCalories(String(totals.calories));
    setCarbs(String(totals.carbs));
    setProtein(String(totals.protein));
    setFat(String(totals.fat));
    setValidationError(null);
  };

  const handleSelectPreset = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const presetId = e.target.value;
    setSelectedPresetId(presetId);
    if (!presetId) return;
    const found = presets.find((p) => p.id === presetId);
    if (found) {
      applyPreset(found);
    }
  };

  const heading =
    mode === 'confirm-ai'
      ? '確認 AI 解析結果'
      : mode === 'edit'
        ? '編輯餐點紀錄'
        : '手動新增餐點';

  const submitLabel = mode === 'edit' ? '儲存變更' : '加入今日紀錄';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextDraft: MealDraft = {
      id: draft.id,
      dateKey,
      name,
      note,
      portionSummary,
      mealType,
      calories: Number(calories),
      carbs: Number(carbs),
      protein: Number(protein),
      fat: Number(fat),
      hasPhoto: draft.hasPhoto,
      items,
    };

    const error = validateMealDraft(nextDraft);
    if (error) {
      setValidationError(error);
      return;
    }

    const presetDraft: FoodPresetDraft | undefined =
      saveAsPreset && mode !== 'edit'
        ? {
            name: nextDraft.name,
            note: nextDraft.note,
            mealType: nextDraft.mealType,
            calories: nextDraft.calories,
            carbs: nextDraft.carbs,
            protein: nextDraft.protein,
            fat: nextDraft.fat,
          }
        : undefined;

    setValidationError(null);
    await onConfirm(nextDraft, presetDraft);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="meal-confirm-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-lg max-h-[92vh] bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2 id="meal-confirm-title" className="text-base sm:text-lg font-bold text-slate-900">
              {heading}
            </h2>
            {mode === 'confirm-ai' && (
              <p className="text-xs text-slate-500 mt-0.5">
                尚未寫入紀錄，請先確認或微調下列營養素數字
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉視窗"
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form id="meal-confirm-form" onSubmit={handleSubmit} className="overflow-y-auto px-5 py-4 space-y-4">
          {/* First Row in Manual Mode: Quick Food Preset Dropdown */}
          {mode === 'manual' && (
            <div className="space-y-1.5 rounded-xl bg-slate-50 border border-slate-200/80 p-3">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="manual-preset-select"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700"
                >
                  <Bookmark className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                  <span>快速套用預設組合</span>
                </label>
                <button
                  type="button"
                  onClick={onOpenPresetSettings}
                  className="text-xs font-medium text-emerald-700 hover:text-emerald-800 hover:underline whitespace-nowrap"
                >
                  管理預設組合
                </button>
              </div>
              <select
                id="manual-preset-select"
                value={selectedPresetId}
                onChange={handleSelectPreset}
                disabled={presets.length === 0}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-500 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              >
                {presets.length === 0 ? (
                  <option value="">尚未建立預設組合（可至「管理預設組合」或勾選下方儲存）</option>
                ) : (
                  <>
                    <option value="">-- 下拉選擇預設食物組合 --</option>
                    {presets.map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {preset.name}（{preset.calories} kcal · 蛋{preset.protein} 脂{preset.fat} 碳{preset.carbs}）
                      </option>
                    ))}
                  </>
                )}
              </select>
            </div>
          )}

          {/* Portion Summary & Interactive Itemized Breakdown */}
          {(portionSummary || showItemsSection || items.length > 0) ? (
            <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-2.5">
              {portionSummary && (
                <p className="text-xs text-slate-700 leading-relaxed">
                  <span className="font-semibold text-slate-900">估算依據：</span>
                  {portionSummary}
                </p>
              )}
              {showItemsSection || items.length > 0 ? (
                <div className={portionSummary ? 'pt-2 border-t border-slate-200/80' : ''}>
                  <MealItemsEditor
                    items={items}
                    onChangeItems={handleChangeItems}
                    isBusy={isSaving}
                  />
                </div>
              ) : (
                <div className="pt-1.5 border-t border-slate-200/80">
                  <button
                    type="button"
                    onClick={() => setShowItemsSection(true)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800 hover:underline"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>新增細項拆解</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowItemsSection(true)}
                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800 hover:underline"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>新增細項拆解（可逐項加總）</span>
              </button>
            </div>
          )}

          {/* Food Name */}
          <div className="space-y-1.5">
            <label htmlFor="confirm-meal-name" className="block text-xs font-semibold text-slate-700">
              食物／餐點名稱
            </label>
            <input
              id="confirm-meal-name"
              type="text"
              required
              maxLength={120}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (selectedPresetId) setSelectedPresetId('');
              }}
              placeholder="例如：舒肥雞胸便當（飯半碗）"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
            {nameMatches.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[11px] text-slate-500">符合預設組合：</span>
                {nameMatches.slice(0, 3).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-medium text-emerald-800 hover:bg-emerald-100 transition-colors"
                  >
                    <Bookmark className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>套用「{preset.name}」</span>
                    <span className="font-numeric text-emerald-700">{preset.calories} kcal</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Meal Type & Date */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="confirm-meal-type" className="block text-xs font-semibold text-slate-700">
                餐別
              </label>
              <select
                id="confirm-meal-type"
                value={mealType}
                onChange={(e) => setMealType(e.target.value as MealType)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              >
                {MEAL_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="confirm-meal-date" className="block text-xs font-semibold text-slate-700">
                日期
              </label>
              <input
                id="confirm-meal-date"
                type="date"
                required
                value={dateKey}
                onChange={(e) => setDateKey(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 py-2 text-sm font-numeric text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>
          </div>

          {/* Macros Numeric Grid */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="confirm-calories" className="text-xs font-semibold text-slate-700">
                  熱量 (kcal)
                </label>
                <button
                  type="button"
                  onClick={() => setCalories(String(estimatedKcal))}
                  className={`text-[11px] hover:underline whitespace-nowrap ${
                    isCalorieMismatch
                      ? 'font-semibold text-red-600 hover:text-red-700'
                      : 'text-emerald-700'
                  }`}
                >
                  套用 {estimatedKcal}
                </button>
              </div>
              <input
                id="confirm-calories"
                type="number"
                inputMode="decimal"
                min={0}
                max={10000}
                step={0.1}
                required
                data-calorie-mismatch={isCalorieMismatch ? 'true' : 'false'}
                aria-describedby={isCalorieMismatch ? 'confirm-calories-mismatch' : undefined}
                value={calories}
                onChange={(e) => setCalories(e.target.value)}
                className={`w-full min-h-[44px] rounded-xl border px-3.5 py-2 text-base font-semibold font-numeric focus:outline-none focus:ring-2 transition-colors ${
                  isCalorieMismatch
                    ? 'border-red-500 bg-red-50/40 text-red-900 focus:border-red-600 focus:ring-red-600/20'
                    : 'border-slate-300 text-slate-900 focus:border-emerald-600 focus:ring-emerald-600/20'
                }`}
              />
              {isCalorieMismatch && (
                <p id="confirm-calories-mismatch" className="text-[11px] text-red-600 font-numeric">
                  與營養素換算（{estimatedKcal} kcal）不一致
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="confirm-protein" className="block text-xs font-semibold text-emerald-800">
                蛋白質 (g)
              </label>
              <input
                id="confirm-protein"
                type="number"
                inputMode="decimal"
                min={0}
                max={1000}
                step={0.1}
                required
                value={protein}
                onChange={(e) => setProtein(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-base font-semibold font-numeric text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="confirm-fat" className="block text-xs font-semibold text-blue-800">
                脂肪 (g)
              </label>
              <input
                id="confirm-fat"
                type="number"
                inputMode="decimal"
                min={0}
                max={500}
                step={0.1}
                required
                value={fat}
                onChange={(e) => setFat(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-base font-semibold font-numeric text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="confirm-carbs" className="block text-xs font-semibold text-amber-800">
                碳水化合物 (g)
              </label>
              <input
                id="confirm-carbs"
                type="number"
                inputMode="decimal"
                min={0}
                max={1000}
                step={0.1}
                required
                value={carbs}
                onChange={(e) => setCarbs(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-base font-semibold font-numeric text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>
          </div>

          {/* Note */}
          <div className="space-y-1.5">
            <label htmlFor="confirm-note" className="block text-xs font-semibold text-slate-700">
              備註（選填）
            </label>
            <input
              id="confirm-note"
              type="text"
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="例如：去皮、醬料減半、官方營養標示"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>

          {/* Optional Save as Reusable Preset */}
          {mode !== 'edit' && !selectedPresetId && (
            <label className="flex items-center gap-2.5 pt-1 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={saveAsPreset}
                onChange={(e) => setSaveAsPreset(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
              />
              <span className="text-xs text-slate-700">
                同時存為常用食物組合（方便下次下拉選取或輸入名稱快速讀取）
              </span>
            </label>
          )}

          {validationError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs sm:text-sm text-red-700"
            >
              {validationError}
            </div>
          )}
        </form>

        {/* Sticky Footer CTA */}
        <div className="px-5 py-4 border-t border-slate-100 bg-slate-50/70 flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            取消
          </button>
          <button
            type="submit"
            form="meal-confirm-form"
            disabled={isSaving}
            className="flex-1 min-h-[48px] px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-60 inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            {isSaving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>儲存中...</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4" aria-hidden="true" />
                <span>{submitLabel}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
