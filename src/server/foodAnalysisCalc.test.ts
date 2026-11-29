import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAnalyzeFoodSystemInstruction,
  buildMealAdviceSystemInstruction,
  calculateItemCalories,
  finalizeFoodAnalysisResponse,
} from './foodAnalysisCalc';

test('calculateItemCalories preserves label_kcal when source_type is label and label_kcal is non-null', () => {
  assert.equal(
    calculateItemCalories({
      sourceType: 'label',
      protein: 22.5,
      carbs: 3.2,
      fat: 1.8,
      labelKcal: 121.4,
    }),
    121.4
  );

  // Zero-calorie packaged drink must preserve 0
  assert.equal(
    calculateItemCalories({
      sourceType: 'label',
      protein: 0,
      carbs: 0.5,
      fat: 0,
      labelKcal: 0,
    }),
    0
  );
});

test('calculateItemCalories computes 4*P + 4*C + 9*F for exact, estimated, or label with null label_kcal', () => {
  // exact: ignore any stray label_kcal
  assert.equal(
    calculateItemCalories({
      sourceType: 'exact',
      protein: 30,
      carbs: 0,
      fat: 3.5,
      labelKcal: 999,
    }),
    151.5
  );

  // estimated: ignore any stray label_kcal
  assert.equal(
    calculateItemCalories({
      sourceType: 'estimated',
      protein: 12.3,
      carbs: 45.2,
      fat: 8.4,
      labelKcal: 500,
    }),
    305.6
  );

  // label with null label_kcal falls back to macro formula
  assert.equal(
    calculateItemCalories({
      sourceType: 'label',
      protein: 10,
      carbs: 20,
      fat: 5,
      labelKcal: null,
    }),
    165
  );
});

test('finalizeFoodAnalysisResponse sums mixed label/exact/estimated items accurately and compiles assumptions into portionSummary', () => {
  const result = finalizeFoodAnalysisResponse({
    name: '超商雞胸＋自煮白飯＋外食燙青菜',
    mealType: 'lunch',
    summary_note: '含包裝標示雞胸與精確克數白飯，外食青菜依保守尺度估算',
    items: [
      {
        name: '7-11 椒麻雞胸肉',
        source_type: 'label',
        protein_g: 23.1,
        carbs_g: 2.5,
        fat_g: 1.9,
        label_kcal: 119.5,
        assumption: '依超商官方營養標示',
      },
      {
        name: '白飯 150g',
        source_type: 'exact',
        protein_g: 3.9,
        carbs_g: 42.3,
        fat_g: 0.5,
        label_kcal: null,
        assumption: '熟重 150g 原型白飯',
      },
      {
        name: '自助餐炒高麗菜',
        source_type: 'estimated',
        protein_g: 2.0,
        carbs_g: 6.5,
        fat_g: 7.2,
        label_kcal: null,
        assumption: '外食炒菜含約半大匙烹調用油',
      },
    ],
  });

  assert.equal(result.name, '超商雞胸＋自煮白飯＋外食燙青菜');
  assert.equal(result.mealType, 'lunch');
  assert.equal(result.items.length, 3);

  // Item 1: label_kcal preserved
  assert.equal(result.items[0].calories, 119.5);
  // Item 2: exact => 3.9*4 + 42.3*4 + 0.5*9 = 15.6 + 169.2 + 4.5 = 189.3
  assert.equal(result.items[1].calories, 189.3);
  // Item 3: estimated => 2.0*4 + 6.5*4 + 7.2*9 = 8 + 26 + 64.8 = 98.8
  assert.equal(result.items[2].calories, 98.8);

  // Totals rounded to 1 decimal
  assert.equal(result.calories, 407.6);
  assert.equal(result.protein, 29);
  assert.equal(result.carbs, 51.3);
  assert.equal(result.fat, 9.6);

  // Frontend/Firestore compatibility: item objects contain only the 5 standard keys
  assert.deepEqual(Object.keys(result.items[0]).sort(), [
    'calories',
    'carbs',
    'fat',
    'name',
    'protein',
  ]);

  // portionSummary contains summary_note + key assumptions and stays within 300 chars
  assert.ok(result.portionSummary.includes('含包裝標示雞胸與精確克數白飯'));
  assert.ok(result.portionSummary.includes('外食炒菜含約半大匙烹調用油'));
  assert.ok(result.portionSummary.length <= 300);
});

test('system instructions enforce asymmetric conservative rules and aligned advisor budget', () => {
  const conservativeAnalyzePrompt = buildAnalyzeFoodSystemInstruction('conservative');
  assert.ok(conservativeAnalyzePrompt.includes('75%～85%'));
  assert.ok(conservativeAnalyzePrompt.includes('65%～75%'));
  assert.ok(conservativeAnalyzePrompt.includes('50% 分位'));
  assert.ok(conservativeAnalyzePrompt.includes('嚴禁受熱量估計尺度增減'));

  const relaxedAnalyzePrompt = buildAnalyzeFoodSystemInstruction('relaxed');
  assert.ok(relaxedAnalyzePrompt.includes('25%～35%'));
  assert.ok(relaxedAnalyzePrompt.includes('55%～60%'));

  const advisorPrompt = buildMealAdviceSystemInstruction('conservative', 600, 45);
  assert.ok(advisorPrompt.includes('95%～100%'));
  assert.ok(advisorPrompt.includes('570～600 kcal'));
  assert.ok(advisorPrompt.includes('雙重扣血'));
  assert.ok(advisorPrompt.includes('75%～85%'));
});
