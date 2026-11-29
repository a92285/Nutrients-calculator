import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMealDraftFromPreset,
  calculateDailyTotals,
  calculateMacroProgress,
  calculateRemaining,
  calculateSevenDayStats,
  createSeedMeals,
  estimateCaloriesFromMacros,
  findMatchingPresetsInText,
  findReferencedPresetsInText,
  formatDisplayDate,
  getRecentDateKeys,
  isCalorieMacroMismatch,
  matchExactPresetInput,
  sanitizeEstimationScale,
  sanitizeGoals,
  sanitizeMealDraft,
  sanitizeMealItem,
  sanitizeMealItems,
  sanitizePresetDraft,
  shiftDateKey,
  sumMealItems,
  validateGoals,
  validateMealDraft,
  validateMealItem,
  validatePresetDraft,
} from './nutrition';
import { DEFAULT_GOALS, FoodPreset, MealEntry } from '../types/nutrition';

const sampleMeals: MealEntry[] = [
  {
    id: 'm1',
    uid: 'u1',
    dateKey: '2026-11-27',
    name: '雞胸餐盒',
    note: '',
    portionSummary: '1份',
    mealType: 'lunch',
    calories: 560,
    carbs: 54.5,
    protein: 48.2,
    fat: 14.3,
    hasPhoto: true,
    createdAtMs: 1000,
    updatedAtMs: 1000,
  },
  {
    id: 'm2',
    uid: 'u1',
    dateKey: '2026-11-27',
    name: '高蛋白牛肉飯',
    note: '飯吃光',
    portionSummary: '1碗',
    mealType: 'dinner',
    calories: 1400,
    carbs: 150,
    protein: 95,
    fat: 52,
    hasPhoto: false,
    createdAtMs: 2000,
    updatedAtMs: 2000,
  },
  {
    id: 'm3',
    uid: 'u1',
    dateKey: '2026-11-26',
    name: '昨日晚餐',
    note: '',
    portionSummary: '',
    mealType: 'dinner',
    calories: 1000,
    carbs: 100,
    protein: 80,
    fat: 30,
    hasPhoto: false,
    createdAtMs: 500,
    updatedAtMs: 500,
  },
];

test('calculateDailyTotals sums macros accurately for selected dateKey', () => {
  const totals = calculateDailyTotals(sampleMeals, '2026-11-27');
  assert.equal(totals.calories, 1960);
  assert.equal(totals.carbs, 204.5);
  assert.equal(totals.protein, 143.2);
  assert.equal(totals.fat, 66.3);
});

test('calculateRemaining and calculateMacroProgress flag exceeded targets properly', () => {
  const totals = calculateDailyTotals(sampleMeals, '2026-11-27');
  const remaining = calculateRemaining(totals, DEFAULT_GOALS);
  assert.equal(remaining.calories, -160);
  assert.equal(remaining.carbs, -24.5);
  assert.equal(remaining.protein, -8.2);
  assert.equal(remaining.fat, -6.3);

  const progress = calculateMacroProgress(totals, DEFAULT_GOALS);
  assert.equal(progress.length, 4);
  for (const item of progress) {
    assert.equal(item.isExceeded, true);
    assert.equal(item.percent, 100);
  }
  assert.equal(progress[0].exceededBy, 160);
});

test('calculateSevenDayStats averages across logged days and builds 7 trend points', () => {
  const stats = calculateSevenDayStats(sampleMeals, DEFAULT_GOALS, '2026-11-27');
  assert.equal(stats.totalDays, 7);
  assert.equal(stats.days.length, 7);
  assert.equal(stats.loggedDays, 2);
  // (1960 + 1000) / 2 = 1480
  assert.equal(stats.average.calories, 1480);
  assert.equal(stats.days[6].dateKey, '2026-11-27');
  assert.equal(stats.days[6].isExceeded, true);
  assert.equal(stats.days[5].dateKey, '2026-11-26');
  assert.equal(stats.days[5].isExceeded, false);
});

