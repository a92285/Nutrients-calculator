import {
  DEFAULT_ESTIMATION_SCALE,
  DEFAULT_GOALS,
  DayTrendPoint,
  EstimationScale,
  FoodAnalysisItem,
  FoodPreset,
  FoodPresetDraft,
  MacroGoals,
  MacroProgressItem,
  MacroSummary,
  MealDraft,
  MealEntry,
  MealType,
  SCHEMA_LIMITS,
  SevenDayStats,
} from '../types/nutrition';

const WEEKDAY_ZH = ['日', '一', '二', '三', '四', '五', '六'];

export function round1(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 10) / 10;
}

export function roundInt(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value);
}

export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function formatDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const date = parseDateKey(dateKey);
  date.setDate(date.getDate() + deltaDays);
  return formatDateKey(date);
}

export function getRecentDateKeys(anchorDateKey: string, count = 7): string[] {
  const keys: string[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    keys.push(shiftDateKey(anchorDateKey, -i));
  }
  return keys;
}

export function formatDisplayDate(dateKey: string, todayKey: string = formatDateKey()): string {
  const date = parseDateKey(dateKey);
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const weekday = WEEKDAY_ZH[date.getDay()];
  if (dateKey === todayKey) {
    return `今天 · ${month}月${day}日 (${weekday})`;
  }
  if (dateKey === shiftDateKey(todayKey, -1)) {
    return `昨天 · ${month}月${day}日 (${weekday})`;
  }
  return `${date.getFullYear()}年${month}月${day}日 (${weekday})`;
}

export function getShortWeekday(dateKey: string): string {
  return WEEKDAY_ZH[parseDateKey(dateKey).getDay()];
}

export function getDayOfMonth(dateKey: string): string {
  return String(parseDateKey(dateKey).getDate());
}

export function inferDefaultMealType(date: Date = new Date()): MealType {
  const hour = date.getHours();
  if (hour >= 5 && hour < 11) return 'breakfast';
  if (hour >= 11 && hour < 15) return 'lunch';
  if (hour >= 17 && hour < 22) return 'dinner';
  return 'snack';
}

export function calculateDailyTotals(meals: MealEntry[], dateKey?: string): MacroSummary {
  const filtered = dateKey ? meals.filter((m) => m.dateKey === dateKey) : meals;
  const totals = filtered.reduce(
    (acc, meal) => ({
      calories: acc.calories + (Number.isFinite(meal.calories) ? meal.calories : 0),
      carbs: acc.carbs + (Number.isFinite(meal.carbs) ? meal.carbs : 0),
      protein: acc.protein + (Number.isFinite(meal.protein) ? meal.protein : 0),
      fat: acc.fat + (Number.isFinite(meal.fat) ? meal.fat : 0),
    }),
    { calories: 0, carbs: 0, protein: 0, fat: 0 }
  );

  return {
    calories: round1(totals.calories),
    carbs: round1(totals.carbs),
    protein: round1(totals.protein),
    fat: round1(totals.fat),
  };
}

export function calculateRemaining(consumed: MacroSummary, goals: MacroGoals): MacroSummary {
  return {
    calories: round1(goals.calories - consumed.calories),
    carbs: round1(goals.carbs - consumed.carbs),
    protein: round1(goals.protein - consumed.protein),
    fat: round1(goals.fat - consumed.fat),
  };
}

