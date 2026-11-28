import React, { useEffect, useState } from 'react';
import { useAppData } from '../../context/AppDataContext';
import {
  FLOOR_PRICE_CATEGORIES,
  FLOOR_PRICE_UNIT_TYPES,
  type FloorPriceCategory,
  type FloorPriceItem,
  type FloorPriceUnitType,
} from '../../types/domain';
import { generateId } from '../../utils/format';
import { CurrencyInput } from '../common/CurrencyInput';
import { Modal } from '../common/Modal';

interface FloorPriceFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingItem?: FloorPriceItem | null;
}

const DESTINATION_PRESETS = [
  '浜屋',
  'スクラップ屋',
  '貿易ヤード',
  'ゲーム業販',
  'PC専門業販',
  '業販（輸出）',
];

export function FloorPriceFormModal({
  isOpen,
  onClose,
  editingItem = null,
}: FloorPriceFormModalProps) {
  const { saveFloorPrice } = useAppData();

  const [name, setName] = useState('');
  const [category, setCategory] = useState<FloorPriceCategory>('エアコン・空調');
  const [destination, setDestination] = useState('浜屋');
  const [unitType, setUnitType] = useState<FloorPriceUnitType>('個');
  const [unitPrice, setUnitPrice] = useState(0);
  const [conditionNote, setConditionNote] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (editingItem) {
      setName(editingItem.name);
      setCategory(editingItem.category);
      setDestination(editingItem.destination);
      setUnitType(editingItem.unitType);
      setUnitPrice(editingItem.unitPrice);
      setConditionNote(editingItem.conditionNote);
    } else {
      setName('');
      setCategory('エアコン・空調');
      setDestination('浜屋');
      setUnitType('個');
      setUnitPrice(0);
      setConditionNote('');
    }
    setError('');
  }, [editingItem, isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('品目名を入力してください。');
      return;
    }
    if (!destination.trim()) {
      setError('持ち込み先を入力してください。');
      return;
    }
    if (unitPrice <= 0) {
      setError('最低買取単価は1円以上を入力してください。');
      return;
    }

    setSubmitting(true);
    try {
      const payload: FloorPriceItem = {
        id: editingItem?.id ?? generateId('fp'),
        name: name.trim(),
        category,
        destination: destination.trim(),
        unitType,
        unitPrice,
        conditionNote: conditionNote.trim(),
        updatedAt: new Date().toISOString(),
      };
      await saveFloorPrice(payload);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={editingItem ? '最低保証単価マスタを編集' : '新規 最低保証単価を追加'}
      subtitle="現場での下限ラインを即確認できるよう持ち込み先と単価を登録します"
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
              品目名 <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例：ルームエアコン 100V / ピカ銅（特号銅線）"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">カテゴリ</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as FloorPriceCategory)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
            >
              {FLOOR_PRICE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">単価単位</label>
            <div className="grid grid-cols-2 gap-2">
              {FLOOR_PRICE_UNIT_TYPES.map((unit) => (
                <button
                  key={unit}
                  type="button"
                  onClick={() => setUnitType(unit)}
                  className={`min-h-[42px] rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                    unitType === unit
                      ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  円 / {unit}
                </button>
              ))}
            </div>
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              持ち込み先・処分ルート <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              placeholder="例：浜屋 / スクラップ屋 / 貿易ヤード"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {DESTINATION_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setDestination(preset)}
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                    destination === preset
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
              最低保証単価（円 / {unitType}） <span className="text-red-600">*</span>
            </label>
            <CurrencyInput value={unitPrice} onChange={setUnitPrice} />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              買取条件・注意点メモ
            </label>
            <textarea
              rows={2}
              value={conditionNote}
              onChange={(e) => setConditionNote(e.target.value)}
              placeholder="例：リモコンなし減額なし・年式制限・プラグ切り落とし推奨など"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>
        </div>
      </form>
    </Modal>
  );
}
