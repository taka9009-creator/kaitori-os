import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Megaphone } from 'lucide-react';
import { useAppData } from '../../context/AppDataContext';
import {
  ACQUISITION_CHANNELS,
  ACQUISITION_CHANNEL_HINTS,
  type AcquisitionChannel,
  type MarketingCost,
} from '../../types/domain';
import {
  currentMonthKey,
  formatMonthLabel,
  formatNumber,
  formatYen,
  generateId,
  parseMoneyInput,
  shiftMonthKey,
} from '../../utils/format';
import { CurrencyInput } from '../common/CurrencyInput';
import { Modal } from '../common/Modal';

interface MarketingCostModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMonthKey?: string;
}

interface DraftRow {
  existingId: string | null;
  cost: number;
  volumeText: string;
  note: string;
}

function resolveInitialYearMonth(initial?: string): string {
  if (!initial || initial === 'all' || initial === 'this_month' || initial === 'last_3_months') {
    return currentMonthKey();
  }
  if (initial === 'last_month') {
    return shiftMonthKey(currentMonthKey(), -1);
  }
  if (/^\d{4}-\d{2}$/.test(initial)) {
    return initial;
  }
  return currentMonthKey();
}

export function MarketingCostModal({
  isOpen,
  onClose,
  initialMonthKey,
}: MarketingCostModalProps) {
  const { marketingCosts, saveMarketingCostsBulk, deleteMarketingCost, notify } = useAppData();

  const [monthKey, setMonthKey] = useState<string>(() => resolveInitialYearMonth(initialMonthKey));
  const [rows, setRows] = useState<Record<AcquisitionChannel, DraftRow>>(() => {
    const init = {} as Record<AcquisitionChannel, DraftRow>;
    for (const ch of ACQUISITION_CHANNELS) {
      init[ch] = { existingId: null, cost: 0, volumeText: '', note: '' };
    }
    return init;
  });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setMonthKey(resolveInitialYearMonth(initialMonthKey));
  }, [initialMonthKey, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const next = {} as Record<AcquisitionChannel, DraftRow>;
    for (const ch of ACQUISITION_CHANNELS) {
      const matched = marketingCosts.filter(
        (mc) => (mc.yearMonth || mc.monthKey) === monthKey && mc.channel === ch,
      );
      const totalCost = matched.reduce((acc, m) => acc + m.cost, 0);
      const totalVolume = matched.reduce((acc, m) => acc + (m.volume ?? 0), 0);
      const combinedNote = matched
        .map((m) => (m.note ?? '').trim())
        .filter(Boolean)
        .join(' / ');
      next[ch] = {
        existingId: matched[0]?.id ?? null,
        cost: totalCost,
        volumeText: totalVolume > 0 ? String(totalVolume) : '',
        note: combinedNote,
      };
    }
    setRows(next);
  }, [isOpen, marketingCosts, monthKey]);

  const totalCost = useMemo(
    () => ACQUISITION_CHANNELS.reduce((acc, ch) => acc + (rows[ch]?.cost ?? 0), 0),
    [rows],
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const nowIso = new Date().toISOString();
      const toSave: MarketingCost[] = [];
      const toDeleteIds: string[] = [];

      for (const ch of ACQUISITION_CHANNELS) {
        const draft = rows[ch];
        const matched = marketingCosts.filter(
          (mc) => (mc.yearMonth || mc.monthKey) === monthKey && mc.channel === ch,
        );
        const parsedVolume = parseMoneyInput(draft.volumeText);
        if (draft.cost > 0 || parsedVolume > 0 || draft.note.trim()) {
          const item: MarketingCost = {
            id: draft.existingId ?? generateId('mc'),
            yearMonth: monthKey,
            monthKey,
            channel: ch,
            cost: draft.cost,
            note: draft.note.trim(),
            updatedAt: nowIso,
          };
          if (parsedVolume > 0) {
            item.volume = parsedVolume;
          }
          toSave.push(item);
          for (const extra of matched.slice(1)) {
            toDeleteIds.push(extra.id);
          }
        } else {
          for (const existing of matched) {
            toDeleteIds.push(existing.id);
          }
        }
      }

      for (const id of toDeleteIds) {
        await deleteMarketingCost(id);
      }
      if (toSave.length > 0) {
        await saveMarketingCostsBulk(toSave, true);
      }
      notify('success', `${formatMonthLabel(monthKey)}の集客コストを保存しました`);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="月次広告・集客コスト管理"
      subtitle="対象月ごとに集客経路別の費用・配布数/クリック数・メモを一括登録し、CPAとROIを自動算出します"
      size="xl"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-semibold text-slate-700 sm:text-sm">
            {formatMonthLabel(monthKey)} 合計集客コスト：
            <span className="ml-1 text-base font-bold text-[#1E3A8A] tabular-nums">
              {formatYen(totalCost)}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              キャンセル
            </button>
            <button
              type="submit"
              form="marketing-cost-form"
              disabled={submitting}
              className="min-h-[42px] rounded-lg bg-[#1E3A8A] px-5 py-2 text-sm font-semibold text-white hover:bg-[#172D6B] disabled:opacity-60"
            >
              集客コストを保存
            </button>
          </div>
        </div>
      }
    >
      <form id="marketing-cost-form" onSubmit={handleSave} className="space-y-4">
        {/* 対象月切替 */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800 sm:text-sm">
            <Megaphone className="h-4 w-4 text-[#1E3A8A]" />
            <span>対象月（YYYY-MM）</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMonthKey((prev) => shiftMonthKey(prev, -1))}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-100"
              aria-label="前月"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <input
              type="month"
              value={monthKey}
              onChange={(e) => {
                if (/^\d{4}-\d{2}$/.test(e.target.value)) {
                  setMonthKey(e.target.value);
                }
              }}
              aria-label="集客コスト対象月"
              className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-bold text-slate-900 focus:border-[#1E3A8A] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setMonthKey((prev) => shiftMonthKey(prev, 1))}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-100"
              aria-label="次月"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* PC: シンプルな表形式フォーム */}
        <div className="hidden overflow-x-auto rounded-xl border border-slate-200 sm:block">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
              <tr>
                <th className="px-3 py-2.5">集客経路</th>
                <th className="w-44 px-3 py-2.5">集客コスト（税込）</th>
                <th className="w-36 px-3 py-2.5">配布数 / click等（任意）</th>
                <th className="px-3 py-2.5">媒体・内容メモ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {ACQUISITION_CHANNELS.map((ch) => {
                const row = rows[ch] ?? { existingId: null, cost: 0, volumeText: '', note: '' };
                const volNum = parseMoneyInput(row.volumeText);
                const unitCostText =
                  row.cost > 0 && volNum > 0
                    ? `単価 @${formatNumber(Math.round(row.cost / volNum))}円`
                    : null;

                return (
                  <tr key={ch} className="hover:bg-slate-50/50">
                    <td className="px-3 py-2.5 align-top">
                      <div className="font-bold text-slate-900">{ch}</div>
                      <div className="text-[11px] text-slate-400">
                        {ACQUISITION_CHANNEL_HINTS[ch]}
                      </div>
                    </td>
                    <td className="px-2.5 py-2 align-top">
                      <CurrencyInput
                        value={row.cost}
                        onChange={(val) =>
                          setRows((prev) => ({
                            ...prev,
                            [ch]: { ...prev[ch], cost: val },
                          }))
                        }
                        inputMode="numeric"
                        aria-label={`${ch}の集客コスト`}
                      />
                    </td>
                    <td className="px-2.5 py-2 align-top">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={row.volumeText}
                        onChange={(e) =>
                          setRows((prev) => ({
                            ...prev,
                            [ch]: { ...prev[ch], volumeText: e.target.value },
                          }))
                        }
                        placeholder="枚数/件数"
                        aria-label={`${ch}の配布数・クリック数`}
                        className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-right text-xs font-semibold text-slate-900 tabular-nums focus:border-[#1E3A8A] focus:outline-none sm:text-sm"
                      />
                      {unitCostText && (
                        <div className="mt-0.5 text-right text-[10px] text-slate-500 tabular-nums">
                          {unitCostText}
                        </div>
                      )}
                    </td>
                    <td className="px-2.5 py-2 align-top">
                      <input
                        type="text"
                        value={row.note}
                        onChange={(e) =>
                          setRows((prev) => ({
                            ...prev,
                            [ch]: { ...prev[ch], note: e.target.value },
                          }))
                        }
                        placeholder="媒体名・地域・会場費内訳等"
                        className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs focus:border-[#1E3A8A] focus:outline-none sm:text-sm"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* スマホ用入力カード */}
        <div className="space-y-2.5 sm:hidden">
          {ACQUISITION_CHANNELS.map((ch) => {
            const row = rows[ch] ?? { existingId: null, cost: 0, volumeText: '', note: '' };
            return (
              <div
                key={ch}
                className="space-y-2 rounded-xl border border-slate-200 bg-white p-3.5"
              >
                <div>
                  <div className="text-sm font-bold text-slate-900">{ch}</div>
                  <div className="text-[11px] text-slate-500">
                    {ACQUISITION_CHANNEL_HINTS[ch]}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      費用（円）
                    </label>
                    <CurrencyInput
                      value={row.cost}
                      onChange={(val) =>
                        setRows((prev) => ({
                          ...prev,
                          [ch]: { ...prev[ch], cost: val },
                        }))
                      }
                      aria-label={`${ch}の集客コスト`}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      配布数/click（任意）
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={row.volumeText}
                      onChange={(e) =>
                        setRows((prev) => ({
                          ...prev,
                          [ch]: { ...prev[ch], volumeText: e.target.value },
                        }))
                      }
                      placeholder="例: 5000"
                      className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-right text-sm font-semibold tabular-nums focus:border-[#1E3A8A] focus:outline-none"
                    />
                  </div>
                </div>
                <input
                  type="text"
                  value={row.note}
                  onChange={(e) =>
                    setRows((prev) => ({
                      ...prev,
                      [ch]: { ...prev[ch], note: e.target.value },
                    }))
                  }
                  placeholder="媒体名・メモ等"
                  className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs focus:border-[#1E3A8A] focus:outline-none"
                />
              </div>
            );
          })}
        </div>
      </form>
    </Modal>
  );
}
