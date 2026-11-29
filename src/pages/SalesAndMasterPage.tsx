import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BellRing,
  BookOpen,
  Boxes,
  Building2,
  CalendarClock,
  Coins,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  KeyRound,
  Megaphone,
  Plus,
  RotateCcw,
  Save,
  Search,
  Share2,
  Sparkles,
  Trash2,
  Truck,
  Upload,
} from 'lucide-react';
import { useAppData } from '../context/AppDataContext';
import {
  ACQUISITION_CHANNEL_HINTS,
  ACTUAL_CHANNELS,
  CUSTOMER_ATTRIBUTES,
  CUSTOMER_TYPES,
  DEFAULT_COMPANY_PROFILE,
  DEFAULT_SHIPPING_RATES,
  DISCOUNT_CONTRACT_SHIPPING_RATES,
  SHIPPING_SIZE_KEYS,
  type ActualChannel,
  type CompanyProfile,
  type Customer,
  type CustomerAttribute,
  type CustomerType,
  type MarketingCost,
  type Sale,
  type ShippingSizeKey,
} from '../types/domain';
import {
  calculateCustomerReferralStats,
  calculateDealFinancials,
  calculateFollowUpAlert,
  calculateSaleNet,
} from '../utils/calculations';
import {
  buildDealProfitTaxCsv,
  buildEcGbpListingCsv,
  buildInventoryValuationCsv,
  buildKobutsuLedgerCsv,
  downloadCsvFile,
  downloadTextFile,
  formatCsvPeriodSlug,
  type DealProfitTaxFilterMode,
  type InventoryValuationFilterMode,
  type KobutsuLedgerFilterMode,
} from '../utils/csvExport';
import {
  currentMonthKey,
  formatDateJP,
  formatMonthLabel,
  formatSignedYen,
  formatYen,
  shiftMonthKey,
  todayISO,
  toISODate,
} from '../utils/format';
import {
  clearStoredGeminiApiKey,
  GEMINI_SASAGE_MODEL,
  getStoredGeminiApiKey,
  setStoredGeminiApiKey,
} from '../services/aiService';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { CurrencyInput } from '../components/common/CurrencyInput';
import { EmptyState } from '../components/common/EmptyState';
import { FollowUpBadge } from '../components/common/StatusBadge';
import { CustomerDetailModal } from '../components/modals/CustomerDetailModal';
import { CustomerFormModal } from '../components/modals/CustomerFormModal';
import { MarketingCostModal } from '../components/modals/MarketingCostModal';
import { SaleConfirmModal } from '../components/modals/SaleConfirmModal';

interface SalesAndMasterPageProps {
  onOpenDealDetail: (dealId: string) => void;
}

type SubTab = 'sales' | 'customers' | 'costs' | 'csv' | 'data';

function getMonthDateRange(monthKey: string): { from: string; to: string } {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const lastDay = new Date(y, m, 0);
  return {
    from: `${monthKey}-01`,
    to: toISODate(lastDay),
  };
}

