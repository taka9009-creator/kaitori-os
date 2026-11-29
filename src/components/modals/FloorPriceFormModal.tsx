import React, { useEffect, useState } from 'react';
import { useAppData } from '../../context/AppDataContext';
import {
  PRICE_MASTER_CATEGORIES,
  PRICE_MASTER_UNIT_TYPES,
  type PriceMasterItem,
  type PriceMasterUnitType,
} from '../../types/domain';
import { generateId } from '../../utils/format';
import { CurrencyInput } from '../common/CurrencyInput';
import { Modal } from '../common/Modal';

interface FloorPriceFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingItem?: PriceMasterItem | null;
}

const BUYER_PRESETS = [
  '浜屋',
  '地元スクラップ',
  '貿易ヤード',
  '古物市場',
  'ゲーム業販',
  'PC専門業販',
  '地金業販',
];

export function FloorPriceFormModal({
  isOpen,
  onClose,
  editingItem = null,
}: FloorPriceFormModalProps) {
  const { savePriceMaster } = useAppData();

  const [name, setName] = useState('');
  const [category, setCategory] = useState<string>(PRICE_MASTER_CATEGORIES[0]);
  const [buyerName, setBuyerName] = useState('浜屋');
  const [unitType, setUnitType] = useState<PriceMasterUnitType>('台');
  const [unitPrice, setUnitPrice] = useState(0);
  const [conditionNote, setConditionNote] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (editingItem) {
      setName(editingItem.name);
      setCategory(editingItem.category);
      setBuyerName(editingItem.buyerName);
      setUnitType(editingItem.unitType);
      setUnitPrice(editingItem.unitPrice);
      setConditionNote(editingItem.conditionNote);
    } else {
      setName('');
      setCategory(PRICE_MASTER_CATEGORIES[0]);
      setBuyerName('浜屋');
      setUnitType('台');
      setUnitPrice(0);
      setConditionNote('');
    }
    setError('');
  }, [editingItem, isOpen]);

  const categoryOptions = Array.from(
    new Set([
      ...PRICE_MASTER_CATEGORIES,
      ...(category && !(PRICE_MASTER_CATEGORIES as readonly string[]).includes(category)
        ? [category]
        : []),
    ]),
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('品目名を入力してください。');
      return;
    }
    if (!buyerName.trim()) {
      setError('持ち込み先業者名を入力してください。');
      return;
    }
    if (unitPrice <= 0) {
      setError('最低保証単価は1円以上を入力してください。');
      return;
    }

    setSubmitting(true);
    try {
      const payload: PriceMasterItem = {
        id: editingItem?.id ?? generateId('pm'),
        category: category.trim() || PRICE_MASTER_CATEGORIES[0],
        name: name.trim(),
        conditionNote: conditionNote.trim(),
        unitPrice,
        unitType,
        buyerName: buyerName.trim(),
        updatedAt: new Date().toISOString(),
      };
      await savePriceMaster(payload);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={editingItem ? '最低保証価格マスタを編集' : '新規 最低保証価格マスタを追加'}
      subtitle="現場での下限ラインを即確認できるよう持ち込み先業者・単位・単価を登録します"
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
            form="floor-price-form"
            disabled={submitting}
            className="min-h-[42px] rounded-lg bg-[#1E3A8A] px-5 py-2 text-sm font-semibold text-white hover:bg-[#172D6B] disabled:opacity-60"
          >
            {editingItem ? '変更を保存' : 'マスタに登録'}
          </button>
        </>
      }
    >
      <form id="floor-price-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
            {error}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              品名 <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例：エアコン R410A/R32 100V 上・リモコン付 / 銅線ピカ線"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">カテゴリ</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
            >
              {categoryOptions.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">単価単位</label>
            <div className="grid grid-cols-4 gap-1.5">
              {PRICE_MASTER_UNIT_TYPES.map((unit) => (
                <button
                  key={unit}
                  type="button"
                  onClick={() => setUnitType(unit)}
                  className={`min-h-[42px] rounded-lg border px-2 py-2 text-xs font-semibold transition-colors ${
                    unitType === unit
                      ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  円/{unit}
                </button>
              ))}
            </div>
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              持ち込み先業者名 <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              value={buyerName}
              onChange={(e) => setBuyerName(e.target.value)}
              placeholder="例：浜屋 / 地元スクラップ / 古物市場"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {BUYER_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setBuyerName(preset)}
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                    buyerName === preset
                      ? 'border-[#1E3A8A] bg-blue-50 text-[#1E3A8A]'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              最低保証単価（税込・円 / {unitType}） <span className="text-red-600">*</span>
            </label>
            <CurrencyInput value={unitPrice} onChange={setUnitPrice} />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              条件メモ（年式・メーカー・付属品・欠品減額など）
            </label>
            <textarea
              rows={2}
              value={conditionNote}
              onChange={(e) => setConditionNote(e.target.value)}
              placeholder="例：リモコンなし-500円・製造7年以内・プラグ切り落とし推奨など"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>
        </div>
      </form>
    </Modal>
  );
}
