import type { EstimationScale, FoodAnalysisItem, FoodAnalysisResult, MealType } from '../types/nutrition';

export type FoodItemSourceType = 'label' | 'exact' | 'estimated';

export interface RawAnalyzedFoodItem {
  name?: unknown;
  source_type?: unknown;
  protein_g?: unknown;
  fat_g?: unknown;
  carbs_g?: unknown;
  label_kcal?: unknown;
  assumption?: unknown;
}

export interface RawFoodAnalysisPayload {
  name?: unknown;
  mealType?: unknown;
  items?: unknown;
  summary_note?: unknown;
}

const VALID_MEAL_TYPES: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];
const MAX_PORTION_SUMMARY_LENGTH = 300;

export function round1(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 10) / 10;
}

export function normalizeNonNegativeNumber(val: unknown, fallback = 0, decimals = 1): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return fallback;
  const factor = Math.pow(10, decimals);
  return Math.round(num * factor) / factor;
}

export function normalizeEstimationScale(val: unknown): EstimationScale {
  if (val === 'relaxed' || val === 'conservative') return val;
  return 'standard';
}

export function normalizeSourceType(val: unknown): FoodItemSourceType {
  if (val === 'label' || val === 'exact' || val === 'estimated') return val;
  return 'estimated';
}

export function parseNullableNonNegativeNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return null;
  return round1(num);
}

export function calculateItemCalories(params: {
  sourceType: FoodItemSourceType;
  protein: number;
  carbs: number;
  fat: number;
  labelKcal: number | null;
}): number {
  if (params.sourceType === 'label' && params.labelKcal !== null) {
    return round1(params.labelKcal);
  }
  return round1(params.protein * 4 + params.carbs * 4 + params.fat * 9);
}

function getSharedScaleRuleForEstimatedItems(scale: EstimationScale): string {
  if (scale === 'relaxed') {
    return [
      '【目前熱量估計尺度：寬鬆（僅套用於 estimated 項目）】',
      '- 取合理區間的樂觀端：脂肪與碳水取合理區間下緣（25%～35% 分位），不額外追加未明確看見的隱藏用油量與醬汁。',
      '- 蛋白質取中位偏上（55%～60% 分位）。',
    ].join('\n');
  }

  if (scale === 'conservative') {
    return [
      '【目前熱量估計尺度：保守（僅套用於 estimated 項目）】',
      '- 採不對稱風控：脂肪與隱藏用油取合理區間上限（75%～85% 分位，主動計入外食炒菜油、裹粉與醬汁）。',
      '- 碳水取偏上（65%～75% 分位）。',
      '- 蛋白質維持標準客觀中位數（50% 分位），嚴禁因拉高總熱量而順帶高估蛋白質，也不要刻意壓低蛋白質。',
    ].join('\n');
  }

  return [
    '【目前熱量估計尺度：標準（僅套用於 estimated 項目）】',
    '- 所有營養素（蛋白質、脂肪、碳水）與烹調用油量皆取台灣餐飲客觀中位數（50% 分位），不刻意偏高或偏低。',
  ].join('\n');
}

export function buildAnalyzeFoodSystemInstruction(scale: EstimationScale): string {
  return [
    '你是一位熟悉台灣飲食（超商鮮食、便當店、早餐店、手搖飲、健康餐盒、自煮料理與食品營養標示）的專業註冊營養師。',
    '請根據使用者提供的食物照片與／或文字備註，將整筆餐點拆解為單項清單（items），並精準估算每一單項的三大營養素（protein_g、fat_g、carbs_g）。',
    '你不需要心算總熱量：後端程式碼會依據各單項的 source_type、三大營養素與 label_kcal 自動計算單項熱量與總和。',
    '',
    '【核心規則】',
    '1. 語言：所有文字一律使用自然道地的繁體中文（台灣用語）。',
    '2. 拆解與來源分類（source_type）：items 必須至少包含 1 項，且每項需正確標註 source_type：',
    '   - "label"：包裝食品營養標示、超商／連鎖品牌官網明確數據、或使用者自訂預設組合。此時若有明確標示熱量請填入 label_kcal，否則填 null。',
    '   - "exact"：使用者明確給出精確克數、毫升數或固定顆數的原型食材（如「雞胸肉 150g 水煮」、「無糖豆漿 400ml」、「茶葉蛋 2 顆」）。label_kcal 一律填 null。',
    '   - "estimated"：外食照片、模糊份量（如「半碗飯」、「兩樣青菜」、「一個便當」）、未標示烹調用油或醬汁的菜餚。label_kcal 一律填 null。',
    '3. 不變原則：source_type 為 "label" 與 "exact" 的項目嚴禁受熱量估計尺度增減，必須嚴格照實給出客觀準確數值，不可灌水也不可縮水。',
    '4. 使用者明示條件優先：若備註有明確條件或比例（例如去皮、不加醬、過水、湯只喝一半、飯減半、只吃一半、無糖），必須優先嚴格遵守並反映在對應單項的營養素與 assumption 中。',
    '5. mealType 請依食物性質與時間推測為 breakfast、lunch、dinner 或 snack。',
    '6. 關鍵假設記錄：每個單項請在 assumption 簡短寫出估計依據（例如份量假設、烹調用油、去皮或引用包裝標示）；summary_note 簡短統整本次餐點的整體份量與關鍵估計假設。',
    '',
    '【尺度套用規則（僅針對 source_type === "estimated"）】',
    getSharedScaleRuleForEstimatedItems(scale),
  ].join('\n');
}