export function calculateMacroProgress(
  consumed: MacroSummary,
  goals: MacroGoals
): MacroProgressItem[] {
  const specs: { key: keyof MacroSummary; label: string; unit: string }[] = [
    { key: 'calories', label: '熱量', unit: 'kcal' },
    { key: 'protein', label: '蛋白質', unit: 'g' },
    { key: 'fat', label: '脂肪', unit: 'g' },
    { key: 'carbs', label: '碳水化合物', unit: 'g' },
  ];

  return specs.map(({ key, label, unit }) => {
    const rawConsumed = consumed[key];
    const target = goals[key];
    const remaining = round1(target - rawConsumed);
    const isExceeded = rawConsumed > target;
    const exceededBy = isExceeded ? round1(rawConsumed - target) : 0;
    const percent = target > 0 ? Math.min(100, Math.max(0, (rawConsumed / target) * 100)) : 0;

    return {
      key,
      label,
      unit,
      consumed: round1(rawConsumed),
      target: round1(target),
      remaining,
      percent,
      isExceeded,
      exceededBy,
    };
  });
}

export function calculateSevenDayStats(
  meals: MealEntry[],
  goals: MacroGoals,
  anchorDateKey: string = formatDateKey()
): SevenDayStats {
  const dateKeys = getRecentDateKeys(anchorDateKey, 7);
  const byDate = new Map<string, MealEntry[]>();

  for (const key of dateKeys) {
    byDate.set(key, []);
  }
  for (const meal of meals) {
    const bucket = byDate.get(meal.dateKey);
    if (bucket) {
      bucket.push(meal);
    }
  }

  const days: DayTrendPoint[] = dateKeys.map((dateKey) => {
    const dayMeals = byDate.get(dateKey) ?? [];
    const totals = calculateDailyTotals(dayMeals);
    const date = parseDateKey(dateKey);
    return {
      dateKey,
      shortLabel: `${date.getMonth() + 1}/${date.getDate()}`,
      weekdayLabel: WEEKDAY_ZH[date.getDay()],
      calories: totals.calories,
      carbs: totals.carbs,
      protein: totals.protein,
      fat: totals.fat,
      mealCount: dayMeals.length,
      isExceeded: totals.calories > goals.calories,
    };
  });

  const activeDays = days.filter((d) => d.mealCount > 0);
  const divisor = activeDays.length > 0 ? activeDays.length : 1;

  const sums = activeDays.reduce(
    (acc, d) => ({
      calories: acc.calories + d.calories,
      carbs: acc.carbs + d.carbs,
      protein: acc.protein + d.protein,
      fat: acc.fat + d.fat,
    }),
    { calories: 0, carbs: 0, protein: 0, fat: 0 }
  );

  return {
    average: {
      calories: activeDays.length > 0 ? round1(sums.calories / divisor) : 0,
      carbs: activeDays.length > 0 ? round1(sums.carbs / divisor) : 0,
      protein: activeDays.length > 0 ? round1(sums.protein / divisor) : 0,
      fat: activeDays.length > 0 ? round1(sums.fat / divisor) : 0,
    },
    loggedDays: activeDays.length,
    totalDays: 7,
    days,
  };
}

export function estimateCaloriesFromMacros(carbs: number, protein: number, fat: number): number {
  return round1(Math.max(0, carbs) * 4 + Math.max(0, protein) * 4 + Math.max(0, fat) * 9);
}

export function isCalorieMacroMismatch(
  caloriesValue: string | number,
  estimatedCalories: number
): boolean {
  const raw = typeof caloriesValue === 'string' ? caloriesValue.trim() : String(caloriesValue);
  if (raw === '') return false;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return false;
  return round1(parsed) !== round1(estimatedCalories);
}

