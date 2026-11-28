import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  ClipboardList,
  Edit3,
  Minus,
  Plus,
  Search,
  ShoppingBasket,
  Trash2,
  Zap,
} from 'lucide-react';
import { useAppData } from '../context/AppDataContext';
import {
  APPRAISAL_CHANNEL_PRESETS,
  FLOOR_PRICE_CATEGORIES,
  type AppraisalChannelId,
  type FloorPriceCategory,
  type FloorPriceItem,
  type QuickEntryDraft,
} from '../types/domain';
import {
  calculateFloorEstimate,
  calculateReverseAppraisal,
  mapAppraisalChannelToTargetChannel,
} from '../utils/calculations';
import { formatYen, parseDecimalInput } from '../utils/format';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { CurrencyInput } from '../components/common/CurrencyInput';
import { EmptyState } from '../components/common/EmptyState';
import { FloorPriceFormModal } from '../components/modals/FloorPriceFormModal';

interface AppraisalToolPageProps {
  onTransferToQuickEntry: (draft: QuickEntryDraft) => void;
}

type AppraisalSubTab = 'calculator' | 'floor-master';

export function AppraisalToolPage({ onTransferToQuickEntry }: AppraisalToolPageProps) {
  const { floorPrices, deleteFloorPrice } = useAppData();

  const [subTab, setSubTab] = useState<AppraisalSubTab>('calculator');

  // --- サブタブ1：最大買取価格・逆算電卓 ---
  const [itemMemo, setItemMemo] = useState('');
  const [expectedSalePrice, setExpectedSalePrice] = useState(0);
  const [channelId, setChannelId] = useState<AppraisalChannelId>('ヤフオク');
  const [manualFeeRateText, setManualFeeRateText] = useState('10');
  const [estimatedShippingCost, setEstimatedShippingCost] = useState(1000);
  const [targetMode, setTargetMode] = useState<'rate' | 'amount'>('rate');
  const [targetMarginPercent, setTargetMarginPercent] = useState(30);
  const [targetProfitAmount, setTargetProfitAmount] = useState(3000);

  const selectedChannelPreset =
    APPRAISAL_CHANNEL_PRESETS.find((p) => p.id === channelId) ?? APPRAISAL_CHANNEL_PRESETS[0];

  const effectiveFeeRate =
    selectedChannelPreset.feeRate !== null
      ? selectedChannelPreset.feeRate
      : Math.min(100, parseDecimalInput(manualFeeRateText, 1));

  const reverseResult = useMemo(
    () =>
      calculateReverseAppraisal({
        expectedSalePrice,
        feeRatePercent: effectiveFeeRate,
        estimatedShippingCost,
        targetMode,
        targetMarginPercent,
        targetProfitAmount,
      }),
    [
      effectiveFeeRate,
      estimatedShippingCost,
      expectedSalePrice,
      targetMarginPercent,
      targetMode,
      targetProfitAmount,
    ],
  );

  const handleTransferFromCalculator = (buyPrice: number, label: string) => {
    const lineName = itemMemo.trim() || `査定品（想定売価 ${formatYen(expectedSalePrice)}）`;
    const channelText =
      channelId === '手動入力'
        ? `手動販路(${effectiveFeeRate}%)`
        : `${channelId}(${effectiveFeeRate}%)`;
    onTransferToQuickEntry({
      totalBuyPrice: buyPrice,
      itemsMemoText: lineName,
      defaultTargetChannel: mapAppraisalChannelToTargetChannel(channelId),
      complianceMemo: `[逆算電卓:${label}] 想定売価 ${formatYen(expectedSalePrice)} / ${channelText} / 送料 ${formatYen(estimatedShippingCost)}`,
      sourceLabel: `逆算電卓（${label}：${formatYen(buyPrice)}）`,
    });
  };

  // --- サブタブ2：最低保証価格早見表マスタ＆簡易見積もりトレイ ---
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | FloorPriceCategory>('ALL');
  const [trayQuantities, setTrayQuantities] = useState<Record<string, number>>({});
  const [trayTextOverrides, setTrayTextOverrides] = useState<Record<string, string>>({});

  const [floorModalOpen, setFloorModalOpen] = useState(false);
  const [editingFloorItem, setEditingFloorItem] = useState<FloorPriceItem | null>(null);
  const [deletingFloorItem, setDeletingFloorItem] = useState<FloorPriceItem | null>(null);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { ALL: floorPrices.length };
    for (const cat of FLOOR_PRICE_CATEGORIES) counts[cat] = 0;
    for (const item of floorPrices) {
      counts[item.category] = (counts[item.category] ?? 0) + 1;
    }
    return counts;
  }, [floorPrices]);

  const filteredFloorItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return floorPrices.filter((item) => {
      if (categoryFilter !== 'ALL' && item.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.destination.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.conditionNote.toLowerCase().includes(q)
      );
    });
  }, [categoryFilter, floorPrices, searchQuery]);

  const floorPriceMap = useMemo(
    () => new Map(floorPrices.map((fp) => [fp.id, fp])),
    [floorPrices],
  );

  const visibleTrayRows = useMemo(() => {
    const rows: Array<{ item: FloorPriceItem; quantity: number; subtotal: number }> = [];
    for (const [id, rawQty] of Object.entries(trayQuantities)) {
      const item = floorPriceMap.get(id);
      const isEditingText = trayTextOverrides[id] !== undefined;
      if (item && (rawQty > 0 || isEditingText)) {
        const quantity = Math.max(0, rawQty);
        rows.push({
          item,
          quantity,
          subtotal: Math.round(item.unitPrice * quantity),
        });
      }
    }
    return rows;
  }, [floorPriceMap, trayQuantities, trayTextOverrides]);

  const estimate = useMemo(
    () =>
      calculateFloorEstimate(
        visibleTrayRows.map((row) => ({ item: row.item, quantity: row.quantity })),
      ),
    [visibleTrayRows],
  );

  const setItemQuantity = (item: FloorPriceItem, nextQty: number) => {
    const rounded =
      item.unitType === 'kg'
        ? Math.max(0, Math.round(nextQty * 100) / 100)
        : Math.max(0, Math.round(nextQty));

    setTrayQuantities((prev) => {
      if (rounded <= 0) {
        const next = { ...prev };
        delete next[item.id];
        return next;
      }
      return { ...prev, [item.id]: rounded };
    });
    setTrayTextOverrides((prev) => {
      const next = { ...prev };
      delete next[item.id];
      return next;
    });
  };

  const handleStepItem = (item: FloorPriceItem, delta: number) => {
    const current = trayQuantities[item.id] ?? 0;
    setItemQuantity(item, current + delta);
  };

  const handleQtyTextChange = (item: FloorPriceItem, raw: string) => {
    setTrayTextOverrides((prev) => ({ ...prev, [item.id]: raw }));
    const parsed = parseDecimalInput(raw, item.unitType === 'kg' ? 2 : 0);
    setTrayQuantities((prev) => ({ ...prev, [item.id]: parsed }));
  };

  const handleQtyTextBlur = (item: FloorPriceItem) => {
    const current = trayQuantities[item.id] ?? 0;
    setItemQuantity(item, current);
  };

  const handleClearTray = () => {
    setTrayQuantities({});
    setTrayTextOverrides({});
  };

  const handleTransferFromTray = () => {
    if (estimate.lines.length === 0) return;
    const memoLines = estimate.lines.map(
      (line) =>
        `${line.item.name} ${line.quantity}${line.item.unitType}（@${formatYen(line.item.unitPrice)}→${formatYen(line.subtotal)}）`,
    );
    const destSummary = estimate.byDestination
      .map((d) => `${d.destination}:${formatYen(d.subtotal)}`)
      .join(' / ');

    onTransferToQuickEntry({
      totalBuyPrice: estimate.grandTotal,
      itemsMemoText: memoLines.join('\n'),
      defaultTargetChannel: '浜屋・スクラップ',
      complianceMemo: `[最低保証積算] 合計 ${formatYen(estimate.grandTotal)}（${destSummary}）`,
      sourceLabel: `最低保証見積トレイ（${estimate.lines.length}品目・合計 ${formatYen(estimate.grandTotal)}）`,
    });
  };

  const handleSendTrayToCalculator = () => {
    if (estimate.grandTotal <= 0) return;
    setExpectedSalePrice(estimate.grandTotal);
    setChannelId('浜屋・スクラップ');
    setEstimatedShippingCost(0);
    setItemMemo(
      estimate.lines
        .map((l) => `${l.item.name}×${l.quantity}${l.item.unitType}`)
        .slice(0, 3)
        .join('・'),
    );
    setSubTab('calculator');
  };

  const offerFillPercent =
    reverseResult.recommendedBuyPrice > 0
      ? Math.min(100, Math.round((reverseResult.offerRangeMin / reverseResult.recommendedBuyPrice) * 100))
      : 0;

  return (
    <div className="space-y-5">
      {/* ヘッダー */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#1E3A8A]/20 bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-[#1E3A8A]">
            <Calculator className="h-3.5 w-3.5" />
            現場査定サポート
          </div>
          <h1 className="mt-1.5 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            査定ツール
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
            売価・手数料からの逆算仕入上限チェックと、処分先別の最低保証ライン早見表
          </p>
        </div>

        {subTab === 'floor-master' && (
          <button
            type="button"
            onClick={() => {
              setEditingFloorItem(null);
              setFloorModalOpen(true);
            }}
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-[#1E3A8A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#172D6B]"
          >
            <Plus className="h-4 w-4" />
            単価マスタを追加
          </button>
        )}
      </div>

      {/* サブタブ切替 */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setSubTab('calculator')}
          className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border px-4 py-2 text-xs font-semibold transition-colors sm:text-sm ${
            subTab === 'calculator'
              ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Calculator className="h-4 w-4" />
          最大買取価格・逆算電卓
        </button>

        <button
          type="button"
          onClick={() => setSubTab('floor-master')}
          className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border px-4 py-2 text-xs font-semibold transition-colors sm:text-sm ${
            subTab === 'floor-master'
              ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <ClipboardList className="h-4 w-4" />
          最低保証価格早見表マスタ（{floorPrices.length}）
          {estimate.lines.length > 0 && (
            <span
              className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                subTab === 'floor-master'
                  ? 'bg-white/20 text-white'
                  : 'bg-blue-100 text-[#1E3A8A]'
              }`}
            >
              選択 {estimate.lines.length}
            </span>
          )}
        </button>
      </div>

      {/* サブタブ1：最大買取価格・逆算電卓 */}
      {subTab === 'calculator' && (
        <div className="grid gap-5 lg:grid-cols-12">
          {/* 左：入力パネル */}
          <div className="space-y-4 lg:col-span-7">
            <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  査定対象 品名メモ（任意・クイック登録へ引き継ぎ可能）
                </label>
                <input
                  type="text"
                  value={itemMemo}
                  onChange={(e) => setItemMemo(e.target.value)}
                  placeholder="例：ダイソン V12 Detect Slim / カメラレンズセット"
                  className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm focus:border-[#1E3A8A] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  想定売価（税込）
                </label>
                <CurrencyInput
                  value={expectedSalePrice}
                  onChange={setExpectedSalePrice}
                  inputClassName="min-h-[48px] text-lg font-bold"
                  aria-label="想定売価"
                />
                <div className="mt-2 flex flex-wrap gap-2">
                  {[1000, 5000, 10000, 30000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setExpectedSalePrice((prev) => prev + amt)}
                      className="min-h-[38px] rounded-lg border border-slate-300 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 tabular-nums"
                    >
                      +{formatYen(amt)}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setExpectedSalePrice(0)}
                    className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-500 hover:bg-slate-50"
                  >
                    0円リセット
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-2 block text-xs font-semibold text-slate-700">
                  予定販路・販売手数料率
                </label>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {APPRAISAL_CHANNEL_PRESETS.map((preset) => {
                    const active = channelId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setChannelId(preset.id)}
                        className={`min-h-[44px] rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors ${
                          active
                            ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {preset.label}
                        <span
                          className={`ml-1 text-[11px] ${
                            active ? 'text-blue-100' : 'text-slate-500'
                          }`}
                        >
                          {preset.feeRate !== null ? `(${preset.feeRate}%)` : '(%)'}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {channelId === '手動入力' && (
                  <div className="mt-3 flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <label
                      htmlFor="manual-fee-rate"
                      className="text-xs font-semibold text-slate-700 whitespace-nowrap"
                    >
                      手動手数料率：
                    </label>
                    <div className="relative w-32">
                      <input
                        id="manual-fee-rate"
                        type="text"
                        inputMode="decimal"
                        value={manualFeeRateText}
                        onChange={(e) => setManualFeeRateText(e.target.value)}
                        onBlur={() =>
                          setManualFeeRateText(
                            String(Math.min(100, parseDecimalInput(manualFeeRateText, 1))),
                          )
                        }
                        className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-3 pr-8 text-right text-sm font-bold text-slate-900 tabular-nums focus:border-[#1E3A8A] focus:outline-none"
                      />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500">
                        %
                      </span>
                    </div>
                    <span className="text-xs text-slate-500 tabular-nums">
                      （控除額：{formatYen(reverseResult.feeAmount)}）
                    </span>
                  </div>
                )}
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  想定送料・梱包・運搬費
                </label>
                <CurrencyInput
                  value={estimatedShippingCost}
                  onChange={setEstimatedShippingCost}
                  aria-label="想定送料・運搬費"
                />
                <div className="mt-2 flex flex-wrap gap-2">
                  {[850, 1500, 3000].map((cost) => (
                    <button
                      key={cost}
                      type="button"
                      onClick={() => setEstimatedShippingCost(cost)}
                      className={`min-h-[34px] rounded-lg border px-2.5 py-1 text-xs font-semibold tabular-nums ${
                        estimatedShippingCost === cost
                          ? 'border-[#1E3A8A] bg-blue-50 text-[#1E3A8A]'
                          : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {formatYen(cost)}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setEstimatedShippingCost(0)}
                    className="min-h-[34px] rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-500 hover:bg-slate-50"
                  >
                    0円（持込等）
                  </button>
                </div>
              </div>

              {/* 目標粗利 */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-800">目標粗利の設定方法</label>
                  <div className="grid grid-cols-2 rounded-lg border border-slate-300 bg-white p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setTargetMode('rate')}
                      className={`min-h-[34px] whitespace-nowrap rounded-md px-3 font-semibold ${
                        targetMode === 'rate'
                          ? 'bg-[#1E3A8A] text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      粗利率（%）
                    </button>
                    <button
                      type="button"
                      onClick={() => setTargetMode('amount')}
                      className={`min-h-[34px] whitespace-nowrap rounded-md px-3 font-semibold ${
                        targetMode === 'amount'
                          ? 'bg-[#1E3A8A] text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      目標利益額（円）
                    </button>
                  </div>
                </div>

                {targetMode === 'rate' ? (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-slate-600">売価に対する目標粗利率</span>
                      <span className="text-lg font-bold text-[#1E3A8A] tabular-nums">
                        {targetMarginPercent}%
                        <span className="ml-1.5 text-xs font-normal text-slate-500">
                          （目標利益 {formatYen(reverseResult.desiredProfit)}）
                        </span>
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={80}
                      step={5}
                      value={targetMarginPercent}
                      onChange={(e) => setTargetMarginPercent(Number(e.target.value))}
                      aria-label="目標粗利率スライダー"
                      className="h-2.5 w-full cursor-pointer accent-[#1E3A8A]"
                    />
                    <div className="flex flex-wrap gap-2">
                      {[20, 30, 40, 50].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => setTargetMarginPercent(pct)}
                          className={`min-h-[34px] rounded-lg border px-3 text-xs font-semibold tabular-nums ${
                            targetMarginPercent === pct
                              ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {pct}%
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <CurrencyInput
                      value={targetProfitAmount}
                      onChange={setTargetProfitAmount}
                      aria-label="目標利益額"
                    />
                    <div className="flex flex-wrap gap-2">
                      {[3000, 5000, 10000, 20000].map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => setTargetProfitAmount(amt)}
                          className={`min-h-[34px] rounded-lg border px-3 text-xs font-semibold tabular-nums ${
                            targetProfitAmount === amt
                              ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {formatYen(amt)}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </section>
          </div>

          {/* 右：逆算出力・提示レンジ・引き継ぎパネル */}
          <div className="lg:col-span-5">
            <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5 lg:sticky lg:top-6">
              <h2 className="text-sm font-bold text-slate-900 sm:text-base">
                査定算出結果（赤字防止ライン）
              </h2>

              {reverseResult.isDeficitRisk && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-semibold text-red-700">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    手数料と送料だけで想定売価を上回っています。無料引取でも赤字リスクがあります。
                  </span>
                </div>
              )}

              {reverseResult.isTargetUnreachable && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs font-semibold text-amber-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    損益分岐点（{formatYen(reverseResult.breakEvenBuyPrice)}
                    ）より目標利益が大きいため、目標達成には売価引き上げか無料引取が必要です。
                  </span>
                </div>
              )}

              {/* 推奨買取価格 */}
              <div className="rounded-xl border-2 border-[#1E3A8A]/25 bg-blue-50/40 p-4">
                <div className="flex items-center justify-between text-xs font-semibold text-[#1E3A8A]">
                  <span>目標利益を確保する「推奨買取価格」</span>
                  <span className="rounded bg-white px-2 py-0.5 text-[11px] border border-blue-200 tabular-nums">
                    粗利率 {reverseResult.expectedMarginAtRecommended.toFixed(1)}%
                  </span>
                </div>
                <div className="mt-1.5 text-3xl font-bold tracking-tight text-[#1E3A8A] tabular-nums">
                  {formatYen(reverseResult.recommendedBuyPrice)}
                </div>
                <div className="mt-1 text-xs text-slate-600 tabular-nums">
                  この価格で買取時の見込粗利：{formatYen(reverseResult.expectedProfitAtRecommended)}
                </div>
              </div>

              {/* 損益分岐点 & お客様提示レンジ */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1">
                <div
                  className={`rounded-xl border p-3.5 ${
                    reverseResult.isDeficitRisk
                      ? 'border-red-200 bg-red-50/60'
                      : 'border-slate-200 bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-medium text-slate-600">
                    損益分岐点（最大仕入上限額）
                  </div>
                  <div
                    className={`mt-1 text-xl font-bold tabular-nums ${
                      reverseResult.isDeficitRisk ? 'text-red-600' : 'text-slate-900'
                    }`}
                  >
                    {formatYen(reverseResult.breakEvenBuyPrice)}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    この金額を超えると赤字確定
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                    <span>お客様提示用レンジ（70%〜100%）</span>
                    <span className="text-[11px] text-slate-500">交渉余地確保</span>
                  </div>
                  <div className="mt-1.5 flex items-baseline gap-1.5 text-lg font-bold text-slate-900 tabular-nums">
                    <span>{formatYen(reverseResult.offerRangeMin)}</span>
                    <span className="text-sm font-normal text-slate-400">〜</span>
                    <span className="text-[#1E3A8A]">{formatYen(reverseResult.offerRangeMax)}</span>
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-[#1E3A8A] transition-all"
                      style={{ width: `${offerFillPercent}%` }}
                    />
                  </div>
                  <div className="mt-1 flex justify-between text-[11px] text-slate-500">
                    <span>初回提示（70%）</span>
                    <span>上限撤退（100%）</span>
                  </div>
                </div>
              </div>

              {/* 計算内訳 */}
              <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>想定売価</span>
                  <span className="font-semibold text-slate-900 tabular-nums">
                    {formatYen(reverseResult.expectedSalePrice)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>
                    販路手数料（{channelId} / {reverseResult.feeRatePercent}%）
                  </span>
                  <span className="font-medium text-slate-800 tabular-nums">
                    −{formatYen(reverseResult.feeAmount)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>想定送料・運搬費</span>
                  <span className="font-medium text-slate-800 tabular-nums">
                    −{formatYen(reverseResult.estimatedShippingCost)}
                  </span>
                </div>
              </div>

              {/* 現場クイック入力へ引き継ぎ */}
              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    handleTransferFromCalculator(reverseResult.recommendedBuyPrice, '推奨買取額')
                  }
                  disabled={expectedSalePrice <= 0}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#1E3A8A] px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-[#172D6B] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Zap className="h-4 w-4" />
                  推奨買取価格（{formatYen(reverseResult.recommendedBuyPrice)}）で現場登録へ
                </button>

                <button
                  type="button"
                  onClick={() =>
                    handleTransferFromCalculator(reverseResult.offerRangeMin, '初回提示70%')
                  }
                  disabled={reverseResult.offerRangeMin <= 0}
                  className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  初回提示額70%（{formatYen(reverseResult.offerRangeMin)}）で現場登録へ
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* サブタブ2：最低保証（下限）価格早見表マスタ */}
      {subTab === 'floor-master' && (
        <div className="space-y-4">
          {/* 検索・カテゴリ絞り込み */}
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="品名・持ち込み先・条件メモで検索（例：エアコン / 銅線 / 浜屋）..."
                className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-[#1E3A8A] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(['ALL', ...FLOOR_PRICE_CATEGORIES] as const).map((cat) => {
                const active = categoryFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`min-h-[34px] rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                      active
                        ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {cat === 'ALL' ? 'すべて' : cat}（{categoryCounts[cat] ?? 0}）
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-12">
            {/* 簡易見積もりトレイ（モバイル先頭・PC右側スティッキー） */}
            <div className="order-first lg:order-last lg:col-span-5">
              <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5 lg:sticky lg:top-6">
                <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3">
                  <div className="flex items-center gap-2">
                    <ShoppingBasket className="h-4 w-4 text-[#1E3A8A]" />
                    <h2 className="text-sm font-bold text-slate-900 sm:text-base">
                      簡易見積もりトレイ
                    </h2>
                  </div>
                  {visibleTrayRows.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearTray}
                      className="text-xs font-semibold text-slate-500 hover:text-red-600"
                    >
                      クリア
                    </button>
                  )}
                </div>

                {visibleTrayRows.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">
                    品目の「+ 見積に追加」をタップして数量やkgを入力すると、持ち込み先別の最低保証合計額を即合算します。
                  </div>
                ) : (
                  <>
                    <div className="max-h-[340px] space-y-2.5 overflow-y-auto pr-1">
                      {visibleTrayRows.map(({ item, quantity, subtotal }) => {
                        const inputValue =
                          trayTextOverrides[item.id] !== undefined
                            ? trayTextOverrides[item.id]
                            : String(quantity);

                        return (
                          <div
                            key={item.id}
                            className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-slate-900 sm:text-sm">
                                  {item.name}
                                </div>
                                <div className="text-[11px] text-slate-500 tabular-nums">
                                  {item.destination} ・ {formatYen(item.unitPrice)}/{item.unitType}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => setItemQuantity(item, 0)}
                                className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-red-600"
                                aria-label={`${item.name}をトレイから削除`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleStepItem(item, -1)}
                                  className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                                  aria-label="数量を減らす"
                                >
                                  <Minus className="h-3.5 w-3.5" />
                                </button>
                                <div className="relative w-20">
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    value={inputValue}
                                    onChange={(e) => handleQtyTextChange(item, e.target.value)}
                                    onBlur={() => handleQtyTextBlur(item)}
                                    aria-label={`${item.name}の数量`}
                                    className="h-8 w-full rounded-md border border-slate-300 bg-white pl-2 pr-7 text-right text-xs font-bold text-slate-900 tabular-nums focus:border-[#1E3A8A] focus:outline-none"
                                  />
                                  <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-medium text-slate-500">
                                    {item.unitType}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleStepItem(item, 1)}
                                  className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                                  aria-label="数量を増やす"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                                {item.unitType === 'kg' && (
                                  <button
                                    type="button"
                                    onClick={() => handleStepItem(item, 5)}
                                    className="h-8 rounded-md border border-slate-300 bg-white px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                                  >
                                    +5kg
                                  </button>
                                )}
                              </div>

                              <div className="text-sm font-bold text-slate-900 tabular-nums whitespace-nowrap">
                                {formatYen(subtotal)}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* 持ち込み先別内訳 */}
                    {estimate.byDestination.length > 0 && (
                      <div className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                        <div className="font-semibold text-slate-700">持ち込み先別 内訳</div>
                        {estimate.byDestination.map((dest) => (
                          <div
                            key={dest.destination}
                            className="flex items-center justify-between text-slate-600"
                          >
                            <span>
                              {dest.destination}（{dest.itemCount}品目）
                            </span>
                            <span className="font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                              {formatYen(dest.subtotal)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* 合計 */}
                    <div className="rounded-xl border-2 border-[#1E3A8A]/25 bg-blue-50/40 p-4">
                      <div className="text-xs font-semibold text-[#1E3A8A]">
                        スクラップ・業販 最低保証合計額
                      </div>
                      <div className="mt-1 text-3xl font-bold text-[#1E3A8A] tabular-nums whitespace-nowrap">
                        {formatYen(estimate.grandTotal)}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={handleTransferFromTray}
                        disabled={estimate.lines.length === 0}
                        className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#1E3A8A] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#172D6B] disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <Zap className="h-4 w-4" />
                        この合計額で現場クイック入力へ
                      </button>

                      <button
                        type="button"
                        onClick={handleSendTrayToCalculator}
                        disabled={estimate.grandTotal <= 0}
                        className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <Calculator className="h-3.5 w-3.5" />
                        逆算電卓の想定売価へ送る
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* マスタ品目一覧 */}
            <div className="lg:col-span-7">
              {filteredFloorItems.length === 0 ? (
                <EmptyState
                  title="該当する最低保証単価マスタがありません"
                  description="検索キーワードやカテゴリを変更するか、「単価マスタを追加」から新規登録してください。"
                />
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {filteredFloorItems.map((item) => {
                    const selectedQty = trayQuantities[item.id] ?? 0;
                    const isSelected = selectedQty > 0;
                    return (
                      <div
                        key={item.id}
                        className={`flex flex-col justify-between rounded-xl border bg-white p-4 transition-colors ${
                          isSelected ? 'border-[#1E3A8A] ring-1 ring-[#1E3A8A]/20' : 'border-slate-200'
                        }`}
                      >
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                              {item.category}
                            </span>
                            <span className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-[#1E3A8A]">
                              {item.destination}
                            </span>
                          </div>

                          <div className="text-sm font-bold leading-snug text-slate-900">
                            {item.name}
                          </div>

                          {item.conditionNote && (
                            <p className="text-xs leading-relaxed text-slate-500">
                              {item.conditionNote}
                            </p>
                          )}
                        </div>

                        <div className="mt-3 space-y-2.5 border-t border-slate-100 pt-3">
                          <div className="flex items-baseline justify-between">
                            <span className="text-[11px] text-slate-500">最低保証単価</span>
                            <span className="text-lg font-bold text-[#1E3A8A] tabular-nums whitespace-nowrap">
                              {formatYen(item.unitPrice)}
                              <span className="text-xs font-semibold text-slate-500">
                                /{item.unitType}
                              </span>
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                handleStepItem(item, item.unitType === 'kg' && !isSelected ? 5 : 1)
                              }
                              className={`inline-flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-lg px-3 text-xs font-semibold transition-colors ${
                                isSelected
                                  ? 'bg-blue-50 border border-[#1E3A8A] text-[#1E3A8A] hover:bg-blue-100'
                                  : 'bg-[#1E3A8A] text-white hover:bg-[#172D6B]'
                              }`}
                            >
                              <Plus className="h-3.5 w-3.5" />
                              {isSelected
                                ? `追加済み（${selectedQty}${item.unitType}）`
                                : '見積に追加'}
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setEditingFloorItem(item);
                                setFloorModalOpen(true);
                              }}
                              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
                              aria-label={`${item.name}を編集`}
                            >
                              <Edit3 className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingFloorItem(item)}
                              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-300 bg-white text-red-600 hover:bg-red-50"
                              aria-label={`${item.name}を削除`}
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
          </div>
        </div>
      )}

      <FloorPriceFormModal
        isOpen={floorModalOpen}
        onClose={() => {
          setFloorModalOpen(false);
          setEditingFloorItem(null);
        }}
        editingItem={editingFloorItem}
      />

      <ConfirmDialog
        isOpen={Boolean(deletingFloorItem)}
        onClose={() => setDeletingFloorItem(null)}
        onConfirm={async () => {
          if (!deletingFloorItem) return;
          setItemQuantity(deletingFloorItem, 0);
          await deleteFloorPrice(deletingFloorItem.id);
        }}
        title="最低保証単価マスタを削除しますか？"
        description={`「${deletingFloorItem?.name ?? ''}」を早見表マスタから削除します。`}
        confirmLabel="削除する"
      />
    </div>
  );
}
