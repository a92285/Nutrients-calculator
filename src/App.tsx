import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { Cloud } from 'lucide-react';
import { auth, googleProvider, isFirebaseConfigured } from './firebase';
import {
  AppRuntimeConfig,
  DEFAULT_APP_RUNTIME_CONFIG,
  fetchAppRuntimeConfig,
} from './services/geminiApi';
import { DailyDashboard } from './components/DailyDashboard';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FoodCapturePanel } from './components/FoodCapturePanel';
import { MealAdvisorView } from './components/MealAdvisorView';
import { MealConfirmModal } from './components/MealConfirmModal';
import { MealLogList } from './components/MealLogList';
import { SettingsView } from './components/SettingsView';
import { SevenDaySummary } from './components/SevenDaySummary';
import { TopBar } from './components/TopBar';
import {
  createCloudMeal,
  createCloudPreset,
  deleteCloudMeal,
  deleteCloudPreset,
  ensureUserGoalsDoc,
  loadGuestEstimationScale,
  loadGuestGoals,
  loadGuestMeals,
  loadGuestPresets,
  loadUsePaidGeminiApi,
  saveCloudEstimationScale,
  saveCloudGoals,
  saveGuestEstimationScale,
  saveGuestGoals,
  saveGuestMeals,
  saveGuestPresets,
  saveUsePaidGeminiApi,
  subscribeUserGoals,
  subscribeUserMeals,
  subscribeUserPresets,
  updateCloudMeal,
  updateCloudPreset,
} from './services/nutritionStore';
import {
  ActiveTab,
  DEFAULT_GOALS,
  EstimationScale,
  FoodAnalysisItem,
  FoodPreset,
  FoodPresetDraft,
  MacroGoals,
  MealDraft,
  MealEntry,
} from './types/nutrition';
import {
  calculateDailyTotals,
  calculateRemaining,
  calculateSevenDayStats,
  formatDateKey,
  formatDisplayDate,
  generateSafeMealId,
  generateSafePresetId,
  inferDefaultMealType,
  sanitizeMealDraft,
  sanitizePresetDraft,
  sumMealItems,
} from './utils/nutrition';

