import React, { useEffect, useState } from 'react';
import { useAppData } from '../../context/AppDataContext';
import {
  ACQUISITION_CHANNELS,
  CUSTOMER_ATTRIBUTES,
  CUSTOMER_TYPES,
  type AcquisitionChannel,
  type Customer,
  type CustomerAttribute,
  type CustomerType,
} from '../../types/domain';
import { addMonthsISO, generateId } from '../../utils/format';
import { Modal } from '../common/Modal';

interface CustomerFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingCustomer?: Customer | null;
  onSaved?: (customer: Customer) => void;
}

export function CustomerFormModal({
  isOpen,
  onClose,
  editingCustomer,
  onSaved,
}: CustomerFormModalProps) {
  const { saveCustomer } = useAppData();

  const [name, setName] = useState('');
  const [type, setType] = useState<CustomerType>('個人');
  const [channel, setChannel] = useState<AcquisitionChannel>('チラシ');
  const [attribute, setAttribute] = useState<CustomerAttribute>('優良リピーター');
  const [phone, setPhone] = useState('');
  const [area, setArea] = useState('');
  const [futureMemo, setFutureMemo] = useState('');
  const [nextFollowUpDate, setNextFollowUpDate] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (editingCustomer) {
      setName(editingCustomer.name);
      setType(editingCustomer.type);
      setChannel(editingCustomer.channel);
      setAttribute(editingCustomer.attribute);
      setPhone(editingCustomer.phone);
      setArea(editingCustomer.area);
      setFutureMemo(editingCustomer.futureMemo);
      setNextFollowUpDate(editingCustomer.nextFollowUpDate ?? '');
    } else {
      setName('');
      setType('個人');
      setChannel('チラシ');
      setAttribute('優良リピーター');
      setPhone('');
      setArea('');
      setFutureMemo('');
      setNextFollowUpDate('');
    }
    setError('');
  }, [editingCustomer, isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('氏名または社名を入力してください。');
      return;
    }
    setSubmitting(true);
    try {
      const payload: Customer = {
        id: editingCustomer?.id ?? generateId('cust'),
        name: name.trim(),
        type,
        channel,
        attribute,
        phone: phone.trim(),
        area: area.trim(),
        futureMemo: futureMemo.trim(),
        nextFollowUpDate: nextFollowUpDate.trim() || null,
        createdAt: editingCustomer?.createdAt ?? new Date().toISOString(),
      };
      const saved = await saveCustomer(payload);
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
      title={editingCustomer ? '顧客・元請け情報を編集' : '新規 顧客・元請けを登録'}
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
            form="customer-form"
            disabled={submitting}
            className="min-h-[42px] rounded-lg bg-[#1E3A8A] px-5 py-2 text-sm font-semibold text-white hover:bg-[#172D6B] disabled:opacity-60"
          >
            {editingCustomer ? '変更を保存' : '顧客を登録'}
          </button>
        </>
      }
    >
      <form id="customer-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
            {error}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              氏名 / 法人名 <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例：山田 太郎 / 株式会社〇〇解体"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">区分</label>
            <div className="grid grid-cols-2 gap-2">
              {CUSTOMER_TYPES.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setType(t);
                    if (t === '法人元請け') setAttribute('法人');
                  }}
                  className={`min-h-[42px] rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                    type === t
                      ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">顧客属性</label>
            <select
              value={attribute}
              onChange={(e) => setAttribute(e.target.value as CustomerAttribute)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
            >
              {CUSTOMER_ATTRIBUTES.map((attr) => (
                <option key={attr} value={attr}>
                  {attr}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">集客経路</label>
            <select
              value={channel}
              onChange={(e) => setChannel(e.target.value as AcquisitionChannel)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
            >
              {ACQUISITION_CHANNELS.map((ch) => (
                <option key={ch} value={ch}>
                  {ch}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">電話番号</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="090-1234-5678"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              エリア（市区町村など）
            </label>
            <input
              type="text"
              value={area}
              onChange={(e) => setArea(e.target.value)}
              placeholder="例：横浜市港北区"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              次回連絡予定日（リピート・見込みリマインド）
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                value={nextFollowUpDate}
                onChange={(e) => setNextFollowUpDate(e.target.value)}
                aria-label="次回連絡予定日"
                className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-[#1E3A8A] focus:outline-none"
              />
              {[
                { label: '+1ヶ月', months: 1 },
                { label: '+3ヶ月', months: 3 },
                { label: '+6ヶ月（半年後）', months: 6 },
              ].map((preset) => (
                <button
                  key={preset.months}
                  type="button"
                  onClick={() => setNextFollowUpDate(addMonthsISO(preset.months))}
                  className="min-h-[38px] rounded-lg border border-slate-300 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  {preset.label}
                </button>
              ))}
              {nextFollowUpDate && (
                <button
                  type="button"
                  onClick={() => setNextFollowUpDate('')}
                  className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-500 hover:bg-slate-50"
                >
                  クリア
                </button>
              )}
            </div>
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              家じまい・売却・次回見込みメモ
            </label>
            <textarea
              rows={3}
              value={futureMemo}
              onChange={(e) => setFutureMemo(e.target.value)}
              placeholder="実家の片付け予定、法人紹介ルール、注意点など"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>
        </div>
      </form>
    </Modal>
  );
}