export function SalesAndMasterPage({ onOpenDealDetail }: SalesAndMasterPageProps) {
  const {
    customers,
    deals,
    items,
    sales,
    floorPrices,
    marketingCosts,
    settings,
    deleteCustomer,
    deleteSale,
    deleteMarketingCost,
    saveSettings,
    resetToSeed,
    clearAllData,
    exportBackupJson,
    importBackupJson,
    notify,
  } = useAppData();

  const [subTab, setSubTab] = useState<SubTab>('sales');

  // AI連携・送料・時給・自社情報設定ステート
  const [geminiApiKeyDraft, setGeminiApiKeyDraft] = useState(() => getStoredGeminiApiKey());
  const [hasSavedApiKey, setHasSavedApiKey] = useState(() => Boolean(getStoredGeminiApiKey()));
  const [showApiKey, setShowApiKey] = useState(false);
  const [hourlyWageDraft, setHourlyWageDraft] = useState(settings.hourlyWage);
  const [assigneesDraft, setAssigneesDraft] = useState(settings.assignees.join(', '));
  const [shippingRatesDraft, setShippingRatesDraft] = useState<Record<ShippingSizeKey, number>>({
    ...settings.shippingRates,
  });
  const [companyProfileDraft, setCompanyProfileDraft] = useState<CompanyProfile>(() => ({
    ...DEFAULT_COMPANY_PROFILE,
    ...(settings.companyProfile ?? {}),
  }));

  useEffect(() => {
    setHourlyWageDraft(settings.hourlyWage);
    setAssigneesDraft(settings.assignees.join(', '));
    setShippingRatesDraft({ ...settings.shippingRates });
    setCompanyProfileDraft({
      ...DEFAULT_COMPANY_PROFILE,
      ...(settings.companyProfile ?? {}),
    });
  }, [settings]);

  // 売上履歴フィルタ
  const [saleMonthFilter, setSaleMonthFilter] = useState<string>('all');
  const [saleChannelFilter, setSaleChannelFilter] = useState<'ALL' | ActualChannel>('ALL');
  const [saleKindFilter, setSaleKindFilter] = useState<'ALL' | 'DEAL' | 'POOL'>('ALL');
  const [saleSearch, setSaleSearch] = useState('');
  const [editingSale, setEditingSale] = useState<Sale | null>(null);
  const [poolModalOpen, setPoolModalOpen] = useState(false);
  const [deletingSale, setDeletingSale] = useState<Sale | null>(null);

  // 顧客マスタフィルタ
  const [custSearch, setCustSearch] = useState('');
  const [custTypeFilter, setCustTypeFilter] = useState<'ALL' | CustomerType>('ALL');
  const [custAttrFilter, setCustAttrFilter] = useState<'ALL' | CustomerAttribute>('ALL');
  const [custFollowUpOnly, setCustFollowUpOnly] = useState(false);
  const [custModalOpen, setCustModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [detailCustomerId, setDetailCustomerId] = useState<string | null>(null);
  const [deletingCustomer, setDeletingCustomer] = useState<Customer | null>(null);

  // 集客コストタブ
  const [costMonthFilter, setCostMonthFilter] = useState<string>(() => currentMonthKey());
  const [costModalOpen, setCostModalOpen] = useState(false);
  const [deletingCost, setDeletingCost] = useState<MarketingCost | null>(null);

  // 法令・税務対応CSVエクスポート設定
  const initialRange = getMonthDateRange(currentMonthKey());
  const [ledgerFromDate, setLedgerFromDate] = useState<string>(initialRange.from);
  const [ledgerToDate, setLedgerToDate] = useState<string>(initialRange.to);
  const [ledgerFilterMode, setLedgerFilterMode] = useState<KobutsuLedgerFilterMode>('all');
  const [ledgerIncludeNonKobutsu, setLedgerIncludeNonKobutsu] = useState(true);

  const [taxFromDate, setTaxFromDate] = useState<string>(initialRange.from);
  const [taxToDate, setTaxToDate] = useState<string>(initialRange.to);
  const [taxFilterMode, setTaxFilterMode] = useState<DealProfitTaxFilterMode>('all');

  const [stocktakeFromDate, setStocktakeFromDate] = useState<string>('');
  const [stocktakeToDate, setStocktakeToDate] = useState<string>('');
  const [stocktakeFilterMode, setStocktakeFilterMode] =
    useState<InventoryValuationFilterMode>('all');

  // データ設定確認ダイアログ
  const [confirmSeedOpen, setConfirmSeedOpen] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const dealMap = useMemo(() => new Map(deals.map((d) => [d.id, d])), [deals]);
  const customerMap = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);
  const itemMap = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);

  const saleMonths = useMemo(() => {
    const set = new Set<string>([currentMonthKey()]);
    for (const s of sales) {
      if (s.soldDate.length >= 7) set.add(s.soldDate.slice(0, 7));
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [sales]);

  const filteredSales = useMemo(() => {
    const q = saleSearch.trim().toLowerCase();
    return [...sales]
      .filter((s) => {
        if (saleMonthFilter !== 'all' && !s.soldDate.startsWith(`${saleMonthFilter}-`)) {
          return false;
        }
        if (saleChannelFilter !== 'ALL' && s.actualChannel !== saleChannelFilter) {
          return false;
        }
        if (saleKindFilter === 'DEAL' && s.dealId === null) return false;
        if (saleKindFilter === 'POOL' && s.dealId !== null) return false;
        if (!q) return true;

        const item = s.itemId ? itemMap.get(s.itemId) : undefined;
        const deal = s.dealId ? dealMap.get(s.dealId) : undefined;
        const cust = deal ? customerMap.get(deal.customerId) : undefined;
        return (
          (item?.name ?? '雑品プール').toLowerCase().includes(q) ||
          (cust?.name ?? '').toLowerCase().includes(q) ||
          s.transactionId.toLowerCase().includes(q) ||
          s.note.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.soldDate.localeCompare(a.soldDate));
  }, [
    customerMap,
    dealMap,
    itemMap,
    saleChannelFilter,
    saleKindFilter,
    saleMonthFilter,
    saleSearch,
    sales,
  ]);

  const saleSummary = useMemo(() => {
    let gross = 0;
    let costs = 0;
    let net = 0;
    for (const s of filteredSales) {
      gross += s.salePrice;
      costs += s.fee + s.shippingCost;
      net += calculateSaleNet(s);
    }
    return { count: filteredSales.length, gross, costs, net };
  }, [filteredSales]);

  const referralStatsMap = useMemo(
    () => calculateCustomerReferralStats(customers, deals, sales),
    [customers, deals, sales],
  );

  const filteredCustomers = useMemo(() => {
    const q = custSearch.trim().toLowerCase();
    return customers.filter((c) => {
      if (custTypeFilter !== 'ALL' && c.type !== custTypeFilter) return false;
      if (custAttrFilter !== 'ALL' && c.attribute !== custAttrFilter) return false;
      if (custFollowUpOnly) {
        const alert = calculateFollowUpAlert(c);
        if (alert.alertLevel !== 'overdue' && alert.alertLevel !== 'due-soon') return false;
      }
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.area.toLowerCase().includes(q) ||
        c.futureMemo.toLowerCase().includes(q) ||
        (c.followUpReason ?? '').toLowerCase().includes(q) ||
        c.channel.toLowerCase().includes(q)
      );
    });
  }, [custAttrFilter, custFollowUpOnly, custSearch, custTypeFilter, customers]);

  const costMonths = useMemo(() => {
    const set = new Set<string>([currentMonthKey()]);
    for (const mc of marketingCosts) {
      const ym = mc.yearMonth || mc.monthKey;
      if (ym.length === 7) set.add(ym);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [marketingCosts]);

  const filteredMarketingCosts = useMemo(() => {
    return [...marketingCosts]
      .filter((mc) => {
        if (costMonthFilter === 'all') return true;
        return (mc.yearMonth || mc.monthKey) === costMonthFilter;
      })
      .sort((a, b) => {
        const ymA = a.yearMonth || a.monthKey;
        const ymB = b.yearMonth || b.monthKey;
        return ymB.localeCompare(ymA) || b.cost - a.cost;
      });
  }, [costMonthFilter, marketingCosts]);

  const totalFilteredMarketingCost = useMemo(
    () => filteredMarketingCosts.reduce((acc, mc) => acc + mc.cost, 0),
    [filteredMarketingCosts],
  );

  const ledgerPreview = useMemo(
    () =>
      buildKobutsuLedgerCsv({
        customers,
        deals,
        items,
        sales,
        fromDate: ledgerFromDate,
        toDate: ledgerToDate,
        filterMode: ledgerFilterMode,
        includeNonKobutsu: ledgerIncludeNonKobutsu,
      }),
    [
      customers,
      deals,
      items,
      ledgerFilterMode,
      ledgerFromDate,
      ledgerIncludeNonKobutsu,
      ledgerToDate,
      sales,
    ],
  );

  const taxPreview = useMemo(
    () =>
      buildDealProfitTaxCsv({
        customers,
        deals,
        sales,
        fromDate: taxFromDate,
        toDate: taxToDate,
        filterMode: taxFilterMode,
      }),
    [customers, deals, sales, taxFilterMode, taxFromDate, taxToDate],
  );

  const stocktakePreview = useMemo(
    () =>
      buildInventoryValuationCsv({
        deals,
        items,
        fromDate: stocktakeFromDate,
        toDate: stocktakeToDate,
        filterMode: stocktakeFilterMode,
      }),
    [deals, items, stocktakeFilterMode, stocktakeFromDate, stocktakeToDate],
  );

  const ecGbpPreview = useMemo(() => buildEcGbpListingCsv({ items }), [items]);

  const handleSaveGeminiKey = () => {
    const trimmed = geminiApiKeyDraft.trim();
    setStoredGeminiApiKey(trimmed);
    setHasSavedApiKey(Boolean(trimmed));
    notify(
      'success',
      trimmed
        ? 'Gemini APIキーをブラウザ専用領域に保存しました'
        : 'Gemini APIキー設定をクリアしました',
    );
  };

  const handleClearGeminiKey = () => {
    clearStoredGeminiApiKey();
    setGeminiApiKeyDraft('');
    setHasSavedApiKey(false);
    notify('success', '保存済みのGemini APIキーを削除しました');
  };

  const handleSaveCompanyProfile = async () => {
    await saveSettings(
      {
        hourlyWage: Math.max(0, hourlyWageDraft),
        assignees: settings.assignees,
        shippingRates: { ...shippingRatesDraft },
        companyProfile: {
          businessName: companyProfileDraft.businessName.trim(),
          representativeName: companyProfileDraft.representativeName.trim(),
          kobutsuLicenseNo: companyProfileDraft.kobutsuLicenseNo.trim(),
          address: companyProfileDraft.address.trim(),
          phone: companyProfileDraft.phone.trim(),
          invoiceRegNo: companyProfileDraft.invoiceRegNo.trim(),
        },
        updatedAt: new Date().toISOString(),
      },
      true,
    );
    notify('success', '自社情報設定を保存しました（印刷用買取明細に反映されます）');
  };

  const handleSaveSettingsForm = async () => {
    const parsedAssignees = assigneesDraft
      .split(/[,、]/)
      .map((s) => s.trim())
      .filter(Boolean);
    await saveSettings({
      hourlyWage: Math.max(0, hourlyWageDraft),
      assignees: parsedAssignees.length > 0 ? parsedAssignees : ['自分'],
      shippingRates: { ...shippingRatesDraft },
      companyProfile: { ...companyProfileDraft },
      updatedAt: new Date().toISOString(),
    });
  };

  const handleDownloadEcGbpCsv = () => {
    if (ecGbpPreview.rowCount === 0) {
      notify('error', '現在「出品中」ステータスの商品がありません');
      return;
    }
    downloadCsvFile(`ec_gbp_listings_${todayISO().replace(/-/g, '')}.csv`, ecGbpPreview.csv);
    notify(
      'success',
      `自社EC / GBP掲載用CSVを出力しました（${ecGbpPreview.rowCount}件）`,
    );
  };

  const applyDatePreset = (
    setFrom: (v: string) => void,
    setTo: (v: string) => void,
    preset: 'thisMonth' | 'lastMonth' | 'thisYear' | 'all',
  ) => {
    const now = new Date();
    if (preset === 'all') {
      setFrom('');
      setTo('');
      return;
    }
    if (preset === 'thisMonth') {
      const range = getMonthDateRange(currentMonthKey(now));
      setFrom(range.from);
      setTo(range.to);
      return;
    }
    if (preset === 'lastMonth') {
      const range = getMonthDateRange(shiftMonthKey(currentMonthKey(now), -1));
      setFrom(range.from);
      setTo(range.to);
      return;
    }
    const y = now.getFullYear();
    setFrom(`${y}-01-01`);
    setTo(`${y}-12-31`);
  };

  const ledgerFileName = `kobutsu_ledger_${formatCsvPeriodSlug(ledgerFromDate, ledgerToDate)}.csv`;
  const taxFileName = `deal_profit_tax_${formatCsvPeriodSlug(taxFromDate, taxToDate)}.csv`;
  const stocktakeFileName = `inventory_valuation_${formatCsvPeriodSlug(
    stocktakeFromDate,
    stocktakeToDate,
  )}.csv`;

  const handleDownloadKobutsuCsv = () => {
    if (ledgerPreview.rowCount === 0) {
      notify('error', '指定条件に出力対象の取引データがありません');
      return;
    }
    downloadCsvFile(ledgerFileName, ledgerPreview.csv);
    notify('success', `古物台帳CSVを出力しました（${ledgerPreview.rowCount}行）`);
  };

  const handleDownloadTaxCsv = () => {
    if (taxPreview.dealCount === 0 && taxPreview.poolSalesCount === 0) {
      notify('error', '指定条件に出力対象の案件・売上データがありません');
      return;
    }
    downloadCsvFile(taxFileName, taxPreview.csv);
    notify(
      'success',
      `案件別収支・確定申告補助CSVを出力しました（案件 ${taxPreview.dealCount}件）`,
    );
  };

  const handleDownloadStocktakeCsv = () => {
    if (stocktakePreview.itemCount === 0) {
      notify('error', '指定条件に一致する未売却在庫データがありません');
      return;
    }
    downloadCsvFile(stocktakeFileName, stocktakePreview.csv);
    notify('success', `滞留在庫・棚卸評価CSVを出力しました（${stocktakePreview.itemCount}点）`);
  };

  const handleDownloadJson = async () => {
    const json = await exportBackupJson();
    downloadTextFile(
      `kaitori-os-backup-${todayISO()}.json`,
      json,
      'application/json;charset=utf-8',
    );
    notify('success', 'JSONバックアップファイルを出力しました');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      await importBackupJson(text);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'インポートに失敗しました');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
          売上履歴・マスタ / データ管理
        </h1>
        <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
          売上の明細確認、顧客・元請けマスタ管理、JSONバックアップとデータ初期化
        </p>
      </div>

      {/* サブタブ */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {(
          [
            { id: 'sales', label: `売上確定履歴（${sales.length}）` },
            { id: 'customers', label: `顧客・元請けマスタ（${customers.length}）` },
            { id: 'costs', label: `広告・集客コスト（${marketingCosts.length}）` },
            { id: 'csv', label: '法令・税務CSV出力' },
            { id: 'data', label: 'データ管理・自社設定' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`min-h-[40px] rounded-lg border px-4 py-2 text-xs font-semibold transition-colors sm:text-sm ${
              subTab === t.id
                ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* 売上履歴タブ */}
      {subTab === 'sales' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="relative lg:col-span-2">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={saleSearch}
                  onChange={(e) => setSaleSearch(e.target.value)}
                  placeholder="品名・顧客名・取引ID・メモを検索..."
                  className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm focus:border-[#1E3A8A] focus:outline-none"
                />
              </div>
              <select
                value={saleMonthFilter}
                onChange={(e) => setSaleMonthFilter(e.target.value)}
                aria-label="売上月フィルタ"
                className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="all">全期間</option>
                {saleMonths.map((m) => (
                  <option key={m} value={m}>
                    {formatMonthLabel(m)}
                  </option>
                ))}
              </select>
              <select
                value={saleChannelFilter}
                onChange={(e) => setSaleChannelFilter(e.target.value as 'ALL' | ActualChannel)}
                aria-label="販路フィルタ"
                className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="ALL">すべての実売販路</option>
                {ACTUAL_CHANNELS.map((ch) => (
                  <option key={ch} value={ch}>
                    {ch}
                  </option>
                ))}
              </select>
              <select
                value={saleKindFilter}
                onChange={(e) => setSaleKindFilter(e.target.value as 'ALL' | 'DEAL' | 'POOL')}
                aria-label="紐づけ種別フィルタ"
                className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="ALL">すべて（案件+雑品）</option>
                <option value="DEAL">案件紐づけのみ</option>
                <option value="POOL">雑品プール売上のみ</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3">
              <div className="flex flex-wrap gap-4 text-xs sm:text-sm">
                <span>
                  件数：<strong className="tabular-nums">{saleSummary.count}件</strong>
                </span>
                <span>
                  売価合計：<strong className="tabular-nums">{formatYen(saleSummary.gross)}</strong>
                </span>
                <span>
                  手数料・送料：
                  <strong className="tabular-nums">{formatYen(saleSummary.costs)}</strong>
                </span>
                <span className="text-[#1E3A8A]">
                  純手取合計：<strong className="tabular-nums">{formatYen(saleSummary.net)}</strong>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSubTab('data')}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-[#1E3A8A]" />
                  CSV出力
                </button>
                <button
                  type="button"
                  onClick={() => setPoolModalOpen(true)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#172D6B]"
                >
                  <Coins className="h-3.5 w-3.5" />
                  雑品プール売上を登録
                </button>
              </div>
            </div>
          </div>

          {filteredSales.length === 0 ? (
            <EmptyState title="条件に一致する売上記録がありません" />
          ) : (
            <>
              <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white sm:block">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                    <tr>
                      <th className="px-4 py-3">売却日 / 取引ID</th>
                      <th className="px-3 py-3">販路</th>
                      <th className="px-3 py-3">品名 / 案件</th>
                      <th className="px-3 py-3 text-right">税込売価</th>
                      <th className="px-3 py-3 text-right">手数料・送料</th>
                      <th className="px-3 py-3 text-right">純手取</th>
                      <th className="px-4 py-3 text-right">操作</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredSales.map((sale) => {
                      const item = sale.itemId ? itemMap.get(sale.itemId) : undefined;
                      const deal = sale.dealId ? dealMap.get(sale.dealId) : undefined;
                      const cust = deal ? customerMap.get(deal.customerId) : undefined;
                      const net = calculateSaleNet(sale);
                      return (
                        <tr key={sale.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="font-medium text-slate-900">
                              {formatDateJP(sale.soldDate)}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {sale.transactionId || '-'}
                            </div>
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <span className="inline-block whitespace-nowrap rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-semibold text-slate-700">
                              {sale.actualChannel}
                            </span>
                          </td>
                          <td className="px-3 py-3">
                            <div className="font-semibold text-slate-900">
                              {item?.name ?? '雑品プール一括売上'}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {deal ? (
                                <button
                                  type="button"
                                  onClick={() => onOpenDealDetail(deal.id)}
                                  className="text-[#1E3A8A] hover:underline"
                                >
                                  {cust?.name ?? '顧客'}（{deal.slipNo || formatDateJP(deal.dealDate)}）
                                </button>
                              ) : (
                                '案件紐づけなし（月次プール）'
                              )}
                              {sale.note && ` ・ ${sale.note}`}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-right whitespace-nowrap font-semibold text-slate-900 tabular-nums">
                            {formatYen(sale.salePrice)}
                          </td>
                          <td className="px-3 py-3 text-right whitespace-nowrap text-slate-600 tabular-nums">
                            {formatYen(sale.fee + sale.shippingCost)}
                          </td>
                          <td
                            className={`px-3 py-3 text-right whitespace-nowrap font-bold tabular-nums ${
                              net < 0 ? 'text-red-600' : 'text-[#1E3A8A]'
                            }`}
                          >
                            {formatYen(net)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingSale(sale)}
                                className="rounded-lg border border-slate-300 p-1.5 text-slate-600 hover:bg-slate-50"
                                aria-label="売上編集"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeletingSale(sale)}
                                className="rounded-lg border border-slate-300 p-1.5 text-red-600 hover:bg-red-50"
                                aria-label="売上削除"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="space-y-2.5 sm:hidden">
                {filteredSales.map((sale) => {
                  const item = sale.itemId ? itemMap.get(sale.itemId) : undefined;
                  const deal = sale.dealId ? dealMap.get(sale.dealId) : undefined;
                  const cust = deal ? customerMap.get(deal.customerId) : undefined;
                  return (
                    <div
                      key={sale.id}
                      className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span>{formatDateJP(sale.soldDate)}</span>
                        <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-semibold text-slate-700">
                          {sale.actualChannel}
                        </span>
                      </div>
                      <div className="text-sm font-bold text-slate-900">
                        {item?.name ?? '雑品プール一括売上'}
                      </div>
                      <div className="text-xs text-slate-500">
                        {deal ? `${cust?.name ?? ''}（${deal.slipNo || '伝票なし'}）` : '雑品プール'}
                      </div>
                      <div className="flex items-center justify-between border-t border-slate-100 pt-2">
                        <div className="tabular-nums">
                          <div className="text-sm font-bold text-slate-900">
                            {formatYen(sale.salePrice)}
                          </div>
                          <div className="text-[11px] text-[#1E3A8A]">
                            純手取 {formatYen(calculateSaleNet(sale))}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingSale(sale)}
                            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 text-slate-600"
                            aria-label="編集"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingSale(sale)}
                            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 text-red-600"
                            aria-label="削除"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* 顧客・元請けマスタタブ */}
      {subTab === 'customers' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="grid flex-1 gap-2.5 sm:grid-cols-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={custSearch}
                  onChange={(e) => setCustSearch(e.target.value)}
                  placeholder="氏名・エリア・見込みメモ..."
                  className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm focus:border-[#1E3A8A] focus:outline-none"
                />
              </div>
              <select
                value={custTypeFilter}
                onChange={(e) => setCustTypeFilter(e.target.value as 'ALL' | CustomerType)}
                className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="ALL">すべて（個人/法人）</option>
                {CUSTOMER_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <select
                value={custAttrFilter}
                onChange={(e) => setCustAttrFilter(e.target.value as 'ALL' | CustomerAttribute)}
                className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="ALL">すべての顧客属性</option>
                {CUSTOMER_ATTRIBUTES.map((a) => (
                  <option key={a} value={a}>
                    {a === '法人' ? '法人元請け' : a}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setCustFollowUpOnly((v) => !v)}
                className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors sm:text-sm ${
                  custFollowUpOnly
                    ? 'border-amber-400 bg-amber-50 text-amber-900'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <BellRing className="h-4 w-4 text-amber-600" />
                要フォローのみ
              </button>

              <button
                type="button"
                onClick={() => {
                  setEditingCustomer(null);
                  setCustModalOpen(true);
                }}
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-[#1E3A8A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#172D6B]"
              >
                <Plus className="h-4 w-4" />
                顧客・元請けを登録
              </button>
            </div>
          </div>

          {filteredCustomers.length === 0 ? (
            <EmptyState title="条件に一致する顧客がありません" />
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {filteredCustomers.map((cust) => {
                const custDeals = deals.filter((d) => d.customerId === cust.id);
                const totalProfit = custDeals.reduce(
                  (acc, d) => acc + calculateDealFinancials(d, sales).grossProfit,
                  0,
                );
                const followUpInfo = calculateFollowUpAlert(cust);
                const refStats = referralStatsMap.get(cust.id);
                const referrer = cust.referredByCustomerId
                  ? customerMap.get(cust.referredByCustomerId)
                  : undefined;

                return (
                  <div
                    key={cust.id}
                    className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                            {cust.type}
                          </span>
                          <span className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-[#1E3A8A]">
                            {cust.attribute === '法人' ? '法人元請け' : cust.attribute}
                          </span>
                          {cust.repeatPotential && (
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                                cust.repeatPotential === '高'
                                  ? 'border-[#1E3A8A]/30 bg-blue-50 text-[#1E3A8A]'
                                  : 'border-slate-200 bg-white text-slate-600'
                              }`}
                            >
                              見込み:{cust.repeatPotential}
                            </span>
                          )}
                          <span className="text-xs text-slate-500">{cust.channel}</span>
                          <FollowUpBadge info={followUpInfo} />
                        </div>
                        <button
                          type="button"
                          onClick={() => setDetailCustomerId(cust.id)}
                          className="mt-1 text-left text-base font-bold text-slate-900 hover:text-[#1E3A8A] hover:underline"
                        >
                          {cust.name}
                        </button>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                          <span>
                            {cust.area || 'エリア未登録'}
                            {cust.phone && ` ・ ${cust.phone}`}
                          </span>
                          {cust.nextFollowUpDate && (
                            <span className="inline-flex items-center gap-1 text-slate-600">
                              <CalendarClock className="h-3 w-3" />
                              次回連絡：{formatDateJP(cust.nextFollowUpDate)}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDetailCustomerId(cust.id)}
                          className="inline-flex h-9 items-center gap-1 rounded-lg border border-[#1E3A8A]/30 bg-blue-50/70 px-2.5 text-xs font-semibold text-[#1E3A8A] hover:bg-blue-100"
                          aria-label="顧客詳細・紹介"
                        >
                          <Share2 className="h-3.5 w-3.5" />
                          詳細・紹介
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCustomer(cust);
                            setCustModalOpen(true);
                          }}
                          className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50"
                          aria-label="顧客編集"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingCustomer(cust)}
                          className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 text-red-600 hover:bg-red-50"
                          aria-label="顧客削除"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {(cust.followUpReason || cust.futureMemo) && (
                      <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 space-y-0.5">
                        {cust.followUpReason && (
                          <div className="font-semibold text-slate-800">
                            フォロー理由：{cust.followUpReason}
                          </div>
                        )}
                        {cust.futureMemo && <div>メモ：{cust.futureMemo}</div>}
                      </div>
                    )}

                    {(referrer || (refStats && refStats.referredCustomerCount > 0)) && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs">
                        {referrer ? (
                          <button
                            type="button"
                            onClick={() => setDetailCustomerId(referrer.id)}
                            className="font-medium text-slate-700 hover:text-[#1E3A8A] hover:underline"
                          >
                            紹介元：{referrer.name}
                          </button>
                        ) : (
                          <span className="text-slate-400">直接流入</span>
                        )}
                        {refStats && refStats.referredCustomerCount > 0 && (
                          <button
                            type="button"
                            onClick={() => setDetailCustomerId(cust.id)}
                            className="font-bold text-[#1E3A8A] tabular-nums hover:underline"
                          >
                            紹介実績：{refStats.referredCustomerCount}名（
                            {formatSignedYen(refStats.referredGrossProfit)}）
                          </button>
                        )}
                      </div>
                    )}

                    <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-xs text-slate-600">
                      <span>案件数：{custDeals.length}件</span>
                      <span className="tabular-nums">
                        累計粗利：
                        <strong
                          className={
                            totalProfit < 0 ? 'text-red-600' : 'text-[#1E3A8A]'
                          }
                        >
                          {formatSignedYen(totalProfit)}
                        </strong>
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 広告・集客コストタブ */}
      {subTab === 'costs' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={costMonthFilter}
                onChange={(e) => setCostMonthFilter(e.target.value)}
                aria-label="集客コスト月フィルタ"
                className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800"
              >
                <option value="all">全期間</option>
                {costMonths.map((m) => (
                  <option key={m} value={m}>
                    {formatMonthLabel(m)}
                  </option>
                ))}
              </select>
              <div className="text-xs text-slate-600 sm:text-sm">
                合計集客コスト：
                <strong className="ml-1 text-base font-bold text-[#1E3A8A] tabular-nums">
                  {formatYen(totalFilteredMarketingCost)}
                </strong>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setCostModalOpen(true)}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-[#1E3A8A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#172D6B]"
            >
              <Megaphone className="h-4 w-4" />
              月次コストを登録・編集
            </button>
          </div>

          {filteredMarketingCosts.length === 0 ? (
            <EmptyState
              title="この期間の集客コストはまだ登録されていません"
              description="「月次コストを登録・編集」から経路別の広告費・会場費・交流会費を登録してください。"
            />
          ) : (
            <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
              {filteredMarketingCosts.map((mc) => {
                const ym = mc.yearMonth || mc.monthKey;
                return (
                  <div
                    key={mc.id}
                    className="flex flex-col gap-2 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-semibold text-slate-700">
                          {formatMonthLabel(ym)}
                        </span>
                        <span className="text-sm font-bold text-slate-900">{mc.channel}</span>
                        {typeof mc.volume === 'number' && mc.volume > 0 && (
                          <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-600 tabular-nums">
                            配布/クリック：{mc.volume.toLocaleString('ja-JP')}
                          </span>
                        )}
                        <span className="text-[11px] text-slate-400">
                          {ACQUISITION_CHANNEL_HINTS[mc.channel]}
                        </span>
                      </div>
                      {mc.note && <p className="mt-1 text-xs text-slate-600">{mc.note}</p>}
                    </div>

                    <div className="flex items-center justify-between gap-3 sm:justify-end">
                      <span className="text-base font-bold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatYen(mc.cost)}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setCostMonthFilter(ym);
                            setCostModalOpen(true);
                          }}
                          className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50"
                          aria-label="月次コスト編集"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingCost(mc)}
                          className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 text-red-600 hover:bg-red-50"
                          aria-label="集客コスト削除"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 法令・税務対応CSV出力タブ */}
      {subTab === 'csv' && (
        <div className="space-y-5">
          <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <FileSpreadsheet className="h-5 w-5 text-[#1E3A8A]" />
                  <h2 className="text-base font-bold text-slate-900 sm:text-lg">
                    法令・税務調査・確定申告・棚卸対応 CSVエクスポート
                  </h2>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  Windows版Excelで文字化けしない UTF-8（BOM付き / RFC4180エスケープ対応）形式で出力します。対象期間と絞り込み条件を指定し、対象件数を確認してダウンロードできます。
                </p>
              </div>
              <span className="inline-flex w-fit items-center rounded-md border border-[#1E3A8A]/25 bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-[#1E3A8A]">
                UTF-8 BOM付 / Excel完全対応
              </span>
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              {/* 1. 古物台帳・税務調査対応CSV */}
              <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
                <div className="space-y-3">
                  <div className="flex items-start gap-2.5">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#1E3A8A] text-white">
                      <BookOpen className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        1. 古物台帳・税務調査対応CSV
                      </h3>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                        いつ・誰から買い、いつ・どこへ・いくらで売ったかを23列で横並び追跡（分割売却行分割・未売却空欄出力）
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'thisMonth', label: '今月' },
                        { id: 'lastMonth', label: '先月' },
                        { id: 'thisYear', label: '今年' },
                        { id: 'all', label: '全期間' },
                      ] as const
                    ).map((p) => (
                      <button
                        key={`ledger_${p.id}`}
                        type="button"
                        onClick={() => applyDatePreset(setLedgerFromDate, setLedgerToDate, p.id)}
                        className="min-h-[30px] rounded-md border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                        開始日
                      </label>
                      <input
                        type="date"
                        value={ledgerFromDate}
                        onChange={(e) => setLedgerFromDate(e.target.value)}
                        aria-label="古物台帳開始日"
                        className="min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs focus:border-[#1E3A8A] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                        終了日
                      </label>
                      <input
                        type="date"
                        value={ledgerToDate}
                        onChange={(e) => setLedgerToDate(e.target.value)}
                        aria-label="古物台帳終了日"
                        className="min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs focus:border-[#1E3A8A] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      絞り込み条件
                    </label>
                    <select
                      value={ledgerFilterMode}
                      onChange={(e) => setLedgerFilterMode(e.target.value as KobutsuLedgerFilterMode)}
                      aria-label="古物台帳絞り込み条件"
                      className="min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800"
                    >
                      <option value="all">全件</option>
                      <option value="sold_only">売却済のみ</option>
                      <option value="unsold_only">未売却のみ</option>
                      <option value="high_value_10k">高額品（1万円以上のみ）</option>
                    </select>
                  </div>

                  <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={ledgerIncludeNonKobutsu}
                      onChange={(e) => setLedgerIncludeNonKobutsu(e.target.checked)}
                      className="h-4 w-4 accent-[#1E3A8A]"
                    />
                    <span>古物対象外・廃品（雑品プール）も含める</span>
                  </label>
                </div>

                <div className="space-y-2 border-t border-slate-200 pt-3">
                  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs space-y-0.5">
                    <div className="flex items-center justify-between text-slate-600">
                      <span>出力対象件数</span>
                      <strong className="text-sm text-[#1E3A8A] tabular-nums">
                        {ledgerPreview.rowCount}行
                      </strong>
                    </div>
                    <div className="truncate text-[10px] text-slate-400">
                      ファイル名：{ledgerFileName}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleDownloadKobutsuCsv}
                    disabled={ledgerPreview.rowCount === 0}
                    className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#1E3A8A] px-3 py-2 text-xs font-semibold text-white hover:bg-[#172D6B] disabled:cursor-not-allowed disabled:opacity-45 sm:text-sm"
                  >
                    <Download className="h-4 w-4" />
                    古物台帳CSVを出力
                  </button>
                </div>
              </div>

              {/* 2. 案件別収支・確定申告補助CSV */}
              <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
                <div className="space-y-3">
                  <div className="flex items-start gap-2.5">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#1E3A8A] text-white">
                      <FileSpreadsheet className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        2. 案件別収支・確定申告補助CSV
                      </h3>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                        親案件単位の収支・粗利率(%)・雑品プール合算行・期間合計行を16列で出力
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'thisMonth', label: '今月' },
                        { id: 'lastMonth', label: '先月' },
                        { id: 'thisYear', label: '今年' },
                        { id: 'all', label: '全期間' },
                      ] as const
                    ).map((p) => (
                      <button
                        key={`tax_${p.id}`}
                        type="button"
                        onClick={() => applyDatePreset(setTaxFromDate, setTaxToDate, p.id)}
                        className="min-h-[30px] rounded-md border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                        開始日
                      </label>
                      <input
                        type="date"
                        value={taxFromDate}
                        onChange={(e) => setTaxFromDate(e.target.value)}
                        aria-label="収支CSV開始日"
                        className="min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs focus:border-[#1E3A8A] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                        終了日
                      </label>
                      <input
                        type="date"
                        value={taxToDate}
                        onChange={(e) => setTaxToDate(e.target.value)}
                        aria-label="収支CSV終了日"
                        className="min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs focus:border-[#1E3A8A] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      絞り込み条件
                    </label>
                    <select
                      value={taxFilterMode}
                      onChange={(e) => setTaxFilterMode(e.target.value as DealProfitTaxFilterMode)}
                      aria-label="収支CSV絞り込み条件"
                      className="min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800"
                    >
                      <option value="all">全件</option>
                      <option value="contract_only">成約案件のみ</option>
                      <option value="high_value_10k">高額案件（1万円以上のみ）</option>
                      <option value="deficit_only">赤字案件のみ</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-2 border-t border-slate-200 pt-3">
                  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs space-y-0.5">
                    <div className="flex flex-wrap items-center justify-between gap-1 text-slate-600">
                      <span>
                        出力対象：
                        <strong className="text-sm text-[#1E3A8A] tabular-nums">
                          {taxPreview.dealCount}件
                        </strong>
                        {taxPreview.poolSalesCount > 0 && ` (+雑品${taxPreview.poolSalesCount})`}
                      </span>
                      <span
                        className={`font-bold tabular-nums ${
                          taxPreview.totalGrossProfit < 0 ? 'text-red-600' : 'text-[#1E3A8A]'
                        }`}
                      >
                        粗利 {formatSignedYen(taxPreview.totalGrossProfit)}
                      </span>
                    </div>
                    <div className="truncate text-[10px] text-slate-400">
                      ファイル名：{taxFileName}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleDownloadTaxCsv}
                    disabled={taxPreview.dealCount === 0 && taxPreview.poolSalesCount === 0}
                    className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#1E3A8A] px-3 py-2 text-xs font-semibold text-white hover:bg-[#172D6B] disabled:cursor-not-allowed disabled:opacity-45 sm:text-sm"
                  >
                    <Download className="h-4 w-4" />
                    収支・申告補助CSVを出力
                  </button>
                </div>
              </div>

              {/* 3. 滞留在庫・棚卸評価CSV */}
              <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
                <div className="space-y-3">
                  <div className="flex items-start gap-2.5">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#1E3A8A] text-white">
                      <Boxes className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        3. 滞留在庫・棚卸評価CSV
                      </h3>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                        未売却・未廃棄在庫の未出品/販売滞留日数・個別仕入配賦額・指示メモ・担当者を12列で出力
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'thisMonth', label: '今月' },
                        { id: 'lastMonth', label: '先月' },
                        { id: 'thisYear', label: '今年' },
                        { id: 'all', label: '全期間' },
                      ] as const
                    ).map((p) => (
                      <button
                        key={`stock_${p.id}`}
                        type="button"
                        onClick={() =>
                          applyDatePreset(setStocktakeFromDate, setStocktakeToDate, p.id)
                        }
                        className="min-h-[30px] rounded-md border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                        仕入開始日
                      </label>
                      <input
                        type="date"
                        value={stocktakeFromDate}
                        onChange={(e) => setStocktakeFromDate(e.target.value)}
                        aria-label="棚卸在庫仕入開始日"
                        className="min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs focus:border-[#1E3A8A] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                        仕入終了日
                      </label>
                      <input
                        type="date"
                        value={stocktakeToDate}
                        onChange={(e) => setStocktakeToDate(e.target.value)}
                        aria-label="棚卸在庫仕入終了日"
                        className="min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs focus:border-[#1E3A8A] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      絞り込み条件
                    </label>
                    <select
                      value={stocktakeFilterMode}
                      onChange={(e) =>
                        setStocktakeFilterMode(e.target.value as InventoryValuationFilterMode)
                      }
                      aria-label="棚卸在庫絞り込み条件"
                      className="min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800"
                    >
                      <option value="all">全件（未売却在庫すべて）</option>
                      <option value="stagnant_only">滞留アラート対象のみ</option>
                      <option value="unlisted_only">未出品（未仕分け/準備中）のみ</option>
                      <option value="high_value_10k">高額品（1万円以上のみ）</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-2 border-t border-slate-200 pt-3">
                  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs space-y-0.5">
                    <div className="flex flex-wrap items-center justify-between gap-1 text-slate-600">
                      <span>
                        未売却：
                        <strong className="text-sm text-[#1E3A8A] tabular-nums">
                          {stocktakePreview.itemCount}点
                        </strong>
                        {stocktakePreview.alertCount > 0 && (
                          <span className="ml-1 font-semibold text-amber-700">
                            （滞留 {stocktakePreview.alertCount}点）
                          </span>
                        )}
                      </span>
                      <span className="font-semibold text-slate-800 tabular-nums">
                        配賦計 {formatYen(stocktakePreview.totalAllocatedBuyPrice)}
                      </span>
                    </div>
                    <div className="truncate text-[10px] text-slate-400">
                      ファイル名：{stocktakeFileName}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleDownloadStocktakeCsv}
                    disabled={stocktakePreview.itemCount === 0}
                    className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#1E3A8A] px-3 py-2 text-xs font-semibold text-white hover:bg-[#172D6B] disabled:cursor-not-allowed disabled:opacity-45 sm:text-sm"
                  >
                    <Download className="h-4 w-4" />
                    滞留在庫・棚卸CSVを出力
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* 4. 自社EC / Googleビジネスプロフィール掲載用CSV */}
          <section className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-[#1E3A8A]">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  4. 自社EC / Googleビジネスプロフィール掲載用CSV（出品中：{ecGbpPreview.rowCount}件）
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  AIささげスタジオで作成した商品名・説明文・想定価格・状態コメントをUTF-8 BOM付CSVで一括出力します。
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleDownloadEcGbpCsv}
              disabled={ecGbpPreview.rowCount === 0}
              className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#1E3A8A] bg-white px-4 py-2 text-xs font-semibold text-[#1E3A8A] hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-45 sm:text-sm"
            >
              <Download className="h-4 w-4" />
              自社EC / GBP用CSVを出力
            </button>
          </section>
        </div>
      )}

      {/* データ管理・自社設定タブ */}
      {subTab === 'data' && (
        <div className="space-y-5">
          {/* 自社情報設定（印刷用・買取明細プレビュー連携） */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-[#1E3A8A]" />
                  <h2 className="text-base font-bold text-slate-900">
                    自社情報設定（印刷用・買取明細／特商法書面印字用）
                  </h2>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  案件詳細の「買取明細を印刷 / PDF保存」で自動印字される屋号・古物商許可番号・連絡先を登録します（未入力項目はプレースホルダ表示）。
                </p>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  屋号・法人名
                </label>
                <input
                  type="text"
                  value={companyProfileDraft.businessName}
                  onChange={(e) =>
                    setCompanyProfileDraft((prev) => ({ ...prev, businessName: e.target.value }))
                  }
                  placeholder="例：東京リユース買取本舗 / 株式会社〇〇"
                  aria-label="自社屋号・法人名"
                  className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs sm:text-sm focus:border-[#1E3A8A] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  古物商許可番号
                </label>
                <input
                  type="text"
                  value={companyProfileDraft.kobutsuLicenseNo}
                  onChange={(e) =>
                    setCompanyProfileDraft((prev) => ({
                      ...prev,
                      kobutsuLicenseNo: e.target.value,
                    }))
                  }
                  placeholder="例：東京都公安委員会 第301234567890号"
                  aria-label="古物商許可番号"
                  className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs sm:text-sm focus:border-[#1E3A8A] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  代表者・担当者名
                </label>
                <input
                  type="text"
                  value={companyProfileDraft.representativeName}
                  onChange={(e) =>
                    setCompanyProfileDraft((prev) => ({
                      ...prev,
                      representativeName: e.target.value,
                    }))
                  }
                  placeholder="例：山田 太郎"
                  aria-label="代表者・担当者名"
                  className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs sm:text-sm focus:border-[#1E3A8A] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  連絡先電話番号
                </label>
                <input
                  type="text"
                  value={companyProfileDraft.phone}
                  onChange={(e) =>
                    setCompanyProfileDraft((prev) => ({ ...prev, phone: e.target.value }))
                  }
                  placeholder="例：03-1234-5678"
                  aria-label="自社電話番号"
                  className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs sm:text-sm focus:border-[#1E3A8A] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  所在地（店舗・事務所住所）
                </label>
                <input
                  type="text"
                  value={companyProfileDraft.address}
                  onChange={(e) =>
                    setCompanyProfileDraft((prev) => ({ ...prev, address: e.target.value }))
                  }
                  placeholder="例：東京都世田谷区〇〇 1-2-3"
                  aria-label="自社所在地"
                  className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs sm:text-sm focus:border-[#1E3A8A] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  適格請求書登録番号・備考（任意）
                </label>
                <input
                  type="text"
                  value={companyProfileDraft.invoiceRegNo}
                  onChange={(e) =>
                    setCompanyProfileDraft((prev) => ({ ...prev, invoiceRegNo: e.target.value }))
                  }
                  placeholder="例：T1234567890123"
                  aria-label="適格請求書登録番号"
                  className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs sm:text-sm focus:border-[#1E3A8A] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end border-t border-slate-200 pt-3">
              <button
                type="button"
                onClick={() => void handleSaveCompanyProfile()}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#172D6B] sm:text-sm"
              >
                <Save className="h-4 w-4" />
                自社情報を保存
              </button>
            </div>
          </section>
          {/* AI連携・契約運賃・時給設定 */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-5">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[#1E3A8A]" />
                  <h2 className="text-base font-bold text-slate-900">
                    AIささげ連携・契約運賃・時給設定
                  </h2>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  Gemini APIキー・ささげ作業時給・自社契約（特約）送料マスタを設定します
                </p>
              </div>
              <span
                className={`inline-flex w-fit items-center rounded-md border px-2.5 py-1 text-[11px] font-semibold ${
                  hasSavedApiKey
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-slate-200 bg-slate-50 text-slate-600'
                }`}
              >
                {hasSavedApiKey ? 'Gemini APIキー設定済' : 'Gemini APIキー未設定（デモ生成動作可）'}
              </span>
            </div>

            <div className="grid gap-5 lg:grid-cols-12">
              {/* Gemini API Key + 時給 + 担当者 */}
              <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/50 p-4 lg:col-span-5">
                <div className="space-y-2">
                  <label className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                    <KeyRound className="h-3.5 w-3.5 text-[#1E3A8A]" />
                    Gemini API Key（ブラウザ内ローカル保存）
                  </label>
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <input
                        type={showApiKey ? 'text' : 'password'}
                        value={geminiApiKeyDraft}
                        onChange={(e) => setGeminiApiKeyDraft(e.target.value)}
                        placeholder="AIza..."
                        aria-label="Gemini API Key"
                        className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white pl-3 pr-9 text-xs focus:border-[#1E3A8A] focus:outline-none sm:text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowApiKey((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                        aria-label={showApiKey ? 'APIキーを隠す' : 'APIキーを表示'}
                      >
                        {showApiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={handleSaveGeminiKey}
                      className="min-h-[40px] rounded-lg bg-[#1E3A8A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#172D6B]"
                    >
                      保存
                    </button>
                    {hasSavedApiKey && (
                      <button
                        type="button"
                        onClick={handleClearGeminiKey}
                        className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                      >
                        削除
                      </button>
                    )}
                  </div>
                  <p className="rounded-lg border border-blue-200 bg-blue-50/60 px-3 py-2 text-[11px] leading-relaxed text-slate-700">
                    APIキーはブラウザ内のみに保存され、GoogleのAPI以外へは送信されません（JSONバックアップ出力にも含まれません）。利用モデル：
                    <code className="ml-1 rounded bg-white px-1 py-0.5 font-semibold text-[#1E3A8A]">
                      {GEMINI_SASAGE_MODEL}
                    </code>
                  </p>
                </div>

                <div className="grid gap-3 border-t border-slate-200 pt-3 sm:grid-cols-2 lg:grid-cols-1">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      ささげ・出品作業の基準時給（円/時間）
                    </label>
                    <CurrencyInput value={hourlyWageDraft} onChange={setHourlyWageDraft} />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      ささげ担当者プリセット（カンマ区切り）
                    </label>
                    <input
                      type="text"
                      value={assigneesDraft}
                      onChange={(e) => setAssigneesDraft(e.target.value)}
                      placeholder="自分, パート佐藤, パート鈴木"
                      className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs sm:text-sm focus:border-[#1E3A8A] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* サイズ別 自社契約運賃マスタ */}
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/50 p-4 lg:col-span-7">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                    <Truck className="h-4 w-4 text-[#1E3A8A]" />
                    サイズ別 自社契約運賃マスタ（最安送料チェッカー連動）
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setShippingRatesDraft({ ...DISCOUNT_CONTRACT_SHIPPING_RATES })
                      }
                      className="min-h-[32px] rounded-md border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-[#1E3A8A] hover:bg-blue-50"
                    >
                      特約運賃目安(20〜25%安)をセット
                    </button>
                    <button
                      type="button"
                      onClick={() => setShippingRatesDraft({ ...DEFAULT_SHIPPING_RATES })}
                      className="min-h-[32px] rounded-md border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
                    >
                      標準運賃に戻す
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {SHIPPING_SIZE_KEYS.map((size) => (
                    <div key={size}>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                        {size}
                      </label>
                      <CurrencyInput
                        value={shippingRatesDraft[size] ?? 0}
                        onChange={(val) =>
                          setShippingRatesDraft((prev) => ({ ...prev, [size]: val }))
                        }
                      />
                    </div>
                  ))}
                </div>

                <div className="flex justify-end border-t border-slate-200 pt-3">
                  <button
                    type="button"
                    onClick={() => void handleSaveSettingsForm()}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#172D6B] sm:text-sm"
                  >
                    <Save className="h-4 w-4" />
                    作業時給・契約運賃設定を保存
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* CSV出力ショートカット */}
          <section className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5">
              <FileSpreadsheet className="h-5 w-5 text-[#1E3A8A]" />
              <div>
                <h2 className="text-sm font-bold text-slate-900 sm:text-base">
                  実務・法令対応 CSVエクスポート（古物台帳 / 確定申告補助 / 棚卸評価 / EC）
                </h2>
                <p className="text-xs text-slate-500">
                  専用タブ「法令・税務CSV出力」で期間・絞り込み条件を指定してダウンロードできます。
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSubTab('csv')}
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#172D6B] sm:text-sm"
            >
              <FileSpreadsheet className="h-4 w-4" />
              法令・税務CSV出力へ移動
            </button>
          </section>

          <div className="grid gap-5 lg:grid-cols-2">
          <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <h2 className="text-base font-bold text-slate-900">保存状況・アーキテクチャ</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="text-[11px] text-slate-500">顧客・元請け</div>
                <div className="mt-0.5 text-lg font-bold tabular-nums">{customers.length}件</div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="text-[11px] text-slate-500">案件（親）</div>
                <div className="mt-0.5 text-lg font-bold tabular-nums">{deals.length}件</div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="text-[11px] text-slate-500">商品・山（子）</div>
                <div className="mt-0.5 text-lg font-bold tabular-nums">{items.length}件</div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="text-[11px] text-slate-500">売上確定</div>
                <div className="mt-0.5 text-lg font-bold tabular-nums">{sales.length}件</div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="text-[11px] text-slate-500">最低保証マスタ</div>
                <div className="mt-0.5 text-lg font-bold tabular-nums">{floorPrices.length}件</div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="text-[11px] text-slate-500">集客コスト</div>
                <div className="mt-0.5 text-lg font-bold tabular-nums">{marketingCosts.length}件</div>
              </div>
            </div>
            <p className="text-xs leading-relaxed text-slate-600">
              データアクセスは <code className="rounded bg-slate-100 px-1 py-0.5">src/repositories/</code>{' '}
              配下の <code className="rounded bg-slate-100 px-1 py-0.5">IKaitoriRepository</code>{' '}
              インターフェース経由で行われており、現在は{' '}
              <code className="rounded bg-slate-100 px-1 py-0.5">LocalStorageRepository</code>{' '}
              でブラウザ内に永続化しています。将来 Firebase (Firestore / Auth) へ移行する際はリポジトリ実装を差し替えるだけで対応可能です。
            </p>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <h2 className="text-base font-bold text-slate-900">バックアップ・初期化操作</h2>

            <div className="grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={handleDownloadJson}
                className="flex min-h-[46px] items-center justify-center gap-2 rounded-lg border border-[#1E3A8A] bg-[#1E3A8A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#172D6B]"
              >
                <Download className="h-4 w-4" />
                JSONバックアップ出力
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex min-h-[46px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
              >
                <Upload className="h-4 w-4" />
                JSONバックアップ復元
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleImportFile}
                className="hidden"
              />

              <button
                type="button"
                onClick={() => setConfirmSeedOpen(true)}
                className="flex min-h-[46px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
              >
                <RotateCcw className="h-4 w-4" />
                サンプルデータ再投入
              </button>

              <button
                type="button"
                onClick={() => setConfirmClearOpen(true)}
                className="flex min-h-[46px] items-center justify-center gap-2 rounded-lg border border-red-200 bg-white px-4 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-50"
              >
                <Trash2 className="h-4 w-4" />
                全データ初期化
              </button>
            </div>
          </section>
          </div>
        </div>
      )}

      <SaleConfirmModal
        isOpen={Boolean(editingSale) || poolModalOpen}
        onClose={() => {
          setEditingSale(null);
          setPoolModalOpen(false);
        }}
        editingSale={editingSale}
        poolMode={poolModalOpen}
      />

      <CustomerDetailModal
        isOpen={Boolean(detailCustomerId)}
        customerId={detailCustomerId}
        onClose={() => setDetailCustomerId(null)}
        onSelectCustomerId={(id) => setDetailCustomerId(id)}
        onOpenDealDetail={onOpenDealDetail}
      />

      <CustomerFormModal
        isOpen={custModalOpen}
        onClose={() => {
          setCustModalOpen(false);
          setEditingCustomer(null);
        }}
        editingCustomer={editingCustomer}
      />

      <MarketingCostModal
        isOpen={costModalOpen}
        onClose={() => setCostModalOpen(false)}
        initialMonthKey={costMonthFilter === 'all' ? currentMonthKey() : costMonthFilter}
      />

      <ConfirmDialog
        isOpen={Boolean(deletingCost)}
        onClose={() => setDeletingCost(null)}
        onConfirm={async () => {
          if (deletingCost) await deleteMarketingCost(deletingCost.id);
        }}
        title="集客コスト記録を削除しますか？"
        description={`${formatMonthLabel(deletingCost?.yearMonth || deletingCost?.monthKey || '')}の「${deletingCost?.channel ?? ''}（${formatYen(deletingCost?.cost ?? 0)}）」を削除します。`}
        confirmLabel="削除する"
      />

      <ConfirmDialog
        isOpen={Boolean(deletingSale)}
        onClose={() => setDeletingSale(null)}
        onConfirm={async () => {
          if (deletingSale) await deleteSale(deletingSale.id);
        }}
        title="売上記録を削除しますか？"
        description="削除すると、親案件の累積売上・粗利も自動的に再計算されます。"
        confirmLabel="削除する"
      />

      <ConfirmDialog
        isOpen={Boolean(deletingCustomer)}
        onClose={() => setDeletingCustomer(null)}
        onConfirm={async () => {
          if (deletingCustomer) await deleteCustomer(deletingCustomer.id);
        }}
        title="顧客・元請けを削除しますか？"
        description={`「${deletingCustomer?.name ?? ''}」を削除します。（紐づく案件がある場合は削除できません）`}
        confirmLabel="削除する"
      />

      <ConfirmDialog
        isOpen={confirmSeedOpen}
        onClose={() => setConfirmSeedOpen(false)}
        onConfirm={resetToSeed}
        title="サンプルデータを再投入しますか？"
        description="現在のデータは上書きされ、初期サンプル（7顧客・9案件・15商品・最低保証マスタ・集客コスト）へ戻ります。"
        confirmLabel="サンプルを再投入する"
        danger={false}
      />

      <ConfirmDialog
        isOpen={confirmClearOpen}
        onClose={() => setConfirmClearOpen(false)}
        onConfirm={clearAllData}
        title="全データを初期化（空にする）しますか？"
        description="すべての顧客・案件・商品・売上・マスタ・集客コストデータが削除されます。事前にJSONバックアップ出力をおすすめします。"
        confirmLabel="すべて初期化する"
      />
    </div>
  );
}
