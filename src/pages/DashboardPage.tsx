import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  ClipboardCopy,
  Megaphone,
  Phone,
  Plus,
  Sparkles,
  Timer,
  TrendingUp,
  Users,
  Zap,
} from 'lucide-react';
import { useAppData } from '../context/AppDataContext';
import {
  ACQUISITION_CHANNEL_HINTS,
  type AppTab,
  type Customer,
  type Item,
} from '../types/domain';
import {
  buildDailySasageReportText,
  calculateAttributePerformance,
  calculateChannelFunnelMetrics,
  calculateDealFinancials,
  calculateFollowUpAlert,
  calculateMonthlyDashboardKpis,
  calculateSalesEfficiencyKpis,
  calculateStagnation,
} from '../utils/calculations';
import {
  currentMonthKey,
  formatDateJP,
  formatMonthLabel,
  formatSignedYen,
  formatYen,
  shiftMonthKey,
  todayISO,
} from '../utils/format';
import {
  DealStatusBadge,
  FollowUpBadge,
  StagnationBadge,
  TargetChannelBadge,
} from '../components/common/StatusBadge';
import { EmptyState } from '../components/common/EmptyState';
import { CustomerFormModal } from '../components/modals/CustomerFormModal';
import { DealFormModal } from '../components/modals/DealFormModal';
import { MarketingCostModal } from '../components/modals/MarketingCostModal';
import { SaleConfirmModal } from '../components/modals/SaleConfirmModal';

interface DashboardPageProps {
  onNavigateTab: (tab: AppTab) => void;
  onOpenDealDetail: (dealId: string) => void;
  onOpenInventoryAlerts: () => void;
  onOpenSasageItem?: (itemId: string) => void;
}

