import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Bookmark, Camera, Loader2, PenLine, Sparkles, X } from 'lucide-react';
import {
  analyzeFoodWithGemini,
  CompressedImage,
  compressImageFile,
  isRequestCanceledError,
} from '../services/geminiApi';
import {
  ESTIMATION_SCALE_LABELS,
  EstimationScale,
  FoodPreset,
  MealDraft,
} from '../types/nutrition';
import {
  buildMealDraftFromPreset,
  findMatchingPresetsInText,
  findReferencedPresetsInText,
  inferDefaultMealType,
  matchExactPresetInput,
  round1,
} from '../utils/nutrition';
import { ApiModeBadge } from './ApiModeBadge';

interface FoodCapturePanelProps {
  selectedDateKey: string;
  estimationScale: EstimationScale;
  usePaidApi: boolean;
  demoMode?: boolean;
  presets: FoodPreset[];
  isModalOpen?: boolean;
  onAnalysisReady: (draft: MealDraft) => void;
  onOpenManualEntry: () => void;
  onOpenSettings: () => void;
  onOpenApiModeSettings: () => void;
  onOpenPresetSettings: () => void;
}

const IMAGE_FILE_EXTENSION_RE = /\.(png|jpe?g|webp|gif|bmp|avif|heic|heif)$/i;

function isImageFile(file: File): boolean {
  if (file.type.startsWith('image/')) return true;
  if (!file.type && IMAGE_FILE_EXTENSION_RE.test(file.name)) return true;
  return false;
}

function extractImageFileFromDataTransfer(dataTransfer: DataTransfer | null): File | null {
  if (!dataTransfer) return null;

  if (dataTransfer.items) {
    for (let i = 0; i < dataTransfer.items.length; i += 1) {
      const item = dataTransfer.items[i];
      if (item.kind === 'file') {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) return file;
        } else if (!item.type) {
          const file = item.getAsFile();
          if (file && isImageFile(file)) return file;
        }
      }
    }
  }

  if (dataTransfer.files) {
    for (let i = 0; i < dataTransfer.files.length; i += 1) {
      const file = dataTransfer.files[i];
      if (isImageFile(file)) return file;
    }
  }

  return null;
}

function isFileDragEvent(dataTransfer: DataTransfer | null): boolean {
  if (!dataTransfer) return false;
  return Array.from(dataTransfer.types || []).includes('Files');
}

const QUICK_NOTE_EXAMPLES = [
  '7-11 椒麻雞胸肉一份＋烤地瓜半條',
  '自助餐白飯半碗、滷雞腿去皮、兩樣青菜',
  '無糖豆漿 400ml＋茶葉蛋兩顆',
];

