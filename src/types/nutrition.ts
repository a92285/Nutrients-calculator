export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export type EstimationScale = 'relaxed' | 'standard' | 'conservative';

export type ActiveTab = 'dashboard' | 'advisor' | 'settings';

export interface MacroGoals {
  calories: number;
  carbs: number;
  protein: number;
  fat: number;
}

export interface MealEntry {
  id: string;
  uid: string;
  dateKey: string; // YYYY-MM-DD
  name: string;
  note: string;
  portionSummary: string;
  mealType: MealType;
  calories: number;
  carbs: number;
  protein: number;
  fat: number;
  hasPhoto: boolean;
  items?: FoodAnalysisItem[];
  createdAtMs: number;
  updatedAtMs: number;
}

export interface MealDraft {
  id?: string;
  dateKey: string;
  name: string;
  note: string;
  portionSummary: string;
  mealType: MealType;
  calories: number;
  carbs: number;
  protein: number;
  fat: number;
  hasPhoto: boolean;
  items?: FoodAnalysisItem[];
}

export interface FoodPreset {
  id: string;
  uid: string;
  name: string;
  note: string;
  mealType: MealType;
  calories: number;
  carbs: number;
  protein: number;
  fat: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface FoodPresetDraft {
  id?: string;
  name: string;
  note: string;
  mealType: MealType;
  calories: number;
  carbs: number;
  protein: number;
  fat: number;
}

export interface FoodAnalysisItem {
  name: string;
  calories: number;
  carbs: number;
  protein: number;
  fat: number;
}

export interface FoodAnalysisResult {
  name: string;
  calories: number;
  carbs: number;
  protein: number;
  fat: number;
  portionSummary: string;
  mealType: MealType;
  items: FoodAnalysisItem[];
}

export interface MealAdviceItem {
  name: string;
  portion: string;
}

export interface MealAdviceSuggestion {
  title: string;
  items: MealAdviceItem[];
  calories: number;
  carbs: number;
  protein: number;
  fat: number;
  reason: string;
}

export interface MealAdviceResponse {
  summary: string;
  suggestions: MealAdviceSuggestion[];
}

export interface MacroSummary {
  calories: number;
  carbs: number;
  protein: number;
  fat: number;
}

export interface MacroProgressItem {
  key: keyof MacroSummary;
  label: string;
  unit: string;
  consumed: number;
  target: number;
  remaining: number;
  percent: number;
  isExceeded: boolean;
  exceededBy: number;
}

export interface DayTrendPoint {
  dateKey: string;
  shortLabel: string;
  weekdayLabel: string;
  calories: number;
  carbs: number;
  protein: number;
  fat: number;
  mealCount: number;
  isExceeded: boolean;
}

export interface SevenDayStats {
  average: MacroSummary;
  loggedDays: number;
  totalDays: number;
  days: DayTrendPoint[];
}

export const DEFAULT_GOALS: MacroGoals = {
  calories: 1800,
  carbs: 180,
  protein: 135,
  fat: 60,
};

export const DEFAULT_ESTIMATION_SCALE: EstimationScale = 'standard';

export const ESTIMATION_SCALE_OPTIONS: {
  value: EstimationScale;
  label: string;
  shortDesc: string;
  detailDesc: string;
}[] = [
  {
    value: 'relaxed',
    label: '寬鬆',
    shortDesc: '外食樂觀估計',
    detailDesc:
      '模糊外食採合理區間的樂觀估計，不苛刻計算隱藏用油，減少記錄壓力；包裝標示與精確克數仍照實計算。',
  },
  {
    value: 'standard',
    label: '標準',
    shortDesc: '預設 · 中性客觀',
    detailDesc: '依台灣常見餐飲份量與資料庫做中性客觀估算。',
  },
  {
    value: 'conservative',
    label: '保守',
    shortDesc: '適合減脂',
    detailDesc:
      '模糊外食的脂肪與碳水取合理上限（主動計入隱藏用油、裹粉與醬汁），蛋白質維持標準客觀估算；包裝標示與精確克數不灌水。',
  },
];

export const ESTIMATION_SCALE_LABELS: Record<EstimationScale, string> = {
  relaxed: '寬鬆',
  standard: '標準',
  conservative: '保守',
};

export const MEAL_TYPE_OPTIONS: { value: MealType; label: string }[] = [
  { value: 'breakfast', label: '早餐' },
  { value: 'lunch', label: '午餐' },
  { value: 'dinner', label: '晚餐' },
  { value: 'snack', label: '點心／加餐' },
];

export const MEAL_TYPE_LABELS: Record<MealType, string> = {
  breakfast: '早餐',
  lunch: '午餐',
  dinner: '晚餐',
  snack: '點心',
};

// Synchronized verbatim with firebase-blueprint.json & firestore.rules
export const SCHEMA_LIMITS = {
  uidPattern: /^[a-zA-Z0-9_-]+$/,
  uidMaxLength: 128,
  dateKeyPattern: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  nameMinLength: 1,
  nameMaxLength: 120,
  presetNameMaxLength: 80,
  noteMaxLength: 500,
  portionSummaryMaxLength: 300,
  goalCaloriesMin: 100,
  goalCaloriesMax: 10000,
  goalCarbsMax: 1500,
  goalProteinMax: 1000,
  goalFatMax: 500,
  mealCaloriesMax: 10000,
  mealCarbsMax: 1000,
  mealProteinMax: 1000,
  mealFatMax: 500,
  itemNameMaxLength: 80,
  mealItemsMax: 20,
} as const;