export function DashboardPage({
  onNavigateTab,
  onOpenDealDetail,
  onOpenInventoryAlerts,
  onOpenSasageItem,
}: DashboardPageProps) {
  const { customers, deals, items, sales, marketingCosts, settings, saveItem, notify } =
    useAppData();
  const [selectedMonth, setSelectedMonth] = useState<string>(() => currentMonthKey());
  const [showAllChannels, setShowAllChannels] = useState(false);

  const [saleModalItem, setSaleModalItem] = useState<Item | null>(null);
  const [costModalOpen, setCostModalOpen] = useState(false);
  const [editingFollowUpCustomer, setEditingFollowUpCustomer] = useState<Customer | null>(null);
  const [newDealCustomerId, setNewDealCustomerId] = useState<string | null>(null);

  const customerMap = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);

  const availableMonths = useMemo(() => {
    const set = new Set<string>([currentMonthKey()]);
    for (const d of deals) {
      if (d.dealDate.length >= 7) set.add(d.dealDate.slice(0, 7));
    }
    for (const s of sales) {
      if (s.soldDate.length >= 7) set.add(s.soldDate.slice(0, 7));
    }
    for (const mc of marketingCosts) {
      if (mc.monthKey.length === 7) set.add(mc.monthKey);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [deals, marketingCosts, sales]);

  const kpis = useMemo(
    () => calculateMonthlyDashboardKpis(deals, items, sales, selectedMonth),
    [deals, items, sales, selectedMonth],
  );

  const efficiency = useMemo(
    () => calculateSalesEfficiencyKpis(items, sales, settings),
    [items, sales, settings],
  );

  const funnelSummary = useMemo(
    () =>
      calculateChannelFunnelMetrics(deals, customers, sales, marketingCosts, selectedMonth),
    [customers, deals, marketingCosts, sales, selectedMonth],
  );

  const visibleFunnelRows = useMemo(() => {
    if (showAllChannels) return funnelSummary.rows;
    const active = funnelSummary.rows.filter((r) => r.hasActivity);
    return active.length > 0 ? active : funnelSummary.rows;
  }, [funnelSummary.rows, showAllChannels]);

  const attributeRows = useMemo(
    () => calculateAttributePerformance(deals, customers, sales, selectedMonth),
    [customers, deals, sales, selectedMonth],
  );

  const followUpAlerts = useMemo(() => {
    return customers
      .map((customer) => ({
        customer,
        alert: calculateFollowUpAlert(customer),
      }))
      .filter(
        (entry) =>
          entry.alert.alertLevel === 'overdue' || entry.alert.alertLevel === 'due-soon',
      )
      .sort((a, b) => (a.alert.daysUntil ?? 999) - (b.alert.daysUntil ?? 999));
  }, [customers]);

  const recentDealRows = useMemo(() => {
    const filtered =
      selectedMonth === 'all'
        ? deals
        : deals.filter((d) => d.dealDate.startsWith(`${selectedMonth}-`));
    const base = filtered.length > 0 ? filtered : deals;
    return [...base]
      .sort((a, b) => b.dealDate.localeCompare(a.dealDate))
      .slice(0, 8)
      .map((deal) => ({
        deal,
        customer: customerMap.get(deal.customerId),
        financials: calculateDealFinancials(deal, sales),
        itemCount: items.filter((i) => i.dealId === deal.id).length,
      }));
  }, [customerMap, deals, items, sales, selectedMonth]);

  const alertItems = useMemo(() => {
    const rank = (lvl: string) =>
      lvl === 'danger' ? 0 : lvl === 'warning' ? 1 : lvl === 'caution' ? 2 : 3;
    return items
      .map((item) => ({
        item,
        stagnation: calculateStagnation(item),
      }))
      .filter((entry) => entry.stagnation.alertLevel !== 'none')
      .sort((a, b) => {
        const diff = rank(a.stagnation.alertLevel) - rank(b.stagnation.alertLevel);
        if (diff !== 0) return diff;
        return (b.stagnation.days ?? 0) - (a.stagnation.days ?? 0);
      });
  }, [items]);

  const handleCopyDailyReport = async () => {
    const reportText = buildDailySasageReportText({
      kpis,
      efficiency,
      hourlyWage: settings.hourlyWage,
      referenceDateISO: todayISO(),
    });
    let copied = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(reportText);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      try {
        const ta = document.createElement('textarea');
        ta.value = reportText;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }
    notify(
      copied ? 'success' : 'error',
      copied
        ? '本日の作業日報テキストをクリップボードへコピーしました'
        : '作業日報のコピーに失敗しました',
    );
  };

  const handleMoveToMarket = async (item: Item) => {
    await saveItem({
      ...item,
      targetChannel: '市場山売り',
    });
  };

  return (
    <div className="space-y-6">
      {/* ヘッダー */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            ダッシュボード
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
            案件粗利・集客ファネルROI・顧客リピート予定・在庫滞留を統合把握
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* 月切替コントロール */}
          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5">
            <button
              type="button"
              onClick={() =>
                setSelectedMonth((prev) =>
                  prev === 'all' ? currentMonthKey() : shiftMonthKey(prev, -1),
                )
              }
              className="flex h-9 w-8 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100"
              aria-label="前月"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              aria-label="集計月"
              className="bg-transparent px-2 py-1 text-xs font-semibold text-slate-800 focus:outline-none sm:text-sm"
            >
              <option value="all">全期間</option>
              {availableMonths.map((m) => (
                <option key={m} value={m}>
                  {formatMonthLabel(m)}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() =>
                setSelectedMonth((prev) =>
                  prev === 'all' ? currentMonthKey() : shiftMonthKey(prev, 1),
                )
              }
              className="flex h-9 w-8 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100"
              aria-label="次月"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setCostModalOpen(true)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 sm:text-sm"
          >
            <Megaphone className="h-4 w-4 text-[#1E3A8A]" />
            集客コスト登録
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('quick-entry')}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#172D6B] sm:text-sm"
          >
            <Zap className="h-4 w-4" />
            現場30秒登録
          </button>
        </div>
      </div>

      {/* KPI 6カード */}
      <section className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6" aria-label="KPIサマリー">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>訪問件数</span>
            <Users className="h-4 w-4 text-slate-400" />
          </div>
          <div className="mt-2 whitespace-nowrap text-xl font-bold text-slate-900 tabular-nums sm:text-2xl">
            {kpis.visitCount}
            <span className="ml-1 text-xs font-medium text-slate-500">件</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            問合・アポ待ち {kpis.pendingCount}件
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">成約数・成約率</div>
          <div className="mt-2 flex items-baseline gap-1.5 whitespace-nowrap tabular-nums">
            <span className="text-xl font-bold text-slate-900 sm:text-2xl">{kpis.contractCount}件</span>
            <span className="text-sm font-bold text-[#1E3A8A]">
              {kpis.closingRate.toFixed(1)}%
            </span>
          </div>
          <div className="mt-1 text-[11px] text-slate-500">訪問ベース成約率</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">総売上</div>
          <div className="mt-2 whitespace-nowrap text-lg font-bold text-slate-900 tabular-nums sm:text-2xl">
            {formatYen(kpis.totalRevenue)}
          </div>
          <div className="mt-1 text-[11px] leading-snug text-slate-500 tabular-nums">
            雑品 {formatYen(kpis.poolSalesRevenue)} / 紹介 {formatYen(kpis.referralRevenue)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>最終粗利</span>
            <TrendingUp className="h-4 w-4 text-[#1E3A8A]" />
          </div>
          <div
            className={`mt-2 whitespace-nowrap text-lg font-bold tabular-nums sm:text-2xl ${
              kpis.grossProfit < 0 ? 'text-red-600' : 'text-[#1E3A8A]'
            }`}
          >
            {formatSignedYen(kpis.grossProfit)}
          </div>
          <div className="mt-1 text-[11px] leading-snug text-slate-500 tabular-nums">
            仕入 {formatYen(kpis.totalBuyPrice)} / 経費 {formatYen(kpis.totalExpenses)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">1訪問あたり平均粗利</div>
          <div
            className={`mt-2 whitespace-nowrap text-lg font-bold tabular-nums sm:text-2xl ${
              kpis.avgGrossProfitPerVisit < 0 ? 'text-red-600' : 'text-slate-900'
            }`}
          >
            {formatSignedYen(kpis.avgGrossProfitPerVisit)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">訪問1件あたりの粗利効率</div>
        </div>

        <button
          type="button"
          onClick={onOpenInventoryAlerts}
          className={`rounded-xl border p-4 text-left transition-colors ${
            kpis.stagnationTotalCount > 0
              ? 'border-amber-300 bg-amber-50/50 hover:bg-amber-50'
              : 'border-slate-200 bg-white hover:bg-slate-50'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-600">
            <span>在庫滞留アラート</span>
            <AlertTriangle
              className={`h-4 w-4 ${
                kpis.stagnationDangerCount > 0
                  ? 'text-red-600'
                  : kpis.stagnationWarningCount > 0
                    ? 'text-amber-600'
                    : 'text-slate-400'
              }`}
            />
          </div>
          <div
            className={`mt-2 whitespace-nowrap text-xl font-bold tabular-nums sm:text-2xl ${
              kpis.stagnationDangerCount > 0
                ? 'text-red-600'
                : kpis.stagnationWarningCount > 0
                  ? 'text-amber-700'
                  : 'text-slate-900'
            }`}
          >
            {kpis.stagnationTotalCount}
            <span className="ml-1 text-xs font-medium text-slate-600">件</span>
          </div>
          <div className="mt-1 text-[11px] leading-snug text-slate-600">
            販売30日超 {kpis.stagnationDangerCount} / 未出品 {kpis.stagnationWarningCount + kpis.stagnationCautionCount}件
          </div>
        </button>
      </section>

      {/* 販売効率化KPI（自社EC化率・2段階滞留・ささげ生産性＆作業ログ） */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div>
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 sm:text-base">
              <Sparkles className="h-4 w-4 text-[#1E3A8A]" />
              販売効率化KPI（EC化率・2段階滞留・ささげ生産性）
            </h2>
            <p className="text-xs text-slate-500">
              ネット単品EC化率・未出品(3日/7日)と販売(30日)の2段階滞留・担当者別出品コスト（時給 {formatYen(settings.hourlyWage)} 換算）
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyDailyReport()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ClipboardCopy className="h-3.5 w-3.5 text-[#1E3A8A]" />
              本日の作業日報をコピー
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('sasage-studio')}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#172D6B]"
            >
              <Sparkles className="h-3.5 w-3.5" />
              AI出品スタジオへ
            </button>
          </div>
        </div>

        <div className="grid gap-4 p-4 sm:p-5 lg:grid-cols-12">
          {/* 1. 自社EC化率 */}
          <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/50 p-4 lg:col-span-4">
            <div>
              <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                <span>自社EC・ネット単品化率</span>
                <span className="rounded bg-white px-2 py-0.5 text-[11px] font-bold text-[#1E3A8A] border border-slate-200 tabular-nums">
                  売却済ベース {efficiency.soldEcRatePercent.toFixed(1)}%
                </span>
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-bold text-[#1E3A8A] tabular-nums sm:text-3xl">
                  {efficiency.ecRatePercent.toFixed(1)}%
                </span>
                <span className="text-xs text-slate-500 tabular-nums">
                  （{efficiency.ecCount} / {efficiency.evaluatedCount}点）
                </span>
              </div>

              {/* 比率バー */}
              <div className="mt-3 h-3 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full bg-[#1E3A8A] transition-all"
                  style={{ width: `${Math.min(100, Math.max(0, efficiency.ecRatePercent))}%` }}
                />
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] text-slate-600 tabular-nums">
                <span>
                  <span className="mr-1 inline-block h-2 w-2 rounded-full bg-[#1E3A8A]" />
                  ネット単品系 {efficiency.ecCount}点
                </span>
                <span>
                  <span className="mr-1 inline-block h-2 w-2 rounded-full bg-slate-400" />
                  市場・業販・スクラップ {efficiency.nonEcCount}点
                </span>
              </div>
            </div>
            <p className="mt-3 border-t border-slate-200 pt-2.5 text-[11px] text-slate-500">
              ヤフオク / メルカリShops / Amazon / eBay / 自社EC の比率を可視化
            </p>
          </div>

          {/* 2. 滞留日数の2段階表示 */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3 lg:col-span-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-600">2段階滞留ボトルネック監視</span>
              <span className="text-[11px] text-slate-500 tabular-nums">
                本日出品完了 {efficiency.listedTodayCount}品
              </span>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-800">
                  未出品滞留（仕入日→今日）
                </span>
                <span className="text-[11px] text-slate-500 tabular-nums">
                  待機計 {efficiency.unlistedTotalCount}品
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <span
                  className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-bold tabular-nums ${
                    efficiency.unlistedWarningCount > 0
                      ? 'border-red-200 bg-red-50 text-red-700'
                      : 'border-slate-200 bg-slate-50 text-slate-600'
                  }`}
                >
                  7日超・警告：{efficiency.unlistedWarningCount}件
                </span>
                <span
                  className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-bold tabular-nums ${
                    efficiency.unlistedCautionCount > 0
                      ? 'border-amber-200 bg-amber-50 text-amber-800'
                      : 'border-slate-200 bg-slate-50 text-slate-600'
                  }`}
                >
                  3日超・注意：{efficiency.unlistedCautionCount}件
                </span>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-800">
                  販売滞留（出品日→今日）
                </span>
                <span className="text-[11px] text-slate-500 tabular-nums">
                  出品中 {efficiency.listedTotalCount}品
                </span>
              </div>
              <div className="flex items-center justify-between pt-0.5">
                <span
                  className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-bold tabular-nums ${
                    efficiency.listedDangerCount > 0
                      ? 'border-red-200 bg-red-50 text-red-700'
                      : 'border-slate-200 bg-slate-50 text-slate-600'
                  }`}
                >
                  30日超・値下げ/市場流し：{efficiency.listedDangerCount}件
                </span>
                <button
                  type="button"
                  onClick={onOpenInventoryAlerts}
                  className="text-[11px] font-semibold text-[#1E3A8A] hover:underline"
                >
                  確認 →
                </button>
              </div>
            </div>
          </div>

          {/* 3. ささげ生産性＆作業ログ */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 lg:col-span-4">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <Timer className="h-4 w-4 text-[#1E3A8A]" />
                ささげ生産性＆作業ログ
              </span>
              <span className="text-[11px] font-semibold text-[#1E3A8A] tabular-nums">
                平均 {efficiency.overallAvgMinutes}分 / {formatYen(efficiency.overallAvgLaborCost)}
              </span>
            </div>

            {efficiency.assigneeStats.length === 0 ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-500">
                AI出品スタジオで「出品完了にする」を押すと担当者別の生産性ログが蓄積されます。
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                    <tr>
                      <th className="px-2.5 py-2">担当者</th>
                      <th className="px-2 py-2 text-right">件数</th>
                      <th className="px-2 py-2 text-right">平均時間</th>
                      <th className="px-2.5 py-2 text-right">推定1品コスト</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {efficiency.assigneeStats.map((row) => (
                      <tr key={row.assignee}>
                        <td className="px-2.5 py-2 font-semibold text-slate-800">
                          {row.assignee}
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums text-slate-700">
                          {row.itemCount}件
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums text-slate-700">
                          {row.avgMinutes}分/品
                        </td>
                        <td className="px-2.5 py-2 text-right font-bold tabular-nums text-[#1E3A8A]">
                          {formatYen(row.avgLaborCost)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 集客経路別ファネルROI分析 */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div>
            <h2 className="text-sm font-bold text-slate-900 sm:text-base">
              集客経路別ファネルROI分析
            </h2>
            <p className="text-xs text-slate-500">
              問合→アポ→訪問→成約の転換率とCPA・ROIを自動算出（アポ率50%未満・ROI赤字を警告）
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAllChannels((v) => !v)}
              className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {showAllChannels ? '稼働経路のみ表示' : '全8経路を表示'}
            </button>
            <button
              type="button"
              onClick={() => setCostModalOpen(true)}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-3 py-1 text-xs font-semibold text-white hover:bg-[#172D6B]"
            >
              <Megaphone className="h-3.5 w-3.5" />
              月次コスト編集
            </button>
          </div>
        </div>

        {/* PCテーブル */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
              <tr>
                <th className="px-4 py-2.5">集客経路</th>
                <th className="px-2.5 py-2.5 text-right">問合</th>
                <th className="px-2.5 py-2.5 text-right">アポ（アポ率）</th>
                <th className="px-2.5 py-2.5 text-right">訪問</th>
                <th className="px-2.5 py-2.5 text-right">成約（成約率）</th>
                <th className="px-3 py-2.5 text-right">集客コスト</th>
                <th className="px-3 py-2.5 text-right">CPA</th>
                <th className="px-3 py-2.5 text-right">1訪問平均粗利</th>
                <th className="px-4 py-2.5 text-right">経路別ROI</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {visibleFunnelRows.map((row) => (
                <tr
                  key={row.channel}
                  className={row.isNegativeRoi ? 'bg-red-50/45' : 'hover:bg-slate-50/60'}
                >
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-slate-900 whitespace-nowrap">
                        {row.channel}
                      </span>
                      {row.isNegativeRoi && (
                        <span className="rounded border border-red-200 bg-red-50 px-1.5 py-0.5 text-[10px] font-bold text-red-700 whitespace-nowrap">
                          ROI赤字
                        </span>
                      )}
                      {row.isLowAppointmentRate && (
                        <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 whitespace-nowrap">
                          アポ率50%未満
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {ACQUISITION_CHANNEL_HINTS[row.channel]}
                    </div>
                  </td>
                  <td className="px-2.5 py-3 text-right tabular-nums text-slate-700 whitespace-nowrap">
                    {row.inquiryCount}件
                  </td>
                  <td className="px-2.5 py-3 text-right tabular-nums whitespace-nowrap">
                    <span className="font-semibold text-slate-900">{row.appointmentCount}件</span>
                    {row.appointmentRate !== null ? (
                      <span
                        className={`ml-1.5 inline-block rounded px-1.5 py-0.5 text-[11px] font-bold ${
                          row.isLowAppointmentRate
                            ? 'border border-amber-200 bg-amber-50 text-amber-800'
                            : 'text-slate-600'
                        }`}
                      >
                        {row.appointmentRate.toFixed(0)}%
                      </span>
                    ) : (
                      <span className="ml-1 text-slate-400">-</span>
                    )}
                  </td>
                  <td className="px-2.5 py-3 text-right tabular-nums text-slate-700 whitespace-nowrap">
                    {row.visitCount}件
                  </td>
                  <td className="px-2.5 py-3 text-right tabular-nums whitespace-nowrap">
                    <span className="font-semibold text-slate-900">{row.contractCount}件</span>
                    <span className="ml-1 text-xs text-slate-500">
                      {row.closingRate !== null ? `(${row.closingRate.toFixed(0)}%)` : '(-)'}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums text-slate-700 whitespace-nowrap">
                    {formatYen(row.marketingCost)}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums text-slate-700 whitespace-nowrap">
                    {row.cpa !== null ? formatYen(row.cpa) : '-'}
                  </td>
                  <td
                    className={`px-3 py-3 text-right tabular-nums font-medium whitespace-nowrap ${
                      row.avgGrossProfitPerVisit !== null && row.avgGrossProfitPerVisit < 0
                        ? 'text-red-600'
                        : 'text-slate-800'
                    }`}
                  >
                    {row.avgGrossProfitPerVisit !== null
                      ? formatSignedYen(row.avgGrossProfitPerVisit)
                      : '-'}
                  </td>
                  <td
                    className={`px-4 py-3 text-right font-bold tabular-nums whitespace-nowrap ${
                      row.isNegativeRoi ? 'text-red-600' : 'text-[#1E3A8A]'
                    }`}
                  >
                    {formatSignedYen(row.roi)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t-2 border-slate-200 bg-slate-50 text-xs font-bold text-slate-900 sm:text-sm">
              <tr>
                <td className="px-4 py-3">全体合計</td>
                <td className="px-2.5 py-3 text-right tabular-nums whitespace-nowrap">
                  {funnelSummary.totals.inquiryCount}件
                </td>
                <td className="px-2.5 py-3 text-right tabular-nums whitespace-nowrap">
                  {funnelSummary.totals.appointmentCount}件
                  <span className="ml-1 text-xs font-semibold text-slate-600">
                    {funnelSummary.totals.appointmentRate !== null
                      ? `(${funnelSummary.totals.appointmentRate.toFixed(0)}%)`
                      : ''}
                  </span>
                </td>
                <td className="px-2.5 py-3 text-right tabular-nums whitespace-nowrap">
                  {funnelSummary.totals.visitCount}件
                </td>
                <td className="px-2.5 py-3 text-right tabular-nums whitespace-nowrap">
                  {funnelSummary.totals.contractCount}件
                  <span className="ml-1 text-xs font-semibold text-slate-600">
                    {funnelSummary.totals.closingRate !== null
                      ? `(${funnelSummary.totals.closingRate.toFixed(0)}%)`
                      : ''}
                  </span>
                </td>
                <td className="px-3 py-3 text-right tabular-nums whitespace-nowrap">
                  {formatYen(funnelSummary.totals.marketingCost)}
                </td>
                <td className="px-3 py-3 text-right tabular-nums whitespace-nowrap">
                  {funnelSummary.totals.cpa !== null
                    ? formatYen(funnelSummary.totals.cpa)
                    : '-'}
                </td>
                <td className="px-3 py-3 text-right tabular-nums whitespace-nowrap">
                  {funnelSummary.totals.avgGrossProfitPerVisit !== null
                    ? formatSignedYen(funnelSummary.totals.avgGrossProfitPerVisit)
                    : '-'}
                </td>
                <td
                  className={`px-4 py-3 text-right tabular-nums whitespace-nowrap ${
                    funnelSummary.totals.roi < 0 ? 'text-red-600' : 'text-[#1E3A8A]'
                  }`}
                >
                  {formatSignedYen(funnelSummary.totals.roi)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* スマホ用ファネルカード */}
        <div className="divide-y divide-slate-200 md:hidden">
          {visibleFunnelRows.map((row) => (
            <div
              key={row.channel}
              className={`space-y-2 px-4 py-3.5 ${row.isNegativeRoi ? 'bg-red-50/40' : ''}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-sm font-bold text-slate-900">{row.channel}</span>
                  {row.isNegativeRoi && (
                    <span className="rounded border border-red-200 bg-red-50 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
                      ROI赤字
                    </span>
                  )}
                  {row.isLowAppointmentRate && (
                    <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                      アポ率50%未満
                    </span>
                  )}
                </div>
                <span
                  className={`text-sm font-bold tabular-nums ${
                    row.isNegativeRoi ? 'text-red-600' : 'text-[#1E3A8A]'
                  }`}
                >
                  ROI {formatSignedYen(row.roi)}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2 text-[11px] tabular-nums">
                <div>
                  <div className="text-slate-500">問合→アポ</div>
                  <div className="font-semibold text-slate-800">
                    {row.inquiryCount}→{row.appointmentCount}
                    {row.appointmentRate !== null ? ` (${row.appointmentRate.toFixed(0)}%)` : ''}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">訪問→成約</div>
                  <div className="font-semibold text-slate-800">
                    {row.visitCount}→{row.contractCount}
                    {row.closingRate !== null ? ` (${row.closingRate.toFixed(0)}%)` : ''}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-slate-500">コスト / CPA</div>
                  <div className="font-semibold text-slate-800">
                    {formatYen(row.marketingCost)} /{' '}
                    {row.cpa !== null ? formatYen(row.cpa) : '-'}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 中段 2カラム：顧客属性別パフォーマンス & 見込み・リピートアラート */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* 顧客属性別パフォーマンス集計 */}
        <section className="rounded-xl border border-slate-200 bg-white lg:col-span-6">
          <div className="border-b border-slate-200 px-4 py-3.5 sm:px-5">
            <h2 className="text-sm font-bold text-slate-900 sm:text-base">
              顧客属性別パフォーマンス
            </h2>
            <p className="text-xs text-slate-500">
              顧客タイプ別の成約率と1訪問あたり平均粗利を比較
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">顧客属性</th>
                  <th className="px-2.5 py-2.5 text-right">訪問 / 成約</th>
                  <th className="px-2.5 py-2.5 text-right">成約率</th>
                  <th className="px-4 py-2.5 text-right">1訪問平均粗利</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {attributeRows.map((row) => (
                  <tr key={row.attribute} className="hover:bg-slate-50/60">
                    <td className="px-4 py-2.5">
                      <span className="inline-block rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-semibold text-slate-800 whitespace-nowrap">
                        {row.label}
                      </span>
                    </td>
                    <td className="px-2.5 py-2.5 text-right tabular-nums text-slate-700 whitespace-nowrap">
                      {row.visitCount}件 / <strong>{row.contractCount}件</strong>
                    </td>
                    <td className="px-2.5 py-2.5 text-right tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      {row.closingRate !== null ? `${row.closingRate.toFixed(0)}%` : '-'}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right font-bold tabular-nums whitespace-nowrap ${
                        row.avgGrossProfitPerVisit === null
                          ? 'text-slate-400'
                          : row.avgGrossProfitPerVisit < 0
                            ? 'text-red-600'
                            : 'text-[#1E3A8A]'
                      }`}
                    >
                      {row.avgGrossProfitPerVisit !== null
                        ? formatSignedYen(row.avgGrossProfitPerVisit)
                        : '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* 見込み・リピートアラート */}
        <section className="rounded-xl border border-slate-200 bg-white lg:col-span-6">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 sm:px-5">
            <div>
              <div className="flex items-center gap-1.5">
                <BellRing className="h-4 w-4 text-[#1E3A8A]" />
                <h2 className="text-sm font-bold text-slate-900 sm:text-base">
                  見込み・リピートアラート
                </h2>
                {followUpAlerts.length > 0 && (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800 tabular-nums">
                    {followUpAlerts.length}件
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500">
                次回連絡予定日が14日以内または期限超過の顧客
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('sales-master')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#1E3A8A] hover:underline"
            >
              顧客一覧
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {followUpAlerts.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              直近14日以内に連絡予定の顧客はありません。
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {followUpAlerts.map(({ customer, alert }) => (
                <div key={customer.id} className="space-y-2 px-4 py-3.5 sm:px-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <FollowUpBadge info={alert} />
                      <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700">
                        {customer.attribute === '法人' ? '法人元請け' : customer.attribute}
                      </span>
                      {customer.nextFollowUpDate && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                          <CalendarClock className="h-3 w-3" />
                          予定 {formatDateJP(customer.nextFollowUpDate)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="text-sm font-bold text-slate-900">
                      {customer.name}
                      {customer.area && (
                        <span className="ml-2 text-xs font-normal text-slate-500">
                          {customer.area}
                        </span>
                      )}
                    </div>
                    {customer.phone && (
                      <a
                        href={`tel:${customer.phone}`}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#1E3A8A] hover:underline"
                      >
                        <Phone className="h-3 w-3" />
                        {customer.phone}
                      </a>
                    )}
                  </div>

                  {customer.futureMemo && (
                    <p className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700">
                      {customer.futureMemo}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => setEditingFollowUpCustomer(customer)}
                      className="min-h-[34px] rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      連絡日更新
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewDealCustomerId(customer.id)}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-md bg-[#1E3A8A] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#172D6B]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      新規案件作成
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* 下段 2カラム：案件別粗利サマリー & 滞留アラート商品 */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* 最近の案件別粗利サマリー */}
        <section className="rounded-xl border border-slate-200 bg-white lg:col-span-7">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 sm:px-5">
            <div>
              <h2 className="text-sm font-bold text-slate-900 sm:text-base">
                案件別粗利サマリー
              </h2>
              <p className="text-xs text-slate-500">
                クリックで案件詳細・子商品の収支を確認
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('deals')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#1E3A8A] hover:underline"
            >
              すべて見る
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {recentDealRows.length === 0 ? (
            <div className="p-4">
              <EmptyState title="案件データがありません" description="現場30秒登録または新規案件から登録してください。" />
            </div>
          ) : (
            <>
              {/* PCテーブル */}
              <div className="hidden overflow-x-auto sm:block">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">案件日 / 顧客</th>
                      <th className="px-3 py-2.5">ステータス</th>
                      <th className="px-3 py-2.5 text-right">買取額</th>
                      <th className="px-3 py-2.5 text-right">累積売上</th>
                      <th className="px-4 py-2.5 text-right">最終粗利</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {recentDealRows.map(({ deal, customer, financials, itemCount }) => (
                      <tr
                        key={deal.id}
                        onClick={() => onOpenDealDetail(deal.id)}
                        className="cursor-pointer transition-colors hover:bg-slate-50"
                      >
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">
                            {customer?.name ?? '不明顧客'}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            {formatDateJP(deal.dealDate)} ・ {deal.dealType} ・ {itemCount}商品
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <DealStatusBadge status={deal.status} />
                        </td>
                        <td className="px-3 py-3 text-right text-slate-700 tabular-nums whitespace-nowrap">
                          {formatYen(deal.totalBuyPrice)}
                        </td>
                        <td className="px-3 py-3 text-right text-slate-700 tabular-nums whitespace-nowrap">
                          {formatYen(financials.cumulativeRevenue)}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-bold tabular-nums whitespace-nowrap ${
                            financials.grossProfit < 0 ? 'text-red-600' : 'text-[#1E3A8A]'
                          }`}
                        >
                          {formatSignedYen(financials.grossProfit)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* スマホカード */}
              <div className="divide-y divide-slate-200 sm:hidden">
                {recentDealRows.map(({ deal, customer, financials, itemCount }) => (
                  <button
                    key={deal.id}
                    type="button"
                    onClick={() => onOpenDealDetail(deal.id)}
                    className="w-full px-4 py-3 text-left active:bg-slate-50"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-slate-900">
                          {customer?.name ?? '不明顧客'}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          {formatDateJP(deal.dealDate)} ・ {deal.dealType}（{itemCount}点）
                        </div>
                      </div>
                      <DealStatusBadge status={deal.status} />
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2 text-[11px]">
                      <div>
                        <div className="text-slate-500">買取</div>
                        <div className="font-semibold text-slate-800 tabular-nums">
                          {formatYen(deal.totalBuyPrice)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">累積売上</div>
                        <div className="font-semibold text-slate-800 tabular-nums">
                          {formatYen(financials.cumulativeRevenue)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-slate-500">最終粗利</div>
                        <div
                          className={`font-bold tabular-nums ${
                            financials.grossProfit < 0 ? 'text-red-600' : 'text-[#1E3A8A]'
                          }`}
                        >
                          {formatSignedYen(financials.grossProfit)}
                        </div>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </>
          )}
        </section>

        {/* 滞留アラート商品リスト */}
        <section className="rounded-xl border border-slate-200 bg-white lg:col-span-5">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 sm:px-5">
            <div>
              <h2 className="text-sm font-bold text-slate-900 sm:text-base">
                滞留アラート商品
              </h2>
              <p className="text-xs text-slate-500">
                未出品3日超・7日超 / 出品中30日超を優先表示
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenInventoryAlerts}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#1E3A8A] hover:underline"
            >
              在庫ボードへ
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {alertItems.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              滞留アラート対象の商品はありません。回転良好です。
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {alertItems.map(({ item, stagnation }) => (
                <div key={item.id} className="space-y-2 px-4 py-3.5 sm:px-5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StagnationBadge info={stagnation} />
                    <TargetChannelBadge channel={item.targetChannel} />
                    <span className="text-[11px] text-slate-500">
                      仕入 {formatDateJP(item.acquiredDate)}
                    </span>
                  </div>

                  <div>
                    <div className="text-sm font-semibold text-slate-900">{item.name}</div>
                    {item.staffInstruction && (
                      <p className="mt-0.5 text-xs text-slate-500 line-clamp-1">
                        指示：{item.staffInstruction}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {onOpenSasageItem &&
                      (item.status === '未仕分け' || item.status === '出品準備中') && (
                        <button
                          type="button"
                          onClick={() => onOpenSasageItem(item.id)}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-[#1E3A8A] bg-blue-50/70 px-2.5 py-1 text-xs font-semibold text-[#1E3A8A] hover:bg-blue-100"
                        >
                          <Sparkles className="h-3 w-3" />
                          AI出品へ
                        </button>
                      )}
                    {item.targetChannel !== '市場山売り' && (
                      <button
                        type="button"
                        onClick={() => handleMoveToMarket(item)}
                        className="min-h-[34px] rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        市場山売りへ変更
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSaleModalItem(item)}
                      className="min-h-[34px] rounded-md bg-[#1E3A8A] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#172D6B]"
                    >
                      売上確定
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <SaleConfirmModal
        isOpen={Boolean(saleModalItem)}
        onClose={() => setSaleModalItem(null)}
        targetItem={saleModalItem}
      />

      <MarketingCostModal
        isOpen={costModalOpen}
        onClose={() => setCostModalOpen(false)}
        initialMonthKey={selectedMonth}
      />

      <CustomerFormModal
        isOpen={Boolean(editingFollowUpCustomer)}
        onClose={() => setEditingFollowUpCustomer(null)}
        editingCustomer={editingFollowUpCustomer}
      />

      <DealFormModal
        isOpen={Boolean(newDealCustomerId)}
        onClose={() => setNewDealCustomerId(null)}
        defaultCustomerId={newDealCustomerId}
        onSaved={(savedDeal) => onOpenDealDetail(savedDeal.id)}
      />
    </div>
  );
}
