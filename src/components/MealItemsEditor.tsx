import React, { useState } from 'react';
import { Check, Pencil, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { FoodAnalysisItem, SCHEMA_LIMITS } from '../types/nutrition';
import {
  estimateCaloriesFromMacros,
  isCalorieMacroMismatch,
  sanitizeMealItem,
  validateMealItem,
} from '../utils/nutrition';

interface MealItemsEditorProps {
  items: FoodAnalysisItem[];
  onChangeItems: (nextItems: FoodAnalysisItem[]) => void | Promise<void>;
  isBusy?: boolean;
  compact?: boolean;
  contextLabel?: string;
}

interface EditingItemState {
  index: number; // -1 when adding a new item
  name: string;
  calories: string;
  protein: string;
  fat: string;
  carbs: string;
}

export function MealItemsEditor({
  items,
  onChangeItems,
  isBusy = false,
  compact = false,
  contextLabel,
}: MealItemsEditorProps) {
  const [editing, setEditing] = useState<EditingItemState | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [lastRemoved, setLastRemoved] = useState<{
    item: FoodAnalysisItem;
    index: number;
  } | null>(null);

  const startEdit = (index: number) => {
    const target = items[index];
    if (!target) return;
    setEditError(null);
    setEditing({
      index,
      name: target.name,
      calories: String(target.calories),
      protein: String(target.protein),
      fat: String(target.fat),
      carbs: String(target.carbs),
    });
  };

  const startAdd = () => {
    if (items.length >= SCHEMA_LIMITS.mealItemsMax) return;
    setEditError(null);
    setEditing({
      index: -1,
      name: '',
      calories: '0',
      protein: '0',
      fat: '0',
      carbs: '0',
    });
  };

  const cancelEdit = () => {
    setEditing(null);
    setEditError(null);
  };

  const commitEdit = async () => {
    if (!editing || isBusy) return;
    const candidate: FoodAnalysisItem = {
      name: editing.name,
      calories: Number(editing.calories),
      protein: Number(editing.protein),
      fat: Number(editing.fat),
      carbs: Number(editing.carbs),
    };

    const err = validateMealItem(candidate);
    if (err) {
      setEditError(err);
      return;
    }

    const clean = sanitizeMealItem(candidate);
    const nextItems =
      editing.index === -1
        ? [...items, clean]
        : items.map((it, idx) => (idx === editing.index ? clean : it));

    setEditError(null);
    setEditing(null);
    setLastRemoved(null);
    await onChangeItems(nextItems);
  };

  const handleDelete = async (index: number) => {
    if (isBusy) return;
    const removed = items[index];
    if (!removed) return;

    if (editing) {
      if (editing.index === index) {
        setEditing(null);
        setEditError(null);
      } else if (editing.index > index) {
        setEditing({ ...editing, index: editing.index - 1 });
      }
    }

    const nextItems = items.filter((_, idx) => idx !== index);
    setLastRemoved({ item: removed, index });
    await onChangeItems(nextItems);
  };

  const handleUndoDelete = async () => {
    if (!lastRemoved || isBusy) return;
    const nextItems = [...items];
    const insertAt = Math.min(lastRemoved.index, nextItems.length);
    nextItems.splice(insertAt, 0, lastRemoved.item);
    setLastRemoved(null);
    await onChangeItems(nextItems);
  };

  const handleInputKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void commitEdit();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      cancelEdit();
    }
  };

  const renderInlineEditor = (editorState: EditingItemState) => {
    const estKcal = estimateCaloriesFromMacros(
      Number(editorState.carbs) || 0,
      Number(editorState.protein) || 0,
      Number(editorState.fat) || 0
    );
    const isCalorieMismatch = isCalorieMacroMismatch(editorState.calories, estKcal);

    return (
      <div className="rounded-xl border border-emerald-300 bg-white p-3 space-y-2.5 shadow-xs">
        <div className="space-y-1">
          <label className="block text-[11px] font-semibold text-slate-700">
            細項品名
            <input
              type="text"
              maxLength={SCHEMA_LIMITS.itemNameMaxLength}
              value={editorState.name}
              onChange={(e) => setEditing({ ...editorState, name: e.target.value })}
              onKeyDown={handleInputKeyDown}
              placeholder="例如：去皮熟雞腿（130g）"
              className="mt-1 w-full min-h-[38px] rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs sm:text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
          </label>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-semibold text-slate-700">熱量 kcal</span>
              <button
                type="button"
                onClick={() => setEditing({ ...editorState, calories: String(estKcal) })}
                className={`text-[10px] hover:underline whitespace-nowrap ${
                  isCalorieMismatch
                    ? 'font-semibold text-red-600 hover:text-red-700'
                    : 'font-medium text-emerald-700'
                }`}
              >
                套用 {estKcal}
              </button>
            </div>
            <input
              type="number"
              inputMode="decimal"
              aria-label="細項熱量 (kcal)"
              min={0}
              max={SCHEMA_LIMITS.mealCaloriesMax}
              step={0.1}
              data-calorie-mismatch={isCalorieMismatch ? 'true' : 'false'}
              value={editorState.calories}
              onChange={(e) => setEditing({ ...editorState, calories: e.target.value })}
              onKeyDown={handleInputKeyDown}
              className={`w-full min-h-[38px] rounded-lg border px-2.5 py-1 text-xs sm:text-sm font-semibold font-numeric focus:outline-none focus:ring-2 transition-colors ${
                isCalorieMismatch
                  ? 'border-red-500 bg-red-50/40 text-red-900 focus:border-red-600 focus:ring-red-600/20'
                  : 'border-slate-300 text-slate-900 focus:border-emerald-600 focus:ring-emerald-600/20'
              }`}
            />
            {isCalorieMismatch && (
              <p className="text-[10px] text-red-600 font-numeric leading-tight">
                與換算 {estKcal} 不一致
              </p>
            )}
          </div>

          <div className="space-y-1">
            <span className="block text-[11px] font-semibold text-emerald-800">蛋白質 g</span>
            <input
              type="number"
              inputMode="decimal"
              aria-label="細項蛋白質 (g)"
              min={0}
              max={SCHEMA_LIMITS.mealProteinMax}
              step={0.1}
              value={editorState.protein}
              onChange={(e) => setEditing({ ...editorState, protein: e.target.value })}
              onKeyDown={handleInputKeyDown}
              className="w-full min-h-[38px] rounded-lg border border-slate-300 px-2.5 py-1 text-xs sm:text-sm font-semibold font-numeric text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>

          <div className="space-y-1">
            <span className="block text-[11px] font-semibold text-blue-800">脂肪 g</span>
            <input
              type="number"
              inputMode="decimal"
              aria-label="細項脂肪 (g)"
              min={0}
              max={SCHEMA_LIMITS.mealFatMax}
              step={0.1}
              value={editorState.fat}
              onChange={(e) => setEditing({ ...editorState, fat: e.target.value })}
              onKeyDown={handleInputKeyDown}
              className="w-full min-h-[38px] rounded-lg border border-slate-300 px-2.5 py-1 text-xs sm:text-sm font-semibold font-numeric text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>

          <div className="space-y-1">
            <span className="block text-[11px] font-semibold text-amber-800">碳水 g</span>
            <input
              type="number"
              inputMode="decimal"
              aria-label="細項碳水 (g)"
              min={0}
              max={SCHEMA_LIMITS.mealCarbsMax}
              step={0.1}
              value={editorState.carbs}
              onChange={(e) => setEditing({ ...editorState, carbs: e.target.value })}
              onKeyDown={handleInputKeyDown}
              className="w-full min-h-[38px] rounded-lg border border-slate-300 px-2.5 py-1 text-xs sm:text-sm font-semibold font-numeric text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>
        </div>

        {editError && (
          <p role="alert" className="text-[11px] text-red-600">
            {editError}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-0.5">
          <button
            type="button"
            onClick={cancelEdit}
            disabled={isBusy}
            className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            <span>取消</span>
          </button>
          <button
            type="button"
            onClick={() => void commitEdit()}
            disabled={isBusy}
            className="inline-flex items-center gap-1 min-h-[34px] px-3 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-60 transition-colors"
          >
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{editorState.index === -1 ? '新增細項' : '套用並重算'}</span>
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className={compact ? 'space-y-2' : 'space-y-2.5'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-slate-500">
          細項拆解（{items.length} 項 · 修改或刪除將自動重算總計）
        </span>
        {items.length < SCHEMA_LIMITS.mealItemsMax && editing?.index !== -1 && (
          <button
            type="button"
            onClick={startAdd}
            disabled={isBusy}
            aria-label={contextLabel ? `為「${contextLabel}」新增細項` : '新增細項'}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 hover:underline disabled:opacity-50"
          >
            <Plus className="w-3 h-3" aria-hidden="true" />
            <span>新增細項</span>
          </button>
        )}
      </div>

      {lastRemoved && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-2.5 py-1.5 text-[11px] text-amber-900">
          <span className="truncate">已刪除「{lastRemoved.item.name}」並重新計算總計</span>
          <button
            type="button"
            onClick={() => void handleUndoDelete()}
            disabled={isBusy}
            className="inline-flex items-center gap-1 font-semibold text-amber-900 hover:underline whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            <span>復原</span>
          </button>
        </div>
      )}

      {items.length > 0 && (
        <ul className="space-y-1.5 text-xs text-slate-700">
          {items.map((item, idx) => {
            if (editing && editing.index === idx) {
              return <li key={`editing-${idx}`}>{renderInlineEditor(editing)}</li>;
            }

            const ariaPrefix = contextLabel ? `${contextLabel} 的` : '';

            return (
              <li
                key={`${item.name}-${idx}`}
                className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 hover:bg-white/90 border border-transparent hover:border-slate-200/80 transition-colors"
              >
                <div className="min-w-0 flex-1 flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-0.5 sm:gap-2">
                  <span className="font-medium text-slate-800 break-words">{item.name}</span>
                  <span className="font-numeric text-slate-500 shrink-0">
                    {item.calories} kcal · 蛋{item.protein} 脂{item.fat} 碳{item.carbs}
                  </span>
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => startEdit(idx)}
                    aria-label={`編輯${ariaPrefix}細項「${item.name}」`}
                    className="min-w-[32px] min-h-[32px] inline-flex items-center justify-center rounded-md text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 disabled:opacity-40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                  >
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleDelete(idx)}
                    aria-label={`刪除${ariaPrefix}細項「${item.name}」`}
                    className="min-w-[32px] min-h-[32px] inline-flex items-center justify-center rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {editing && editing.index === -1 && renderInlineEditor(editing)}
    </div>
  );
}
