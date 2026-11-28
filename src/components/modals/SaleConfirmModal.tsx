import React, { useEffect, useMemo, useState } from 'react';
import { useAppData } from '../../context/AppDataContext';
import {
  ACTUAL_CHANNELS,
  type ActualChannel,
  type Item,
  type Sale,
} from '../../types/domain';
import {
  calculateDealFinancials,
  guessDefaultActualChannel,
} from '../../utils/calculations';
import { formatSignedYen, formatYen, generateId, todayISO } from '../../utils/format';
import { CurrencyInput } from '../common/CurrencyInput';
import { Modal } from '../common/Modal';

interface SaleConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetItem?: Item | null;
  editingSale?: Sale | null;
  poolMode?: boolean;
}

export function SaleConfirmModal({
  isOpen,
  onClose,
  targetItem = null,
  editingSale = null,
  poolMode = false,
}: SaleConfirmModalProps) {
  const { deals, sales, getCustomerById, getDealById, getItemById, saveSale } = useAppData();

  const [soldDate, setSoldDate] = useState(todayISO());
  const [actualChannel, setActualChannel] = useState<ActualChannel>('ヤフオク');
  const [salePrice, setSalePrice] = useState(0);
  const [fee, setFee] = useState(0);
  const [shippingCost, setShippingCost] = useState(0);
  const [transactionId, setTransactionId] = useState('');
  const [note, setNote] = useState('');
  const [markItemAsSold, setMarkItemAsSold] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const effectiveItem = useMemo(() => {
    if (targetItem) return targetItem;
    if (editingSale?.itemId) return getItemById(editingSale.itemId) ?? null;
    return null;
  }, [editingSale, getItemById, targetItem]);

  const effectiveDealId = editingSale
    ? editingSale.dealId
    : poolMode
      ? null
      : (effectiveItem?.dealId ?? null);

  const parentDeal = getDealById(effectiveDealId);
  const parentCustomer = parentDeal ? getCustomerById(parentDeal.customerId) : undefined;

  useEffect(() => {
    if (!isOpen) return;
    if (editingSale) {
      setSoldDate(editingSale.soldDate);
      setActualChannel(editingSale.actualChannel);
      setSalePrice(editingSale.salePrice);
      setFee(editingSale.fee);
      setShippingCost(editingSale.shippingCost);
      setTransactionId(editingSale.transactionId);
      setNote(editingSale.note);
      setMarkItemAsSold(false);
    } else if (poolMode || !targetItem) {
      setSoldDate(todayISO());
      setActualChannel('浜屋・スクラップ');
      setSalePrice(0);
      setFee(0);
      setShippingCost(0);
      setTransactionId('');
      setNote('雑品プールまとめ搬入・月次売上');
      setMarkItemAsSold(false);
    } else {
      setSoldDate(todayISO());
      setActualChannel(guessDefaultActualChannel(targetItem.targetChannel));
      setSalePrice(0);
      setFee(0);
      setShippingCost(0);
      setTransactionId('');
      setNote('');
      setMarkItemAsSold(true);
    }
    setError('');
  }, [editingSale, isOpen, poolMode, targetItem]);

  const netAmount = salePrice - fee - shippingCost;

  const projectedDealProfit = useMemo(() => {
    if (!parentDeal) return null;
    const simulatedSale: Sale = {
      id: editingSale?.id ?? '__preview__',
      itemId: effectiveItem?.id ?? null,
      dealId: parentDeal.id,
      soldDate,
      actualChannel,
      salePrice,
      fee,
      shippingCost,
      transactionId,
      note,
      createdAt: '',
    };
    const nextSales = editingSale
      ? sales.map((s) => (s.id === editingSale.id ? simulatedSale : s))
      : [...sales, simulatedSale];
    return calculateDealFinancials(parentDeal, nextSales);
  }, [
    actualChannel,
    editingSale,
    effectiveItem?.id,
    fee,
    note,
    parentDeal,
    salePrice,
    sales,
    shippingCost,
    soldDate,
    transactionId,
  ]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (salePrice <= 0) {
      setError('税込売価は1円以上を入力してください。');
      return;
    }

    setSubmitting(true);
    try {
      const payload: Sale = {
        id: editingSale?.id ?? generateId('sale'),
        itemId: editingSale ? editingSale.itemId : poolMode ? null : (effectiveItem?.id ?? null),
        dealId: effectiveDealId,
        soldDate: soldDate || todayISO(),
        actualChannel,
        salePrice,
        fee,
        shippingCost,
        transactionId: transactionId.trim(),
        note: note.trim(),
        createdAt: editingSale?.createdAt ?? new Date().toISOString(),
      };
      await saveSale(payload, {
        markItemAsSold: !editingSale && !poolMode && markItemAsSold && Boolean(payload.itemId),
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const title = editingSale
    ? '売上記録を編集'
    : poolMode || !effectiveItem
      ? '雑品プール売上を登録（案件紐づけなし）'
      : '売上を確定する';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      subtitle={
        effectiveItem
          ? `対象商品：${effectiveItem.name}（${parentCustomer ? parentCustomer.name : '雑品プール'}）`
          : '複数現場の雑品・非鉄スクラップ等の月次加算売上を登録します'
      }
      size="lg"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            キャンセル
          </button>
          <button
            type="submit"
            form="sale-confirm-form"
            disabled={submitting}
            className="min-h-[42px] rounded-lg bg-[#1E3A8A] px-5 py-2 text-sm font-semibold text-white hover:bg-[#172D6B] disabled:opacity-60"
          >
            {editingSale ? '売上を更新' : '売上を確定'}
          </button>
        </>
      }
    >
      <form id="sale-confirm-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
            {error}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">売却日</label>
            <input
              type="date"
              value={soldDate}
              onChange={(e) => setSoldDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">実売販路</label>
            <select
              value={actualChannel}
              onChange={(e) => setActualChannel(e.target.value as ActualChannel)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
            >
              {ACTUAL_CHANNELS.map((ch) => (
                <option key={ch} value={ch}>
                  {ch}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              税込売価 <span className="text-red-600">*</span>
            </label>
            <CurrencyInput value={salePrice} onChange={setSalePrice} />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              販売手数料・市場手数料
            </label>
            <CurrencyInput value={fee} onChange={setFee} />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              送料・市場参加費按分
            </label>
            <CurrencyInput value={shippingCost} onChange={setShippingCost} />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              取引ID / 市場明細No.
            </label>
            <input
              type="text"
              value={transactionId}
              onChange={(e) => setTransactionId(e.target.value)}
              placeholder="例：YA-10293847 / HY-011"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">備考メモ</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="山の一部売却、落札状況、搬入計量内容など"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>
        </div>

        {!editingSale && !poolMode && effectiveItem && (
          <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
            <input
              type="checkbox"
              checked={markItemAsSold}
              onChange={(e) => setMarkItemAsSold(e.target.checked)}
              className="h-4 w-4 accent-[#1E3A8A]"
            />
            <span className="font-medium text-slate-800">
              商品ステータスを「売却済」へ更新する（山の一部売却時はチェックを外す）
            </span>
          </label>
        )}

        {/* リアルタイム収支プレビュー */}
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <div className="text-xs text-slate-500">この売上の純手取額（売価 − 手数料 − 送料）</div>
              <div
                className={`mt-0.5 text-lg font-bold tabular-nums ${
                  netAmount < 0 ? 'text-red-600' : 'text-slate-900'
                }`}
              >
                {formatYen(netAmount)}
              </div>
            </div>
            {projectedDealProfit && parentDeal && (
              <div className="sm:border-l sm:border-slate-200 sm:pl-4">
                <div className="text-xs text-slate-500">
                  反映後の親案件 最終粗利（{deals.find((d) => d.id === parentDeal.id)?.slipNo || '伝票なし'}）
                </div>
                <div
                  className={`mt-0.5 text-lg font-bold tabular-nums ${
                    projectedDealProfit.grossProfit < 0 ? 'text-red-600' : 'text-[#1E3A8A]'
                  }`}
                >
                  {formatSignedYen(projectedDealProfit.grossProfit)}
                </div>
                <div className="text-[11px] text-slate-500 tabular-nums">
                  累積売上 {formatYen(projectedDealProfit.cumulativeRevenue)} / 買取{' '}
                  {formatYen(parentDeal.totalBuyPrice)}
                </div>
              </div>
            )}
          </div>
        </div>
      </form>
    </Modal>
  );
}
