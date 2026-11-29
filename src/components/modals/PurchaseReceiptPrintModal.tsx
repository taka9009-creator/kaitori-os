import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, Printer, X } from 'lucide-react';
import {
  DEFAULT_COMPANY_PROFILE,
  type AppSettings,
  type Customer,
  type Deal,
  type Item,
} from '../../types/domain';
import { formatDateJP, formatYen, todayISO } from '../../utils/format';

interface PurchaseReceiptPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  deal: Deal;
  customer?: Customer;
  items: Item[];
  settings: AppSettings;
}

export function PurchaseReceiptPrintModal({
  isOpen,
  onClose,
  deal,
  customer,
  items,
  settings,
}: PurchaseReceiptPrintModalProps) {
  const [addressDraft, setAddressDraft] = useState(customer?.area ?? '');
  const [dobDraft, setDobDraft] = useState('');
  const [occupationDraft, setOccupationDraft] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setAddressDraft(customer?.area ?? '');
    setDobDraft('');
    setOccupationDraft('');
  }, [customer?.area, deal.id, isOpen]);

  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return;
    document.body.classList.add('print-receipt-open');
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.classList.remove('print-receipt-open');
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  const company = {
    ...DEFAULT_COMPANY_PROFILE,
    ...(settings.companyProfile ?? {}),
  };

  const hasCompanyConfigured = Boolean(
    company.businessName.trim() && company.kobutsuLicenseNo.trim(),
  );

  const issuedDateLabel = formatDateJP(todayISO());
  const dealDateLabel = formatDateJP(deal.dealDate);

  const blankRowsCount = items.length === 0 ? 4 : Math.max(0, 3 - items.length);

  return createPortal(
    <div
      className="kaitori-print-portal fixed inset-0 z-50 flex flex-col items-center overflow-y-auto bg-slate-900/65 px-2 py-4 sm:px-4 sm:py-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="purchase-receipt-print-title"
    >
      {/* 画面表示専用ツールバー（印刷時は非表示） */}
      <div className="no-print mb-3 w-full max-w-[210mm] rounded-xl border border-slate-200 bg-white p-3.5 shadow-lg sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2
              id="purchase-receipt-print-title"
              className="text-sm font-bold text-slate-900 sm:text-base"
            >
              印刷用・買取明細プレビュー（A4縦・白黒印刷用）
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-500">
              ※実際の訪問購入時は法令に準拠した記載内容・交付ルールをご自身の管轄警察署・専門家にご確認ください
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#172D6B] sm:text-sm"
            >
              <Printer className="h-4 w-4" />
              印刷 / PDF保存
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:text-sm"
              aria-label="プレビューを閉じる"
            >
              <X className="h-4 w-4" />
              閉じる
            </button>
          </div>
        </div>

        {!hasCompanyConfigured && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <span>
              自社情報（屋号・古物商許可番号等）が未設定のためプレースホルダ表示中です。「売上・マスタ設定 ＞ データ管理・自社設定」で登録できます。
            </span>
          </div>
        )}

        {/* 印刷時の一時追記入力欄 */}
        <div className="grid gap-2.5 border-t border-slate-200 pt-2.5 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              お客様ご住所（印刷用追記）
            </label>
            <input
              type="text"
              value={addressDraft}
              onChange={(e) => setAddressDraft(e.target.value)}
              placeholder="都道府県・市区町村・番地..."
              className="min-h-[34px] w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              生年月日（印刷用追記）
            </label>
            <input
              type="text"
              value={dobDraft}
              onChange={(e) => setDobDraft(e.target.value)}
              placeholder="例：昭和45年5月12日"
              className="min-h-[34px] w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              ご職業（印刷用追記）
            </label>
            <input
              type="text"
              value={occupationDraft}
              onChange={(e) => setOccupationDraft(e.target.value)}
              placeholder="例：会社員 / 自営業"
              className="min-h-[34px] w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* A4縦 白黒印刷用シート */}
      <article className="kaitori-print-sheet w-full max-w-[210mm] rounded border border-slate-300 bg-white p-4 text-black shadow-xl sm:p-10">
        {/* タイトル・発行日・伝票No */}
        <header className="border-b-2 border-black pb-3">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h1 className="text-xl font-bold tracking-[0.18em] text-black sm:text-2xl">
                買 取 明 細 書（兼 確認書）
              </h1>
              <p className="mt-0.5 text-[11px] text-black">
                古物営業法・特定商取引法（訪問購入）に基づく取引明細控え
              </p>
            </div>
            <div className="text-right text-xs leading-relaxed tabular-nums">
              <div>発行日：{issuedDateLabel}</div>
              <div>買取日：{dealDateLabel}</div>
              <div>伝票No.：{deal.slipNo || '＿＿＿＿＿＿＿＿'}</div>
            </div>
          </div>
        </header>

        {/* お客様情報欄 & 自社情報欄 */}
        <section className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 print:grid-cols-2">
          {/* お客様（売主）情報 */}
          <div className="border border-black p-3 text-xs">
            <div className="mb-2 border-b border-black pb-1 text-xs font-bold tracking-wider">
              お客様（売主様）ご情報
            </div>
            <dl className="space-y-1.5 leading-snug">
              <div className="flex gap-2">
                <dt className="w-16 shrink-0 font-semibold">ご氏名</dt>
                <dd className="flex-1 border-b border-dotted border-black pb-0.5 font-bold">
                  {customer?.name ?? '＿＿＿＿＿＿＿＿'} 様
                </dd>
              </div>
              <div className="flex gap-2">
                <dt className="w-16 shrink-0 font-semibold">ご住所</dt>
                <dd className="flex-1 border-b border-dotted border-black pb-0.5">
                  {addressDraft.trim() || '＿＿＿＿＿＿＿＿＿＿＿＿＿＿'}
                </dd>
              </div>
              <div className="flex gap-2">
                <dt className="w-16 shrink-0 font-semibold">連絡先</dt>
                <dd className="flex-1 border-b border-dotted border-black pb-0.5 tabular-nums">
                  {customer?.phone || '＿＿＿＿＿＿＿＿＿＿'}
                </dd>
              </div>
              <div className="flex gap-2">
                <dt className="w-16 shrink-0 font-semibold">生年月日</dt>
                <dd className="flex-1 border-b border-dotted border-black pb-0.5">
                  {dobDraft.trim() || 'M・T・S・H・R　　年　　月　　日'}
                </dd>
              </div>
              <div className="flex gap-2">
                <dt className="w-16 shrink-0 font-semibold">ご職業</dt>
                <dd className="flex-1 border-b border-dotted border-black pb-0.5">
                  {occupationDraft.trim() || '＿＿＿＿＿＿＿＿＿＿＿＿'}
                </dd>
              </div>
            </dl>

            <div className="mt-2.5 border-t border-black pt-2">
              <div className="font-semibold">
                本人確認書類（確認：
                {deal.compliance.idVerified ? '☑ 確認済' : '□ 未確認'} / 所有権：
                {deal.compliance.ownershipType}）
              </div>
              <div className="mt-1 text-[10.5px] leading-relaxed">
                □ 運転免許証　□ マイナンバーカード　□ 健康保険資格確認書
                <br />□ パスポート　□ 在留カード　□ その他（　　　　　　）
              </div>
            </div>
          </div>

          {/* 買取事業者（買主）情報 */}
          <div className="flex flex-col justify-between border border-black p-3 text-xs">
            <div>
              <div className="mb-2 border-b border-black pb-1 text-xs font-bold tracking-wider">
                買取事業者（買主）
              </div>
              <dl className="space-y-1.5 leading-snug">
                <div className="flex gap-2">
                  <dt className="w-24 shrink-0 font-semibold">屋号・商号</dt>
                  <dd className="flex-1 font-bold">
                    {company.businessName.trim() || '【未設定：自社設定画面で屋号を登録】'}
                  </dd>
                </div>
                <div className="flex gap-2">
                  <dt className="w-24 shrink-0 font-semibold">古物商許可番号</dt>
                  <dd className="flex-1 tabular-nums">
                    {company.kobutsuLicenseNo.trim() || '【未設定：〇〇公安委員会 第〇〇号】'}
                  </dd>
                </div>
                <div className="flex gap-2">
                  <dt className="w-24 shrink-0 font-semibold">代表・担当者</dt>
                  <dd className="flex-1">
                    {company.representativeName.trim() || '【未設定】'}
                  </dd>
                </div>
                <div className="flex gap-2">
                  <dt className="w-24 shrink-0 font-semibold">所在地</dt>
                  <dd className="flex-1">
                    {company.address.trim() || '【未設定：店舗・事務所所在地】'}
                  </dd>
                </div>
                <div className="flex gap-2">
                  <dt className="w-24 shrink-0 font-semibold">電話番号</dt>
                  <dd className="flex-1 tabular-nums">
                    {company.phone.trim() || '【未設定：連絡先電話番号】'}
                  </dd>
                </div>
                {company.invoiceRegNo.trim() && (
                  <div className="flex gap-2">
                    <dt className="w-24 shrink-0 font-semibold">登録番号</dt>
                    <dd className="flex-1 tabular-nums">{company.invoiceRegNo.trim()}</dd>
                  </div>
                )}
              </dl>
            </div>
            <div className="mt-2 border-t border-dotted border-black pt-1.5 text-[10.5px]">
              案件種別：{deal.dealType}
            </div>
          </div>
        </section>

        {/* 買取品明細テーブル */}
        <section className="mt-4">
          <div className="mb-1.5 text-xs font-bold tracking-wider">買取品明細</div>
          <div className="overflow-x-auto print:overflow-visible">
          <table className="w-full border-collapse border border-black text-xs">
            <thead>
              <tr className="bg-slate-100 print:bg-white">
                <th className="w-10 border border-black px-2 py-1.5 text-center font-bold">No.</th>
                <th className="border border-black px-2 py-1.5 text-left font-bold">品名・特徴</th>
                <th className="w-28 border border-black px-2 py-1.5 text-left font-bold">
                  古物区分
                </th>
                <th className="w-24 border border-black px-2 py-1.5 text-center font-bold">
                  数量・重量
                </th>
                <th className="w-28 border border-black px-2 py-1.5 text-right font-bold">
                  金額（税込）
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, idx) => {
                const amountDisplay =
                  item.allocatedBuyPrice !== null
                    ? formatYen(item.allocatedBuyPrice)
                    : items.length === 1
                      ? formatYen(deal.totalBuyPrice)
                      : '一括買取内数';
                return (
                  <tr key={item.id}>
                    <td className="border border-black px-2 py-1.5 text-center tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="border border-black px-2 py-1.5 font-medium">
                      {item.name}
                      <span className="ml-1 text-[10.5px]">（ランク{item.conditionRank}）</span>
                    </td>
                    <td className="border border-black px-2 py-1.5 text-[11px]">
                      {item.kobutsuCategory}
                    </td>
                    <td className="border border-black px-2 py-1.5 text-center">
                      {item.quantityOrWeight}
                    </td>
                    <td className="border border-black px-2 py-1.5 text-right font-semibold tabular-nums">
                      {amountDisplay}
                    </td>
                  </tr>
                );
              })}

              {Array.from({ length: blankRowsCount }).map((_, idx) => (
                <tr key={`blank_${idx}`}>
                  <td className="border border-black px-2 py-2 text-center tabular-nums">
                    {items.length + idx + 1}
                  </td>
                  <td className="border border-black px-2 py-2">&nbsp;</td>
                  <td className="border border-black px-2 py-2">&nbsp;</td>
                  <td className="border border-black px-2 py-2">&nbsp;</td>
                  <td className="border border-black px-2 py-2">&nbsp;</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td
                  colSpan={4}
                  className="border border-black px-3 py-2 text-right text-sm font-bold"
                >
                  合計買取金額（税込）
                </td>
                <td className="border border-black px-2 py-2 text-right text-base font-bold tabular-nums">
                  {formatYen(deal.totalBuyPrice)}
                </td>
              </tr>
            </tfoot>
          </table>
          </div>
        </section>

        {/* お客様ご署名欄 */}
        <section className="mt-4 border border-black p-3 text-xs">
          <p className="leading-relaxed">
            上記のとおり売買契約を締結し、買取金額を受領いたしました。売主は上記物品の正当な所有者（または正当な委任を受けた代理人）であり、盗品・不正品ではないことを確認のうえ署名いたします。
          </p>
          <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
            <div className="text-xs">ご署名日：　　　年　　月　　日</div>
            <div className="flex w-full flex-wrap items-end justify-end gap-2 sm:w-auto sm:min-w-[240px]">
              <span className="font-semibold">お客様ご署名：</span>
              <span className="inline-block w-48 max-w-full border-b border-black pb-0.5 text-right sm:w-56">
                印
              </span>
            </div>
          </div>
        </section>

        {/* 特定商取引法に基づくクーリング・オフに関するご説明 */}
        <section className="mt-4 border-2 border-black p-3.5 text-[11px] leading-relaxed">
          <h2 className="mb-1.5 text-xs font-bold tracking-wide">
            【特定商取引法に基づくクーリング・オフに関するご説明】
          </h2>
          <ol className="list-decimal space-y-1 pl-4">
            <li>
              <strong>8日間の無条件解約（クーリング・オフ）：</strong>
              お客様は、本書面を受領された日から起算して<strong>8日間</strong>
              を経過するまでは、書面または電磁的記録（メール等）により、無条件で売買契約の申込みの撤回または契約の解除を行うことができます。
            </li>
            <li>
              <strong>効力発生時期と費用負担なし：</strong>
              クーリング・オフの通知を発信した時（郵便消印日等）に効力が生じます。契約解除に伴う損害賠償金・違約金等の請求は一切ございません。
            </li>
            <li>
              <strong>原状回復：</strong>
              すでに当社へ物品を引き渡されている場合、当社の費用負担で速やかに物品をご返還いたします。また、お受け取り済みの買取金額は当社へご返還いただきます。
            </li>
            <li>
              <strong>引渡し拒絶の権利：</strong>
              お客様は、本書面を受領された日から起算して8日間を経過するまでの間、当社に対して上記買受物品の引渡しを拒むことができます。
            </li>
          </ol>
          <p className="mt-2 text-[10px] leading-snug">
            ※お客様自らご自宅等への訪問・査定をご依頼いただいた場合であっても、物品の種類や取引形態により訪問購入規定の適用対象となる場合があります（事業者取引・店舗持込・適用除外物品等を除く）。ご不明点は上記連絡先までお問い合わせください。
          </p>
        </section>
      </article>
    </div>,
    document.body,
  );
}
