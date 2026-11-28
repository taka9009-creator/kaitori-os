import type { DealStatus, ItemStatus, TargetChannel } from '../../types/domain';
import type { FollowUpAlertInfo, StagnationInfo } from '../../utils/calculations';

const DEAL_STATUS_STYLE: Record<DealStatus, string> = {
  問合: 'border-slate-300 bg-slate-100 text-slate-700',
  アポ確定: 'border-blue-200 bg-blue-50 text-[#1E3A8A]',
  訪問済: 'border-amber-200 bg-amber-50 text-amber-800',
  成約: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  失注: 'border-red-200 bg-red-50 text-red-700',
};

const ITEM_STATUS_STYLE: Record<ItemStatus, string> = {
  未仕分け: 'border-slate-300 bg-slate-100 text-slate-700',
  出品準備中: 'border-amber-200 bg-amber-50 text-amber-800',
  出品中: 'border-blue-200 bg-blue-50 text-[#1E3A8A]',
  売却済: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  '処分・廃棄': 'border-slate-200 bg-slate-50 text-slate-500',
};

const TARGET_CHANNEL_STYLE: Record<TargetChannel, string> = {
  ネット単品: 'border-blue-200 bg-blue-50/70 text-[#1E3A8A]',
  '自社EC・地域直販': 'border-blue-300 bg-blue-50 text-[#1E3A8A]',
  市場山売り: 'border-slate-300 bg-slate-50 text-slate-800',
  '浜屋・スクラップ': 'border-slate-300 bg-slate-100 text-slate-800',
  業販: 'border-slate-300 bg-slate-50 text-slate-700',
  パート出品棚: 'border-indigo-200 bg-indigo-50 text-[#1E3A8A]',
  '寝かせ・保留': 'border-amber-200 bg-amber-50 text-amber-800',
};

export function DealStatusBadge({ status }: { status: DealStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${DEAL_STATUS_STYLE[status]}`}
    >
      {status}
    </span>
  );
}

export function ItemStatusBadge({ status }: { status: ItemStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${ITEM_STATUS_STYLE[status]}`}
    >
      {status}
    </span>
  );
}

export function TargetChannelBadge({ channel }: { channel: TargetChannel }) {
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${TARGET_CHANNEL_STYLE[channel]}`}
    >
      {channel}
    </span>
  );
}

export function StagnationBadge({ info }: { info: StagnationInfo }) {
  if (info.alertLevel === 'none' || !info.label) return null;
  if (info.alertLevel === 'danger') {
    return (
      <span className="inline-flex items-center rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700">
        {info.label}
      </span>
    );
  }
  if (info.alertLevel === 'warning') {
    return (
      <span className="inline-flex items-center rounded-md border border-red-200 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-red-700">
        {info.label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">
      {info.label}
    </span>
  );
}

export function FollowUpBadge({ info }: { info: FollowUpAlertInfo }) {
  if (info.alertLevel === 'none' || !info.label) return null;
  if (info.alertLevel === 'overdue') {
    return (
      <span className="inline-flex items-center rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700">
        {info.label}
      </span>
    );
  }
  if (info.alertLevel === 'due-soon') {
    return (
      <span className="inline-flex items-center rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">
        {info.label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-600">
      {info.label}
    </span>
  );
}