function NutritionApp() {
  const todayKey = useMemo(() => formatDateKey(new Date()), []);
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey);
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : true
  );

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Auth state
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(isFirebaseConfigured);
  const [authError, setAuthError] = useState<string | null>(null);

  // Server runtime policy (Personal mode vs. Public Demo Mode)
  const [runtimeConfig, setRuntimeConfig] = useState<AppRuntimeConfig>(DEFAULT_APP_RUNTIME_CONFIG);

  // Data state (Cloud when authenticated, localStorage when guest)
  const [goals, setGoals] = useState<MacroGoals>(() => loadGuestGoals());
  const [estimationScale, setEstimationScale] = useState<EstimationScale>(() =>
    loadGuestEstimationScale()
  );
  const [meals, setMeals] = useState<MealEntry[]>(() => loadGuestMeals());
  const [presets, setPresets] = useState<FoodPreset[]>(() => loadGuestPresets());
  const [usePaidApi, setUsePaidApi] = useState<boolean>(() => loadUsePaidGeminiApi());
  const [cloudError, setCloudError] = useState<Error | null>(null);

  const effectiveUsePaidApi = runtimeConfig.demoMode ? false : usePaidApi;

  // Modal state for AI confirmation, manual entry, and editing
  const [activeDraft, setActiveDraft] = useState<MealDraft | null>(null);
  const [modalMode, setModalMode] = useState<'confirm-ai' | 'manual' | 'edit'>('confirm-ai');
  const [isSavingMeal, setIsSavingMeal] = useState(false);

  // Propagate critical Firestore permission errors to ErrorBoundary
  if (cloudError) {
    throw cloudError;
  }

  useEffect(() => {
    let active = true;
    void fetchAppRuntimeConfig().then((config) => {
      if (active) {
        setRuntimeConfig(config);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setUser(null);
      setAuthLoading(false);
      return;
    }
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthLoading(false);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (authLoading) return;

    if (!user) {
      setGoals(loadGuestGoals());
      setEstimationScale(loadGuestEstimationScale());
      setMeals(loadGuestMeals());
      setPresets(loadGuestPresets());
      return;
    }

    let unsubGoals: (() => void) | undefined;
    let unsubMeals: (() => void) | undefined;
    let unsubPresets: (() => void) | undefined;
    let cancelled = false;

    const initCloud = async () => {
      try {
        await ensureUserGoalsDoc(user.uid);
        if (cancelled) return;

        unsubGoals = subscribeUserGoals(
          user.uid,
          (settings) => {
            setGoals(settings.goals);
            setEstimationScale(settings.estimationScale);
          },
          (err) => setCloudError(err)
        );
        unsubMeals = subscribeUserMeals(
          user.uid,
          (nextMeals) => setMeals(nextMeals),
          (err) => setCloudError(err)
        );
        unsubPresets = subscribeUserPresets(
          user.uid,
          (nextPresets) => setPresets(nextPresets),
          (err) => setCloudError(err)
        );
      } catch (err) {
        if (!cancelled) {
          setCloudError(err instanceof Error ? err : new Error(String(err)));
        }
      }
    };

    void initCloud();

    return () => {
      cancelled = true;
      unsubGoals?.();
      unsubMeals?.();
      unsubPresets?.();
    };
  }, [user, authLoading]);

  const handleSignIn = async () => {
    if (!isFirebaseConfigured || !auth || !googleProvider) return;
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError('Google 登入未完成，請確認瀏覽器未阻擋彈出視窗後再試一次。');
      }
    }
  };

  const handleSignOut = async () => {
    if (!auth) return;
    setAuthError(null);
    await signOut(auth);
  };

  // Derived nutrition metrics
  const selectedDayMeals = useMemo(
    () =>
      meals
        .filter((m) => m.dateKey === selectedDateKey)
        .sort((a, b) => b.createdAtMs - a.createdAtMs),
    [meals, selectedDateKey]
  );

  const selectedDayConsumed = useMemo(
    () => calculateDailyTotals(selectedDayMeals),
    [selectedDayMeals]
  );

  const todayMeals = useMemo(
    () => meals.filter((m) => m.dateKey === todayKey),
    [meals, todayKey]
  );

  const todayConsumed = useMemo(() => calculateDailyTotals(todayMeals), [todayMeals]);

  const todayRemaining = useMemo(
    () => calculateRemaining(todayConsumed, goals),
    [todayConsumed, goals]
  );

  const sevenDayStats = useMemo(
    () => calculateSevenDayStats(meals, goals, todayKey),
    [meals, goals, todayKey]
  );

  const mealCountByDate = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const meal of meals) {
      counts[meal.dateKey] = (counts[meal.dateKey] || 0) + 1;
    }
    return counts;
  }, [meals]);

  // Handlers
  const handleSaveGoals = async (nextGoals: MacroGoals) => {
    if (user) {
      await saveCloudGoals(user.uid, nextGoals);
    } else {
      const saved = saveGuestGoals(nextGoals);
      setGoals(saved);
    }
  };

  const handleChangeEstimationScale = async (nextScale: EstimationScale) => {
    if (user) {
      setEstimationScale(nextScale);
      await saveCloudEstimationScale(user.uid, nextScale);
    } else {
      const saved = saveGuestEstimationScale(nextScale);
      setEstimationScale(saved);
    }
  };

  const handleToggleUsePaidApi = (enabled: boolean) => {
    if (runtimeConfig.demoMode) return;
    const saved = saveUsePaidGeminiApi(enabled);
    setUsePaidApi(saved);
  };

  const handleCreatePreset = async (draft: FoodPresetDraft) => {
    const clean = sanitizePresetDraft(draft);
    if (user) {
      await createCloudPreset(user.uid, clean);
    } else {
      const now = Date.now();
      const newPreset: FoodPreset = {
        id: generateSafePresetId(),
        uid: 'guest',
        name: clean.name,
        note: clean.note,
        mealType: clean.mealType,
        calories: clean.calories,
        carbs: clean.carbs,
        protein: clean.protein,
        fat: clean.fat,
        createdAtMs: now,
        updatedAtMs: now,
      };
      const updated = [newPreset, ...presets];
      setPresets(updated);
      saveGuestPresets(updated);
    }
  };

  const handleUpdatePreset = async (presetId: string, draft: FoodPresetDraft) => {
    const clean = sanitizePresetDraft(draft);
    if (user) {
      await updateCloudPreset(user.uid, presetId, clean);
    } else {
      const now = Date.now();
      const updated = presets.map((p) =>
        p.id === presetId
          ? {
              ...p,
              ...clean,
              id: p.id,
              updatedAtMs: now,
            }
          : p
      );
      setPresets(updated);
      saveGuestPresets(updated);
    }
  };

  const handleDeletePreset = async (presetId: string) => {
    if (user) {
      await deleteCloudPreset(user.uid, presetId);
    } else {
      const updated = presets.filter((p) => p.id !== presetId);
      setPresets(updated);
      saveGuestPresets(updated);
    }
  };

  const handleConfirmMeal = async (draft: MealDraft, saveAsPreset?: FoodPresetDraft) => {
    setIsSavingMeal(true);
    try {
      const clean = sanitizeMealDraft(draft);
      if (user) {
        if (modalMode === 'edit' && draft.id) {
          await updateCloudMeal(user.uid, draft.id, clean);
        } else {
          await createCloudMeal(user.uid, clean);
        }
      } else {
        const now = Date.now();
        if (modalMode === 'edit' && draft.id) {
          const updated = meals.map((m) =>
            m.id === draft.id
              ? {
                  ...m,
                  ...clean,
                  id: m.id,
                  updatedAtMs: now,
                }
              : m
          );
          setMeals(updated);
          saveGuestMeals(updated);
        } else {
          const newEntry: MealEntry = {
            id: generateSafeMealId(),
            uid: 'guest',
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
            createdAtMs: now,
            updatedAtMs: now,
          };
          const updated = [newEntry, ...meals];
          setMeals(updated);
          saveGuestMeals(updated);
        }
      }

      if (saveAsPreset) {
        const cleanPreset = sanitizePresetDraft(saveAsPreset);
        const existingSameName = presets.find(
          (p) => p.name.trim().toLowerCase() === cleanPreset.name.trim().toLowerCase()
        );
        if (existingSameName) {
          await handleUpdatePreset(existingSameName.id, cleanPreset);
        } else {
          await handleCreatePreset(cleanPreset);
        }
      }

      setSelectedDateKey(clean.dateKey);
      setActiveDraft(null);
      if (activeTab === 'advisor') {
        setActiveTab('dashboard');
      }
    } finally {
      setIsSavingMeal(false);
    }
  };

  const handleDeleteMeal = async (mealId: string) => {
    if (user) {
      await deleteCloudMeal(user.uid, mealId);
    } else {
      const updated = meals.filter((m) => m.id !== mealId);
      setMeals(updated);
      saveGuestMeals(updated);
    }
  };

  const handleUpdateMealItems = async (meal: MealEntry, nextItems: FoodAnalysisItem[]) => {
    const totals = sumMealItems(nextItems);
    const clean = sanitizeMealDraft({
      id: meal.id,
      dateKey: meal.dateKey,
      name: meal.name,
      note: meal.note,
      portionSummary: meal.portionSummary,
      mealType: meal.mealType,
      calories: totals.calories,
      carbs: totals.carbs,
      protein: totals.protein,
      fat: totals.fat,
      hasPhoto: meal.hasPhoto,
      items: nextItems,
    });

    if (user) {
      await updateCloudMeal(user.uid, meal.id, clean);
    } else {
      const now = Date.now();
      const updated = meals.map((m) =>
        m.id === meal.id
          ? {
              ...m,
              ...clean,
              id: m.id,
              updatedAtMs: now,
            }
          : m
      );
      setMeals(updated);
      saveGuestMeals(updated);
    }
  };

  const openPresetSettings = () => {
    setActiveDraft(null);
    setActiveTab('settings');
    window.setTimeout(() => {
      document
        .getElementById('food-presets-section')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const openApiModeSettings = () => {
    setActiveDraft(null);
    setActiveTab('settings');
    window.setTimeout(() => {
      document
        .getElementById('api-mode-section')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const openManualEntry = () => {
    setModalMode('manual');
    setActiveDraft({
      dateKey: selectedDateKey,
      name: '',
      note: '',
      portionSummary: '',
      mealType: inferDefaultMealType(),
      calories: 0,
      carbs: 0,
      protein: 0,
      fat: 0,
      hasPhoto: false,
      items: [],
    });
  };

  const openEditMeal = (meal: MealEntry) => {
    setModalMode('edit');
    setActiveDraft({
      id: meal.id,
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
      items: meal.items ? [...meal.items] : [],
    });
  };

  const openAiConfirm = (draft: MealDraft) => {
    setModalMode('confirm-ai');
    setActiveDraft(draft);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        usePaidApi={effectiveUsePaidApi}
        demoMode={runtimeConfig.demoMode}
        firebaseEnabled={isFirebaseConfigured}
        onOpenApiModeSettings={openApiModeSettings}
        user={user}
        authLoading={authLoading}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
      />

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 md:px-8 pt-5 safe-main-bottom md:py-8 space-y-6">
        {/* Subtle Cloud Sync Reminder for Guests */}
        {isFirebaseConfigured && !authLoading && !user && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs sm:text-sm">
            <div className="flex items-center gap-2 text-slate-600 min-w-0">
              <Cloud className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
              <span className="truncate sm:whitespace-normal">
                本機暫存中，登入 Google 即可跨裝置同步
              </span>
            </div>
            <button
              type="button"
              onClick={handleSignIn}
              className="text-xs sm:text-sm font-semibold text-emerald-700 hover:text-emerald-800 underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              登入同步
            </button>
          </div>
        )}

        {authError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs sm:text-sm text-red-700"
          >
            {authError}
          </div>
        )}

        {activeTab === 'dashboard' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Primary Column: Today Dashboard + 7-Day Average */}
            <div className="lg:col-span-7 space-y-6">
              <DailyDashboard
                selectedDateKey={selectedDateKey}
                todayKey={todayKey}
                onSelectDate={setSelectedDateKey}
                consumed={selectedDayConsumed}
                goals={goals || DEFAULT_GOALS}
                mealCountByDate={mealCountByDate}
              />

              {!isDesktop && (
                <FoodCapturePanel
                  selectedDateKey={selectedDateKey}
                  estimationScale={estimationScale}
                  usePaidApi={effectiveUsePaidApi}
                  demoMode={runtimeConfig.demoMode}
                  presets={presets}
                  isModalOpen={Boolean(activeDraft)}
                  onAnalysisReady={openAiConfirm}
                  onOpenManualEntry={openManualEntry}
                  onOpenSettings={() => setActiveTab('settings')}
                  onOpenApiModeSettings={openApiModeSettings}
                  onOpenPresetSettings={openPresetSettings}
                />
              )}

              <MealLogList
                meals={selectedDayMeals}
                dateLabel={formatDisplayDate(selectedDateKey, todayKey)}
                onEdit={openEditMeal}
                onDelete={handleDeleteMeal}
                onUpdateMealItems={handleUpdateMealItems}
                onOpenManualEntry={openManualEntry}
              />
            </div>

            {/* Secondary Column (Desktop): Quick Capture + 7-Day Average */}
            <div className="lg:col-span-5 space-y-6">
              {isDesktop && (
                <FoodCapturePanel
                  selectedDateKey={selectedDateKey}
                  estimationScale={estimationScale}
                  usePaidApi={effectiveUsePaidApi}
                  demoMode={runtimeConfig.demoMode}
                  presets={presets}
                  isModalOpen={Boolean(activeDraft)}
                  onAnalysisReady={openAiConfirm}
                  onOpenManualEntry={openManualEntry}
                  onOpenSettings={() => setActiveTab('settings')}
                  onOpenApiModeSettings={openApiModeSettings}
                  onOpenPresetSettings={openPresetSettings}
                />
              )}

              <SevenDaySummary
                stats={sevenDayStats}
                goals={goals || DEFAULT_GOALS}
                selectedDateKey={selectedDateKey}
                onSelectDate={setSelectedDateKey}
              />
            </div>
          </div>
        )}

        {activeTab === 'advisor' && (
          <MealAdvisorView
            todayKey={todayKey}
            goals={goals || DEFAULT_GOALS}
            consumed={todayConsumed}
            remaining={todayRemaining}
            todayMealNames={todayMeals.map((m) => m.name)}
            estimationScale={estimationScale}
            usePaidApi={effectiveUsePaidApi}
            demoMode={runtimeConfig.demoMode}
            onApplySuggestionToConfirm={(draft) => {
              setModalMode('confirm-ai');
              setActiveDraft(draft);
            }}
            onOpenSettings={() => setActiveTab('settings')}
            onOpenApiModeSettings={openApiModeSettings}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            goals={goals || DEFAULT_GOALS}
            onSaveGoals={handleSaveGoals}
            estimationScale={estimationScale}
            onChangeEstimationScale={handleChangeEstimationScale}
            usePaidApi={effectiveUsePaidApi}
            demoMode={runtimeConfig.demoMode}
            demoRateLimit={runtimeConfig.rateLimit}
            firebaseEnabled={isFirebaseConfigured}
            onToggleUsePaidApi={handleToggleUsePaidApi}
            presets={presets}
            onCreatePreset={handleCreatePreset}
            onUpdatePreset={handleUpdatePreset}
            onDeletePreset={handleDeletePreset}
            user={user}
            onSignIn={handleSignIn}
            onSignOut={handleSignOut}
          />
        )}
      </main>

      <MealConfirmModal
        draft={activeDraft}
        mode={modalMode}
        isSaving={isSavingMeal}
        presets={presets}
        onClose={() => setActiveDraft(null)}
        onConfirm={handleConfirmMeal}
        onOpenPresetSettings={openPresetSettings}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <NutritionApp />
    </ErrorBoundary>
  );
}