export function validateGoals(goals: MacroGoals): string | null {
  if (
    !Number.isFinite(goals.calories) ||
    goals.calories < SCHEMA_LIMITS.goalCaloriesMin ||
    goals.calories > SCHEMA_LIMITS.goalCaloriesMax
  ) {
    return `每日熱量目標須介於 ${SCHEMA_LIMITS.goalCaloriesMin} 至 ${SCHEMA_LIMITS.goalCaloriesMax} kcal 之間。`;
  }
  if (!Number.isFinite(goals.carbs) || goals.carbs < 0 || goals.carbs > SCHEMA_LIMITS.goalCarbsMax) {
    return `碳水化合物目標須介於 0 至 ${SCHEMA_LIMITS.goalCarbsMax}g 之間。`;
  }
  if (
    !Number.isFinite(goals.protein) ||
    goals.protein < 0 ||
    goals.protein > SCHEMA_LIMITS.goalProteinMax
  ) {
    return `蛋白質目標須介於 0 至 ${SCHEMA_LIMITS.goalProteinMax}g 之間。`;
  }
  if (!Number.isFinite(goals.fat) || goals.fat < 0 || goals.fat > SCHEMA_LIMITS.goalFatMax) {
    return `脂肪目標須介於 0 至 ${SCHEMA_LIMITS.goalFatMax}g 之間。`;
  }
  return null;
}

export function sanitizeGoals(goals: MacroGoals): MacroGoals {
  return {
    calories: round1(
      clampNumber(goals.calories, SCHEMA_LIMITS.goalCaloriesMin, SCHEMA_LIMITS.goalCaloriesMax)
    ),
    carbs: round1(clampNumber(goals.carbs, 0, SCHEMA_LIMITS.goalCarbsMax)),
    protein: round1(clampNumber(goals.protein, 0, SCHEMA_LIMITS.goalProteinMax)),
    fat: round1(clampNumber(goals.fat, 0, SCHEMA_LIMITS.goalFatMax)),
  };
}

export function sanitizeEstimationScale(value: unknown): EstimationScale {
  if (value === 'relaxed' || value === 'standard' || value === 'conservative') {
    return value;
  }
  return DEFAULT_ESTIMATION_SCALE;
}

export function sanitizeMealItem(item: FoodAnalysisItem): FoodAnalysisItem {
  return {
    name: String(item.name || '').trim().slice(0, SCHEMA_LIMITS.itemNameMaxLength),
    calories: round1(clampNumber(Number(item.calories), 0, SCHEMA_LIMITS.mealCaloriesMax)),
    carbs: round1(clampNumber(Number(item.carbs), 0, SCHEMA_LIMITS.mealCarbsMax)),
    protein: round1(clampNumber(Number(item.protein), 0, SCHEMA_LIMITS.mealProteinMax)),
    fat: round1(clampNumber(Number(item.fat), 0, SCHEMA_LIMITS.mealFatMax)),
  };
}

export function sanitizeMealItems(items: FoodAnalysisItem[] | undefined): FoodAnalysisItem[] {
  if (!Array.isArray(items)) return [];
  return items
    .map((item) => sanitizeMealItem(item))
    .filter((item) => item.name.length > 0)
    .slice(0, SCHEMA_LIMITS.mealItemsMax);
}

export function sumMealItems(items: FoodAnalysisItem[]): MacroSummary {
  const totals = items.reduce(
    (acc, item) => ({
      calories: acc.calories + (Number.isFinite(item.calories) ? Math.max(0, item.calories) : 0),
      carbs: acc.carbs + (Number.isFinite(item.carbs) ? Math.max(0, item.carbs) : 0),
      protein: acc.protein + (Number.isFinite(item.protein) ? Math.max(0, item.protein) : 0),
      fat: acc.fat + (Number.isFinite(item.fat) ? Math.max(0, item.fat) : 0),
    }),
    { calories: 0, carbs: 0, protein: 0, fat: 0 }
  );

  return {
    calories: round1(clampNumber(totals.calories, 0, SCHEMA_LIMITS.mealCaloriesMax)),
    carbs: round1(clampNumber(totals.carbs, 0, SCHEMA_LIMITS.mealCarbsMax)),
    protein: round1(clampNumber(totals.protein, 0, SCHEMA_LIMITS.mealProteinMax)),
    fat: round1(clampNumber(totals.fat, 0, SCHEMA_LIMITS.mealFatMax)),
  };
}

