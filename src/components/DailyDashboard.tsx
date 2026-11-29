import { AlertCircle, ChevronLeft, ChevronRight } from 'lucide-react';
import { MacroGoals, MacroProgressItem, MacroSummary } from '../types/nutrition';
import {
  calculateMacroProgress,
  formatDisplayDate,
  getDayOfMonth,
  getRecentDateKeys,
  getShortWeekday,
  shiftDateKey,
} from '../utils/nutrition';

interface DailyDashboardProps {
  selectedDateKey: string;
  todayKey: string;
  onSelectDate: (dateKey: string) => void;
  consumed: MacroSummary;
  goals: MacroGoals;
  mealCountByDate: Record<string, number>;
}

const MACRO_BAR_COLORS: Record<string, string> = {
  carbs: 'bg-amber-500',
  protein: 'bg-emerald-600',
  fat: 'bg-blue-600',
};

export function DailyDashboard({
  selectedDateKey,
  todayKey,
  onSelectDate,
  consumed,
  goals,
  mealCountByDate,
}: DailyDashboardProps) {
  const progressList = calculateMacroProgress(consumed, goals);
  const calorieStat = progressList[0];
  const macroStats = progressList.slice(1);
  const recentKeys = getRecentDateKeys(todayKey, 7);

  const isToday = selectedDateKey === todayKey;
  const ringRadius = 54;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - calorieStat.percent / 100);

  return (
    <section
      aria-label="每日營養儀表板"
      className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-6"
    >
      {/* Date Switcher Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => onSelectDate(shiftDateKey(selectedDateKey, -1))}
            aria-label="查看前一天"
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
          >
            <ChevronLeft className="w-5 h-5" aria-hidden="true" />
          </button>

          <div className="relative">
            <label htmlFor="date-picker-input" className="sr-only">
              選擇查看日期
            </label>
            <input
              id="date-picker-input"
              type="date"
              value={selectedDateKey}
              max={todayKey}
              onChange={(e) => {
                if (e.target.value) onSelectDate(e.target.value);
              }}
              className="sr-only"
            />
            <button
              type="button"
              onClick={() => {
                const input = document.getElementById('date-picker-input') as HTMLInputElement | null;
                if (input && typeof input.showPicker === 'function') {
                  input.showPicker();
                } else {
                  input?.focus();
                  input?.click();
                }
              }}
              className="min-h-[44px] px-3 py-2 rounded-xl hover:bg-slate-50 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
            >
              <span className="block text-base sm:text-lg font-bold text-slate-900 tabular-nums whitespace-nowrap">
                {formatDisplayDate(selectedDateKey, todayKey)}
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              const next = shiftDateKey(selectedDateKey, 1);
              if (next <= todayKey) onSelectDate(next);
            }}
            disabled={isToday}
            aria-label="查看後一天"
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-35 disabled:cursor-not-allowed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
          >
            <ChevronRight className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {!isToday && (
          <button
            type="button"
            onClick={() => onSelectDate(todayKey)}
            className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            回到今天
          </button>
        )}
      </div>

      {/* 7-Day Interactive Quick Strip */}
      <div
        role="group"
        aria-label="近 7 天快速切換"
        className="grid grid-cols-7 gap-1.5 sm:gap-2"
      >
        {recentKeys.map((dateKey) => {
          const isSelected = dateKey === selectedDateKey;
          const hasMeals = (mealCountByDate[dateKey] || 0) > 0;
          return (
            <button
              key={dateKey}
              type="button"
              onClick={() => onSelectDate(dateKey)}
              aria-pressed={isSelected}
              aria-label={`切換至 ${dateKey}`}
              className={`min-h-[56px] rounded-xl flex flex-col items-center justify-center gap-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
                isSelected
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <span
                className={`text-[11px] ${isSelected ? 'text-slate-300' : 'text-slate-500'}`}
              >
                {getShortWeekday(dateKey)}
              </span>
              <span className="text-sm font-semibold tabular-nums">
                {getDayOfMonth(dateKey)}
              </span>
              <span
                className={`text-[10px] leading-none tabular-nums ${
                  isSelected
                    ? 'text-emerald-300'
                    : hasMeals
                      ? 'text-emerald-700'
                      : 'text-slate-400'
                }`}
              >
                {hasMeals ? `${mealCountByDate[dateKey]}筆` : '—'}
              </span>
            </button>
          );
        })}
      </div>

      <div className="border-t border-slate-100" />

      {/* Main Calories Overview + Macro Progress Bars */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-6">
        {/* Calories Ring & Primary Focal Anchor */}
        <div className="flex items-center gap-4 shrink-0">
          <div className="relative w-28 h-28 shrink-0 flex items-center justify-center">
            <svg
              className="w-28 h-28 -rotate-90"
              viewBox="0 0 128 128"
              aria-hidden="true"
            >
              <circle
                cx="64"
                cy="64"
                r={ringRadius}
                fill="none"
                stroke="#f1f5f9"
                strokeWidth="10"
              />
              <circle
                cx="64"
                cy="64"
                r={ringRadius}
                fill="none"
                stroke={calorieStat.isExceeded ? '#dc2626' : '#059669'}
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
                className="transition-all duration-300"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
              <span
                className={`text-[11px] font-medium ${
                  calorieStat.isExceeded ? 'text-red-700' : 'text-slate-500'
                }`}
              >
                {calorieStat.isExceeded ? '已超標' : '剩餘空間'}
              </span>
              {(() => {
                const ringText = calorieStat.isExceeded
                  ? `+${calorieStat.exceededBy}`
                  : String(calorieStat.remaining);
                const sizeClass = ringText.length >= 6 ? 'text-base' : 'text-xl';
                return (
                  <span
                    data-testid="remaining-calories"
                    className={`${sizeClass} font-bold font-numeric leading-tight ${
                      calorieStat.isExceeded ? 'text-red-600' : 'text-slate-900'
                    }`}
                  >
                    {ringText}
                  </span>
                );
              })()}
              <span className="text-[10px] text-slate-500">kcal</span>
            </div>
          </div>

          <div className="space-y-1 min-w-0">
            <p className="text-xs text-slate-500">今日已攝取</p>
            <div className="flex flex-col">
              <span
                data-testid="consumed-calories"
                className="text-2xl font-bold text-slate-900 font-numeric leading-tight"
              >
                {calorieStat.consumed}
              </span>
              <span className="text-xs font-normal text-slate-500 font-numeric whitespace-nowrap">
                / {calorieStat.target} kcal
              </span>
            </div>

            {calorieStat.isExceeded ? (
              <div className="flex items-start gap-1 text-xs font-medium text-red-700 max-w-[120px]">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                <span>已超過目標 {calorieStat.exceededBy} kcal</span>
              </div>
            ) : (
              <p className="text-xs text-slate-600 tabular-nums whitespace-nowrap">
                達成率 {Math.round((calorieStat.consumed / Math.max(1, calorieStat.target)) * 100)}%
              </p>
            )}
          </div>
        </div>

        {/* 3 Macronutrient Progress Bars */}
        <div className="flex-1 min-w-0 space-y-4">
          {macroStats.map((macro: MacroProgressItem) => {
            const barColor = macro.isExceeded
              ? 'bg-red-600'
              : MACRO_BAR_COLORS[macro.key] || 'bg-slate-900';

            return (
              <div key={macro.key} className="space-y-1.5">
                <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-sm">
                  <div className="flex items-baseline gap-2 min-w-0">
                    <span className="font-semibold text-slate-900 whitespace-nowrap">
                      {macro.label}
                    </span>
                    <span className="text-xs text-slate-500 font-numeric whitespace-nowrap">
                      {macro.consumed} / {macro.target} {macro.unit}
                    </span>
                  </div>

                  <span
                    className={`text-xs font-medium font-numeric whitespace-nowrap ${
                      macro.isExceeded ? 'text-red-700' : 'text-slate-600'
                    }`}
                  >
                    {macro.isExceeded
                      ? `超標 +${macro.exceededBy}${macro.unit}`
                      : `剩餘 ${macro.remaining}${macro.unit}`}
                  </span>
                </div>

                <div
                  role="progressbar"
                  aria-label={`${macro.label}進度`}
                  aria-valuenow={macro.consumed}
                  aria-valuemin={0}
                  aria-valuemax={macro.target}
                  className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden"
                >
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                    style={{ width: `${macro.percent}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