test('date helpers shift and format dates deterministically', () => {
  assert.equal(shiftDateKey('2026-11-27', -1), '2026-11-26');
  assert.equal(shiftDateKey('2026-11-27', 4), '2026-12-01');
  assert.equal(getRecentDateKeys('2026-11-27', 7)[0], '2026-11-21');
  assert.ok(formatDisplayDate('2026-11-27', '2026-11-27').startsWith('今天'));
  assert.ok(formatDisplayDate('2026-11-26', '2026-11-27').startsWith('昨天'));
});

test('validateGoals and sanitizeGoals enforce blueprint bounds', () => {
  assert.equal(validateGoals(DEFAULT_GOALS), null);
  assert.notEqual(validateGoals({ ...DEFAULT_GOALS, calories: 50 }), null);
  assert.notEqual(validateGoals({ ...DEFAULT_GOALS, fat: 600 }), null);
  const sanitized = sanitizeGoals({ calories: 99999, carbs: -5, protein: 135.44, fat: 60 });
  assert.equal(sanitized.calories, 10000);
  assert.equal(sanitized.carbs, 0);
  assert.equal(sanitized.protein, 135.4);
});

test('validateMealDraft rejects invalid inputs and sanitizeMealDraft truncates safely', () => {
  const invalid = validateMealDraft({
    dateKey: '2026/11/27',
    name: '   ',
    note: '',
    portionSummary: '',
    mealType: 'lunch',
    calories: 500,
    carbs: 50,
    protein: 30,
    fat: 15,
    hasPhoto: false,
  });
  assert.notEqual(invalid, null);

  const sanitized = sanitizeMealDraft({
    dateKey: '2026-11-27',
    name: '  ' + '雞'.repeat(150),
    note: 'x'.repeat(600),
    portionSummary: 'y'.repeat(400),
    mealType: 'lunch',
    calories: 480.6,
    carbs: 40.25,
    protein: 32.12,
    fat: 12.88,
    hasPhoto: true,
  });
  assert.equal(sanitized.name.length, 120);
  assert.equal(sanitized.note.length, 500);
  assert.equal(sanitized.portionSummary.length, 300);
  assert.equal(sanitized.calories, 480.6);
  assert.equal(sanitized.carbs, 40.3);
});

test('estimateCaloriesFromMacros computes 4-4-9 formula and seed data is valid', () => {
  assert.equal(estimateCaloriesFromMacros(180, 135, 60), 1800);
  const seeds = createSeedMeals('2026-11-27');
  assert.ok(seeds.length >= 6);
  for (const meal of seeds) {
    assert.equal(
      validateMealDraft({
        dateKey: meal.dateKey,
        name: meal.name,
        note: meal.note,
        portionSummary: meal.portionSummary,
        mealType: meal.mealType,
        calories: meal.calories,
        carbs: meal.carbs,
        protein: meal.protein,
        fat: meal.fat,
        hasPhoto: meal.hasPhoto,
      }),
      null
    );
  }
});

test('sanitizeEstimationScale validates allowed levels and falls back to standard', () => {
  assert.equal(sanitizeEstimationScale('relaxed'), 'relaxed');
  assert.equal(sanitizeEstimationScale('standard'), 'standard');
  assert.equal(sanitizeEstimationScale('conservative'), 'conservative');
  assert.equal(sanitizeEstimationScale('invalid'), 'standard');
  assert.equal(sanitizeEstimationScale(undefined), 'standard');
});

