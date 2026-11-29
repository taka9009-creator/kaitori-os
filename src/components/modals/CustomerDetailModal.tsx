import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Edit3,
  Phone,
  Plus,
  Share2,
  Users,
} from 'lucide-react';
import { useAppData } from '../../context/AppDataContext';
import { REPEAT_POTENTIALS, type RepeatPotential } from '../../types/domain';
import {
  calculateCustomerReferralStats,
  calculateDealFinancials,
  calculateFollowUpAlert,
} from '../../utils/calculations';
import { addMonthsISO, formatDateJP, formatSignedYen, formatYen } from '../../utils/format';
import { Modal } from '../common/Modal';
import { DealStatusBadge, FollowUpBadge } from '../common/StatusBadge';
import { CustomerFormModal } from './CustomerFormModal';

interface CustomerDetailModalProps {
  isOpen: boolean;
  customerId: string | null;
  onClose: () => void;
  onSelectCustomerId?: (customerId: string) => void;
  onOpenDealDetail?: (dealId: string) => void;
  onCreateDealForCustomer?: (customerId: string) => void;
}

export function CustomerDetailModal({
  isOpen,
  customerId,
  onClose,
  onSelectCustomerId,
  onOpenDealDetail,
  onCreateDealForCustomer,
}: CustomerDetailModalProps) {
  const { customers, deals, sales, saveCustomer, notify } = useAppData();

  const [editModalOpen, setEditModalOpen] = useState(false);

  const customer = useMemo(
    () => (customerId ? customers.find((c) => c.id === customerId) ?? null : null),
    [customerId, customers],
  );

  const [followDateDraft, setFollowDateDraft] = useState('');
  const [followReasonDraft, setFollowReasonDraft] = useState('');
  const [potentialDraft, setPotentialDraft] = useState<RepeatPotential | ''>('');
  const [referrerDraft, setReferrerDraft] = useState('');
  const [savingFollow, setSavingFollow] = useState(false);

  useEffect(() => {
    if (!customer || !isOpen) return;
    setFollowDateDraft(customer.nextFollowUpDate ?? '');
    setFollowReasonDraft(customer.followUpReason ?? '');
    setPotentialDraft(customer.repeatPotential ?? '');
    setReferrerDraft(customer.referredByCustomerId ?? '');
  }, [customer, isOpen]);

  const referralStatsMap = useMemo(
    () => calculateCustomerReferralStats(customers, deals, sales),
    [customers, deals, sales],
  );

  const customerMap = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);

  if (!customer) return null;

  const myDeals = [...deals]
    .filter((d) => d.customerId === customer.id)
    .sort((a, b) => b.dealDate.localeCompare(a.dealDate));

  const totalCustomerProfit = myDeals.reduce(
    (acc, d) => acc + calculateDealFinancials(d, sales).grossProfit,
    0,
  );

  const referralStat = referralStatsMap.get(customer.id);
  const referrerCustomer = customer.referredByCustomerId
    ? customerMap.get(customer.referredByCustomerId)
    : undefined;
  const referredCustomers = (referralStat?.referredCustomerIds ?? [])
    .map((id) => customerMap.get(id))
    .filter((c): c is NonNullable<typeof c> => Boolean(c));

  const followUpAlert = calculateFollowUpAlert(customer);

  const handleSaveFollowInfo = async () => {
    setSavingFollow(true);
    try {
      await saveCustomer(
        {
          ...customer,
          nextFollowUpDate: followDateDraft.trim() || null,
          followUpReason: followReasonDraft.trim() || undefined,
          repeatPotential: potentialDraft || undefined,
          referredByCustomerId: referrerDraft.trim() || undefined,
        },
        true,
      );
      notify('success', `「${customer.name}」のフォロー・紹介情報を更新しました`);
    } finally {
      setSavingFollow(false);
    }
  };

  const handleCompleteAndReschedule = async () => {
    const sixMonthsLater = addMonthsISO(6);
    setFollowDateDraft(sixMonthsLater);
    setSavingFollow(true);
    try {
      await saveCustomer(
        {
          ...customer,
          nextFollowUpDate: sixMonthsLater,
          followUpReason: followReasonDraft.trim() || customer.followUpReason,
          repeatPotential: potentialDraft || customer.repeatPotential,
          referredByCustomerId: referrerDraft.trim() || undefined,
        },
        true,
      );
      notify('success', `フォロー完了を記録し、次回予定日を半年後（${sixMonthsLater}）に設定しました`);
    } finally {
      setSavingFollow(false);
    }
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title={customer.name}
        subtitle={`${customer.type} ・ ${customer.attribute === '法人' ? '法人元請け' : customer.attribute} ・ ${customer.channel}`}
        size="xl"
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setEditModalOpen(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:text-sm"
            >
              <Edit3 className="h-4 w-4" />
              全項目を編集
            </button>
            <div className="flex items-center gap-2">
              {onCreateDealForCustomer && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onCreateDealForCustomer(customer.id);
                  }}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#172D6B] sm:text-sm"
                >
                  <Plus className="h-4 w-4" />
                  新規案件を作成
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:text-sm"
              >
                閉じる
              </button>
            </div>
          </div>
        }
      >
        <div className="space-y-5">
          {/* 基本情報＋累計粗利 */}
          <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-3">
            <div className="space-y-1 sm:col-span-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <FollowUpBadge info={followUpAlert} />
                {customer.repeatPotential && (
                  <span
                    className={`rounded border px-2 py-0.5 text-[11px] font-bold ${
                      customer.repeatPotential === '高'
                        ? 'border-blue-200 bg-blue-50 text-[#1E3A8A]'
                        : customer.repeatPotential === '中'
                          ? 'border-slate-300 bg-white text-slate-700'
                          : 'border-slate-200 bg-slate-100 text-slate-500'
                    }`}
                  >
                    見込み度：{customer.repeatPotential}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                <span>エリア：{customer.area || '未登録'}</span>
                {customer.phone && (
                  <a
                    href={`tel:${customer.phone}`}
                    className="inline-flex items-center gap-1 font-semibold text-[#1E3A8A] hover:underline"
                  >
                    <Phone className="h-3.5 w-3.5" />
                    {customer.phone}
                  </a>
                )}
              </div>
              {customer.futureMemo && (
                <p className="mt-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700">
                  {customer.futureMemo}
                </p>
              )}
            </div>

            <div className="flex flex-col justify-center rounded-lg border border-slate-200 bg-white p-3">
              <div className="text-[11px] text-slate-500">直接取引 実績（{myDeals.length}件）</div>
              <div
                className={`mt-0.5 text-xl font-bold tabular-nums ${
                  totalCustomerProfit < 0 ? 'text-red-600' : 'text-[#1E3A8A]'
                }`}
              >
                {formatSignedYen(totalCustomerProfit)}
              </div>
              <div className="text-[11px] text-slate-500">累計最終粗利</div>
            </div>
          </div>

          {/* 紹介ネットワーク & 紹介実績 */}
          <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 sm:text-sm">
              <Share2 className="h-4 w-4 text-[#1E3A8A]" />
              紹介ネットワーク・紹介実績
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="text-[11px] font-semibold text-slate-500">
                  紹介元（この顧客を紹介してくれた人）
                </div>
                {referrerCustomer ? (
                  <button
                    type="button"
                    onClick={() => onSelectCustomerId?.(referrerCustomer.id)}
                    className="mt-1 inline-flex items-center gap-1 text-sm font-bold text-[#1E3A8A] hover:underline"
                  >
                    {referrerCustomer.name}
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <div className="mt-1 text-xs font-medium text-slate-600">
                    紹介元なし（直接集客）
                  </div>
                )}
              </div>

              <div className="rounded-lg border border-slate-200 bg-blue-50/40 p-3">
                <div className="text-[11px] font-semibold text-slate-600">
                  この顧客・元請けからの紹介実績
                </div>
                <div className="mt-1 flex items-baseline justify-between gap-2 tabular-nums">
                  <span className="text-sm font-bold text-slate-900">
                    紹介 {referralStat?.referredCustomerCount ?? 0}名 / 案件{' '}
                    {referralStat?.referredDealCount ?? 0}件（成約{' '}
                    {referralStat?.referredContractCount ?? 0}件）
                  </span>
                  <span className="text-base font-bold text-[#1E3A8A]">
                    {formatSignedYen(referralStat?.referredGrossProfit ?? 0)}
                  </span>
                </div>
              </div>
            </div>

            {referredCustomers.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                  <Users className="h-3.5 w-3.5" />
                  紹介した顧客一覧
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {referredCustomers.map((rc) => (
                    <button
                      key={rc.id}
                      type="button"
                      onClick={() => onSelectCustomerId?.(rc.id)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-[#1E3A8A] hover:bg-blue-50"
                    >
                      {rc.name}
                      <ArrowUpRight className="h-3 w-3" />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* フォロー予定・紹介元クイック編集 */}
          <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 sm:text-sm">
                <CalendarClock className="h-4 w-4 text-[#1E3A8A]" />
                次回フォロー予定・紹介元の設定
              </div>
              <button
                type="button"
                onClick={() => void handleCompleteAndReschedule()}
                disabled={savingFollow}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                本日フォロー済（+半年後へ）
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                  次回フォロー予定日
                </label>
                <input
                  type="date"
                  value={followDateDraft}
                  onChange={(e) => setFollowDateDraft(e.target.value)}
                  className="min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs sm:text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                  リピート・紹介見込み度
                </label>
                <select
                  value={potentialDraft}
                  onChange={(e) => setPotentialDraft(e.target.value as RepeatPotential | '')}
                  className="min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs sm:text-sm"
                >
                  <option value="">未設定</option>
                  {REPEAT_POTENTIALS.map((pot) => (
                    <option key={pot} value={pot}>
                      見込み度：{pot}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                  フォロー理由・目的
                </label>
                <input
                  type="text"
                  value={followReasonDraft}
                  onChange={(e) => setFollowReasonDraft(e.target.value)}
                  placeholder="例：実家売却の相談 / 手土産挨拶"
                  className="min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs sm:text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                  紹介元顧客・元請け
                </label>
                <select
                  value={referrerDraft}
                  onChange={(e) => setReferrerDraft(e.target.value)}
                  className="min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs sm:text-sm"
                >
                  <option value="">紹介元なし（直接集客）</option>
                  {customers
                    .filter((c) => c.id !== customer.id)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => void handleSaveFollowInfo()}
                disabled={savingFollow}
                className="min-h-[38px] rounded-lg bg-[#1E3A8A] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#172D6B] disabled:opacity-60"
              >
                フォロー・紹介情報を保存
              </button>
            </div>
          </section>

          {/* この顧客の案件履歴 */}
          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-800 sm:text-sm">
              取引案件履歴（{myDeals.length}件）
            </div>
            {myDeals.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-500">
                まだ登録されている案件はありません。
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {myDeals.map((deal) => {
                  const fin = calculateDealFinancials(deal, sales);
                  return (
                    <button
                      key={deal.id}
                      type="button"
                      onClick={() => {
                        if (onOpenDealDetail) {
                          onClose();
                          onOpenDealDetail(deal.id);
                        }
                      }}
                      className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left text-xs hover:bg-slate-50"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-800 tabular-nums">
                          {formatDateJP(deal.dealDate)}
                        </span>
                        <DealStatusBadge status={deal.status} />
                        <span className="text-slate-600">{deal.dealType}</span>
                        {deal.slipNo && (
                          <span className="text-slate-400">伝票 {deal.slipNo}</span>
                        )}
                      </div>
                      <div className="text-right tabular-nums">
                        <span className="mr-3 text-slate-500">買取 {formatYen(deal.totalBuyPrice)}</span>
                        <span
                          className={`font-bold ${
                            fin.grossProfit < 0 ? 'text-red-600' : 'text-[#1E3A8A]'
                          }`}
                        >
                          {formatSignedYen(fin.grossProfit)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </Modal>

      <CustomerFormModal
        isOpen={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        editingCustomer={customer}
      />
    </>
  );
}
