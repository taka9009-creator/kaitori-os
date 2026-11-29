import React from 'react';
import {
  Briefcase,
  Calculator,
  Database,
  LayoutDashboard,
  Package,
  Sparkles,
  Zap,
  CheckCircle2,
  AlertCircle,
  X,
} from 'lucide-react';
import { useAppData } from '../../context/AppDataContext';
import type { AppTab } from '../../types/domain';
import { calculateStagnation } from '../../utils/calculations';
import appIconUrl from '../../assets/app-icon.png?inline';

interface AppShellProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  children: React.ReactNode;
}

interface NavItem {
  id: AppTab;
  label: string;
  mobileLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'ダッシュボード', mobileLabel: 'ホーム', icon: LayoutDashboard },
  { id: 'deals', label: '案件管理（親）', mobileLabel: '案件', icon: Briefcase },
  { id: 'quick-entry', label: '現場クイック入力', mobileLabel: '30秒', icon: Zap },
  { id: 'appraisal', label: '査定ツール', mobileLabel: '査定', icon: Calculator },
  { id: 'sasage-studio', label: 'AIささげ・出品', mobileLabel: '出品AI', icon: Sparkles },
  { id: 'inventory', label: '出口・在庫ボード', mobileLabel: '在庫', icon: Package },
  { id: 'sales-master', label: '売上・マスタ設定', mobileLabel: '設定', icon: Database },
];

export function AppShell({ activeTab, onSelectTab, children }: AppShellProps) {
  const { items, toast, dismissToast } = useAppData();

  const alertCount = items.reduce((acc, item) => {
    const s = calculateStagnation(item);
    return s.alertLevel !== 'none' ? acc + 1 : acc;
  }, 0);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900">
      {/* PC用 左固定サイドバー */}
      <aside className="hidden md:fixed md:inset-y-0 md:left-0 md:z-30 md:flex md:w-60 md:flex-col md:border-r md:border-slate-200 md:bg-white">
        <div className="flex h-16 items-center gap-2.5 border-b border-slate-200 px-5">
          <img
            src={appIconUrl}
            alt="出張買取OS"
            width={36}
            height={36}
            className="h-9 w-9 shrink-0 rounded-lg border border-slate-200/80 object-cover shadow-xs"
          />
          <div className="min-w-0">
            <div className="truncate text-sm font-bold tracking-tight text-slate-900">
              出張買取OS
            </div>
            <div className="truncate text-[11px] text-slate-500">売上・在庫・案件管理</div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="メインナビゲーション">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`flex w-full items-center justify-between gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-[#1E3A8A] text-white'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-500'}`} />
                  <span>{item.label}</span>
                </span>
                {item.id === 'inventory' && alertCount > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                      isActive ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {alertCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-4 text-xs text-slate-500">
          <div className="flex items-center justify-between">
            <span>保存方式</span>
            <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-medium text-slate-700">
              LocalStorage
            </span>
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">
            Repository分離済み（Firestore移行対応）
          </p>
        </div>
      </aside>

      {/* スマホ用 上部ヘッダー */}
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 md:hidden">
        <div className="flex items-center gap-2">
          <img
            src={appIconUrl}
            alt="出張買取OS"
            width={32}
            height={32}
            className="h-8 w-8 shrink-0 rounded-lg border border-slate-200/80 object-cover shadow-xs"
          />
          <span className="text-sm font-bold text-slate-900">出張買取OS</span>
        </div>
        <button
          type="button"
          onClick={() => onSelectTab('quick-entry')}
          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[#1E3A8A] px-3 py-1.5 text-xs font-semibold text-white"
        >
          <Zap className="h-3.5 w-3.5" />
          30秒登録
        </button>
      </header>

      {/* メインコンテンツ領域 */}
      <main className="md:pl-60">
        <div className="mx-auto max-w-7xl px-3 py-4 pb-24 sm:px-6 sm:py-6 md:pb-10">
          {children}
        </div>
      </main>

      {/* スマホ用 下部固定タブバー */}
      <nav
        className="pb-safe fixed inset-x-0 bottom-0 z-30 grid grid-cols-7 border-t border-slate-200 bg-white md:hidden"
        aria-label="モバイルナビゲーション"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`relative flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-0.5 py-1.5 text-[10px] font-semibold transition-colors ${
                isActive ? 'text-[#1E3A8A]' : 'text-slate-500'
              }`}
            >
              {isActive && (
                <span className="absolute top-0 inset-x-2 h-0.5 rounded-b bg-[#1E3A8A]" />
              )}
              <div className="relative">
                <Icon className="h-5 w-5" />
                {item.id === 'inventory' && alertCount > 0 && (
                  <span className="absolute -right-2 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-500 px-1 text-[9px] font-bold text-white tabular-nums">
                    {alertCount}
                  </span>
                )}
              </div>
              <span className="max-w-full whitespace-nowrap">{item.mobileLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* トースト通知 */}
      {toast && (
        <div className="fixed bottom-20 right-4 z-50 max-w-sm md:bottom-6">
          <div
            className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 shadow-lg ${
              toast.type === 'error'
                ? 'border-red-200 bg-red-50 text-red-900'
                : 'border-slate-200 bg-white text-slate-900'
            }`}
            role="status"
          >
            {toast.type === 'error' ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#1E3A8A]" />
            )}
            <p className="text-xs font-medium leading-relaxed sm:text-sm">{toast.message}</p>
            <button
              type="button"
              onClick={dismissToast}
              className="ml-1 shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="通知を閉じる"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
