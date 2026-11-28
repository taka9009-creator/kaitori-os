const numberFormatter = new Intl.NumberFormat('ja-JP');

/**
 * 全角数字・全角記号・カンマ・通貨記号・空白を正規化して半角数値文字列へ変換する。
 */
export function normalizeNumericString(raw: string): string {
  if (!raw) return '';
  const halfWidth = raw
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[－ー−]/g, '-')
    .replace(/[＋]/g, '+')
    .replace(/[．。]/g, '.');

  return halfWidth.replace(/[,，、¥￥円\s\u3000]/g, '');
}

/**
 * 金額入力文字列を非負整数円に変換する。全角・カンマ混入・不正文字でも NaN を返さず 0 にフォールバックする。
 */
export function parseMoneyInput(raw: string): number {
  const normalized = normalizeNumericString(raw);
  if (!normalized) return 0;
  const cleaned = normalized.replace(/[^0-9.-]/g, '');
  if (!cleaned || cleaned === '-' || cleaned === '.' || cleaned === '-.') return 0;
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.round(num));
}

/**
 * 任意金額入力用（空文字や空白のみは null を返す）。
 */
export function parseOptionalMoneyInput(raw: string): number | null {
  const normalized = normalizeNumericString(raw);
  if (!normalized) return null;
  const cleaned = normalized.replace(/[^0-9.-]/g, '');
  if (!cleaned || cleaned === '-' || cleaned === '.' || cleaned === '-.') return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return null;
  return Math.max(0, Math.round(num));
}

/**
 * 小数を含む非負数値文字列をパースする（kg重量や手数料%入力用）。全角数字・全角小数点・カンマ混入に対応。
 */
export function parseDecimalInput(raw: string, maxDecimals = 2): number {
  const normalized = normalizeNumericString(raw).replace(/[%％]/g, '');
  if (!normalized) return 0;
  const cleaned = normalized.replace(/[^0-9.-]/g, '');
  if (!cleaned || cleaned === '-' || cleaned === '.' || cleaned === '-.') return 0;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return 0;
  const factor = Math.pow(10, Math.max(0, maxDecimals));
  return Math.round(num * factor) / factor;
}

/**
 * 数値を3桁カンマ区切り文字列に整形する。
 */
export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return numberFormatter.format(Math.round(value));
}

/**
 * 金額を「12,500円」「-3,000円」形式で整形する。
 */
export function formatYen(value: number): string {
  if (!Number.isFinite(value)) return '0円';
  const rounded = Math.round(value);
  return `${numberFormatter.format(rounded)}円`;
}

/**
 * 収支・粗利向けの符号付き金額表示（「+45,200円」「-2,100円」「0円」）。
 */
export function formatSignedYen(value: number): string {
  if (!Number.isFinite(value)) return '0円';
  const rounded = Math.round(value);
  if (rounded > 0) return `+${numberFormatter.format(rounded)}円`;
  return `${numberFormatter.format(rounded)}円`;
}

/**
 * YYYY-MM-DD をローカル日付（00:00:00）として解釈する（UTC解釈による1日ズレ防止）。
 */
export function parseLocalDate(isoDate: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

/**
 * ローカル日付を YYYY-MM-DD 文字列にフォーマットする。
 */
export function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * 今日の日付（ローカル YYYY-MM-DD）を返す。
 */
export function todayISO(): string {
  return toISODate(new Date());
}

/**
 * N日前のローカル日付（YYYY-MM-DD）を返す。
 */
export function daysAgoISO(days: number, baseDate: Date = new Date()): string {
  const target = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() - days);
  return toISODate(target);
}

/**
 * N日後（負数なら過去）のローカル日付（YYYY-MM-DD）を返す。
 */
export function daysFromNowISO(days: number, baseDate: Date = new Date()): string {
  const target = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + days);
  return toISODate(target);
}

/**
 * Nヶ月後のローカル日付（YYYY-MM-DD）を返す（月末は安全に丸める）。
 */
export function addMonthsISO(months: number, baseDate: Date = new Date()): string {
  const targetMonthStart = new Date(baseDate.getFullYear(), baseDate.getMonth() + months, 1);
  const lastDayOfTargetMonth = new Date(
    targetMonthStart.getFullYear(),
    targetMonthStart.getMonth() + 1,
    0,
  ).getDate();
  const clampedDay = Math.min(baseDate.getDate(), lastDayOfTargetMonth);
  return toISODate(
    new Date(targetMonthStart.getFullYear(), targetMonthStart.getMonth(), clampedDay),
  );
}

/**
 * 指定日（YYYY-MM-DD）が指定月（YYYY-MM）に属するか判定する。
 */
export function currentMonthKey(baseDate: Date = new Date()): string {
  const y = baseDate.getFullYear();
  const m = String(baseDate.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

/**
 * 月キーを日本語表示（例: 2026年11月）に整形する。
 */
export function formatMonthLabel(monthKey: string): string {
  if (monthKey === 'all') return '全期間';
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return monthKey;
  return `${match[1]}年${Number(match[2])}月`;
}

/**
 * YYYY-MM-DD を「11/28」や「2026/11/28」形式で表示する。
 */
export function formatDateJP(isoDate: string, includeYear = true): string {
  const parsed = parseLocalDate(isoDate);
  if (!parsed) return isoDate || '-';
  const y = parsed.getFullYear();
  const m = parsed.getMonth() + 1;
  const d = parsed.getDate();
  return includeYear ? `${y}/${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}` : `${m}/${d}`;
}

/**
 * 前後月キーを取得する（delta = -1 で前月、+1 で次月）。
 */
export function shiftMonthKey(monthKey: string, delta: number): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return currentMonthKey();
  const date = new Date(Number(match[1]), Number(match[2]) - 1 + delta, 1);
  return currentMonthKey(date);
}

/**
 * 簡易一意IDを生成する。
 */
export function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}
