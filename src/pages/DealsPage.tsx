import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  Edit3,
  Phone,
  Plus,
  Printer,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useAppData } from '../context/AppDataContext';
import {
  ACQUISITION_CHANNELS,
  CUSTOMER_ATTRIBUTES,
  DEAL_STATUSES,
  DEAL_TYPES,
  ITEM_STATUSES,
  TARGET_CHANNELS,
  type AcquisitionChannel,
  type Customer,
  type CustomerAttribute,
  type Deal,
  type DealStatus,
  type DealType,
  type Item,
  type ItemStatus,
  type Sale,
  type TargetChannel,
} from '../types/domain';
import {
  calculateDealFinancials,
  calculateFollowUpAlert,
  calculateSaleNet,
  calculateStagnation,
} from '../utils/calculations';
import { formatDateJP, formatSignedYen, formatYen } from '../utils/format';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { EmptyState } from '../components/common/EmptyState';
import {
  DealStatusBadge,
  FollowUpBadge,
  StagnationBadge,
} from '../components/common/StatusBadge';
import { CustomerDetailModal } from '../components/modals/CustomerDetailModal';
import { CustomerFormModal } from '../components/modals/CustomerFormModal';
import { DealFormModal } from '../components/modals/DealFormModal';
import { ItemFormModal } from '../components/modals/ItemFormModal';
import { PurchaseReceiptPrintModal } from '../components/modals/PurchaseReceiptPrintModal';
import { SaleConfirmModal } from '../components/modals/SaleConfirmModal';

interface DealsPageProps {
  selectedDealId: string | null;
  onSelectDealId: (dealId: string | null) => void;
}

