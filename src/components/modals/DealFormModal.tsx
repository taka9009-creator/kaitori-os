import React, { useEffect, useState } from 'react';
import { ShieldCheck, UserPlus } from 'lucide-react';
import { useAppData } from '../../context/AppDataContext';
import {
  ACQUISITION_CHANNELS,
  DEAL_STATUSES,
  DEAL_TYPES,
  OWNERSHIP_TYPES,
  type AcquisitionChannel,
  type Deal,
  type DealStatus,
  type DealType,
  type OwnershipType,
} from '../../types/domain';
import { generateId, todayISO } from '../../utils/format';
import { CurrencyInput } from '../common/CurrencyInput';
import { Modal } from '../common/Modal';

interface DealFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingDeal?: Deal | null;
  defaultCustomerId?: string | null;
  onSaved?: (deal: Deal) => void;
}

export function DealFormModal({
  isOpen,
  onClose,
  editingDeal,
  defaultCustomerId = null,
  onSaved,
}: DealFormModalProps) {
  const { customers, saveCustomer, saveDeal } = useAppData();

  const [customerMode, setCustomerMode] = useState<'existing' | 'new'>('existing');
  const [customerId, setCustomerId] = useState('');
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerType, setNewCustomerType] = useState<'個人' | '法人元請け'>('個人');
  const [newCustomerChannel, setNewCustomerChannel] = useState<AcquisitionChannel>('チラシ');
  const [newCustomerArea, setNewCustomerArea] = useState('');

  const [dealDate, setDealDate] = useState(todayISO());
  const [status, setStatus] = useState<DealStatus>('成約');
  const [dealType, setDealType] = useState<DealType>('通常出張');
  const [slipNo, setSlipNo] = useState('');
  const [totalBuyPrice, setTotalBuyPrice] = useState(0);
  const [travelCost, setTravelCost] = useState(0);
  const [otherExpense, setOtherExpense] = useState(0);
  const [referralIncome, setReferralIncome] = useState(0);

  const [coolingOffChecked, setCoolingOffChecked] = useState(false);
  const [idVerified, setIdVerified] = useState(false);
  const [ownershipType, setOwnershipType] = useState<OwnershipType>('本人');
  const [complianceMemo, setComplianceMemo] = useState('');

  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (editingDeal) {
      setCustomerMode('existing');
      setCustomerId(editingDeal.customerId);
      setDealDate(editingDeal.dealDate);
      setStatus(editingDeal.status);
      setDealType(editingDeal.dealType);
      setSlipNo(editingDeal.slipNo);
      setTotalBuyPrice(editingDeal.totalBuyPrice);
      setTravelCost(editingDeal.travelCost);
      setOtherExpense(editingDeal.otherExpense);
      setReferralIncome(editingDeal.referralIncome);
      setCoolingOffChecked(editingDeal.compliance.coolingOffChecked);
      setIdVerified(editingDeal.compliance.idVerified);
      setOwnershipType(editingDeal.compliance.ownershipType);
      setComplianceMemo(editingDeal.compliance.memo);
    } else {
      setCustomerMode(customers.length > 0 ? 'existing' : 'new');
      setCustomerId(defaultCustomerId || (customers[0]?.id ?? ''));
      setNewCustomerName('');
      setNewCustomerType('個人');
      setNewCustomerChannel('チラシ');
      setNewCustomerArea('');
      setDealDate(todayISO());
      setStatus('成約');
      setDealType('通常出張');
      setSlipNo('');
      setTotalBuyPrice(0);
      setTravelCost(0);
      setOtherExpense(0);
      setReferralIncome(0);
      setCoolingOffChecked(true);
      setIdVerified(true);
      setOwnershipType('本人');
      setComplianceMemo('');
    }
    setError('');
  }, [customers, defaultCustomerId, editingDeal, isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    let resolvedCustomerId = customerId;
    if (customerMode === 'new') {
      if (!newCustomerName.trim()) {
        setError('新規顧客の氏名・社名を入力してください。');
        return;
      }
    } else if (!resolvedCustomerId) {
      setError('顧客を選択してください。');
      return;
    }

    setSubmitting(true);
    try {
      if (customerMode === 'new') {
        const createdCustomer = await saveCustomer(
          {
            id: generateId('cust'),
            name: newCustomerName.trim(),
            type: newCustomerType,
            channel: newCustomerChannel,
            attribute: newCustomerType === '法人元請け' ? '法人' : '優良リピーター',
            phone: '',
            area: newCustomerArea.trim(),
            futureMemo: '',
            nextFollowUpDate: null,
            createdAt: new Date().toISOString(),
          },
          true,
        );
        resolvedCustomerId = createdCustomer.id;
      }

      const deal: Deal = {
        id: editingDeal?.id ?? generateId('deal'),
        customerId: resolvedCustomerId,
        dealDate: dealDate || todayISO(),
        status,
        dealType,
        slipNo: slipNo.trim(),
        totalBuyPrice,
        travelCost,
        otherExpense,
        referralIncome,
        compliance: {
          coolingOffChecked,
          idVerified,
          ownershipType,
          memo: complianceMemo.trim(),
        },
        createdAt: editingDeal?.createdAt ?? new Date().toISOString(),
      };

      const saved = await saveDeal(deal);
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
      title={editingDeal ? '買取案件を編集' : '新規 買取案件を登録'}
      subtitle="親案件（訪問単位）の支払額・諸経費・紹介料収入・コンプラ情報を管理"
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
            form="deal-form"
            disabled={submitting}
            className="min-h-[42px] rounded-lg bg-[#1E3A8A] px-5 py-2 text-sm font-semibold text-white hover:bg-[#172D6B] disabled:opacity-60"
          >
            {editingDeal ? '案件を更新' : '案件を登録'}
          </button>
        </>
      }
    >
      <form id="deal-form" onSubmit={handleSubmit} className="space-y-5">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
            {error}
          </div>
        )}

        {/* 顧客選択 */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-bold text-slate-700">
              顧客 / 元請け <span className="text-red-600">*</span>
            </label>
            <div className="flex rounded-lg border border-slate-300 bg-white p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setCustomerMode('existing')}
                disabled={customers.length === 0}
                className={`rounded-md px-3 py-1 font-semibold transition-colors ${
                  customerMode === 'existing'
                    ? 'bg-[#1E3A8A] text-white'
                    : 'text-slate-600 hover:text-slate-900 disabled:opacity-40'
                }`}
              >
                既存から選択
              </button>
              <button
                type="button"
                onClick={() => setCustomerMode('new')}
                className={`inline-flex items-center gap-1 rounded-md px-3 py-1 font-semibold transition-colors ${
                  customerMode === 'new'
                    ? 'bg-[#1E3A8A] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <UserPlus className="h-3.5 w-3.5" />
                新規即登録
              </button>
            </div>
          </div>

          {customerMode === 'existing' ? (
            <select
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
            >
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}（{c.type}・{c.channel} / {c.area || 'エリア未設定'}）
                </option>
              ))}
            </select>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <input
                  type="text"
                  value={newCustomerName}
                  onChange={(e) => setNewCustomerName(e.target.value)}
                  placeholder="氏名または会社名（例：田中 一郎）"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
                />
              </div>
              <select
                value={newCustomerType}
                onChange={(e) => setNewCustomerType(e.target.value as '個人' | '法人元請け')}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
              >
                <option value="個人">個人</option>
                <option value="法人元請け">法人元請け</option>
              </select>
              <select
                value={newCustomerChannel}
                onChange={(e) => setNewCustomerChannel(e.target.value as AcquisitionChannel)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
              >
                {ACQUISITION_CHANNELS.map((ch) => (
                  <option key={ch} value={ch}>
                    {ch}
                  </option>
                ))}
              </select>
              <div className="sm:col-span-2">
                <input
                  type="text"
                  value={newCustomerArea}
                  onChange={(e) => setNewCustomerArea(e.target.value)}
                  placeholder="エリア（任意：例 川崎市高津区）"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#1E3A8A] focus:outline-none"
                />
              </div>
            </div>
          )}
        </div>

        {/* 基本情報 */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">案件日</label>
            <input
              type="date"
              value={dealDate}
              onChange={(e) => setDealDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">ステータス</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as DealStatus)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
            >
              {DEAL_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">案件種別</label>
            <select
              value={dealType}
              onChange={(e) => setDealType(e.target.value as DealType)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
            >
              {DEAL_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">紙伝票No.</label>
            <input
              type="text"
              value={slipNo}
              onChange={(e) => setSlipNo(e.target.value)}
              placeholder="例：K-241128"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>
        </div>

        {/* 金額・経費 */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              総買取支払額
            </label>
            <CurrencyInput value={totalBuyPrice} onChange={setTotalBuyPrice} />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              交通費（燃料・高速・駐車）
            </label>
            <CurrencyInput value={travelCost} onChange={setTravelCost} />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              その他経費（処分・外注等）
            </label>
            <CurrencyInput value={otherExpense} onChange={setOtherExpense} />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              他社紹介料収入
            </label>
            <CurrencyInput value={referralIncome} onChange={setReferralIncome} />
          </div>
        </div>

        {/* コンプライアンス */}
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="mb-3 flex items-center gap-2 text-xs font-bold text-slate-800">
            <ShieldCheck className="h-4 w-4 text-[#1E3A8A]" />
            <span>古物営業法・特商法コンプライアンスチェック</span>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50">
              <input
                type="checkbox"
                checked={coolingOffChecked}
                onChange={(e) => setCoolingOffChecked(e.target.checked)}
                className="h-4 w-4 accent-[#1E3A8A]"
              />
              <span className="font-medium text-slate-800">クーリングオフ書面交付</span>
            </label>

            <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50">
              <input
                type="checkbox"
                checked={idVerified}
                onChange={(e) => setIdVerified(e.target.checked)}
                className="h-4 w-4 accent-[#1E3A8A]"
              />
              <span className="font-medium text-slate-800">本人確認（身分証）完了</span>
            </label>

            <div>
              <select
                value={ownershipType}
                onChange={(e) => setOwnershipType(e.target.value as OwnershipType)}
                className="h-full min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#1E3A8A] focus:outline-none"
                aria-label="所有権・依頼者区分"
              >
                {OWNERSHIP_TYPES.map((ow) => (
                  <option key={ow} value={ow}>
                    所有権区分：{ow}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-3">
            <textarea
              rows={2}
              value={complianceMemo}
              onChange={(e) => setComplianceMemo(e.target.value)}
              placeholder="身分証種類・特記事項・提携業者紹介内容など"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>
        </div>
      </form>
    </Modal>
  );
}
