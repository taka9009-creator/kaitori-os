import React, { useEffect, useMemo, useState } from 'react';
import {
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  PackagePlus,
  ShieldCheck,
  UserPlus,
  Zap,
} from 'lucide-react';
import { useAppData } from '../context/AppDataContext';
import {
  ACQUISITION_CHANNELS,
  DEAL_STATUSES,
  DEAL_TYPES,
  KOBUTSU_CATEGORIES,
  OWNERSHIP_TYPES,
  TARGET_CHANNELS,
  type AcquisitionChannel,
  type Deal,
  type DealStatus,
  type DealType,
  type Item,
  type KobutsuCategory,
  type OwnershipType,
  type QuickEntryDraft,
  type TargetChannel,
} from '../types/domain';
import { guessUnitTypeFromText } from '../utils/calculations';
import { formatYen, generateId, todayISO } from '../utils/format';
import { CurrencyInput } from '../components/common/CurrencyInput';

interface QuickEntryPageProps {
  onOpenDealDetail: (dealId: string) => void;
  initialDraft?: QuickEntryDraft | null;
  onConsumeDraft?: () => void;
}

export function QuickEntryPage({
  onOpenDealDetail,
  initialDraft = null,
  onConsumeDraft,
}: QuickEntryPageProps) {
  const { customers, saveCustomer, saveDeal, saveItemsBulk, notify } = useAppData();

  const [customerMode, setCustomerMode] = useState<'existing' | 'new'>(
    customers.length > 0 ? 'new' : 'new',
  );
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(customers[0]?.id ?? '');
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerType, setNewCustomerType] = useState<'個人' | '法人元請け'>('個人');
  const [newCustomerArea, setNewCustomerArea] = useState('');

  const [channel, setChannel] = useState<AcquisitionChannel>('チラシ');
  const [dealType, setDealType] = useState<DealType>('通常出張');
  const [status, setStatus] = useState<DealStatus>('成約');
  const [dealDate, setDealDate] = useState(todayISO());
  const [slipNo, setSlipNo] = useState('');

  const [totalBuyPrice, setTotalBuyPrice] = useState(0);
  const [showExpenses, setShowExpenses] = useState(false);
  const [travelCost, setTravelCost] = useState(0);
  const [otherExpense, setOtherExpense] = useState(0);
  const [referralIncome, setReferralIncome] = useState(0);

  const [coolingOffChecked, setCoolingOffChecked] = useState(true);
  const [idVerified, setIdVerified] = useState(true);
  const [ownershipType, setOwnershipType] = useState<OwnershipType>('本人');
  const [complianceMemo, setComplianceMemo] = useState('');

  const [itemsMemoText, setItemsMemoText] = useState('');
  const [defaultTargetChannel, setDefaultTargetChannel] =
    useState<TargetChannel>('ネット単品');
  const [defaultCategory, setDefaultCategory] = useState<KobutsuCategory>('道具類');

  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [lastSavedDealId, setLastSavedDealId] = useState<string | null>(null);
  const [lastSavedSummary, setLastSavedSummary] = useState<string>('');
  const [draftNotice, setDraftNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!initialDraft) return;
    setTotalBuyPrice(initialDraft.totalBuyPrice);
    if (initialDraft.itemsMemoText !== undefined) {
      setItemsMemoText(initialDraft.itemsMemoText);
    }
    if (initialDraft.defaultTargetChannel) {
      setDefaultTargetChannel(initialDraft.defaultTargetChannel);
    }
    if (initialDraft.complianceMemo !== undefined) {
      setComplianceMemo(initialDraft.complianceMemo);
    }
    setDraftNotice(
      initialDraft.sourceLabel ?? `査定ツールから買取額 ${formatYen(initialDraft.totalBuyPrice)} を引き継ぎました`,
    );
    onConsumeDraft?.();
  }, [initialDraft, onConsumeDraft]);

  const parsedLines = useMemo(
    () =>
      itemsMemoText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean),
    [itemsMemoText],
  );

  const handleSelectExistingCustomer = (id: string) => {
    setSelectedCustomerId(id);
    const found = customers.find((c) => c.id === id);
    if (found) {
      setChannel(found.channel);
    }
  };

  const resetFormForNext = () => {
    setNewCustomerName('');
    setNewCustomerArea('');
    setSlipNo('');
    setTotalBuyPrice(0);
    setTravelCost(0);
    setOtherExpense(0);
    setReferralIncome(0);
    setComplianceMemo('');
    setItemsMemoText('');
    setDraftNotice(null);
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    let customerId = selectedCustomerId;
    let customerLabel = '';

    if (customerMode === 'new') {
      if (!newCustomerName.trim()) {
        setError('顧客名または社名を入力してください。');
        return;
      }
    } else if (!customerId) {
      setError('既存顧客を選択するか、「新規即登録」へ切り替えてください。');
      return;
    }

    setSubmitting(true);
    try {
      const nowIso = new Date().toISOString();
      if (customerMode === 'new') {
        const createdCustomer = await saveCustomer(
          {
            id: generateId('cust'),
            name: newCustomerName.trim(),
            type: newCustomerType,
            channel,
            attribute: newCustomerType === '法人元請け' ? '法人' : '優良リピーター',
            phone: '',
            area: newCustomerArea.trim(),
            futureMemo: '',
            nextFollowUpDate: null,
            createdAt: nowIso,
          },
          true,
        );
        customerId = createdCustomer.id;
        customerLabel = createdCustomer.name;
      } else {
        customerLabel = customers.find((c) => c.id === customerId)?.name ?? '既存顧客';
      }

      const newDeal: Deal = {
        id: generateId('deal'),
        customerId,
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
        createdAt: nowIso,
      };
      await saveDeal(newDeal, true);

      if (parsedLines.length > 0) {
        const bulkItems: Item[] = parsedLines.map((line) => ({
          id: generateId('item'),
          dealId: newDeal.id,
          name: line,
          kobutsuCategory: defaultCategory,
          unitType: guessUnitTypeFromText(line),
          quantityOrWeight: guessUnitTypeFromText(line) === '単品' ? '1点' : '1山',
          conditionRank: 'C',
          targetChannel: defaultTargetChannel,
          status: '未仕分け',
          allocatedBuyPrice: null,
          staffInstruction: '',
          storageLocation: '',
          acquiredDate: newDeal.dealDate,
          createdAt: nowIso,
        }));
        await saveItemsBulk(bulkItems, true);
      }

      setLastSavedDealId(newDeal.id);
      setLastSavedSummary(
        `${customerLabel}（買取 ${formatYen(totalBuyPrice)} / 商品 ${parsedLines.length}件）`,
      );
      notify(
        'success',
        `現場クイック登録を保存しました（商品 ${parsedLines.length}件）`,
      );
      resetFormForNext();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <div className="inline-flex items-center gap-1.5 rounded-full border border-[#1E3A8A]/20 bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-[#1E3A8A]">
          <Zap className="h-3.5 w-3.5" />
          現場30秒登録
        </div>
        <h1 className="mt-1.5 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
          現場クイック入力
        </h1>
        <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
          査定直後に最小タップで案件・支払額・コンプラ確認・ざっくり商品を一括保存
        </p>
      </div>

      {draftNotice && (
        <div className="flex items-start gap-2.5 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-semibold text-[#1E3A8A] sm:text-sm">
          <Calculator className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <div>査定ツールから引き継ぎました</div>
            <div className="mt-0.5 font-normal text-slate-700">{draftNotice}</div>
          </div>
        </div>
      )}

      {lastSavedDealId && (
        <div className="flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
            <div>
              <div className="text-sm font-bold text-emerald-950">登録が完了しました</div>
              <div className="text-xs text-emerald-800">{lastSavedSummary}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpenDealDetail(lastSavedDealId)}
            className="min-h-[40px] shrink-0 rounded-lg bg-[#1E3A8A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#172D6B]"
          >
            登録した案件を開く
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700 sm:text-sm">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* 1. 顧客 */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">1. 顧客（既存選択 / 新規即登録）</h2>
            <div className="grid grid-cols-2 rounded-lg border border-slate-300 bg-slate-50 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setCustomerMode('new')}
                className={`inline-flex min-h-[34px] items-center justify-center gap-1 whitespace-nowrap rounded-md px-3 font-semibold ${
                  customerMode === 'new'
                    ? 'bg-[#1E3A8A] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <UserPlus className="h-3.5 w-3.5 shrink-0" />
                新規即登録
              </button>
              <button
                type="button"
                onClick={() => setCustomerMode('existing')}
                disabled={customers.length === 0}
                className={`min-h-[34px] whitespace-nowrap rounded-md px-3 font-semibold ${
                  customerMode === 'existing'
                    ? 'bg-[#1E3A8A] text-white'
                    : 'text-slate-600 hover:text-slate-900 disabled:opacity-40'
                }`}
              >
                既存顧客
              </button>
            </div>
          </div>

          {customerMode === 'new' ? (
            <div className="space-y-3">
              <input
                type="text"
                value={newCustomerName}
                onChange={(e) => setNewCustomerName(e.target.value)}
                placeholder="氏名または会社名（例：田中 美咲 / 〇〇解体）"
                className="min-h-[46px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-base focus:border-[#1E3A8A] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15"
              />
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => setNewCustomerType('個人')}
                  className={`min-h-[44px] rounded-lg border text-xs font-semibold ${
                    newCustomerType === '個人'
                      ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                      : 'border-slate-300 bg-white text-slate-700'
                  }`}
                >
                  個人宅
                </button>
                <button
                  type="button"
                  onClick={() => setNewCustomerType('法人元請け')}
                  className={`min-h-[44px] rounded-lg border text-xs font-semibold ${
                    newCustomerType === '法人元請け'
                      ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                      : 'border-slate-300 bg-white text-slate-700'
                  }`}
                >
                  法人元請け
                </button>
                <input
                  type="text"
                  value={newCustomerArea}
                  onChange={(e) => setNewCustomerArea(e.target.value)}
                  placeholder="エリア（任意）"
                  className="col-span-2 min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-[#1E3A8A] focus:outline-none sm:col-span-1"
                />
              </div>
            </div>
          ) : (
            <select
              value={selectedCustomerId}
              onChange={(e) => handleSelectExistingCustomer(e.target.value)}
              className="min-h-[46px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#1E3A8A] focus:outline-none"
            >
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}（{c.channel} / {c.area || 'エリア未設定'}）
                </option>
              ))}
            </select>
          )}
        </section>

        {/* 2. 集客経路 & 案件種別 */}
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <div>
            <h2 className="mb-2 text-sm font-bold text-slate-900">2. 集客経路</h2>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {ACQUISITION_CHANNELS.map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setChannel(ch)}
                  className={`min-h-[44px] rounded-lg border px-2 py-2 text-xs font-semibold transition-colors ${
                    channel === ch
                      ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {ch}
                </button>
              ))}
            </div>
          </div>

          <div>
            <h2 className="mb-2 text-sm font-bold text-slate-900">3. 案件種別</h2>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {DEAL_TYPES.map((dt) => (
                <button
                  key={dt}
                  type="button"
                  onClick={() => setDealType(dt)}
                  className={`min-h-[44px] rounded-lg border px-2 py-2 text-xs font-semibold transition-colors ${
                    dealType === dt
                      ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {dt}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* 3. 伝票・支払額 */}
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <h2 className="text-sm font-bold text-slate-900">4. 伝票No.・総買取支払額</h2>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">訪問日</label>
              <input
                type="date"
                value={dealDate}
                onChange={(e) => setDealDate(e.target.value)}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-[#1E3A8A] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                ステータス
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as DealStatus)}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold focus:border-[#1E3A8A] focus:outline-none"
              >
                {DEAL_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <label className="mb-1 block text-xs font-semibold text-slate-600">紙伝票No.</label>
              <input
                type="text"
                value={slipNo}
                onChange={(e) => setSlipNo(e.target.value)}
                placeholder="例：K-241128"
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-[#1E3A8A] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              総買取支払額（全角・カンマ混入入力も自動変換）
            </label>
            <CurrencyInput
              value={totalBuyPrice}
              onChange={setTotalBuyPrice}
              inputClassName="min-h-[48px] text-lg font-bold"
              aria-label="総買取支払額"
            />
            <div className="mt-2 flex flex-wrap gap-2">
              {[1000, 5000, 10000, 30000].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setTotalBuyPrice((prev) => prev + amt)}
                  className="min-h-[38px] rounded-lg border border-slate-300 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 tabular-nums"
                >
                  +{formatYen(amt)}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setTotalBuyPrice(0)}
                className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-500 hover:bg-slate-50"
              >
                0円リセット
              </button>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-2">
            <button
              type="button"
              onClick={() => setShowExpenses((v) => !v)}
              className="inline-flex min-h-[38px] items-center gap-1.5 text-xs font-semibold text-[#1E3A8A]"
            >
              {showExpenses ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              交通費・その他経費・他社紹介料を入力する（任意）
            </button>
            {showExpenses && (
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    交通費（燃料・高速等）
                  </label>
                  <CurrencyInput value={travelCost} onChange={setTravelCost} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    その他経費（処分・手土産）
                  </label>
                  <CurrencyInput value={otherExpense} onChange={setOtherExpense} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    他社紹介料収入
                  </label>
                  <CurrencyInput value={referralIncome} onChange={setReferralIncome} />
                </div>
              </div>
            )}
          </div>
        </section>

        {/* 4. コンプラチェック */}
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#1E3A8A]" />
            <h2 className="text-sm font-bold text-slate-900">5. コンプラチェック</h2>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setCoolingOffChecked((v) => !v)}
              className={`flex min-h-[48px] items-center justify-between rounded-lg border px-3.5 py-2.5 text-left text-sm font-semibold transition-colors ${
                coolingOffChecked
                  ? 'border-[#1E3A8A] bg-blue-50/70 text-[#1E3A8A]'
                  : 'border-slate-300 bg-white text-slate-600'
              }`}
            >
              <span>クーリングオフ書面交付</span>
              <span className="rounded px-2 py-0.5 text-xs font-bold">
                {coolingOffChecked ? '交付済' : '未'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setIdVerified((v) => !v)}
              className={`flex min-h-[48px] items-center justify-between rounded-lg border px-3.5 py-2.5 text-left text-sm font-semibold transition-colors ${
                idVerified
                  ? 'border-[#1E3A8A] bg-blue-50/70 text-[#1E3A8A]'
                  : 'border-slate-300 bg-white text-slate-600'
              }`}
            >
              <span>本人確認（身分証確認）</span>
              <span className="rounded px-2 py-0.5 text-xs font-bold">
                {idVerified ? '確認済' : '未'}
              </span>
            </button>
          </div>

          <div className="grid grid-cols-4 gap-2">
            {OWNERSHIP_TYPES.map((ow) => (
              <button
                key={ow}
                type="button"
                onClick={() => setOwnershipType(ow)}
                className={`min-h-[42px] rounded-lg border text-xs font-semibold ${
                  ownershipType === ow
                    ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                    : 'border-slate-300 bg-white text-slate-700'
                }`}
              >
                {ow}
              </button>
            ))}
          </div>

          <input
            type="text"
            value={complianceMemo}
            onChange={(e) => setComplianceMemo(e.target.value)}
            placeholder="特記事項（紹介案件メモ・身分証種別など）"
            className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-[#1E3A8A] focus:outline-none"
          />
        </section>

        {/* 5. ざっくり商品メモ */}
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <PackagePlus className="h-4 w-4 text-[#1E3A8A]" />
              <h2 className="text-sm font-bold text-slate-900">
                6. ざっくり商品メモ（複数行で一括登録）
              </h2>
            </div>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700 tabular-nums">
              {parsedLines.length}件 登録予定
            </span>
          </div>

          <textarea
            rows={4}
            value={itemsMemoText}
            onChange={(e) => setItemsMemoText(e.target.value)}
            placeholder={
              '1行に1品名（または〇〇山）を入力するとまとめて子商品として登録します\n例：\nCanon EOS Kiss X9 レンズキット\n昭和レトロ食器・雑貨まとめ山\n雑電線・銅パイプ 25kg'
            }
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm leading-relaxed focus:border-[#1E3A8A] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15"
          />

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                初期 予定出口
              </label>
              <select
                value={defaultTargetChannel}
                onChange={(e) => setDefaultTargetChannel(e.target.value as TargetChannel)}
                className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium sm:text-sm"
              >
                {TARGET_CHANNELS.map((ch) => (
                  <option key={ch} value={ch}>
                    {ch}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                初期 古物13区分
              </label>
              <select
                value={defaultCategory}
                onChange={(e) => setDefaultCategory(e.target.value as KobutsuCategory)}
                className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium sm:text-sm"
              >
                {KOBUTSU_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        {/* 保存ボタン */}
        <button
          type="submit"
          disabled={submitting}
          className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-xl bg-[#1E3A8A] px-6 py-3.5 text-base font-bold text-white shadow-sm transition-colors hover:bg-[#172D6B] disabled:opacity-60"
        >
          <Zap className="h-5 w-5" />
          {submitting ? '保存中...' : 'この内容で現場登録を保存する'}
        </button>
      </form>
    </div>
  );
}