export function validateMealItem(item: FoodAnalysisItem): string | null {
  const trimmedName = item.name.trim();
  if (trimmedName.length < SCHEMA_LIMITS.nameMinLength) {
    return '請輸入細項食物名稱。';
  }
  if (trimmedName.length > SCHEMA_LIMITS.itemNameMaxLength) {
    return `細項名稱不可超過 ${SCHEMA_LIMITS.itemNameMaxLength} 字。`;
  }
  if (
    !Number.isFinite(item.calories) ||
    item.calories < 0 ||
    item.calories > SCHEMA_LIMITS.mealCaloriesMax
  ) {
    return `細項熱量須介於 0 至 ${SCHEMA_LIMITS.mealCaloriesMax} kcal 之間。`;
  }
  if (!Number.isFinite(item.carbs) || item.carbs < 0 || item.carbs > SCHEMA_LIMITS.mealCarbsMax) {
    return `細項碳水化合物須介於 0 至 ${SCHEMA_LIMITS.mealCarbsMax}g 之間。`;
  }
  if (
    !Number.isFinite(item.protein) ||
    item.protein < 0 ||
    item.protein > SCHEMA_LIMITS.mealProteinMax
  ) {
    return `細項蛋白質須介於 0 至 ${SCHEMA_LIMITS.mealProteinMax}g 之間。`;
  }
  if (!Number.isFinite(item.fat) || item.fat < 0 || item.fat > SCHEMA_LIMITS.mealFatMax) {
    return `細項脂肪須介於 0 至 ${SCHEMA_LIMITS.mealFatMax}g 之間。`;
  }
  return null;
}

export function validateMealDraft(draft: MealDraft): string | null {
  const trimmedName = draft.name.trim();
  if (trimmedName.length < SCHEMA_LIMITS.nameMinLength) {
    return '請輸入食物或餐點名稱。';
  }
  if (trimmedName.length > SCHEMA_LIMITS.nameMaxLength) {
    return `食物名稱不可超過 ${SCHEMA_LIMITS.nameMaxLength} 字。`;
  }
  if (!SCHEMA_LIMITS.dateKeyPattern.test(draft.dateKey)) {
    return '日期格式不正確（需為 YYYY-MM-DD）。';
  }
  if (draft.note.trim().length > SCHEMA_LIMITS.noteMaxLength) {
    return `備註不可超過 ${SCHEMA_LIMITS.noteMaxLength} 字。`;
  }
  if (
    !Number.isFinite(draft.calories) ||
    draft.calories < 0 ||
    draft.calories > SCHEMA_LIMITS.mealCaloriesMax
  ) {
    return `熱量須介於 0 至 ${SCHEMA_LIMITS.mealCaloriesMax} kcal 之間。`;
  }
  if (!Number.isFinite(draft.carbs) || draft.carbs < 0 || draft.carbs > SCHEMA_LIMITS.mealCarbsMax) {
    return `碳水化合物須介於 0 至 ${SCHEMA_LIMITS.mealCarbsMax}g 之間。`;
  }
  if (
    !Number.isFinite(draft.protein) ||
    draft.protein < 0 ||
    draft.protein > SCHEMA_LIMITS.mealProteinMax
  ) {
    return `蛋白質須介於 0 至 ${SCHEMA_LIMITS.mealProteinMax}g 之間。`;
  }
  if (!Number.isFinite(draft.fat) || draft.fat < 0 || draft.fat > SCHEMA_LIMITS.mealFatMax) {
    return `脂肪須介於 0 至 ${SCHEMA_LIMITS.mealFatMax}g 之間。`;
  }
  if (draft.items && draft.items.length > SCHEMA_LIMITS.mealItemsMax) {
    return `細項數量不可超過 ${SCHEMA_LIMITS.mealItemsMax} 項。`;
  }
  return null;
}

