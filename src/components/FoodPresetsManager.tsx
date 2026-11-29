import React, { useState } from 'react';
import { Bookmark, Check, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  FoodPreset,
  FoodPresetDraft,
  MEAL_TYPE_LABELS,
  MEAL_TYPE_OPTIONS,
  MealType,
} from '../types/nutrition';
import {
  estimateCaloriesFromMacros,
  isCalorieMacroMismatch,
  validatePresetDraft,
} from '../utils/nutrition';

interface FoodPresetsManagerProps {
  presets: FoodPreset[];
  onCreatePreset: (draft: FoodPresetDraft) => Promise<void>;
  onUpdatePreset: (presetId: string, draft: FoodPresetDraft) => Promise<void>;
  onDeletePreset: (presetId: string) => Promise<void>;
}

export function FoodPresetsManager({
  presets,
  onCreatePreset,
  onUpdatePreset,
  onDeletePreset,
}: FoodPresetsManagerProps) {
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [mealType, setMealType] = useState<MealType>('breakfast');
  const [calories, setCalories] = useState('0');
  const [carbs, setCarbs] = useState('0');
  const [protein, setProtein] = useState('0');
  const [fat, setFat] = useState('0');
  const [note, setNote] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const estimatedKcal = estimateCaloriesFromMacros(
    Number(carbs) || 0,
    Number(protein) || 0,
    Number(fat) || 0
  );
  const isCalorieMismatch = isCalorieMacroMismatch(calories, estimatedKcal);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setMealType('breakfast');
    setCalories('0');
    setCarbs('0');
    setProtein('0');
    setFat('0');
    setNote('');
    setErrorMessage(null);
    setIsFormOpen(false);
  };

  const openCreateForm = () => {
    setEditingId(null);
    setName('');
    setMealType('breakfast');
    setCalories('0');
    setCarbs('0');
    setProtein('0');
    setFat('0');
    setNote('');
    setErrorMessage(null);
    setStatusNotice(null);
    setIsFormOpen(true);
  };

  const openEditForm = (preset: FoodPreset) => {
    setEditingId(preset.id);
    setName(preset.name);
    setMealType(preset.mealType);
    setCalories(String(preset.calories));
    setCarbs(String(preset.carbs));
    setProtein(String(preset.protein));
    setFat(String(preset.fat));
    setNote(preset.note);
    setErrorMessage(null);
    setStatusNotice(null);
    setConfirmDeleteId(null);
    setIsFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const draft: FoodPresetDraft = {
      id: editingId ?? undefined,
      name,
      mealType,
      calories: Number(calories),
      carbs: Number(carbs),
      protein: Number(protein),
      fat: Number(fat),
      note,
    };

    const validationError = validatePresetDraft(draft);
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    const normalizedName = draft.name.trim().toLowerCase();
    const duplicate = presets.find(
      (p) => p.id !== editingId && p.name.trim().toLowerCase() === normalizedName
    );
    if (duplicate) {
      setErrorMessage(`已存在同名組合「${duplicate.name}」，請使用不同名稱或直接編輯該組合。`);
      return;
    }

    setErrorMessage(null);
    setIsSaving(true);
    try {
      if (editingId) {
        await onUpdatePreset(editingId, draft);
        setStatusNotice(`已更新預設組合「${draft.name.trim()}」。`);
      } else {
        await onCreatePreset(draft);
        setStatusNotice(`已新增預設組合「${draft.name.trim()}」。`);
      }
      resetForm();
      setTimeout(() => setStatusNotice(null), 3000);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : '儲存預設組合失敗，請稍後再試。');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (presetId: string) => {
    setDeletingId(presetId);
    setErrorMessage(null);
    try {
      await onDeletePreset(presetId);
      setConfirmDeleteId(null);
      if (editingId === presetId) {
        resetForm();
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : '刪除預設組合失敗，請稍後再試。');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section
      id="food-presets-section"
      aria-label="預設食物營養素組合"
      className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2">
            <Bookmark className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
            <h2 className="text-base sm:text-lg font-bold text-slate-900">預設食物營養素組合</h2>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            將常吃的餐點或自製搭配存成固定組合，手動新增時可在第一行下拉選取，或在文字輸入框直接輸入組合名稱即可讀取。
          </p>
        </div>

        {!isFormOpen && (
          <button
            type="button"
            onClick={openCreateForm}
            className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs sm:text-sm font-semibold hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>新增組合</span>
          </button>
        )}
      </div>

      {statusNotice && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs sm:text-sm text-emerald-800 flex items-center gap-2"
        >
          <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{statusNotice}</span>
        </div>
      )}

      {/* Create / Edit Preset Inline Form */}
      {isFormOpen && (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">
              {editingId ? '編輯預設組合' : '建立新的食物組合'}
            </h3>
            <button
              type="button"
              onClick={resetForm}
              aria-label="取消編輯組合"
              className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 transition-colors"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 space-y-1.5">
              <label htmlFor="preset-name" className="block text-xs font-semibold text-slate-700">
                組合名稱
              </label>
              <input
                id="preset-name"
                type="text"
                required
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例如：超商高蛋白早餐、乳清蛋白一杯"
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="preset-meal-type" className="block text-xs font-semibold text-slate-700">
                預設餐別
              </label>
              <select
                id="preset-meal-type"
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
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-1">
                <label htmlFor="preset-calories" className="text-xs font-semibold text-slate-700">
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
                id="preset-calories"
                type="number"
                inputMode="decimal"
                min={0}
                max={10000}
                step={0.1}
                required
                data-calorie-mismatch={isCalorieMismatch ? 'true' : 'false'}
                aria-describedby={isCalorieMismatch ? 'preset-calories-mismatch' : undefined}
                value={calories}
                onChange={(e) => setCalories(e.target.value)}
                className={`w-full min-h-[44px] rounded-xl border px-3 py-2 text-sm font-semibold font-numeric focus:outline-none focus:ring-2 transition-colors ${
                  isCalorieMismatch
                    ? 'border-red-500 bg-red-50/40 text-red-900 focus:border-red-600 focus:ring-red-600/20'
                    : 'border-slate-300 bg-white text-slate-900 focus:border-emerald-600 focus:ring-emerald-600/20'
                }`}
              />
              {isCalorieMismatch && (
                <p id="preset-calories-mismatch" className="text-[11px] text-red-600 font-numeric">
                  與換算（{estimatedKcal} kcal）不一致
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="preset-protein" className="block text-xs font-semibold text-emerald-800">
                蛋白質 (g)
              </label>
              <input
                id="preset-protein"
                type="number"
                inputMode="decimal"
                min={0}
                max={1000}
                step={0.1}
                required
                value={protein}
                onChange={(e) => setProtein(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold font-numeric text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="preset-fat" className="block text-xs font-semibold text-blue-800">
                脂肪 (g)
              </label>
              <input
                id="preset-fat"
                type="number"
                inputMode="decimal"
                min={0}
                max={500}
                step={0.1}
                required
                value={fat}
                onChange={(e) => setFat(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold font-numeric text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="preset-carbs" className="block text-xs font-semibold text-amber-800">
                碳水 (g)
              </label>
              <input
                id="preset-carbs"
                type="number"
                inputMode="decimal"
                min={0}
                max={1000}
                step={0.1}
                required
                value={carbs}
                onChange={(e) => setCarbs(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold font-numeric text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="preset-note" className="block text-xs font-semibold text-slate-700">
              內容說明／備註（選填）
            </label>
            <input
              id="preset-note"
              type="text"
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="例如：無糖高纖豆漿 400ml ＋ 茶葉蛋 2 顆"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs sm:text-sm text-red-700"
            >
              {errorMessage}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={resetForm}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-semibold hover:bg-emerald-700 disabled:opacity-60 inline-flex items-center gap-1.5 transition-colors"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>儲存中...</span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" aria-hidden="true" />
                  <span>{editingId ? '儲存變更' : '建立組合'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* Saved Presets List */}
      {presets.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 px-4 py-6 text-center space-y-1.5">
          <p className="text-sm font-medium text-slate-700">尚未建立任何預設食物組合</p>
          <p className="text-xs text-slate-500">
            點擊上方「新增組合」，或在新增餐點時勾選「同時存為常用食物組合」即可建立。
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-slate-100 border-t border-slate-100">
          {presets.map((preset) => (
            <li
              key={preset.id}
              className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-slate-900 break-words">
                    {preset.name}
                  </span>
                  <span className="text-[11px] font-medium text-slate-500 border border-slate-200 rounded-md px-1.5 py-0.5 whitespace-nowrap">
                    {MEAL_TYPE_LABELS[preset.mealType]}
                  </span>
                </div>

                <p className="text-xs text-slate-600 font-numeric flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                  <span className="font-semibold text-slate-900">{preset.calories} kcal</span>
                  <span>蛋白質 {preset.protein}g</span>
                  <span>脂肪 {preset.fat}g</span>
                  <span>碳水 {preset.carbs}g</span>
                </p>

                {preset.note && (
                  <p className="text-xs text-slate-500 leading-relaxed break-words">
                    {preset.note}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => openEditForm(preset)}
                  aria-label={`編輯 ${preset.name}`}
                  className="min-w-[40px] min-h-[40px] px-2.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900 inline-flex items-center justify-center gap-1 text-xs font-medium transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>編輯</span>
                </button>

                {confirmDeleteId === preset.id ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={deletingId === preset.id}
                      onClick={() => handleDelete(preset.id)}
                      className="min-h-[40px] px-2.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-60 transition-colors whitespace-nowrap"
                    >
                      {deletingId === preset.id ? '刪除中' : '確定刪除'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="min-h-[40px] px-2 rounded-lg border border-slate-200 text-xs text-slate-600 hover:bg-slate-50 transition-colors"
                    >
                      取消
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(preset.id)}
                    aria-label={`刪除 ${preset.name}`}
                    className="min-w-[40px] min-h-[40px] rounded-lg border border-slate-200 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-700 inline-flex items-center justify-center transition-colors"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
