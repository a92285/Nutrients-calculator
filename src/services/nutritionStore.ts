import {
  collection,
  deleteDoc,
  doc,
  Firestore,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  Unsubscribe,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  DEFAULT_ESTIMATION_SCALE,
  DEFAULT_GOALS,
  EstimationScale,
  FoodAnalysisItem,
  FoodPreset,
  FoodPresetDraft,
  MacroGoals,
  MealDraft,
  MealEntry,
  MealType,
} from '../types/nutrition';
import {
  generateSafeMealId,
  generateSafePresetId,
  sanitizeEstimationScale,
  sanitizeGoals,
  sanitizeMealDraft,
  sanitizeMealItems,
  sanitizePresetDraft,
} from '../utils/nutrition';

const LOCAL_GOALS_KEY = 'nutrilog_tw_guest_goals_v1';
const LOCAL_SCALE_KEY = 'nutrilog_tw_guest_scale_v1';
const LOCAL_MEALS_KEY = 'nutrilog_tw_guest_meals_v1';
const LOCAL_PRESETS_KEY = 'nutrilog_tw_guest_presets_v1';
const LOCAL_USE_PAID_API_KEY = 'nutrilog_tw_use_paid_gemini_api_v1';

function toMillis(ts: unknown, fallback: number): number {
  if (ts instanceof Timestamp) {
    return ts.toMillis();
  }
  if (typeof ts === 'number' && Number.isFinite(ts)) {
    return ts;
  }
  return fallback;
}

// ============================================================================
// Guest Local Storage (Immediate interactive preview before Google Sign-In)
// ============================================================================

export function loadGuestGoals(): MacroGoals {
  try {
    const raw = window.localStorage.getItem(LOCAL_GOALS_KEY);
    if (!raw) return DEFAULT_GOALS;
    const parsed = JSON.parse(raw) as Partial<MacroGoals>;
    return sanitizeGoals({
      calories: parsed.calories ?? DEFAULT_GOALS.calories,
      carbs: parsed.carbs ?? DEFAULT_GOALS.carbs,
      protein: parsed.protein ?? DEFAULT_GOALS.protein,
      fat: parsed.fat ?? DEFAULT_GOALS.fat,
    });
  } catch {
    return DEFAULT_GOALS;
  }
}

export function saveGuestGoals(goals: MacroGoals): MacroGoals {
  const clean = sanitizeGoals(goals);
  try {
    window.localStorage.setItem(LOCAL_GOALS_KEY, JSON.stringify(clean));
  } catch {
    // ignore storage quota errors in restricted frames
  }
  return clean;
}

export function loadGuestEstimationScale(): EstimationScale {
  try {
    const raw = window.localStorage.getItem(LOCAL_SCALE_KEY);
    return sanitizeEstimationScale(raw);
  } catch {
    return DEFAULT_ESTIMATION_SCALE;
  }
}

export function saveGuestEstimationScale(scale: EstimationScale): EstimationScale {
  const clean = sanitizeEstimationScale(scale);
  try {
    window.localStorage.setItem(LOCAL_SCALE_KEY, clean);
  } catch {
    // ignore storage quota errors
  }
  return clean;
}

export function loadGuestMeals(): MealEntry[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_MEALS_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const cleaned = (parsed as MealEntry[]).filter(
        (entry) => typeof entry?.id === 'string' && !entry.id.startsWith('seed_')
      );
      if (cleaned.length !== parsed.length) {
        window.localStorage.setItem(LOCAL_MEALS_KEY, JSON.stringify(cleaned));
      }
      return cleaned;
    }
    return [];
  } catch {
    return [];
  }
}

export function saveGuestMeals(meals: MealEntry[]): void {
  try {
    window.localStorage.setItem(LOCAL_MEALS_KEY, JSON.stringify(meals));
  } catch {
    // ignore storage quota errors
  }
}

export function loadGuestPresets(): FoodPreset[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed as FoodPreset[];
    }
    return [];
  } catch {
    return [];
  }
}

export function saveGuestPresets(presets: FoodPreset[]): void {
  try {
    window.localStorage.setItem(LOCAL_PRESETS_KEY, JSON.stringify(presets));
  } catch {
    // ignore storage quota errors
  }
}