export function sanitizeMealDraft(draft: MealDraft): MealDraft & { items: FoodAnalysisItem[] } {
  const validMealTypes: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];
  const mealType = validMealTypes.includes(draft.mealType) ? draft.mealType : 'lunch';

  return {
    id: draft.id,
    dateKey: SCHEMA_LIMITS.dateKeyPattern.test(draft.dateKey) ? draft.dateKey : formatDateKey(),
    name: draft.name.trim().slice(0, SCHEMA_LIMITS.nameMaxLength),
    note: draft.note.trim().slice(0, SCHEMA_LIMITS.noteMaxLength),
    portionSummary: draft.portionSummary.trim().slice(0, SCHEMA_LIMITS.portionSummaryMaxLength),
    mealType,
    calories: round1(clampNumber(draft.calories, 0, SCHEMA_LIMITS.mealCaloriesMax)),
    carbs: round1(clampNumber(draft.carbs, 0, SCHEMA_LIMITS.mealCarbsMax)),
    protein: round1(clampNumber(draft.protein, 0, SCHEMA_LIMITS.mealProteinMax)),
    fat: round1(clampNumber(draft.fat, 0, SCHEMA_LIMITS.mealFatMax)),
    hasPhoto: Boolean(draft.hasPhoto),
    items: sanitizeMealItems(draft.items),
  };
}

export function generateSafeMealId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `meal_${Date.now()}_${rand}`;
}

export function generateSafePresetId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `preset_${Date.now()}_${rand}`;
}

export function validatePresetDraft(draft: FoodPresetDraft): string | null {
  const trimmedName = draft.name.trim();
  if (trimmedName.length < SCHEMA_LIMITS.nameMinLength) {
    return '請輸入組合名稱。';
  }
  if (trimmedName.length > SCHEMA_LIMITS.presetNameMaxLength) {
    return `組合名稱不可超過 ${SCHEMA_LIMITS.presetNameMaxLength} 字。`;
  }
  if (draft.note.trim().length > SCHEMA_LIMITS.noteMaxLength) {
    return `備註不可超過 ${SCHEMA_LIMITS.noteMaxLength} 字。`;
  }
  if (
    !Number.isFinite(draft.calories) ||
    draft.calories < 0 ||
    draft.calories > SCHEMA_LIMITS.mealCaloriesMax
  ) {
    return `熱量須介於 0 至 ${SCHEMA_LIMITS.mealCaloriesMax} kcal 之間。`;
  }
  if (!Number.isFinite(draft.carbs) || draft.carbs < 0 || draft.carbs > SCHEMA_LIMITS.mealCarbsMax) {
    return `碳水化合物須介於 0 至 ${SCHEMA_LIMITS.mealCarbsMax}g 之間。`;
  }
  if (
    !Number.isFinite(draft.protein) ||
    draft.protein < 0 ||
    draft.protein > SCHEMA_LIMITS.mealProteinMax
  ) {
    return `蛋白質須介於 0 至 ${SCHEMA_LIMITS.mealProteinMax}g 之間。`;
  }
  if (!Number.isFinite(draft.fat) || draft.fat < 0 || draft.fat > SCHEMA_LIMITS.mealFatMax) {
    return `脂肪須介於 0 至 ${SCHEMA_LIMITS.mealFatMax}g 之間。`;
  }
  return null;
}

export function sanitizePresetDraft(draft: FoodPresetDraft): FoodPresetDraft {
  const validMealTypes: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];
  const mealType = validMealTypes.includes(draft.mealType) ? draft.mealType : 'lunch';

  return {
    id: draft.id,
    name: draft.name.trim().slice(0, SCHEMA_LIMITS.presetNameMaxLength),
    note: draft.note.trim().slice(0, SCHEMA_LIMITS.noteMaxLength),
    mealType,
    calories: round1(clampNumber(draft.calories, 0, SCHEMA_LIMITS.mealCaloriesMax)),
    carbs: round1(clampNumber(draft.carbs, 0, SCHEMA_LIMITS.mealCarbsMax)),
    protein: round1(clampNumber(draft.protein, 0, SCHEMA_LIMITS.mealProteinMax)),
    fat: round1(clampNumber(draft.fat, 0, SCHEMA_LIMITS.mealFatMax)),
  };
}