export function buildMealAdviceSystemInstruction(
  scale: EstimationScale,
  remainingCalories: number,
  remainingProtein: number
): string {
  const safeRemainingKcal = Number.isFinite(remainingCalories) ? remainingCalories : 0;
  const safeRemainingProtein = Number.isFinite(remainingProtein) ? remainingProtein : 0;

  const targetBudgetRule =
    safeRemainingKcal > 0
      ? `1. 帳面目標一律對齊剩餘額度：無論目前選擇哪個尺度，每個推薦方案的帳面總熱量皆必須貼合「今日剩餘熱量的 95%～100%」（約 ${Math.round(safeRemainingKcal * 0.95)}～${Math.round(safeRemainingKcal)} kcal），讓使用者整天帳面穩定落在每日目標附近。嚴禁在寬鬆模式額外超推至 >100%（例如 110%），也嚴禁在保守模式刻意只用到 90% 造成雙重扣血；同時盡量補齊剩餘蛋白質缺口（約 ${round1(Math.max(0, safeRemainingProtein))}g）。`
      : '1. 帳面目標控管：今日熱量額度已達標或超標，請優先降低額外熱量攝取（若仍有蛋白質缺口，以極低脂高蛋白來源如蛋白、水煮雞胸或無糖飲品／清爽蔬菜為主），並在 summary 溫和提醒。';

  const conservativeExtra =
    scale === 'conservative'
      ? '- 【保守模式選餐策略】在維持帳面總熱量貼合 95%～100% 剩餘額度的前提下，優先推薦烹調單純、隱藏油脂少、熱量變異度低的選項，使帳面達標但實際自然留出減脂安全邊際。'
      : scale === 'relaxed'
        ? '- 【寬鬆模式選餐策略】在維持帳面總熱量貼合 95%～100% 剩餘額度的前提下，對模糊外食套用寬鬆尺度估算，讓帳面達標但實際保留適度彈性。'
        : '- 【標準模式選餐策略】在維持帳面總熱量貼合 95%～100% 剩餘額度的前提下，依台灣常見餐飲份量與超商營養標示做客觀平衡配置。';

  return [
    '你是一位專精台灣外食、超商（7-11、全家）與居家備餐的個人營養搭配顧問。',
    '請根據使用者今日目前精準的剩餘熱量與三大營養素空間，設計 3 個具體可行、標明清楚份量（克數、顆數、瓶數、碗數）的下一餐食物搭配建議。',
    '',
    '【核心規則】',
    targetBudgetRule,
    '2. 與「AI 解析營養成分」共用同一套估計尺度（確保推薦與記帳前後一致，不會出現推薦沒超標、記帳卻爆卡的落差）：',
    '   - 若推薦附有明確營養標示的超商單品或精確克數原型食材，一律採用客觀準確數值，不受尺度增減。',
    '   - 若推薦模糊份量或外食餐點，則套用與目前設定完全相同的估計尺度：',
    getSharedScaleRuleForEstimatedItems(scale),
    conservativeExtra,
    '3. 營養素一致性：每個方案皆須維持 4×碳水 + 4×蛋白質 + 9×脂肪 ≈ 熱量（若包含明確包裝標示單品，可貼近其標示熱量）。',
    '4. 缺口與超標處理：若某些營養素剩餘極少或已超標（負數），請主動壓低該營養素並補齊尚缺的營養素（例如蛋白質不足但脂肪已滿時，優先推薦極低脂蛋白來源如雞胸、蛋白、無糖豆漿或白肉魚），並在 summary 中溫和提醒。',
    '5. 全程使用自然道地的繁體中文（台灣慣用語）。',
    '6. 簡潔俐落：直接規劃最實用、好取得的 3 組搭配，各欄文字精簡扼要，達標區間內即可完成，無須過度反覆微調小數點。',
  ].join('\n');
}

