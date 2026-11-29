import { ShieldCheck, Sparkles } from 'lucide-react';

interface ApiModeBadgeProps {
  usePaidApi: boolean;
  demoMode?: boolean;
  onClick?: () => void;
  size?: 'sm' | 'md';
  className?: string;
}

export function ApiModeBadge({
  usePaidApi,
  demoMode = false,
  onClick,
  size = 'sm',
  className = '',
}: ApiModeBadgeProps) {
  const effectivePaid = !demoMode && usePaidApi;
  const label = demoMode
    ? '展示模式 · 標準版'
    : effectivePaid
      ? '高精度模式'
      : '標準模式';
  const sizeClasses =
    size === 'md'
      ? 'gap-1.5 px-2.5 py-1 text-xs'
      : 'gap-1 px-2 py-0.5 text-[11px]';
  const baseClasses = demoMode
    ? `inline-flex items-center rounded-md border border-teal-200 bg-teal-50/80 font-medium text-teal-800 whitespace-nowrap leading-tight ${sizeClasses}`
    : effectivePaid
      ? `inline-flex items-center rounded-md border border-amber-300 bg-amber-50 font-semibold text-amber-900 whitespace-nowrap leading-tight ${sizeClasses}`
      : `inline-flex items-center rounded-md border border-slate-200 bg-slate-100 font-medium text-slate-700 whitespace-nowrap leading-tight ${sizeClasses}`;

  const content = (
    <>
      {demoMode ? (
        <ShieldCheck
          className={`${size === 'md' ? 'w-3.5 h-3.5' : 'w-3 h-3'} text-teal-700 shrink-0`}
          aria-hidden="true"
        />
      ) : effectivePaid ? (
        <Sparkles
          className={`${size === 'md' ? 'w-3.5 h-3.5' : 'w-3 h-3'} text-amber-600 shrink-0`}
          aria-hidden="true"
        />
      ) : (
        <span
          aria-hidden="true"
          className={`${size === 'md' ? 'w-2 h-2' : 'w-1.5 h-1.5'} rounded-full bg-emerald-600 shrink-0`}
        />
      )}
      <span>{label}</span>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={
          demoMode
            ? '目前為公開展示模式（標準版），點擊查看 AI 模型與額度保護說明'
            : `目前為${label}，點擊前往切換 AI 模式`
        }
        title={demoMode ? '公開展示模式（點擊查看說明）' : `目前為${label}（點擊切換）`}
        className={`${baseClasses} transition-colors ${
          demoMode
            ? 'hover:bg-teal-100/80'
            : effectivePaid
              ? 'hover:bg-amber-100'
              : 'hover:bg-slate-200/80'
        } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${className}`}
      >
        {content}
      </button>
    );
  }

  return <span className={`${baseClasses} ${className}`}>{content}</span>;
}

