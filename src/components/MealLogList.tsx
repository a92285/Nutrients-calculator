import { useState } from 'react';
import { ChevronDown, ChevronUp, Pencil, Trash2 } from 'lucide-react';
import { FoodAnalysisItem, MEAL_TYPE_LABELS, MealEntry } from '../types/nutrition';
import { MealItemsEditor } from './MealItemsEditor';

interface MealLogListProps {
  meals: MealEntry[];
  dateLabel: string;
  onEdit: (meal: MealEntry) => void;
  onDelete: (mealId: string) => Promise<void>;
  onUpdateMealItems: (meal: MealEntry, nextItems: FoodAnalysisItem[]) => Promise<void>;
  onOpenManualEntry: () => void;
}

export function MealLogList({
  meals,
  dateLabel,
  onEdit,
  onDelete,
  onUpdateMealItems,
  onOpenManualEntry,
}: MealLogListProps) {
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [updatingItemsId, setUpdatingItemsId] = useState<string | null>(null);

  const handleConfirmDelete = async (mealId: string) => {
    setDeletingId(mealId);
    try {
      await onDelete(mealId);
      setConfirmingId(null);
    } finally {
      setDeletingId(null);
    }
  };

  const toggleExpanded = (mealId: string) => {
    setExpandedIds((prev) => ({ ...prev, [mealId]: !prev[mealId] }));
  };

  const handleSaveItems = async (meal: MealEntry, nextItems: FoodAnalysisItem[]) => {
    setUpdatingItemsId(meal.id);
    try {
      await onUpdateMealItems(meal, nextItems);
    } finally {
      setUpdatingItemsId(null);
    }
  };

  return (
    <section
      aria-label="當日飲食明細"
      className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4"
    >
      <div className="flex items-baseline justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900">飲食明細</h2>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {dateLabel} · 共 {meals.length} 筆紀錄
          </p>
        </div>
      </div>

      {meals.length === 0 ? (
        <div className="py-10 text-center space-y-3 border-t border-slate-100">
          <p className="text-sm font-medium text-slate-700">這一天還沒有飲食紀錄</p>
          <p className="text-xs text-slate-500">
            可使用上方拍照與文字區由 AI 解析，或直接手動新增一筆餐點
          </p>
          <button
            type="button"
            onClick={onOpenManualEntry}
            className="inline-flex items-center justify-center min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors"
          >
            新增第一筆餐點
          </button>
        </div>
      ) : (
        <ul data-testid="meal-log-list" className="divide-y divide-slate-100 border-t border-slate-100">
          {meals.map((meal) => {
            const isConfirming = confirmingId === meal.id;
            const isDeleting = deletingId === meal.id;
            const mealItems = meal.items ?? [];
            const isExpanded = Boolean(expandedIds[meal.id]);
            const showBreakdown = mealItems.length > 0 || isExpanded;

            return (
              <li key={meal.id} className="py-4 first:pt-3 last:pb-1 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    {/* Unboxed clean metadata line (Zero-Pill Discipline) */}
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="font-medium text-slate-700">
                        {MEAL_TYPE_LABELS[meal.mealType] || '餐點'}
                      </span>
                      {meal.hasPhoto && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>含照片解析</span>
                        </>
                      )}
                    </div>

                    <h3 className="text-sm sm:text-base font-semibold text-slate-900 break-words">
                      {meal.name}
                    </h3>

                    <p className="text-xs sm:text-sm text-slate-600 font-numeric">
                      蛋白質 {meal.protein}g · 脂肪 {meal.fat}g · 碳水 {meal.carbs}g
                    </p>

                    {(meal.note || meal.portionSummary) && (
                      <p className="text-xs text-slate-500 leading-relaxed break-words">
                        {meal.note || meal.portionSummary}
                      </p>
                    )}
                  </div>

                  {/* Right column: Calories + Action buttons */}
                  <div className="flex flex-col items-end gap-2 shrink-0">
                    <p className="text-base sm:text-lg font-bold text-slate-900 font-numeric whitespace-nowrap">
                      {meal.calories}
                      <span className="text-xs font-normal text-slate-500 ml-1">kcal</span>
                    </p>

                    {!isConfirming ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEdit(meal)}
                          aria-label={`編輯「${meal.name}」`}
                          className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                        >
                          <Pencil className="w-4 h-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmingId(meal.id)}
                          aria-label={`刪除「${meal.name}」`}
                          className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmingId(null)}
                          className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50"
                        >
                          取消
                        </button>
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => handleConfirmDelete(meal.id)}
                          aria-label={`確認刪除「${meal.name}」`}
                          className="min-h-[36px] px-2.5 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700 disabled:opacity-60"
                        >
                          {isDeleting ? '刪除中' : '確認刪除'}
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {showBreakdown && (
                  <div className="pt-0.5 space-y-2">
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() => toggleExpanded(meal.id)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 hover:text-emerald-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 rounded"
                    >
                      <span>
                        {isExpanded
                          ? `收合細項拆解（${mealItems.length} 項）`
                          : `細項拆解（${mealItems.length} 項 · 點擊編輯／刪除）`}
                      </span>
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                    </button>

                    {isExpanded && (
                      <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                        <MealItemsEditor
                          items={mealItems}
                          onChangeItems={(nextItems) => handleSaveItems(meal, nextItems)}
                          isBusy={updatingItemsId === meal.id}
                          compact
                          contextLabel={meal.name}
                        />
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