function buildPortionSummary(
  summaryNote: string,
  assumptions: Array<{ name: string; assumption: string }>
): string {
  const cleanSummary = summaryNote.trim();
  const uniqueAssumptions: string[] = [];

  for (const entry of assumptions) {
    const cleanAssumption = entry.assumption.trim();
    if (!cleanAssumption) continue;
    // Avoid repeating text already stated verbatim inside summary_note
    if (cleanSummary && cleanSummary.includes(cleanAssumption)) continue;
    const formatted =
      assumptions.length > 1 && entry.name && !cleanAssumption.startsWith(entry.name)
        ? `${entry.name}（${cleanAssumption}）`
        : cleanAssumption;
    if (!uniqueAssumptions.includes(formatted)) {
      uniqueAssumptions.push(formatted);
    }
  }

  let combined = cleanSummary;
  if (uniqueAssumptions.length > 0) {
    const assumptionText = uniqueAssumptions.join('、');
    combined = combined ? `${combined}｜假設：${assumptionText}` : assumptionText;
  }

  if (combined.length <= MAX_PORTION_SUMMARY_LENGTH) {
    return combined;
  }
  return `${combined.slice(0, MAX_PORTION_SUMMARY_LENGTH - 1)}…`;
}

export function finalizeFoodAnalysisResponse(parsed: RawFoodAnalysisPayload): FoodAnalysisResult {
  const rawItems = Array.isArray(parsed.items)
    ? (parsed.items.slice(0, 12) as RawAnalyzedFoodItem[])
    : [];

  const assumptions: Array<{ name: string; assumption: string }> = [];
  const items: FoodAnalysisItem[] = [];

  for (const rawItem of rawItems) {
    if (!rawItem || typeof rawItem !== 'object') continue;
    const name = String(rawItem.name || '').trim().slice(0, 80);
    const sourceType = normalizeSourceType(rawItem.source_type);
    const protein = normalizeNonNegativeNumber(rawItem.protein_g, 0, 1);
    const fat = normalizeNonNegativeNumber(rawItem.fat_g, 0, 1);
    const carbs = normalizeNonNegativeNumber(rawItem.carbs_g, 0, 1);
    const labelKcal = parseNullableNonNegativeNumber(rawItem.label_kcal);
    const calories = calculateItemCalories({
      sourceType,
      protein,
      carbs,
      fat,
      labelKcal,
    });

    items.push({
      name: name || '未命名項目',
      calories,
      carbs,
      protein,
      fat,
    });

    const assumption = typeof rawItem.assumption === 'string' ? rawItem.assumption.trim() : '';
    if (assumption) {
      assumptions.push({ name: name || '餐點', assumption });
    }
  }

  const totalCalories = round1(items.reduce((sum, item) => sum + item.calories, 0));
  const totalCarbs = round1(items.reduce((sum, item) => sum + item.carbs, 0));
  const totalProtein = round1(items.reduce((sum, item) => sum + item.protein, 0));
  const totalFat = round1(items.reduce((sum, item) => sum + item.fat, 0));

  const mealTypeRaw = typeof parsed.mealType === 'string' ? parsed.mealType : '';
  const mealType: MealType = VALID_MEAL_TYPES.includes(mealTypeRaw as MealType)
    ? (mealTypeRaw as MealType)
    : 'lunch';

  const summaryNote = typeof parsed.summary_note === 'string' ? parsed.summary_note : '';
  const portionSummary = buildPortionSummary(summaryNote, assumptions);

  return {
    name: String(parsed.name || '未命名餐點').trim().slice(0, 120) || '未命名餐點',
    calories: totalCalories,
    carbs: totalCarbs,
    protein: totalProtein,
    fat: totalFat,
    portionSummary,
    mealType,
    items,
  };
}