export function DealsPage({ selectedDealId, onSelectDealId }: DealsPageProps) {
  const {
    customers,
    deals,
    items,
    sales,
    settings,
    saveDeal,
    deleteDeal,
    saveItem,
    deleteItem,
    deleteSale,
  } = useAppData();

  const [statusFilter, setStatusFilter] = useState<'ALL' | DealStatus>('ALL');
  const [typeFilter, setTypeFilter] = useState<'ALL' | DealType>('ALL');
  const [channelFilter, setChannelFilter] = useState<'ALL' | AcquisitionChannel>('ALL');
  const [attributeFilter, setAttributeFilter] = useState<'ALL' | CustomerAttribute>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [detailCustomerId, setDetailCustomerId] = useState<string | null>(null);
  const [printModalOpen, setPrintModalOpen] = useState(false);

  const [dealModalOpen, setDealModalOpen] = useState(false);
  const [editingDeal, setEditingDeal] = useState<Deal | null>(null);
  const [deletingDeal, setDeletingDeal] = useState<Deal | null>(null);

  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Item | null>(null);
  const [deletingItem, setDeletingItem] = useState<Item | null>(null);

  const [saleModalItem, setSaleModalItem] = useState<Item | null>(null);
  const [editingSale, setEditingSale] = useState<Sale | null>(null);
  const [deletingSale, setDeletingSale] = useState<Sale | null>(null);

  const customerMap = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);

  const statusCounts = useMemo(() => {
    const map: Record<string, number> = { ALL: deals.length };
    for (const s of DEAL_STATUSES) map[s] = 0;
    for (const d of deals) map[d.status] = (map[d.status] ?? 0) + 1;
    return map;
  }, [deals]);

  const filteredDeals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...deals]
      .filter((d) => {
        const c = customerMap.get(d.customerId);
        if (statusFilter !== 'ALL' && d.status !== statusFilter) return false;
        if (typeFilter !== 'ALL' && d.dealType !== typeFilter) return false;
        if (channelFilter !== 'ALL' && c?.channel !== channelFilter) return false;
        if (attributeFilter !== 'ALL' && c?.attribute !== attributeFilter) return false;
        if (!q) return true;
        return (
          (c?.name ?? '').toLowerCase().includes(q) ||
          (c?.area ?? '').toLowerCase().includes(q) ||
          d.slipNo.toLowerCase().includes(q) ||
          d.dealType.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.dealDate.localeCompare(a.dealDate));
  }, [
    attributeFilter,
    channelFilter,
    customerMap,
    deals,
    searchQuery,
    statusFilter,
    typeFilter,
  ]);

  const selectedDeal = useMemo(
    () => (selectedDealId ? deals.find((d) => d.id === selectedDealId) ?? null : null),
    [deals, selectedDealId],
  );

  // 詳細ビュー
  if (selectedDeal) {
    const customer = customerMap.get(selectedDeal.customerId);
    const financials = calculateDealFinancials(selectedDeal, sales);
    const dealItems = items
      .filter((i) => i.dealId === selectedDeal.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const dealSales = sales
      .filter((s) => s.dealId === selectedDeal.id)
      .sort((a, b) => b.soldDate.localeCompare(a.soldDate));

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onSelectDealId(null)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" />
            案件一覧へ戻る
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setPrintModalOpen(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#172D6B] sm:text-sm"
            >
              <Printer className="h-4 w-4" />
              買取明細を印刷 / PDF保存
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingDeal(selectedDeal);
                setDealModalOpen(true);
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:text-sm"
            >
              <Edit3 className="h-4 w-4" />
              案件編集
            </button>
            <button
              type="button"
              onClick={() => setDeletingDeal(selectedDeal)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 sm:text-sm"
            >
              <Trash2 className="h-4 w-4" />
              削除
            </button>
          </div>
        </div>

        {/* 上部固定 収支サマリー */}
        <section className="sticky top-14 z-10 rounded-xl border border-slate-200 bg-white p-4 shadow-sm md:top-2 sm:p-5">
          <div className="flex flex-col gap-3 border-b border-slate-200 pb-3.5 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold text-slate-900 sm:text-xl">
                  {customer?.name ?? '不明顧客'}
                </h1>
                <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700">
                  {selectedDeal.dealType}
                </span>
                {selectedDeal.slipNo && (
                  <span className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs text-slate-600">
                    伝票 {selectedDeal.slipNo}
                  </span>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                <span>訪問日：{formatDateJP(selectedDeal.dealDate)}</span>
                {customer && (
                  <>
                    <span>経路：{customer.channel}</span>
                    {customer.area && <span>エリア：{customer.area}</span>}
                  </>
                )}
                <span className="inline-flex items-center gap-1">
                  {selectedDeal.compliance.coolingOffChecked && selectedDeal.compliance.idVerified ? (
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
                  )}
                  CO書面:{selectedDeal.compliance.coolingOffChecked ? '済' : '未'} / 本人確認:
                  {selectedDeal.compliance.idVerified ? '済' : '未'}（
                  {selectedDeal.compliance.ownershipType}）
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold text-slate-500">ステータス:</label>
              <select
                value={selectedDeal.status}
                onChange={(e) =>
                  saveDeal({ ...selectedDeal, status: e.target.value as DealStatus })
                }
                className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 focus:border-[#1E3A8A] focus:outline-none sm:text-sm"
              >
                {DEAL_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-3.5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
              <div className="text-[11px] font-medium text-slate-500">総買取支払額</div>
              <div className="mt-0.5 text-base font-bold text-slate-900 tabular-nums sm:text-lg">
                {formatYen(selectedDeal.totalBuyPrice)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
              <div className="text-[11px] font-medium text-slate-500">
                累積売上（商品+紹介料）
              </div>
              <div className="mt-0.5 text-base font-bold text-slate-900 tabular-nums sm:text-lg">
                {formatYen(financials.cumulativeRevenue)}
              </div>
              {selectedDeal.referralIncome > 0 && (
                <div className="text-[10px] text-slate-500 tabular-nums">
                  内 紹介料 {formatYen(selectedDeal.referralIncome)}
                </div>
              )}
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
              <div className="text-[11px] font-medium text-slate-500">諸経費・手数料計</div>
              <div className="mt-0.5 text-base font-bold text-slate-900 tabular-nums sm:text-lg">
                {formatYen(financials.totalDirectExpenses + financials.totalSalesDeductions)}
              </div>
              <div className="text-[10px] text-slate-500 tabular-nums">
                現場 {formatYen(financials.totalDirectExpenses)} / 販売{' '}
                {formatYen(financials.totalSalesDeductions)}
              </div>
            </div>
            <div
              className={`rounded-lg border px-3 py-2.5 ${
                financials.grossProfit < 0
                  ? 'border-red-200 bg-red-50/70'
                  : 'border-[#1E3A8A]/25 bg-blue-50/50'
              }`}
            >
              <div className="text-[11px] font-semibold text-slate-600">最終粗利</div>
              <div
                className={`mt-0.5 text-base font-bold tabular-nums sm:text-lg ${
                  financials.grossProfit < 0 ? 'text-red-600' : 'text-[#1E3A8A]'
                }`}
              >
                {formatSignedYen(financials.grossProfit)}
              </div>
              <div className="text-[10px] text-slate-500">成約売上 {financials.salesCount}件</div>
            </div>
          </div>

          {selectedDeal.compliance.memo && (
            <p className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
              メモ：{selectedDeal.compliance.memo}
            </p>
          )}

          {customer && (
            <div className="mt-3 flex flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1 text-xs text-slate-700">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[11px] font-semibold text-[#1E3A8A]">
                    {customer.attribute === '法人' ? '法人元請け' : customer.attribute}
                  </span>
                  <span className="text-slate-500">集客：{customer.channel}</span>
                  {customer.phone && (
                    <a
                      href={`tel:${customer.phone}`}
                      className="inline-flex items-center gap-1 font-semibold text-[#1E3A8A] hover:underline"
                    >
                      <Phone className="h-3 w-3" />
                      {customer.phone}
                    </a>
                  )}
                  <FollowUpBadge info={calculateFollowUpAlert(customer)} />
                  {customer.nextFollowUpDate && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                      <CalendarClock className="h-3 w-3" />
                      次回連絡 {formatDateJP(customer.nextFollowUpDate)}
                    </span>
                  )}
                </div>
                {(customer.repeatPotential || customer.followUpReason) && (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                    {customer.repeatPotential && (
                      <span className="rounded border border-[#1E3A8A]/30 bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-[#1E3A8A]">
                        見込み:{customer.repeatPotential}
                      </span>
                    )}
                    {customer.followUpReason && (
                      <span>フォロー理由：{customer.followUpReason}</span>
                    )}
                  </div>
                )}
                {customer.futureMemo && (
                  <p className="text-xs text-slate-600">次回見込み：{customer.futureMemo}</p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setDetailCustomerId(customer.id)}
                  className="min-h-[34px] rounded-lg border border-[#1E3A8A]/30 bg-blue-50/70 px-3 py-1 text-xs font-semibold text-[#1E3A8A] hover:bg-blue-100"
                >
                  顧客詳細・紹介
                </button>
                <button
                  type="button"
                  onClick={() => setEditingCustomer(customer)}
                  className="min-h-[34px] rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  顧客・次回連絡日を編集
                </button>
              </div>
            </div>
          )}
        </section>

        {/* 子商品（Item）一覧 */}
        <section className="rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3.5 sm:px-5">
            <div>
              <h2 className="text-sm font-bold text-slate-900 sm:text-base">
                紐づく商品・山（{dealItems.length}件）
              </h2>
              <p className="text-xs text-slate-500">
                一括買取した商品群の出口振り分けと売上確定を行います
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingItem(null);
                setItemModalOpen(true);
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#172D6B] sm:text-sm"
            >
              <Plus className="h-4 w-4" />
              商品・山を追加
            </button>
          </div>

          {dealItems.length === 0 ? (
            <div className="p-4">
              <EmptyState
                title="この案件にはまだ商品が登録されていません"
                description="「商品・山を追加」から単品またはまとめ山を追加してください。"
              />
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {dealItems.map((item) => {
                const stagnation = calculateStagnation(item);
                const itemSalesTotal = dealSales
                  .filter((s) => s.itemId === item.id)
                  .reduce((acc, s) => acc + s.salePrice, 0);

                return (
                  <div key={item.id} className="p-4 sm:px-5">
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-medium text-slate-700">
                            {item.kobutsuCategory}
                          </span>
                          <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-slate-600">
                            {item.unitType}（{item.quantityOrWeight}）
                          </span>
                          <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-semibold text-slate-700">
                            ランク{item.conditionRank}
                          </span>
                          <StagnationBadge info={stagnation} />
                        </div>

                        <div className="text-sm font-bold text-slate-900 sm:text-base">
                          {item.name}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                          {item.storageLocation && <span>保管：{item.storageLocation}</span>}
                          {item.allocatedBuyPrice !== null && (
                            <span className="tabular-nums">
                              配賦仕入：{formatYen(item.allocatedBuyPrice)}
                            </span>
                          )}
                          {itemSalesTotal > 0 && (
                            <span className="font-semibold text-[#1E3A8A] tabular-nums">
                              確定売上：{formatYen(itemSalesTotal)}
                            </span>
                          )}
                        </div>

                        {item.staffInstruction && (
                          <div className="mt-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700">
                            パート指示：{item.staffInstruction}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={item.targetChannel}
                          onChange={(e) =>
                            saveItem({
                              ...item,
                              targetChannel: e.target.value as TargetChannel,
                            })
                          }
                          aria-label={`${item.name}の予定出口`}
                          className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 focus:border-[#1E3A8A] focus:outline-none"
                        >
                          {TARGET_CHANNELS.map((ch) => (
                            <option key={ch} value={ch}>
                              出口：{ch}
                            </option>
                          ))}
                        </select>

                        <select
                          value={item.status}
                          onChange={(e) =>
                            saveItem({
                              ...item,
                              status: e.target.value as ItemStatus,
                            })
                          }
                          aria-label={`${item.name}のステータス`}
                          className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 focus:border-[#1E3A8A] focus:outline-none"
                        >
                          {ITEM_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>

                        {item.status !== '処分・廃棄' && (
                          <button
                            type="button"
                            onClick={() => setSaleModalItem(item)}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-[#1E3A8A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#172D6B]"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            売上確定
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            setEditingItem(item);
                            setItemModalOpen(true);
                          }}
                          className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
                          aria-label="商品編集"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingItem(item)}
                          className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-slate-300 bg-white text-red-600 hover:bg-red-50"
                          aria-label="商品削除"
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
        </section>

        {/* 確定済み売上一覧 */}
        <section className="rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-4 py-3.5 sm:px-5">
            <h2 className="text-sm font-bold text-slate-900 sm:text-base">
              この案件の確定売上一覧（{dealSales.length}件）
            </h2>
          </div>
          {dealSales.length === 0 ? (
            <p className="p-5 text-xs text-slate-500">まだ確定した売上記録はありません。</p>
          ) : (
            <div className="divide-y divide-slate-200">
              {dealSales.map((sale) => {
                const linkedItem = items.find((i) => i.id === sale.itemId);
                return (
                  <div
                    key={sale.id}
                    className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span>{formatDateJP(sale.soldDate)}</span>
                        <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-semibold text-slate-700">
                          {sale.actualChannel}
                        </span>
                        {sale.transactionId && <span>ID: {sale.transactionId}</span>}
                      </div>
                      <div className="mt-0.5 text-sm font-semibold text-slate-900">
                        {linkedItem?.name ?? '（削除済みまたは単体売上）'}
                      </div>
                      {sale.note && <p className="text-xs text-slate-500">{sale.note}</p>}
                    </div>
                    <div className="flex items-center justify-between gap-3 sm:justify-end">
                      <div className="text-right tabular-nums">
                        <div className="text-sm font-bold text-slate-900">
                          {formatYen(sale.salePrice)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          純手取 {formatYen(calculateSaleNet(sale))}（経費{' '}
                          {formatYen(sale.fee + sale.shippingCost)}）
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingSale(sale)}
                          className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50"
                          aria-label="売上編集"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingSale(sale)}
                          className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 text-red-600 hover:bg-red-50"
                          aria-label="売上削除"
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
        </section>

        <DealFormModal
          isOpen={dealModalOpen}
          onClose={() => {
            setDealModalOpen(false);
            setEditingDeal(null);
          }}
          editingDeal={editingDeal}
        />

        <ItemFormModal
          isOpen={itemModalOpen}
          onClose={() => {
            setItemModalOpen(false);
            setEditingItem(null);
          }}
          editingItem={editingItem}
          defaultDealId={selectedDeal.id}
        />

        <SaleConfirmModal
          isOpen={Boolean(saleModalItem) || Boolean(editingSale)}
          onClose={() => {
            setSaleModalItem(null);
            setEditingSale(null);
          }}
          targetItem={saleModalItem}
          editingSale={editingSale}
        />

        <ConfirmDialog
          isOpen={Boolean(deletingDeal)}
          onClose={() => setDeletingDeal(null)}
          onConfirm={async () => {
            if (!deletingDeal) return;
            await deleteDeal(deletingDeal.id);
            onSelectDealId(null);
          }}
          title="案件を削除しますか？"
          description="この案件に紐づく子商品および売上記録もあわせて削除されます。この操作は元に戻せません。"
          confirmLabel="案件を削除する"
        />

        <ConfirmDialog
          isOpen={Boolean(deletingItem)}
          onClose={() => setDeletingItem(null)}
          onConfirm={async () => {
            if (deletingItem) await deleteItem(deletingItem.id);
          }}
          title="商品を削除しますか？"
          description={`「${deletingItem?.name ?? ''}」および紐づく売上記録を削除します。`}
          confirmLabel="削除する"
        />

        <ConfirmDialog
          isOpen={Boolean(deletingSale)}
          onClose={() => setDeletingSale(null)}
          onConfirm={async () => {
            if (deletingSale) await deleteSale(deletingSale.id);
          }}
          title="売上記録を削除しますか？"
          description="この売上記録を削除し、他に売上がない場合は商品ステータスを「出品中」へ戻します。"
          confirmLabel="削除する"
        />

        <CustomerFormModal
          isOpen={Boolean(editingCustomer)}
          onClose={() => setEditingCustomer(null)}
          editingCustomer={editingCustomer}
        />

        <CustomerDetailModal
          isOpen={Boolean(detailCustomerId)}
          customerId={detailCustomerId}
          onClose={() => setDetailCustomerId(null)}
          onSelectCustomerId={(id) => setDetailCustomerId(id)}
          onOpenDealDetail={(id) => onSelectDealId(id)}
        />

        <PurchaseReceiptPrintModal
          isOpen={printModalOpen}
          onClose={() => setPrintModalOpen(false)}
          deal={selectedDeal}
          customer={customer}
          items={dealItems}
          settings={settings}
        />
      </div>
    );
  }

  // 一覧ビュー
  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            案件管理（親）
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
            訪問案件ごとの一括買取額・経費・紹介料・最終粗利を管理
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingDeal(null);
            setDealModalOpen(true);
          }}
          className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-[#1E3A8A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#172D6B]"
        >
          <Plus className="h-4 w-4" />
          新規案件を登録
        </button>
      </div>

      {/* フィルター */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap gap-1.5">
          {(['ALL', ...DEAL_STATUSES] as const).map((status) => {
            const active = statusFilter === status;
            return (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`min-h-[36px] rounded-lg border px-3 py-1 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {status === 'ALL' ? 'すべて' : status}（{statusCounts[status] ?? 0}）
              </button>
            );
          })}
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="顧客名・エリア・伝票No.で検索..."
              className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'ALL' | DealType)}
            aria-label="案件種別フィルタ"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
          >
            <option value="ALL">すべての案件種別</option>
            {DEAL_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <select
            value={channelFilter}
            onChange={(e) => setChannelFilter(e.target.value as 'ALL' | AcquisitionChannel)}
            aria-label="集客経路フィルタ"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
          >
            <option value="ALL">すべての集客経路</option>
            {ACQUISITION_CHANNELS.map((ch) => (
              <option key={ch} value={ch}>
                {ch}
              </option>
            ))}
          </select>

          <select
            value={attributeFilter}
            onChange={(e) => setAttributeFilter(e.target.value as 'ALL' | CustomerAttribute)}
            aria-label="顧客属性フィルタ"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
          >
            <option value="ALL">すべての顧客属性</option>
            {CUSTOMER_ATTRIBUTES.map((attr) => (
              <option key={attr} value={attr}>
                {attr === '法人' ? '法人元請け' : attr}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 案件リスト */}
      {filteredDeals.length === 0 ? (
        <EmptyState
          title="条件に一致する案件がありません"
          description="検索条件を変更するか、新規案件を登録してください。"
        />
      ) : (
        <div className="space-y-3">
          {filteredDeals.map((deal) => {
            const customer = customerMap.get(deal.customerId);
            const financials = calculateDealFinancials(deal, sales);
            const dealItems = items.filter((i) => i.dealId === deal.id);
            const unsoldCount = dealItems.filter(
              (i) => i.status !== '売却済' && i.status !== '処分・廃棄',
            ).length;

            return (
              <div
                key={deal.id}
                onClick={() => onSelectDealId(deal.id)}
                className="cursor-pointer rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-slate-300 hover:bg-slate-50/40 sm:p-5"
              >
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <DealStatusBadge status={deal.status} />
                      <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700">
                        {deal.dealType}
                      </span>
                      <span className="text-xs font-medium text-slate-500">
                        {formatDateJP(deal.dealDate)}
                      </span>
                      {deal.slipNo && (
                        <span className="text-xs text-slate-500">伝票 {deal.slipNo}</span>
                      )}
                    </div>
                    <div className="text-base font-bold text-slate-900">
                      {customer?.name ?? '不明顧客'}
                      {customer?.area && (
                        <span className="ml-2 text-xs font-normal text-slate-500">
                          {customer.area}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                      <span>集客：{customer?.channel ?? '-'}</span>
                      <span>
                        商品 {dealItems.length}件（未売却 {unsoldCount}件）
                      </span>
                      <span className="inline-flex items-center gap-1">
                        {deal.compliance.coolingOffChecked && deal.compliance.idVerified ? (
                          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
                        )}
                        CO・本人確認
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3 border-t border-slate-200 pt-3 lg:w-[420px] lg:border-t-0 lg:pt-0">
                    <div>
                      <div className="text-[11px] text-slate-500">買取支払</div>
                      <div className="text-sm font-semibold text-slate-800 tabular-nums">
                        {formatYen(deal.totalBuyPrice)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">累積売上</div>
                      <div className="text-sm font-semibold text-slate-800 tabular-nums">
                        {formatYen(financials.cumulativeRevenue)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[11px] text-slate-500">最終粗利</div>
                      <div
                        className={`text-sm font-bold tabular-nums sm:text-base ${
                          financials.grossProfit < 0 ? 'text-red-600' : 'text-[#1E3A8A]'
                        }`}
                      >
                        {formatSignedYen(financials.grossProfit)}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <DealFormModal
        isOpen={dealModalOpen}
        onClose={() => {
          setDealModalOpen(false);
          setEditingDeal(null);
        }}
        editingDeal={editingDeal}
        onSaved={(saved) => onSelectDealId(saved.id)}
      />
    </div>
  );
}
