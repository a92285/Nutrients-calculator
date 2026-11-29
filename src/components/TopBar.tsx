import { User } from 'firebase/auth';
import { CalendarDays, LogIn, LogOut, Settings, UtensilsCrossed } from 'lucide-react';
import { ActiveTab } from '../types/nutrition';
import { ApiModeBadge } from './ApiModeBadge';

interface TopBarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  usePaidApi: boolean;
  demoMode?: boolean;
  firebaseEnabled?: boolean;
  onOpenApiModeSettings: () => void;
  user: User | null;
  authLoading: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
}

const NAV_ITEMS: { id: ActiveTab; label: string; icon: typeof CalendarDays }[] = [
  { id: 'dashboard', label: '今日紀錄', icon: CalendarDays },
  { id: 'advisor', label: '下一餐顧問', icon: UtensilsCrossed },
  { id: 'settings', label: '目標設定', icon: Settings },
];

export function TopBar({
  activeTab,
  onSelectTab,
  usePaidApi,
  demoMode = false,
  firebaseEnabled = true,
  onOpenApiModeSettings,
  user,
  authLoading,
  onSignIn,
  onSignOut,
}: TopBarProps) {
  return (
    <>
      {/* Desktop 3-Zone Top Bar & Enlarged Mobile Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 safe-top-header">
        <div className="max-w-6xl mx-auto px-4 md:px-8 h-[64px] md:h-[76px] flex items-center justify-between gap-3 md:gap-8">
          {/* Zone 1: Single-line Brand Wordmark + API Mode Tag */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => onSelectTab('dashboard')}
              className="text-[22px] md:text-2xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 rounded-md"
            >
              食光日誌
            </button>
            <ApiModeBadge
              usePaidApi={usePaidApi}
              demoMode={demoMode}
              onClick={onOpenApiModeSettings}
              size="md"
            />
          </div>

          {/* Zone 2: Clean single-line text nav links (Desktop) */}
          <nav
            aria-label="主導覽"
            className="hidden md:flex items-center gap-8 h-full"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative h-full inline-flex items-center px-1 text-base font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 rounded ${
                    isActive
                      ? 'text-slate-900 font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-0.5 bg-emerald-600"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Account Action */}
          <div className="flex items-center gap-3 shrink-0">
            {!firebaseEnabled ? (
              <span className="text-xs font-medium text-slate-500 whitespace-nowrap">
                本機體驗版
              </span>
            ) : authLoading ? (
              <span className="text-sm text-slate-500 whitespace-nowrap">驗證中...</span>
            ) : user ? (
              <button
                type="button"
                onClick={onSignOut}
                aria-label={`登出 ${user.displayName || user.email || 'Google 帳號'}`}
                className="inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
              >
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || '使用者頭像'}
                    referrerPolicy="no-referrer"
                    className="w-6 h-6 rounded-full object-cover"
                  />
                ) : (
                  <span className="w-6 h-6 rounded-full bg-emerald-600 text-white text-xs font-semibold flex items-center justify-center">
                    {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
                  </span>
                )}
                <span className="max-w-[108px] truncate hidden sm:inline">
                  {user.displayName || '已登入'}
                </span>
                <LogOut className="w-4 h-4 text-slate-500" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2"
              >
                <LogIn className="w-4 h-4" aria-hidden="true" />
                <span>Google 登入</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Fixed Bottom Tab Bar with iOS Home Indicator safe-area clearance */}
      <nav
        aria-label="行動版底部導覽"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 safe-bottom-nav"
      >
        <div className="grid grid-cols-3 h-[60px]">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-600 ${
                  isActive ? 'text-emerald-700 font-semibold' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={isActive ? 2.25 : 1.75} aria-hidden="true" />
                <span className="text-[11px] leading-none whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