test('FoodPreset validation, exact/multiplier text lookup, and meal draft generation work accurately', () => {
  const presets: FoodPreset[] = [
    {
      id: 'preset_1',
      uid: 'u1',
      name: '高蛋白早餐',
      note: '無糖豆漿 400ml ＋ 茶葉蛋 2 顆',
      mealType: 'breakfast',
      calories: 320,
      carbs: 15,
      protein: 28,
      fat: 14,
      createdAtMs: 1000,
      updatedAtMs: 1000,
    },
    {
      id: 'preset_2',
      uid: 'u1',
      name: '乳清蛋白一杯',
      note: '乳清 1 匙',
      mealType: 'snack',
      calories: 130,
      carbs: 4,
      protein: 25,
      fat: 1.5,
      createdAtMs: 1000,
      updatedAtMs: 1000,
    },
  ];

  assert.equal(
    validatePresetDraft({
      name: '超商雞胸組',
      note: '',
      mealType: 'lunch',
      calories: 400,
      carbs: 35,
      protein: 40,
      fat: 10,
    }),
    null
  );
  assert.notEqual(
    validatePresetDraft({
      name: '   ',
      note: '',
      mealType: 'lunch',
      calories: 400,
      carbs: 35,
      protein: 40,
      fat: 10,
    }),
    null
  );

  const sanitized = sanitizePresetDraft({
    name: '  ' + '早'.repeat(100),
    note: 'n'.repeat(600),
    mealType: 'breakfast',
    calories: 99999,
    carbs: -2,
    protein: 28.45,
    fat: 14.12,
  });
  assert.equal(sanitized.name.length, 80);
  assert.equal(sanitized.note.length, 500);
  assert.equal(sanitized.calories, 10000);
  assert.equal(sanitized.carbs, 0);
  assert.equal(sanitized.protein, 28.5);

  // Exact match
  const m1 = matchExactPresetInput('高蛋白早餐', presets);
  assert.equal(m1?.preset.id, 'preset_1');
  assert.equal(m1?.multiplier, 1);

  // Multiplier matches
  const m2 = matchExactPresetInput('高蛋白早餐 x2', presets);
  assert.equal(m2?.preset.id, 'preset_1');
  assert.equal(m2?.multiplier, 2);

  const m3 = matchExactPresetInput('乳清蛋白一杯 半份', presets);
  assert.equal(m3?.preset.id, 'preset_2');
  assert.equal(m3?.multiplier, 0.5);

  const m4 = matchExactPresetInput('高蛋白早餐 ＋ 香蕉一根', presets);
  assert.equal(m4, null);

  // Partial and mixed lookup
  const livePartial = findMatchingPresetsInText('高蛋白', presets);
  assert.equal(livePartial[0]?.id, 'preset_1');

  const referenced = findReferencedPresetsInText('高蛋白早餐 ＋ 乳清蛋白一杯 ＋ 香蕉', presets);
  assert.equal(referenced.length, 2);

  // Build scaled meal draft
  const draft = buildMealDraftFromPreset(presets[0], '2026-11-28', 1.5);
  assert.equal(draft.calories, 480);
  assert.equal(draft.carbs, 22.5);
  assert.equal(draft.protein, 42);
  assert.equal(draft.fat, 21);
  assert.equal(draft.mealType, 'breakfast');
});

test('meal item validation, sanitization, and summation work accurately', () => {
  assert.equal(
    validateMealItem({
      name: '去皮熟雞腿（130g）',
      calories: 227,
      protein: 32,
      fat: 10.5,
      carbs: 1,
    }),
    null
  );
  assert.notEqual(
    validateMealItem({
      name: '   ',
      calories: 100,
      protein: 10,
      fat: 2,
      carbs: 10,
    }),
    null
  );
  assert.notEqual(
    validateMealItem({
      name: '毛豆仁',
      calories: -10,
      protein: 4.5,
      fat: 2,
      carbs: 3.5,
    }),
    null
  );

  const cleanSingle = sanitizeMealItem({
    name: '  ' + '雞'.repeat(120),
    calories: 227.6,
    protein: 32.14,
    fat: 10.56,
    carbs: -1,
  });
  assert.equal(cleanSingle.name.length, 80);
  assert.equal(cleanSingle.calories, 227.6);
  assert.equal(cleanSingle.protein, 32.1);
  assert.equal(cleanSingle.fat, 10.6);
  assert.equal(cleanSingle.carbs, 0);

  const manyItems = Array.from({ length: 25 }, (_, i) => ({
    name: `細項 ${i + 1}`,
    calories: 10,
    protein: 1.1,
    fat: 0.2,
    carbs: 2.3,
  }));
  const clampedItems = sanitizeMealItems(manyItems);
  assert.equal(clampedItems.length, 20);

  const totals = sumMealItems([
    { name: '綜合生菜基底', calories: 18, protein: 1, fat: 0.2, carbs: 3 },
    { name: '玉米粒', calories: 47, protein: 1.5, fat: 0.6, carbs: 9 },
    { name: '去皮熟雞腿（130g）', calories: 227, protein: 32, fat: 10.5, carbs: 1 },
  ]);
  assert.deepEqual(totals, {
    calories: 292,
    protein: 34.5,
    fat: 11.3,
    carbs: 13,
  });

  assert.deepEqual(sumMealItems([]), {
    calories: 0,
    protein: 0,
    fat: 0,
    carbs: 0,
  });

  const draftTooManyItemsError = validateMealDraft({
    dateKey: '2026-11-28',
    name: '超多配料沙拉',
    note: '',
    portionSummary: '',
    mealType: 'lunch',
    calories: 250,
    carbs: 20,
    protein: 20,
    fat: 10,
    hasPhoto: false,
    items: manyItems,
  });
  assert.notEqual(draftTooManyItemsError, null);

  const sanitizedDraft = sanitizeMealDraft({
    dateKey: '2026-11-28',
    name: '雞腿沙拉',
    note: '',
    portionSummary: '1份',
    mealType: 'lunch',
    calories: 292,
    carbs: 13,
    protein: 34.5,
    fat: 11.3,
    hasPhoto: true,
    items: [
      { name: '   ', calories: 10, protein: 1, fat: 0, carbs: 1 },
      { name: ' 去皮熟雞腿 ', calories: 227.4, protein: 32.04, fat: 10.52, carbs: 1 },
    ],
  });
  assert.equal(sanitizedDraft.items.length, 1);
  assert.equal(sanitizedDraft.items[0].name, '去皮熟雞腿');
  assert.equal(sanitizedDraft.items[0].calories, 227.4);
});

