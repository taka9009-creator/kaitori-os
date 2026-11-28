import React, { useEffect, useState } from 'react';
import { useAppData } from '../../context/AppDataContext';
import {
  CONDITION_RANKS,
  ITEM_STATUSES,
  KOBUTSU_CATEGORIES,
  TARGET_CHANNELS,
  UNIT_TYPES,
  type ConditionRank,
  type Item,
  type ItemStatus,
  type KobutsuCategory,
  type TargetChannel,
  type UnitType,
} from '../../types/domain';
import { formatDateJP, generateId, todayISO } from '../../utils/format';
import { CurrencyInput } from '../common/CurrencyInput';
import { Modal } from '../common/Modal';

interface ItemFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingItem?: Item | null;
  defaultDealId?: string | null;
  onSaved?: (item: Item) => void;
}

export function ItemFormModal({
  isOpen,
  onClose,
  editingItem,
  defaultDealId = null,
  onSaved,
}: ItemFormModalProps) {
  const { deals, getCustomerById, saveItem } = useAppData();

  const [dealId, setDealId] = useState<string | null>(defaultDealId);
  const [name, setName] = useState('');
  const [kobutsuCategory, setKobutsuCategory] = useState<KobutsuCategory>('道具類');
  const [unitType, setUnitType] = useState<UnitType>('単品');
  const [quantityOrWeight, setQuantityOrWeight] = useState('1点');
  const [conditionRank, setConditionRank] = useState<ConditionRank>('B');
  const [targetChannel, setTargetChannel] = useState<TargetChannel>('ネット単品');
  const [status, setStatus] = useState<ItemStatus>('未仕分け');
  const [allocatedBuyPrice, setAllocatedBuyPrice] = useState<number | null>(null);
  const [staffInstruction, setStaffInstruction] = useState('');
  const [storageLocation, setStorageLocation] = useState('');
  const [acquiredDate, setAcquiredDate] = useState(todayISO());
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (editingItem) {
      setDealId(editingItem.dealId);
      setName(editingItem.name);
      setKobutsuCategory(editingItem.kobutsuCategory);
      setUnitType(editingItem.unitType);
      setQuantityOrWeight(editingItem.quantityOrWeight);
      setConditionRank(editingItem.conditionRank);
      setTargetChannel(editingItem.targetChannel);
      setStatus(editingItem.status);
      setAllocatedBuyPrice(editingItem.allocatedBuyPrice);
      setStaffInstruction(editingItem.staffInstruction);
      setStorageLocation(editingItem.storageLocation);
      setAcquiredDate(editingItem.acquiredDate);
    } else {
      setDealId(defaultDealId ?? null);
      setName('');
      setKobutsuCategory('道具類');
      setUnitType('単品');
      setQuantityOrWeight('1点');
      setConditionRank('B');
      setTargetChannel('ネット単品');
      setStatus('未仕分け');
      setAllocatedBuyPrice(null);
      setStaffInstruction('');
      setStorageLocation('');
      const linkedDeal = defaultDealId ? deals.find((d) => d.id === defaultDealId) : undefined;
      setAcquiredDate(linkedDeal?.dealDate ?? todayISO());
    }
    setError('');
  }, [deals, defaultDealId, editingItem, isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('品名または「〇〇山」の名称を入力してください。');
      return;
    }

    setSubmitting(true);
    try {
      const payload: Item = {
        ...(editingItem ?? {}),
        id: editingItem?.id ?? generateId('item'),
        dealId: dealId || null,
        name: name.trim(),
        kobutsuCategory,
        unitType,
        quantityOrWeight: quantityOrWeight.trim() || '1点',
        conditionRank,
        targetChannel,
        status,
        allocatedBuyPrice,
        staffInstruction: staffInstruction.trim(),
        storageLocation: storageLocation.trim(),
        acquiredDate: acquiredDate || todayISO(),
        createdAt: editingItem?.createdAt ?? new Date().toISOString(),
      };
      const saved = await saveItem(payload);
      onSaved?.(saved);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={editingItem ? '商品・山データを編集' : '新規 商品・山を追加'}
      subtitle="親案件への紐づけ、または案件紐づけなしの雑品プールとして登録できます"
      size="xl"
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
            form="item-form"
            disabled={submitting}
            className="min-h-[42px] rounded-lg bg-[#1E3A8A] px-5 py-2 text-sm font-semibold text-white hover:bg-[#172D6B] disabled:opacity-60"
          >
            {editingItem ? '変更を保存' : '商品を追加'}
          </button>
        </>
      }
    >
      <form id="item-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
            {error}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              紐づけ案件（親）
            </label>
            <select
              value={dealId ?? ''}
              onChange={(e) => setDealId(e.target.value ? e.target.value : null)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
            >
              <option value="">雑品プール（案件紐づけなし）</option>
              {deals.map((d) => {
                const cust = getCustomerById(d.customerId);
                return (
                  <option key={d.id} value={d.id}>
                    {formatDateJP(d.dealDate)} | {cust?.name ?? '不明顧客'}（{d.dealType} / 伝票
                    {d.slipNo || '-'}）
                  </option>
                );
              })}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              品名または「〇〇山」 <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例：Nikon F3 ボディ / 和食器・陶器まとめ山"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              古物13区分
            </label>
            <select
              value={kobutsuCategory}
              onChange={(e) => setKobutsuCategory(e.target.value as KobutsuCategory)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
            >
              {KOBUTSU_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">単位区分</label>
              <select
                value={unitType}
                onChange={(e) => setUnitType(e.target.value as UnitType)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
              >
                {UNIT_TYPES.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                数量 / 重量
              </label>
              <input
                type="text"
                value={quantityOrWeight}
                onChange={(e) => setQuantityOrWeight(e.target.value)}
                placeholder="1点 / 3箱 / 45kg"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">予定出口</label>
            <select
              value={targetChannel}
              onChange={(e) => setTargetChannel(e.target.value as TargetChannel)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
            >
              {TARGET_CHANNELS.map((ch) => (
                <option key={ch} value={ch}>
                  {ch}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">ステータス</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as ItemStatus)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
            >
              {ITEM_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">状態ランク</label>
            <div className="grid grid-cols-6 gap-1">
              {CONDITION_RANKS.map((rank) => (
                <button
                  key={rank}
                  type="button"
                  onClick={() => setConditionRank(rank)}
                  className={`min-h-[40px] rounded-lg border text-xs font-bold transition-colors ${
                    conditionRank === rank
                      ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {rank}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              個別仕入配賦額（任意・空欄可）
            </label>
            <CurrencyInput
              value={allocatedBuyPrice}
              allowEmpty
              placeholder="未入力可"
              onChange={() => {}}
              onChangeNullable={setAllocatedBuyPrice}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">保管場所</label>
            <input
              type="text"
              value={storageLocation}
              onChange={(e) => setStorageLocation(e.target.value)}
              placeholder="例：倉庫A-2 / パート棚B"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              仕入日（滞留計算起算日）
            </label>
            <input
              type="date"
              value={acquiredDate}
              onChange={(e) => setAcquiredDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              パート向け指示メモ（開始価格・下限価格・注意点）
            </label>
            <textarea
              rows={2}
              value={staffInstruction}
              onChange={(e) => setStaffInstruction(e.target.value)}
              placeholder="例：開始19,800円 / 下限14,000円。付属品ケーブル欠品記載。"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>
        </div>
      </form>
    </Modal>
  );
}
