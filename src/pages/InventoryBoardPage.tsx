import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Coins,
  Edit3,
  LayoutGrid,
  List,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useAppData } from '../context/AppDataContext';
import {
  ITEM_STATUSES,
  TARGET_CHANNELS,
  type Item,
  type ItemStatus,
  type TargetChannel,
} from '../types/domain';
import { calculateStagnation } from '../utils/calculations';
import { formatDateJP, formatYen } from '../utils/format';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { EmptyState } from '../components/common/EmptyState';
import { StagnationBadge } from '../components/common/StatusBadge';
import { ItemFormModal } from '../components/modals/ItemFormModal';
import { SaleConfirmModal } from '../components/modals/SaleConfirmModal';

interface InventoryBoardPageProps {
  initialAlertOnly?: boolean;
  onConsumeInitialAlertFlag?: () => void;
  onOpenDealDetail: (dealId: string) => void;
  onOpenSasageItem?: (itemId: string) => void;
}

type StatusFilterValue = 'UNSOLD' | 'ALL' | ItemStatus;

export function InventoryBoardPage({
  initialAlertOnly = false,
  onConsumeInitialAlertFlag,
  onOpenDealDetail,
  onOpenSasageItem,
}: InventoryBoardPageProps) {
  const { customers, deals, items, saveItem, deleteItem } = useAppData();

  const [channelFilter, setChannelFilter] = useState<'ALL' | TargetChannel>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilterValue>('UNSOLD');
  const [alertOnly, setAlertOnly] = useState(initialAlertOnly);
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'card' | 'table'>('card');

  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Item | null>(null);
  const [deletingItem, setDeletingItem] = useState<Item | null>(null);

  const [saleTargetItem, setSaleTargetItem] = useState<Item | null>(null);
  const [poolSaleOpen, setPoolSaleOpen] = useState(false);

  useEffect(() => {
    if (initialAlertOnly) {
      setAlertOnly(true);
      setStatusFilter('UNSOLD');
      onConsumeInitialAlertFlag?.();
    }
  }, [initialAlertOnly, onConsumeInitialAlertFlag]);

  const dealMap = useMemo(() => new Map(deals.map((d) => [d.id, d])), [deals]);
  const customerMap = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);

  const activeItemsForCounts = useMemo(
    () =>
      items.filter((item) => {
        if (statusFilter === 'UNSOLD') {
          return item.status !== '売却済' && item.status !== '処分・廃棄';
        }
        if (statusFilter === 'ALL') return true;
        return item.status === statusFilter;
      }),
    [items, statusFilter],
  );

  const channelCounts = useMemo(() => {
    const map: Record<string, number> = { ALL: activeItemsForCounts.length };
    for (const ch of TARGET_CHANNELS) map[ch] = 0;
    for (const item of activeItemsForCounts) {
      map[item.targetChannel] = (map[item.targetChannel] ?? 0) + 1;
    }
    return map;
  }, [activeItemsForCounts]);

  const totalAlertCount = useMemo(
    () => items.filter((it) => calculateStagnation(it).alertLevel !== 'none').length,
    [items],
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items
      .map((item) => ({
        item,
        stagnation: calculateStagnation(item),
      }))
      .filter(({ item, stagnation }) => {
        if (statusFilter === 'UNSOLD') {
          if (item.status === '売却済' || item.status === '処分・廃棄') return false;
        } else if (statusFilter !== 'ALL' && item.status !== statusFilter) {
          return false;
        }

        if (channelFilter !== 'ALL' && item.targetChannel !== channelFilter) return false;
        if (alertOnly && stagnation.alertLevel === 'none') return false;

        if (!q) return true;
        const deal = item.dealId ? dealMap.get(item.dealId) : undefined;
        const cust = deal ? customerMap.get(deal.customerId) : undefined;
        return (
          item.name.toLowerCase().includes(q) ||
          item.kobutsuCategory.toLowerCase().includes(q) ||
          item.storageLocation.toLowerCase().includes(q) ||
          item.staffInstruction.toLowerCase().includes(q) ||
          (cust?.name ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const rank = (lvl: string) =>
          lvl === 'danger' ? 0 : lvl === 'warning' ? 1 : lvl === 'caution' ? 2 : 3;
        const diff = rank(a.stagnation.alertLevel) - rank(b.stagnation.alertLevel);
        if (diff !== 0) return diff;
        return b.item.acquiredDate.localeCompare(a.item.acquiredDate);
      });
  }, [alertOnly, channelFilter, customerMap, dealMap, items, searchQuery, statusFilter]);

  const getParentLabel = (item: Item): string => {
    if (!item.dealId) return '雑品プール';
    const deal = dealMap.get(item.dealId);
    const cust = deal ? customerMap.get(deal.customerId) : undefined;
    return cust ? `${cust.name}（${deal?.slipNo || formatDateJP(deal?.dealDate ?? '')}）` : '案件紐づけ';
  };

  return (
    <div className="space-y-5">
      {/* ヘッダー */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            出口振り分け・在庫ボード
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
            ワンタップで予定出口・ステータス変更、売上確定、雑品プール売上の計上を実行
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPoolSaleOpen(true)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#1E3A8A] bg-white px-3.5 py-2 text-xs font-semibold text-[#1E3A8A] hover:bg-blue-50 sm:text-sm"
          >
            <Coins className="h-4 w-4" />
            雑品プール売上登録
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingItem(null);
              setItemModalOpen(true);
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#172D6B] sm:text-sm"
          >
            <Plus className="h-4 w-4" />
            商品・雑品追加
          </button>
        </div>
      </div>

      {/* フィルターバー */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap gap-1.5">
          {(['ALL', ...TARGET_CHANNELS] as const).map((ch) => {
            const active = channelFilter === ch;
            return (
              <button
                key={ch}
                type="button"
                onClick={() => setChannelFilter(ch)}
                className={`min-h-[36px] rounded-lg border px-3 py-1 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {ch === 'ALL' ? '全出口' : ch}（{channelCounts[ch] ?? 0}）
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="品名・顧客名・保管場所・指示メモを検索..."
              className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilterValue)}
              aria-label="ステータス絞り込み"
              className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 focus:border-[#1E3A8A] focus:outline-none sm:text-sm"
            >
              <option value="UNSOLD">未売却のみ</option>
              <option value="ALL">すべてのステータス</option>
              {ITEM_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}のみ
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setAlertOnly((v) => !v)}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                alertOnly
                  ? 'border-amber-400 bg-amber-50 text-amber-900'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
              滞留アラート（{totalAlertCount}）
            </button>

            <div className="hidden rounded-lg border border-slate-300 bg-white p-0.5 sm:inline-flex">
              <button
                type="button"
                onClick={() => setViewMode('card')}
                className={`flex h-8 w-8 items-center justify-center rounded-md ${
                  viewMode === 'card' ? 'bg-[#1E3A8A] text-white' : 'text-slate-600'
                }`}
                aria-label="カード表示"
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`flex h-8 w-8 items-center justify-center rounded-md ${
                  viewMode === 'table' ? 'bg-[#1E3A8A] text-white' : 'text-slate-600'
                }`}
                aria-label="テーブル表示"
              >
                <List className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* コンテンツ */}
      {filteredItems.length === 0 ? (
        <EmptyState
          title="条件に一致する商品がありません"
          description="ステータスや予定出口フィルタを切り替えてご確認ください。"
        />
      ) : viewMode === 'table' ? (
        <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white sm:block">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
              <tr>
                <th className="px-4 py-3">品名 / 案件</th>
                <th className="px-3 py-3">区分・ランク</th>
                <th className="px-3 py-3">滞留 / 仕入日</th>
                <th className="px-3 py-3">予定出口</th>
                <th className="px-3 py-3">ステータス</th>
                <th className="px-4 py-3 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredItems.map(({ item, stagnation }) => (
                <tr key={item.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{item.name}</div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      {item.dealId ? (
                        <button
                          type="button"
                          onClick={() => item.dealId && onOpenDealDetail(item.dealId)}
                          className="text-[#1E3A8A] hover:underline"
                        >
                          {getParentLabel(item)}
                        </button>
                      ) : (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-700">
                          雑品プール
                        </span>
                      )}
                      {item.storageLocation && ` ・ 保管: ${item.storageLocation}`}
                    </div>
                  </td>
                  <td className="px-3 py-3 text-xs text-slate-700">
                    <div>{item.kobutsuCategory}</div>
                    <div className="text-slate-500">
                      {item.unitType}（{item.quantityOrWeight}） / ランク{item.conditionRank}
                    </div>
                  </td>
                  <td className="px-3 py-3 text-xs">
                    <div className="text-slate-700">{formatDateJP(item.acquiredDate)}</div>
                    {stagnation.days !== null && (
                      <div className="mt-0.5">
                        <StagnationBadge info={stagnation} />
                        {stagnation.alertLevel === 'none' && (
                          <span className="text-[11px] text-slate-500">{stagnation.days}日経過</span>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    <select
                      value={item.targetChannel}
                      onChange={(e) =>
                        saveItem({ ...item, targetChannel: e.target.value as TargetChannel })
                      }
                      className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-medium text-slate-800"
                    >
                      {TARGET_CHANNELS.map((ch) => (
                        <option key={ch} value={ch}>
                          {ch}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-3 py-3">
                    <select
                      value={item.status}
                      onChange={(e) =>
                        saveItem({ ...item, status: e.target.value as ItemStatus })
                      }
                      className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-semibold text-slate-800"
                    >
                      {ITEM_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      {onOpenSasageItem && item.status !== '売却済' && item.status !== '処分・廃棄' && (
                        <button
                          type="button"
                          onClick={() => onOpenSasageItem(item.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-semibold text-[#1E3A8A] hover:bg-blue-50"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          AI出品
                        </button>
                      )}
                      {item.status !== '処分・廃棄' && (
                        <button
                          type="button"
                          onClick={() => setSaleTargetItem(item)}
                          className="rounded-lg bg-[#1E3A8A] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#172D6B]"
                        >
                          売上確定
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setEditingItem(item);
                          setItemModalOpen(true);
                        }}
                        className="rounded-lg border border-slate-300 p-1.5 text-slate-600 hover:bg-slate-50"
                        aria-label="編集"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingItem(item)}
                        className="rounded-lg border border-slate-300 p-1.5 text-red-600 hover:bg-red-50"
                        aria-label="削除"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {/* カード表示（スマホでは常にカード、PCではviewMode==='card'時） */}
      {filteredItems.length > 0 && (
        <div
          className={`grid gap-3 md:grid-cols-2 xl:grid-cols-3 ${
            viewMode === 'table' ? 'sm:hidden' : ''
          }`}
        >
          {filteredItems.map(({ item, stagnation }) => (
            <div
              key={item.id}
              className={`flex flex-col justify-between rounded-xl border bg-white p-4 ${
                stagnation.alertLevel === 'danger' || stagnation.alertLevel === 'warning'
                  ? 'border-red-200'
                  : stagnation.alertLevel === 'caution'
                    ? 'border-amber-300'
                    : 'border-slate-200'
              }`}
            >
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                      {item.kobutsuCategory}
                    </span>
                    <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-slate-600">
                      {item.unitType} {item.quantityOrWeight}
                    </span>
                    <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-semibold text-slate-700">
                      {item.conditionRank}
                    </span>
                  </div>
                  <StagnationBadge info={stagnation} />
                </div>

                <div>
                  <h3 className="text-sm font-bold leading-snug text-slate-900 sm:text-base">
                    {item.name}
                  </h3>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500">
                    {item.dealId ? (
                      <button
                        type="button"
                        onClick={() => item.dealId && onOpenDealDetail(item.dealId)}
                        className="font-medium text-[#1E3A8A] hover:underline"
                      >
                        {getParentLabel(item)}
                      </button>
                    ) : (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700">
                        雑品プール
                      </span>
                    )}
                    <span>仕入 {formatDateJP(item.acquiredDate)}</span>
                    {stagnation.days !== null && stagnation.alertLevel === 'none' && (
                      <span>{stagnation.days}日経過</span>
                    )}
                  </div>
                </div>

                {(item.storageLocation ||
                  item.allocatedBuyPrice !== null ||
                  item.assignee ||
                  item.shippingSize) && (
                  <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-600">
                    {item.storageLocation && <span>保管：{item.storageLocation}</span>}
                    {item.allocatedBuyPrice !== null && (
                      <span className="tabular-nums">
                        配賦仕入：{formatYen(item.allocatedBuyPrice)}
                      </span>
                    )}
                    {item.assignee && (
                      <span>
                        担当：{item.assignee}
                        {typeof item.prepMinutes === 'number' ? `(${item.prepMinutes}分)` : ''}
                      </span>
                    )}
                    {item.shippingSize && <span>配送：{item.shippingSize}</span>}
                  </div>
                )}

                {item.staffInstruction && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-700">
                    {item.staffInstruction}
                  </div>
                )}
              </div>

              <div className="mt-3 space-y-2 border-t border-slate-200 pt-3">
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={item.targetChannel}
                    onChange={(e) =>
                      saveItem({ ...item, targetChannel: e.target.value as TargetChannel })
                    }
                    aria-label={`${item.name}の予定出口`}
                    className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-[#1E3A8A] focus:outline-none"
                  >
                    {TARGET_CHANNELS.map((ch) => (
                      <option key={ch} value={ch}>
                        {ch}
                      </option>
                    ))}
                  </select>

                  <select
                    value={item.status}
                    onChange={(e) =>
                      saveItem({ ...item, status: e.target.value as ItemStatus })
                    }
                    aria-label={`${item.name}のステータス`}
                    className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 focus:border-[#1E3A8A] focus:outline-none"
                  >
                    {ITEM_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  {onOpenSasageItem && item.status !== '売却済' && item.status !== '処分・廃棄' && (
                    <button
                      type="button"
                      onClick={() => onOpenSasageItem(item.id)}
                      className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-[#1E3A8A] hover:bg-blue-50"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      AI出品
                    </button>
                  )}
                  {item.status !== '処分・廃棄' && (
                    <button
                      type="button"
                      onClick={() => setSaleTargetItem(item)}
                      className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#1E3A8A] px-3 text-xs font-semibold text-white hover:bg-[#172D6B]"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      売上確定
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setEditingItem(item);
                      setItemModalOpen(true);
                    }}
                    className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
                    aria-label="編集"
                  >
                    <Edit3 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeletingItem(item)}
                    className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-300 bg-white text-red-600 hover:bg-red-50"
                    aria-label="削除"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <ItemFormModal
        isOpen={itemModalOpen}
        onClose={() => {
          setItemModalOpen(false);
          setEditingItem(null);
        }}
        editingItem={editingItem}
      />

      <SaleConfirmModal
        isOpen={Boolean(saleTargetItem)}
        onClose={() => setSaleTargetItem(null)}
        targetItem={saleTargetItem}
      />

      <SaleConfirmModal
        isOpen={poolSaleOpen}
        onClose={() => setPoolSaleOpen(false)}
        poolMode
      />

      <ConfirmDialog
        isOpen={Boolean(deletingItem)}
        onClose={() => setDeletingItem(null)}
        onConfirm={async () => {
          if (deletingItem) await deleteItem(deletingItem.id);
        }}
        title="商品を削除しますか？"
        description={`「${deletingItem?.name ?? ''}」および紐づく売上データを削除します。`}
        confirmLabel="削除する"
      />
    </div>
  );
}