export function loadUsePaidGeminiApi(): boolean {
  try {
    return window.localStorage.getItem(LOCAL_USE_PAID_API_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveUsePaidGeminiApi(enabled: boolean): boolean {
  const normalized = Boolean(enabled);
  try {
    window.localStorage.setItem(LOCAL_USE_PAID_API_KEY, normalized ? 'true' : 'false');
  } catch {
    // ignore storage quota errors
  }
  return normalized;
}

// ============================================================================
// Authenticated Firestore Cloud Sync (Cross-device real-time persistence)
// ============================================================================

function requireFirestore(): Firestore {
  if (!db) {
    throw new Error('Firebase 尚未設定，目前為純本機瀏覽模式。');
  }
  return db;
}

export async function ensureUserGoalsDoc(uid: string): Promise<void> {
  const firestore = requireFirestore();
  const path = `users/${uid}`;
  const ref = doc(firestore, 'users', uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const clean = sanitizeGoals(DEFAULT_GOALS);
      await setDoc(ref, {
        uid,
        calories: clean.calories,
        carbs: clean.carbs,
        protein: clean.protein,
        fat: clean.fat,
        estimationScale: DEFAULT_ESTIMATION_SCALE,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeUserGoals(
  uid: string,
  onData: (settings: { goals: MacroGoals; estimationScale: EstimationScale }) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const firestore = requireFirestore();
  const path = `users/${uid}`;
  const ref = doc(firestore, 'users', uid);

  return onSnapshot(
    ref,
    (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        onData({
          goals: sanitizeGoals({
            calories: Number(data.calories ?? DEFAULT_GOALS.calories),
            carbs: Number(data.carbs ?? DEFAULT_GOALS.carbs),
            protein: Number(data.protein ?? DEFAULT_GOALS.protein),
            fat: Number(data.fat ?? DEFAULT_GOALS.fat),
          }),
          estimationScale: sanitizeEstimationScale(data.estimationScale),
        });
      } else {
        onData({
          goals: DEFAULT_GOALS,
          estimationScale: DEFAULT_ESTIMATION_SCALE,
        });
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeUserMeals(
  uid: string,
  onData: (meals: MealEntry[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const firestore = requireFirestore();
  const path = `users/${uid}/meals`;
  const mealsRef = collection(firestore, 'users', uid, 'meals');
  // Explicit uid filter satisfies Pillar 8 Secure List Queries without requiring composite indexes
  const q = query(mealsRef, where('uid', '==', uid));

  return onSnapshot(
    q,
    (snapshot) => {
      const entries: MealEntry[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        const now = Date.now();
        return {
          id: docSnap.id,
          uid: String(data.uid || uid),
          dateKey: String(data.dateKey || ''),
          name: String(data.name || ''),
          note: String(data.note || ''),
          portionSummary: String(data.portionSummary || ''),
          mealType: (data.mealType as MealType) || 'lunch',
          calories: Number(data.calories || 0),
          carbs: Number(data.carbs || 0),
          protein: Number(data.protein || 0),
          fat: Number(data.fat || 0),
          hasPhoto: Boolean(data.hasPhoto),
          items: Array.isArray(data.items)
            ? sanitizeMealItems(data.items as FoodAnalysisItem[])
            : [],
          createdAtMs: toMillis(data.createdAt, now),
          updatedAtMs: toMillis(data.updatedAt, now),
        };
      });

      entries.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(entries);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveCloudGoals(uid: string, goals: MacroGoals): Promise<void> {
  const firestore = requireFirestore();
  const path = `users/${uid}`;
  const ref = doc(firestore, 'users', uid);
  const clean = sanitizeGoals(goals);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        calories: clean.calories,
        carbs: clean.carbs,
        protein: clean.protein,
        fat: clean.fat,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid,
        calories: clean.calories,
        carbs: clean.carbs,
        protein: clean.protein,
        fat: clean.fat,
        estimationScale: DEFAULT_ESTIMATION_SCALE,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveCloudEstimationScale(
  uid: string,
  scale: EstimationScale
): Promise<void> {
  const firestore = requireFirestore();
  const path = `users/${uid}`;
  const ref = doc(firestore, 'users', uid);
  const cleanScale = sanitizeEstimationScale(scale);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        estimationScale: cleanScale,
        updatedAt: serverTimestamp(),
      });
    } else {
      const cleanGoals = sanitizeGoals(DEFAULT_GOALS);
      await setDoc(ref, {
        uid,
        calories: cleanGoals.calories,
        carbs: cleanGoals.carbs,
        protein: cleanGoals.protein,
        fat: cleanGoals.fat,
        estimationScale: cleanScale,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createCloudMeal(uid: string, draft: MealDraft): Promise<string> {
  const firestore = requireFirestore();
  await ensureUserGoalsDoc(uid);
  const mealId = generateSafeMealId();
  const path = `users/${uid}/meals/${mealId}`;
  const clean = sanitizeMealDraft(draft);

  try {
    await setDoc(doc(firestore, 'users', uid, 'meals', mealId), {
      uid,
      dateKey: clean.dateKey,
      name: clean.name,
      note: clean.note,
      portionSummary: clean.portionSummary,
      mealType: clean.mealType,
      calories: clean.calories,
      carbs: clean.carbs,
      protein: clean.protein,
      fat: clean.fat,
      hasPhoto: clean.hasPhoto,
      items: clean.items,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return mealId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCloudMeal(
  uid: string,
  mealId: string,
  draft: MealDraft
): Promise<void> {
  const firestore = requireFirestore();
  const path = `users/${uid}/meals/${mealId}`;
  const clean = sanitizeMealDraft(draft);

  try {
    await updateDoc(doc(firestore, 'users', uid, 'meals', mealId), {
      dateKey: clean.dateKey,
      name: clean.name,
      note: clean.note,
      portionSummary: clean.portionSummary,
      mealType: clean.mealType,
      calories: clean.calories,
      carbs: clean.carbs,
      protein: clean.protein,
      fat: clean.fat,
      items: clean.items,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudMeal(uid: string, mealId: string): Promise<void> {
  const firestore = requireFirestore();
  const path = `users/${uid}/meals/${mealId}`;
  try {
    await deleteDoc(doc(firestore, 'users', uid, 'meals', mealId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeUserPresets(
  uid: string,
  onData: (presets: FoodPreset[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const firestore = requireFirestore();
  const path = `users/${uid}/presets`;
  const presetsRef = collection(firestore, 'users', uid, 'presets');
  // Explicit uid filter satisfies Pillar 8 Secure List Queries without requiring composite indexes
  const q = query(presetsRef, where('uid', '==', uid));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: FoodPreset[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        const now = Date.now();
        return {
          id: docSnap.id,
          uid: String(data.uid || uid),
          name: String(data.name || ''),
          note: String(data.note || ''),
          mealType: (data.mealType as MealType) || 'lunch',
          calories: Number(data.calories || 0),
          carbs: Number(data.carbs || 0),
          protein: Number(data.protein || 0),
          fat: Number(data.fat || 0),
          createdAtMs: toMillis(data.createdAt, now),
          updatedAtMs: toMillis(data.updatedAt, now),
        };
      });

      items.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createCloudPreset(uid: string, draft: FoodPresetDraft): Promise<string> {
  const firestore = requireFirestore();
  await ensureUserGoalsDoc(uid);
  const presetId = generateSafePresetId();
  const path = `users/${uid}/presets/${presetId}`;
  const clean = sanitizePresetDraft(draft);

  try {
    await setDoc(doc(firestore, 'users', uid, 'presets', presetId), {
      uid,
      name: clean.name,
      note: clean.note,
      mealType: clean.mealType,
      calories: clean.calories,
      carbs: clean.carbs,
      protein: clean.protein,
      fat: clean.fat,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return presetId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCloudPreset(
  uid: string,
  presetId: string,
  draft: FoodPresetDraft
): Promise<void> {
  const firestore = requireFirestore();
  const path = `users/${uid}/presets/${presetId}`;
  const clean = sanitizePresetDraft(draft);

  try {
    await updateDoc(doc(firestore, 'users', uid, 'presets', presetId), {
      name: clean.name,
      note: clean.note,
      mealType: clean.mealType,
      calories: clean.calories,
      carbs: clean.carbs,
      protein: clean.protein,
      fat: clean.fat,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudPreset(uid: string, presetId: string): Promise<void> {
  const firestore = requireFirestore();
  const path = `users/${uid}/presets/${presetId}`;
  try {
    await deleteDoc(doc(firestore, 'users', uid, 'presets', presetId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
