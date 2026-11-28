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
  formatYen,
  generateId,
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
  note: string;
}

export function MarketingCostModal({
  isOpen,
  onClose,
  initialMonthKey,
}: MarketingCostModalProps) {
  const { marketingCosts, saveMarketingCostsBulk, deleteMarketingCost, notify } = useAppData();

  const [monthKey, setMonthKey] = useState<string>(() =>
    initialMonthKey && initialMonthKey !== 'all' ? initialMonthKey : currentMonthKey(),
  );
  const [rows, setRows] = useState<Record<AcquisitionChannel, DraftRow>>(() => {
    const init = {} as Record<AcquisitionChannel, DraftRow>;
    for (const ch of ACQUISITION_CHANNELS) {
      init[ch] = { existingId: null, cost: 0, note: '' };
    }
    return init;
  });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const nextMonth =
      initialMonthKey && initialMonthKey !== 'all' ? initialMonthKey : currentMonthKey();
    setMonthKey(nextMonth);
  }, [initialMonthKey, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const next = {} as Record<AcquisitionChannel, DraftRow>;
    for (const ch of ACQUISITION_CHANNELS) {
      const matched = marketingCosts.filter(
        (mc) => mc.monthKey === monthKey && mc.channel === ch,
      );
      const totalCost = matched.reduce((acc, m) => acc + m.cost, 0);
      const combinedNote = matched
        .map((m) => m.note.trim())
        .filter(Boolean)
        .join(' / ');
      next[ch] = {
        existingId: matched[0]?.id ?? null,
        cost: totalCost,
        note: combinedNote,
      };
    }
    setRows(next);
  }, [isOpen, marketingCosts, monthKey]);

  const totalCost = useMemo(
    () =>
      ACQUISITION_CHANNELS.reduce((acc, ch) => acc + (rows[ch]?.cost ?? 0), 0),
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
          (mc) => mc.monthKey === monthKey && mc.channel === ch,
        );
        if (draft.cost > 0 || draft.note.trim()) {
          toSave.push({
            id: draft.existingId ?? generateId('mc'),
            monthKey,
            channel: ch,
            cost: draft.cost,
            note: draft.note.trim(),
            updatedAt: nowIso,
          });
          // 同一月・同一経路で複数レコードに分かれていた場合は1レコードに統合する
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
      title="月次広告・集客コスト登録"
      subtitle="集客経路ごとの月別広告費・会場費・交流会費を登録してCPAとROIを自動算出します"
      size="xl"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-semibold text-slate-700 sm:text-sm">
            {formatMonthLabel(monthKey)} 合計広告費：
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
            <span>対象月</span>
          </div>
          <div className="inline-flex items-center rounded-lg border border-slate-300 bg-white p-0.5">
            <button
              type="button"
              onClick={() => setMonthKey((prev) => shiftMonthKey(prev, -1))}
              className="flex h-8 w-8 items-center justify-center rounded text-slate-600 hover:bg-slate-100"
              aria-label="前月"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-3 text-sm font-bold text-slate-900">
              {formatMonthLabel(monthKey)}
            </span>
            <button
              type="button"
              onClick={() => setMonthKey((prev) => shiftMonthKey(prev, 1))}
              className="flex h-8 w-8 items-center justify-center rounded text-slate-600 hover:bg-slate-100"
              aria-label="次月"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* 8経路入力リスト */}
        <div className="space-y-2.5">
          {ACQUISITION_CHANNELS.map((ch) => {
            const row = rows[ch] ?? { existingId: null, cost: 0, note: '' };
            return (
              <div
                key={ch}
                className="grid gap-3 rounded-xl border border-slate-200 bg-white p-3.5 sm:grid-cols-12 sm:items-center"
              >
                <div className="sm:col-span-4">
                  <div className="text-sm font-bold text-slate-900">{ch}</div>
                  <div className="text-[11px] text-slate-500">
                    {ACQUISITION_CHANNEL_HINTS[ch]}
                  </div>
                </div>

                <div className="sm:col-span-4">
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

                <div className="sm:col-span-4">
                  <input
                    type="text"
                    value={row.note}
                    onChange={(e) =>
                      setRows((prev) => ({
                        ...prev,
                        [ch]: { ...prev[ch], note: e.target.value },
                      }))
                    }
                    placeholder="媒体名・部数・会場メモ等"
                    className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs focus:border-[#1E3A8A] focus:outline-none sm:text-sm"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </form>
    </Modal>
  );
}
