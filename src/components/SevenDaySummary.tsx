import { MacroGoals, SevenDayStats } from '../types/nutrition';

interface SevenDaySummaryProps {
  stats: SevenDayStats;
  goals: MacroGoals;
  selectedDateKey: string;
  onSelectDate: (dateKey: string) => void;
}

export function SevenDaySummary({
  stats,
  goals,
  selectedDateKey,
  onSelectDate,
}: SevenDaySummaryProps) {
  const maxCalories = Math.max(
    goals.calories * 1.2,
    ...stats.days.map((d) => d.calories),
    100
  );
  const goalLinePercent =
    goals.calories > 0 ? Math.min(100, (goals.calories / maxCalories) * 100) : 0;

  return (
    <section
      aria-label="近 7 天平均統計"
      className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900">近 7 天平均</h2>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            已記錄 {stats.loggedDays} / {stats.totalDays} 天（僅計入有紀錄之日）
          </p>
        </div>
        <span className="text-xs text-slate-500 font-numeric">
          目標線 {goals.calories} kcal
        </span>
      </div>

      {/* Summary metrics grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-x-4 gap-y-3 pt-1">
        <div className="border-t border-slate-100 pt-2.5">
          <p className="text-xs text-slate-500">平均熱量</p>
          <p className="text-lg font-bold text-slate-900 font-numeric mt-0.5 whitespace-nowrap">
            {stats.average.calories}
            <span className="text-xs font-normal text-slate-500 ml-1">kcal</span>
          </p>
        </div>
        <div className="border-t border-slate-100 pt-2.5">
          <p className="text-xs text-slate-500">平均蛋白質</p>
          <p className="text-lg font-bold text-emerald-700 font-numeric mt-0.5 whitespace-nowrap">
            {stats.average.protein}
            <span className="text-xs font-normal text-slate-500 ml-1">g</span>
          </p>
        </div>
        <div className="border-t border-slate-100 pt-2.5">
          <p className="text-xs text-slate-500">平均脂肪</p>
          <p className="text-lg font-bold text-blue-700 font-numeric mt-0.5 whitespace-nowrap">
            {stats.average.fat}
            <span className="text-xs font-normal text-slate-500 ml-1">g</span>
          </p>
        </div>
        <div className="border-t border-slate-100 pt-2.5">
          <p className="text-xs text-slate-500">平均碳水</p>
          <p className="text-lg font-bold text-amber-700 font-numeric mt-0.5 whitespace-nowrap">
            {stats.average.carbs}
            <span className="text-xs font-normal text-slate-500 ml-1">g</span>
          </p>
        </div>
      </div>

      {/* Interactive 7-day calorie bar chart */}
      <div className="pt-4">
        <div className="relative h-[120px]">
          {/* Goal reference line aligned strictly to the top 96px bar track */}
          {goals.calories > 0 && (
            <div
              aria-hidden="true"
              className="absolute inset-x-0 top-0 h-[96px] pointer-events-none z-10"
            >
              <div
                className="absolute inset-x-0 border-t border-dashed border-slate-400/80"
                style={{ bottom: `${goalLinePercent}%` }}
              />
            </div>
          )}

          <div className="grid grid-cols-7 gap-2 h-full">
            {stats.days.map((day) => {
              const barHeightPct =
                day.calories > 0
                  ? Math.min(100, Math.max(4, (day.calories / maxCalories) * 100))
                  : 0;
              const isSelected = day.dateKey === selectedDateKey;

              return (
                <button
                  key={day.dateKey}
                  type="button"
                  onClick={() => onSelectDate(day.dateKey)}
                  aria-label={`${day.shortLabel} 熱量 ${day.calories} kcal`}
                  className="flex flex-col items-center justify-end h-full group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 rounded-lg"
                >
                  <div className="w-full h-[96px] flex items-end justify-center shrink-0">
                    {day.calories > 0 ? (
                      <div
                        className={`w-full max-w-[28px] rounded-t-md transition-all ${
                          day.isExceeded
                            ? 'bg-red-500 group-hover:bg-red-600'
                            : isSelected
                              ? 'bg-slate-900'
                              : 'bg-emerald-500/85 group-hover:bg-emerald-600'
                        }`}
                        style={{ height: `${barHeightPct}%` }}
                      />
                    ) : (
                      <div className="w-full max-w-[28px] h-1 rounded-full bg-slate-100" />
                    )}
                  </div>
                  <span
                    className={`h-[24px] shrink-0 flex items-end justify-center pb-0.5 text-[11px] font-numeric leading-none ${
                      isSelected ? 'font-bold text-slate-900' : 'text-slate-500'
                    }`}
                  >
                    {day.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