function normalizeLookupText(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

export interface ExactPresetMatch {
  preset: FoodPreset;
  multiplier: number;
}

/**
 * Matches when the user enters a preset name directly (optionally with a simple multiplier
 * such as "高蛋白早餐 x2", "高蛋白早餐 1.5份", "高蛋白早餐 半份", or "2份 高蛋白早餐").
 */
export function matchExactPresetInput(
  input: string,
  presets: FoodPreset[]
): ExactPresetMatch | null {
  const normalized = normalizeLookupText(input);
  if (!normalized || presets.length === 0) return null;

  const sorted = [...presets].sort((a, b) => b.name.trim().length - a.name.trim().length);

  for (const preset of sorted) {
    const presetNorm = normalizeLookupText(preset.name);
    if (!presetNorm) continue;

    if (normalized === presetNorm) {
      return { preset, multiplier: 1 };
    }

    if (normalized.startsWith(presetNorm)) {
      const rest = normalized.slice(presetNorm.length).trim();
      const multMatch =
        rest.match(/^[x×*]\s*(\d+(?:\.\d+)?)$/) || rest.match(/^(\d+(?:\.\d+)?)\s*份$/);
      if (multMatch) {
        const mult = Number(multMatch[1]);
        if (Number.isFinite(mult) && mult >= 0.1 && mult <= 20) {
          return { preset, multiplier: mult };
        }
      }
      if (rest === '半份' || rest === '一半') {
        return { preset, multiplier: 0.5 };
      }
    }

    if (normalized.endsWith(presetNorm)) {
      const prefix = normalized.slice(0, normalized.length - presetNorm.length).trim();
      const prefixMatch = prefix.match(/^(\d+(?:\.\d+)?)\s*(?:[x×*]|份)$/);
      if (prefixMatch) {
        const mult = Number(prefixMatch[1]);
        if (Number.isFinite(mult) && mult >= 0.1 && mult <= 20) {
          return { preset, multiplier: mult };
        }
      }
      if (prefix === '半份' || prefix === '一半') {
        return { preset, multiplier: 0.5 };
      }
    }
  }

  return null;
}

/**
 * Finds presets relevant to a text input — either the input contains the preset name
 * (e.g. "高蛋白早餐 ＋ 香蕉") or the preset name contains the partial input ("高蛋白").
 */
export function findMatchingPresetsInText(input: string, presets: FoodPreset[]): FoodPreset[] {
  const normalized = normalizeLookupText(input);
  if (!normalized || presets.length === 0) return [];

  const exact: FoodPreset[] = [];
  const containedInInput: FoodPreset[] = [];
  const partialMatches: FoodPreset[] = [];

  for (const preset of presets) {
    const presetNorm = normalizeLookupText(preset.name);
    if (!presetNorm) continue;

    if (normalized === presetNorm) {
      exact.push(preset);
    } else if (normalized.includes(presetNorm)) {
      containedInInput.push(preset);
    } else if (presetNorm.includes(normalized)) {
      partialMatches.push(preset);
    }
  }

  containedInInput.sort((a, b) => b.name.length - a.name.length);
  partialMatches.sort((a, b) => a.name.length - b.name.length);

  return [...exact, ...containedInInput, ...partialMatches].slice(0, 6);
}

/**
 * Finds only presets whose full name appears inside the text input (for passing exact
 * nutrition definitions to Gemini when the user mixes a preset with other foods).
 */
export function findReferencedPresetsInText(input: string, presets: FoodPreset[]): FoodPreset[] {
  const normalized = normalizeLookupText(input);
  if (!normalized || presets.length === 0) return [];
  return presets
    .filter((preset) => {
      const presetNorm = normalizeLookupText(preset.name);
      return presetNorm.length > 0 && normalized.includes(presetNorm);
    })
    .sort((a, b) => b.name.length - a.name.length)
    .slice(0, 8);
}

export function buildMealDraftFromPreset(
  preset: FoodPreset,
  dateKey: string,
  multiplier = 1
): MealDraft {
  const mult = Number.isFinite(multiplier) && multiplier > 0 ? multiplier : 1;
  const displayName =
    mult === 1
      ? preset.name
      : `${preset.name}（${round1(mult)} 份）`.slice(0, SCHEMA_LIMITS.nameMaxLength);

  return {
    dateKey,
    name: displayName,
    note: preset.note,
    portionSummary:
      mult === 1
        ? `套用預設組合：${preset.name}`
        : `套用預設組合：${preset.name} × ${round1(mult)}`,
    mealType: preset.mealType,
    calories: round1(clampNumber(preset.calories * mult, 0, SCHEMA_LIMITS.mealCaloriesMax)),
    carbs: round1(clampNumber(preset.carbs * mult, 0, SCHEMA_LIMITS.mealCarbsMax)),
    protein: round1(clampNumber(preset.protein * mult, 0, SCHEMA_LIMITS.mealProteinMax)),
    fat: round1(clampNumber(preset.fat * mult, 0, SCHEMA_LIMITS.mealFatMax)),
    hasPhoto: false,
  };
}

export function createSeedMeals(todayKey: string = formatDateKey()): MealEntry[] {
  const now = Date.now();
  const d1 = shiftDateKey(todayKey, -1);
  const d2 = shiftDateKey(todayKey, -2);
  const d3 = shiftDateKey(todayKey, -3);

  return [
    {
      id: 'seed_today_1',
      uid: 'guest',
      dateKey: todayKey,
      name: '無糖高纖豆漿 ＋ 茶葉蛋 2 顆',
      note: '7-11 早餐，豆漿 400ml',
      portionSummary: '無糖豆漿 1 瓶 (160 kcal) ＋ 茶葉蛋 2 顆 (150 kcal)',
      mealType: 'breakfast',
      calories: 310,
      carbs: 15,
      protein: 27.5,
      fat: 14.5,
      hasPhoto: false,
      createdAtMs: now - 1000 * 60 * 240,
      updatedAtMs: now - 1000 * 60 * 240,
    },
    {
      id: 'seed_today_2',
      uid: 'guest',
      dateKey: todayKey,
      name: '嫩煎雞胸健康餐盒（紫米飯半碗）',
      note: '飯吃一半、青菜全吃完',
      portionSummary: '舒肥雞胸 150g、紫米飯約 100g、燙花椰菜與地瓜 50g',
      mealType: 'lunch',
      calories: 560,
      carbs: 54,
      protein: 48,
      fat: 14,
      hasPhoto: true,
      createdAtMs: now - 1000 * 60 * 90,
      updatedAtMs: now - 1000 * 60 * 90,
    },
    {
      id: 'seed_d1_1',
      uid: 'guest',
      dateKey: d1,
      name: '鮪魚蛋吐司去邊 ＋ 美式咖啡',
      note: '早餐店少醬',
      portionSummary: '鮪魚蛋吐司 1 份 ＋ 冰美式',
      mealType: 'breakfast',
      calories: 410,
      carbs: 42,
      protein: 24,
      fat: 15,
      hasPhoto: false,
      createdAtMs: now - 1000 * 60 * 60 * 28,
      updatedAtMs: now - 1000 * 60 * 60 * 28,
    },
    {
      id: 'seed_d1_2',
      uid: 'guest',
      dateKey: d1,
      name: '日式鹽烤鯖魚定食',
      note: '白飯一碗、味噌湯',
      portionSummary: '烤鯖魚半尾、白飯 180g、小菜與味噌湯',
      mealType: 'lunch',
      calories: 720,
      carbs: 68,
      protein: 42,
      fat: 28,
      hasPhoto: true,
      createdAtMs: now - 1000 * 60 * 60 * 24,
      updatedAtMs: now - 1000 * 60 * 60 * 24,
    },
    {
      id: 'seed_d1_3',
      uid: 'guest',
      dateKey: d1,
      name: '超商椒麻雞胸 ＋ 溏心蛋 ＋ 烤地瓜',
      note: '運動後晚餐',
      portionSummary: '雞胸 1 包、溏心蛋 1 顆、烤地瓜 120g',
      mealType: 'dinner',
      calories: 540,
      carbs: 52,
      protein: 56,
      fat: 11,
      hasPhoto: false,
      createdAtMs: now - 1000 * 60 * 60 * 18,
      updatedAtMs: now - 1000 * 60 * 60 * 18,
    },
    {
      id: 'seed_d2_1',
      uid: 'guest',
      dateKey: d2,
      name: '希臘優格堅果碗 ＋ 乳清蛋白一杯',
      note: '早餐快速沖泡',
      portionSummary: '無糖希臘優格 150g、原味堅果 15g、乳清 1 匙',
      mealType: 'breakfast',
      calories: 430,
      carbs: 28,
      protein: 42,
      fat: 16,
      hasPhoto: false,
      createdAtMs: now - 1000 * 60 * 60 * 52,
      updatedAtMs: now - 1000 * 60 * 60 * 52,
    },
    {
      id: 'seed_d2_2',
      uid: 'guest',
      dateKey: d2,
      name: '蒜泥白肉便當（飯減半）',
      note: '去肥肉',
      portionSummary: '梅花豬肉片、半碗白飯、三樣配菜',
      mealType: 'lunch',
      calories: 690,
      carbs: 64,
      protein: 38,
      fat: 29,
      hasPhoto: false,
      createdAtMs: now - 1000 * 60 * 60 * 48,
      updatedAtMs: now - 1000 * 60 * 60 * 48,
    },
    {
      id: 'seed_d2_3',
      uid: 'guest',
      dateKey: d2,
      name: '乾煎鮭魚佐毛豆與溫沙拉',
      note: '自煮晚餐',
      portionSummary: '鮭魚 140g、毛豆 80g、生菜油醋',
      mealType: 'dinner',
      calories: 620,
      carbs: 46,
      protein: 48,
      fat: 26,
      hasPhoto: true,
      createdAtMs: now - 1000 * 60 * 60 * 42,
      updatedAtMs: now - 1000 * 60 * 60 * 42,
    },
    {
      id: 'seed_d3_1',
      uid: 'guest',
      dateKey: d3,
      name: '牛肉麵（清燉半筋半肉）＋ 燙青菜',
      note: '外食聚餐',
      portionSummary: '清燉牛肉麵 1 碗 ＋ 燙空心菜少油',
      mealType: 'lunch',
      calories: 820,
      carbs: 86,
      protein: 48,
      fat: 26,
      hasPhoto: true,
      createdAtMs: now - 1000 * 60 * 60 * 72,
      updatedAtMs: now - 1000 * 60 * 60 * 72,
    },
    {
      id: 'seed_d3_2',
      uid: 'guest',
      dateKey: d3,
      name: '雞腿排溫沙拉 ＋ 地瓜 ＋ 豆漿',
      note: '晚餐補蛋白質',
      portionSummary: '去皮雞腿排 150g、烤地瓜 150g、無糖豆漿',
      mealType: 'dinner',
      calories: 740,
      carbs: 68,
      protein: 62,
      fat: 22,
      hasPhoto: false,
      createdAtMs: now - 1000 * 60 * 60 * 66,
      updatedAtMs: now - 1000 * 60 * 60 * 66,
    },
  ];
}

export { DEFAULT_GOALS };