export function FoodCapturePanel({
  selectedDateKey,
  estimationScale,
  usePaidApi,
  demoMode = false,
  presets,
  isModalOpen = false,
  onAnalysisReady,
  onOpenManualEntry,
  onOpenSettings,
  onOpenApiModeSettings,
  onOpenPresetSettings,
}: FoodCapturePanelProps) {
  const photoInputId = useId();
  const noteInputId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const latestImageRequestRef = useRef(0);
  const dragDepthRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const [note, setNote] = useState('');
  const [image, setImage] = useState<CompressedImage | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [cancelNotice, setCancelNotice] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!isAnalyzing) {
      setElapsedSeconds(0);
      return;
    }

    setElapsedSeconds(0);
    const intervalId = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [isAnalyzing]);

  const exactPresetMatch = useMemo(
    () => (!image ? matchExactPresetInput(note, presets) : null),
    [image, note, presets]
  );

  const liveMatchingPresets = useMemo(
    () => findMatchingPresetsInText(note, presets),
    [note, presets]
  );

  const processImageFile = useCallback(async (file: File) => {
    const requestId = latestImageRequestRef.current + 1;
    latestImageRequestRef.current = requestId;
    setErrorMessage(null);
    setCancelNotice(null);

    try {
      const compressed = await compressImageFile(file);
      if (latestImageRequestRef.current === requestId) {
        setImage(compressed);
      }
    } catch (err) {
      if (latestImageRequestRef.current === requestId) {
        setErrorMessage(err instanceof Error ? err.message : '圖片讀取失敗，請重試。');
      }
    }
  }, []);

  useEffect(() => {
    if (isModalOpen || isAnalyzing) return;

    const handleGlobalPaste = (event: ClipboardEvent) => {
      const imageFile = extractImageFileFromDataTransfer(event.clipboardData);
      if (!imageFile) {
        // Plain text or non-image clipboard content: keep native paste behavior untouched
        return;
      }

      event.preventDefault();
      void processImageFile(imageFile);
    };

    window.addEventListener('paste', handleGlobalPaste);
    return () => {
      window.removeEventListener('paste', handleGlobalPaste);
    };
  }, [isModalOpen, isAnalyzing, processImageFile]);

  const handleLoadPresetDirectly = (preset: FoodPreset, multiplier = 1) => {
    const draft = buildMealDraftFromPreset(preset, selectedDateKey, multiplier);
    onAnalysisReady(draft);
    setNote('');
    setErrorMessage(null);
    setCancelNotice(null);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      await processImageFile(file);
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleDragEnter = (e: React.DragEvent<HTMLElement>) => {
    if (!isFileDragEvent(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current += 1;
    setIsDragging(true);
  };

  const handleDragOver = (e: React.DragEvent<HTMLElement>) => {
    if (!isFileDragEvent(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleDragLeave = (e: React.DragEvent<HTMLElement>) => {
    if (!isFileDragEvent(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLElement>) => {
    if (!isFileDragEvent(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragging(false);

    if (isAnalyzing) return;

    const imageFile = extractImageFileFromDataTransfer(e.dataTransfer);
    if (!imageFile) {
      setErrorMessage('請拖曳圖片檔案（例如 JPG、PNG、WebP）。');
      return;
    }

    void processImageFile(imageFile);
  };

  const handleRemoveImage = () => {
    latestImageRequestRef.current += 1;
    dragDepthRef.current = 0;
    setIsDragging(false);
    setImage(null);
    setErrorMessage(null);
    setCancelNotice(null);
  };

  const handleCancelAnalyze = () => {
    if (!abortControllerRef.current) return;
    abortControllerRef.current.abort();
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isAnalyzing) return;

    const trimmed = note.trim();
    if (!trimmed && !image) {
      setErrorMessage('請先拍攝／上傳食物照片，或輸入文字備註後再進行分析。');
      return;
    }

    // Direct preset match without photo: instant exact load without AI roundtrip
    if (!image && exactPresetMatch) {
      handleLoadPresetDirectly(exactPresetMatch.preset, exactPresetMatch.multiplier);
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setErrorMessage(null);
    setCancelNotice(null);
    setIsAnalyzing(true);

    try {
      const referencedPresets = trimmed ? findReferencedPresetsInText(trimmed, presets) : [];
      const result = await analyzeFoodWithGemini(
        {
          note: trimmed || undefined,
          imageBase64: image?.base64,
          imageMimeType: image?.mimeType,
          estimationScale,
          usePaidApi,
          matchedPresets:
            referencedPresets.length > 0
              ? referencedPresets.map((p) => ({
                  name: p.name,
                  calories: p.calories,
                  carbs: p.carbs,
                  protein: p.protein,
                  fat: p.fat,
                  note: p.note,
                }))
              : undefined,
        },
        { signal: controller.signal }
      );

      const draft: MealDraft = {
        dateKey: selectedDateKey,
        name: result.name,
        note: trimmed,
        portionSummary: result.portionSummary,
        mealType: result.mealType || inferDefaultMealType(),
        calories: result.calories,
        carbs: result.carbs,
        protein: result.protein,
        fat: result.fat,
        hasPhoto: Boolean(image),
        items: result.items,
      };

      // Do NOT save directly: hand off to Confirmation Card for manual review/tweaking
      onAnalysisReady(draft);
      setNote('');
      setImage(null);
    } catch (err) {
      if (isRequestCanceledError(err)) {
        setCancelNotice('已取消本次分析，您的照片與文字已保留，隨時可重新送出。');
      } else {
        setErrorMessage(err instanceof Error ? err.message : 'AI 解析失敗，請稍後再試。');
      }
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
        setIsAnalyzing(false);
      }
    }
  };

  return (
    <section
      aria-label="拍照與文字快速記錄"
      className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base sm:text-lg font-bold text-slate-900">快速記錄餐點</h2>
            <ApiModeBadge
              usePaidApi={usePaidApi}
              demoMode={demoMode}
              onClick={onOpenApiModeSettings}
            />
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            拍照或輸入文字 · 估計尺度：
            <button
              type="button"
              onClick={onOpenSettings}
              className="font-medium text-slate-700 hover:text-emerald-700 underline decoration-slate-300 underline-offset-4 transition-colors"
            >
              {ESTIMATION_SCALE_LABELS[estimationScale]}
            </button>
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenManualEntry}
          className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
        >
          <PenLine className="w-3.5 h-3.5" aria-hidden="true" />
          <span>手動輸入</span>
        </button>
      </div>

      <form onSubmit={handleAnalyze} className="space-y-4">
        {/* Photo Upload / Preview */}
        <input
          ref={fileInputRef}
          id={photoInputId}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          className="sr-only"
        />

        {image ? (
          <div
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            data-testid="photo-preview-dropzone"
            className={`relative rounded-xl overflow-hidden border bg-slate-100 transition-all ${
              isDragging
                ? 'border-emerald-500 ring-2 ring-emerald-500/30'
                : 'border-slate-200'
            }`}
          >
            <img
              src={image.previewUrl}
              alt="已選擇的食物照片預覽"
              referrerPolicy="no-referrer"
              className="w-full h-44 sm:h-52 object-cover"
            />
            {isDragging && (
              <div className="absolute inset-0 bg-emerald-950/55 flex items-center justify-center pointer-events-none">
                <span className="rounded-lg bg-white/95 px-3 py-1.5 text-xs font-semibold text-emerald-800 shadow-xs">
                  放開以更換食物照片
                </span>
              </div>
            )}
            <button
              type="button"
              onClick={handleRemoveImage}
              aria-label="移除食物照片"
              className="absolute top-2.5 right-2.5 min-w-[40px] min-h-[40px] rounded-full bg-slate-900/80 text-white flex items-center justify-center hover:bg-slate-900 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            data-testid="photo-dropzone"
            className={`w-full min-h-[56px] px-4 py-3.5 rounded-xl border border-dashed flex flex-col items-center justify-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
              isDragging
                ? 'border-emerald-500 bg-emerald-50/80 text-emerald-800 ring-2 ring-emerald-500/25'
                : 'border-slate-300 bg-slate-50/70 hover:bg-slate-50 hover:border-slate-400 text-slate-700'
            }`}
          >
            <span className="flex items-center justify-center gap-2.5">
              <Camera className="w-5 h-5 text-emerald-700 shrink-0" aria-hidden="true" />
              <span className="text-sm font-medium">
                {isDragging ? '放開以放入食物照片' : '拍照或從相簿選擇食物照片'}
              </span>
            </span>
            <span className="hidden md:block text-xs text-slate-500 font-normal">
              支援直接 Ctrl+V 貼上或拖曳圖片
            </span>
          </button>
        )}

        {/* Text Note Input */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor={noteInputId} className="block text-xs font-medium text-slate-700">
              文字輸入（可輸入食物內容，或直接輸入預設組合名稱）
            </label>
            <button
              type="button"
              onClick={onOpenPresetSettings}
              className="text-xs font-medium text-emerald-700 hover:text-emerald-800 hover:underline whitespace-nowrap shrink-0"
            >
              預設組合 ({presets.length})
            </button>
          </div>
          <textarea
            id={noteInputId}
            rows={2}
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
              if (errorMessage) setErrorMessage(null);
              if (cancelNotice) setCancelNotice(null);
            }}
            maxLength={500}
            placeholder={
              presets.length > 0
                ? `例如：${presets[0].name}、或「超商舒肥雞胸肉 110g、白飯半碗」`
                : '例如：超商舒肥雞胸肉 110g、白飯只吃一半、無糖豆漿 400ml'
            }
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 resize-none"
          />

          {/* Live Preset Match Bar when user types a preset name */}
          {liveMatchingPresets.length > 0 && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 space-y-1.5">
              <p className="text-[11px] font-medium text-emerald-800">
                {exactPresetMatch
                  ? '已對應預設組合，點擊下方按鈕可直接讀取精準營養素：'
                  : '偵測到符合的預設組合（點擊直接讀取，或與其他食物一起送出 AI 加總）：'}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {liveMatchingPresets.slice(0, 4).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleLoadPresetDirectly(preset, 1)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-white text-xs font-medium text-emerald-900 hover:bg-emerald-50 transition-colors"
                  >
                    <Bookmark className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                    <span>{preset.name}</span>
                    <span className="font-numeric text-slate-500">
                      {preset.calories} kcal · 蛋{preset.protein} 脂{preset.fat} 碳{preset.carbs}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Saved Presets Quick Access OR Quick Examples */}
        {presets.length > 0 && !note.trim() ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500">常用組合：</span>
            {presets.slice(0, 4).map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleLoadPresetDirectly(preset, 1)}
                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-800 hover:text-emerald-950 underline decoration-emerald-300 underline-offset-4 transition-colors text-left"
              >
                <span>{preset.name}</span>
                <span className="font-numeric text-slate-500">({preset.calories} kcal)</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500">快速範例：</span>
            {QUICK_NOTE_EXAMPLES.map((example) => (
              <button
                key={example}
                type="button"
                onClick={() => {
                  setNote(example);
                  setErrorMessage(null);
                  setCancelNotice(null);
                }}
                className="text-xs text-slate-600 hover:text-slate-900 underline decoration-slate-300 underline-offset-4 transition-colors text-left"
              >
                {example}
              </button>
            ))}
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs sm:text-sm text-red-700 whitespace-pre-wrap break-words"
          >
            {errorMessage}
          </div>
        )}

        {cancelNotice && !errorMessage && !isAnalyzing && (
          <div
            role="status"
            className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs sm:text-sm text-slate-700"
          >
            {cancelNotice}
          </div>
        )}

        <div className="space-y-2">
          <div className="flex items-stretch gap-2">
            <button
              type="submit"
              disabled={isAnalyzing}
              className="flex-1 min-h-[48px] px-5 py-3 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 active:scale-[0.99] disabled:opacity-65 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                  <span>
                    Gemini 解析營養成分中...
                    {elapsedSeconds >= 3 ? ` (${elapsedSeconds}s)` : ''}
                  </span>
                </>
              ) : exactPresetMatch ? (
                <>
                  <Bookmark className="w-4 h-4" aria-hidden="true" />
                  <span>
                    讀取預設組合「{exactPresetMatch.preset.name}」
                    {exactPresetMatch.multiplier !== 1
                      ? ` × ${round1(exactPresetMatch.multiplier)}`
                      : ''}
                  </span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                  <span>AI 解析營養成分</span>
                </>
              )}
            </button>

            {isAnalyzing && (
              <button
                type="button"
                onClick={handleCancelAnalyze}
                className="min-h-[48px] px-4 py-3 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900 active:scale-[0.99] transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-2"
              >
                取消
              </button>
            )}
          </div>

          {isAnalyzing && elapsedSeconds >= 10 && (
            <p aria-live="polite" className="text-xs text-slate-500 leading-relaxed">
              模型回應較慢或雲端服務喚醒中，系統會自動切換備用路線，您也可隨時點擊「取消」重試。
            </p>
          )}
        </div>
      </form>
    </section>
  );
}