test('total calories support 1 decimal place across daily totals, remaining, progress, 7-day average, and items', () => {
  const decimalMeals: MealEntry[] = [
    {
      ...sampleMeals[0],
      id: 'd1',
      dateKey: '2026-11-28',
      calories: 185.4,
    },
    {
      ...sampleMeals[0],
      id: 'd2',
      dateKey: '2026-11-28',
      calories: 300.3,
    },
    {
      ...sampleMeals[0],
      id: 'd3',
      dateKey: '2026-11-27',
      calories: 500.2,
    },
  ];

  const goals = sanitizeGoals({ calories: 1800.5, carbs: 180, protein: 135, fat: 60 });
  assert.equal(goals.calories, 1800.5);

  const daily = calculateDailyTotals(decimalMeals, '2026-11-28');
  assert.equal(daily.calories, 485.7);

  const remaining = calculateRemaining(daily, goals);
  assert.equal(remaining.calories, 1314.8);

  const progress = calculateMacroProgress(daily, goals);
  assert.equal(progress[0].consumed, 485.7);
  assert.equal(progress[0].target, 1800.5);
  assert.equal(progress[0].remaining, 1314.8);

  const sevenDay = calculateSevenDayStats(decimalMeals, goals, '2026-11-28');
  // (485.7 + 500.2) / 2 = 492.95 -> 493.0 -> 493
  assert.equal(sevenDay.average.calories, 493);

  const itemTotals = sumMealItems([
    { name: '玉米粒', calories: 47.4, protein: 1.5, fat: 0.6, carbs: 9 },
    { name: '雞腿', calories: 227.3, protein: 32, fat: 10.5, carbs: 1 },
  ]);
  assert.equal(itemTotals.calories, 274.7);

  assert.equal(estimateCaloriesFromMacros(10.2, 20.1, 5.1), 167.1);
});

test('isCalorieMacroMismatch detects 1-decimal discrepancies accurately', () => {
  assert.equal(isCalorieMacroMismatch('780.9', 780.9), false);
  assert.equal(isCalorieMacroMismatch('780.90', 780.9), false);
  assert.equal(isCalorieMacroMismatch('0', 0), false);
  assert.equal(isCalorieMacroMismatch('', 780.9), false);
  assert.equal(isCalorieMacroMismatch('780.8', 780.9), true);
  assert.equal(isCalorieMacroMismatch('781', 780.9), true);
  assert.equal(isCalorieMacroMismatch('0', 486.5), true);
});


