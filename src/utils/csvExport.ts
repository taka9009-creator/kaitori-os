import {
  PRICE_MASTER_UNIT_TYPES,
  type ConditionRank,
  type Customer,
  type Deal,
  type Item,
  type PriceMasterItem,
  type PriceMasterUnitType,
  type Sale,
} from '../types/domain';
import { calculateDealFinancials, calculateStagnation } from './calculations';
import { generateId, normalizeNumericString, parseMoneyInput, todayISO } from './format';

/**
 * RFC 4180 に従いCSVセル値をエスケープする。
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const text = String(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/**
 * Excel文字化け防止用の UTF-8 BOM (\uFEFF) 付き・CRLF改行CSV文字列を生成する。
 */
export function buildBomCsv(
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<string | number | null | undefined>>,
): string {
  const lines = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(','));
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

/**
 * ブラウザ上で任意の文字列コンテンツをファイルとしてダウンロードする。
 * ダウンロード開始前にBlob URLが失効しないよう、DOMへ追加してクリックし遅延revokeする。
 */
export function downloadTextFile(
  filename: string,
  content: string,
  mimeType: string,
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1500);
}

/**
 * ブラウザ上でCSVファイルをダウンロードする。
 */
export function downloadCsvFile(filename: string, csvContent: string): void {
  downloadTextFile(filename, csvContent, 'text/csv;charset=utf-8;');
}

// =============================================================================
// 日付・ファイル名・絞り込み共通ヘルパー
// =============================================================================

function isDateInRange(dateStr: string, fromDate?: string, toDate?: string): boolean {
  if (!dateStr) return false;
  if (fromDate && dateStr < fromDate) return false;
  if (toDate && dateStr > toDate) return false;
  return true;
}

function daysBetweenISO(startISO: string, endISO: string): number | null {
  const m1 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startISO.trim());
  const m2 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(endISO.trim());
  if (!m1 || !m2) return null;
  const d1 = new Date(Number(m1[1]), Number(m1[2]) - 1, Number(m1[3]));
  const d2 = new Date(Number(m2[1]), Number(m2[2]) - 1, Number(m2[3]));
  return Math.max(0, Math.floor((d2.getTime() - d1.getTime()) / 86_400_000));
}

function isFullMonthRange(fromDate: string, toDate: string): boolean {
  if (!/^\d{4}-\d{2}-01$/.test(fromDate) || !/^\d{4}-\d{2}-\d{2}$/.test(toDate)) {
    return false;
  }
  if (fromDate.slice(0, 7) !== toDate.slice(0, 7)) return false;
  const year = Number(toDate.slice(0, 4));
  const month = Number(toDate.slice(5, 7));
  const lastDay = new Date(year, month, 0).getDate();
  return Number(toDate.slice(8, 10)) === lastDay;
}

/**
 * 出力ファイル名用の対象期間スラッグを生成する（例：202611 / 2026 / 20261101_20261115 / all）。
 */
export function formatCsvPeriodSlug(fromDate?: string, toDate?: string): string {
  const from = (fromDate ?? '').trim();
  const to = (toDate ?? '').trim();
  if (!from && !to) return 'all';
  if (from && to) {
    if (isFullMonthRange(from, to)) {
      return from.slice(0, 7).replace('-', '');
    }
    if (
      /^\d{4}-01-01$/.test(from) &&
      /^\d{4}-12-31$/.test(to) &&
      from.slice(0, 4) === to.slice(0, 4)
    ) {
      return from.slice(0, 4);
    }
    return `${from.replace(/-/g, '')}_${to.replace(/-/g, '')}`;
  }
  if (from) return `from_${from.replace(/-/g, '')}`;
  return `to_${to.replace(/-/g, '')}`;
}

// =============================================================================
// 1. 古物台帳・税務調査対応CSV
// =============================================================================

export const KOBUTSU_LEDGER_HEADERS = [
  '買取日',
  '紙伝票No',
  '案件種別',
  '古物13区分',
  '品名・特徴',
  '登録単位(単品/山/kg)',
  '数量・重量',
  '状態ランク',
  '個別仕入配賦額',
  '案件総買取額',
  '相手方区分(個人/法人)',
  '相手方氏名・社名',
  '相手方住所エリア',
  '所有権区分',
  '本人確認済',
  'クーリングオフ書面交付',
  '真贋チェック',
  '売却ステータス',
  '売却日',
  '売却先販路',
  '売却金額(税込)',
  '取引ID・明細No(匿名配送対応)',
  '備考',
] as const;

export type KobutsuLedgerFilterMode = 'all' | 'sold_only' | 'unsold_only' | 'high_value_10k';

export interface KobutsuLedgerCsvOptions {
  customers: Customer[];
  deals: Deal[];
  items: Item[];
  sales: Sale[];
  fromDate?: string;
  toDate?: string;
  filterMode?: KobutsuLedgerFilterMode;
  includeNonKobutsu?: boolean;
}

export interface KobutsuLedgerCsvResult {
  csv: string;
  rowCount: number;
}

export function buildKobutsuLedgerCsv({
  customers,
  deals,
  items,
  sales,
  fromDate = '',
  toDate = '',
  filterMode = 'all',
  includeNonKobutsu = true,
}: KobutsuLedgerCsvOptions): KobutsuLedgerCsvResult {
  const customerMap = new Map(customers.map((c) => [c.id, c]));
  const dealMap = new Map(deals.map((d) => [d.id, d]));

  const dealItemCountMap = new Map<string, number>();
  for (const item of items) {
    if (item.dealId) {
      dealItemCountMap.set(item.dealId, (dealItemCountMap.get(item.dealId) ?? 0) + 1);
    }
  }

  const salesByItemMap = new Map<string, Sale[]>();
  for (const sale of sales) {
    if (!sale.itemId) continue;
    const list = salesByItemMap.get(sale.itemId) ?? [];
    list.push(sale);
    salesByItemMap.set(sale.itemId, list);
  }
  for (const list of salesByItemMap.values()) {
    list.sort((a, b) => a.soldDate.localeCompare(b.soldDate));
  }

  interface SortableLedgerRow {
    sortDate: string;
    sortSlip: string;
    sortSaleDate: string;
    cells: Array<string | number>;
  }

  const sortableRows: SortableLedgerRow[] = [];
  const hasDateFilter = Boolean(fromDate || toDate);

  for (const item of items) {
    if (!includeNonKobutsu && item.kobutsuCategory === '古物対象外・廃品') {
      continue;
    }

    const deal = item.dealId ? dealMap.get(item.dealId) : undefined;
    const customer = deal ? customerMap.get(deal.customerId) : undefined;
    const acquiredDate = deal?.dealDate ?? item.acquiredDate;
    const slipNo = deal?.slipNo ?? '';
    const dealType = deal?.dealType ?? (item.dealId ? '' : '雑品プール');
    const dealItemCount = deal ? (dealItemCountMap.get(deal.id) ?? 0) : 0;

    let buyAmountCell: string | number = '';
    if (item.allocatedBuyPrice !== null) {
      buyAmountCell = item.allocatedBuyPrice;
    } else if (deal && dealItemCount === 1) {
      buyAmountCell = deal.totalBuyPrice;
    }

    const bulkSuffix =
      item.allocatedBuyPrice === null && deal && dealItemCount > 1
        ? ` [案件一括買取${deal.totalBuyPrice}円の内数]`
        : '';
    const itemDesc = `${item.name}${bulkSuffix}`;

    const partyType = customer ? (customer.type === '法人元請け' ? '法人' : '個人') : '';
    const partyName = customer?.name ?? (item.dealId ? '' : '雑品プール');
    const partyArea = customer?.area ?? '';
    const ownershipType = deal?.compliance.ownershipType ?? '';
    const idFlag = deal ? (deal.compliance.idVerified ? '済' : '未') : '';
    const coFlag = deal ? (deal.compliance.coolingOffChecked ? '済' : '未') : '';
    const authStatus = item.authenticityStatus ?? '';

    const itemSales = salesByItemMap.get(item.id) ?? [];
    const isSoldItem = itemSales.length > 0 || item.status === '売却済';

    if (filterMode === 'sold_only' && !isSoldItem) continue;
    if (filterMode === 'unsold_only' && isSoldItem) continue;

    const itemBuyNumeric =
      item.allocatedBuyPrice !== null
        ? item.allocatedBuyPrice
        : deal && dealItemCount === 1
          ? deal.totalBuyPrice
          : 0;

    if (itemSales.length === 0) {
      if (hasDateFilter && !isDateInRange(acquiredDate, fromDate, toDate)) {
        continue;
      }
      if (filterMode === 'high_value_10k' && itemBuyNumeric < 10000) {
        continue;
      }
      sortableRows.push({
        sortDate: acquiredDate,
        sortSlip: slipNo,
        sortSaleDate: '',
        cells: [
          acquiredDate,
          slipNo,
          dealType,
          item.kobutsuCategory,
          itemDesc,
          item.unitType,
          item.quantityOrWeight,
          item.conditionRank,
          buyAmountCell,
          deal ? deal.totalBuyPrice : '',
          partyType,
          partyName,
          partyArea,
          ownershipType,
          idFlag,
          coFlag,
          authStatus,
          item.status,
          '',
          '',
          '',
          '',
          item.staffInstruction,
        ],
      });
    } else {
      itemSales.forEach((sale, idx) => {
        if (
          hasDateFilter &&
          !isDateInRange(acquiredDate, fromDate, toDate) &&
          !isDateInRange(sale.soldDate, fromDate, toDate)
        ) {
          return;
        }
        if (
          filterMode === 'high_value_10k' &&
          itemBuyNumeric < 10000 &&
          sale.salePrice < 10000
        ) {
          return;
        }
        const remarkParts = [
          idx > 0 ? `[分割売却${idx + 1}件目]` : '',
          sale.note,
          item.staffInstruction,
        ].filter(Boolean);

        sortableRows.push({
          sortDate: acquiredDate,
          sortSlip: slipNo,
          sortSaleDate: sale.soldDate,
          cells: [
            acquiredDate,
            slipNo,
            dealType,
            item.kobutsuCategory,
            itemDesc,
            item.unitType,
            item.quantityOrWeight,
            item.conditionRank,
            idx === 0 ? buyAmountCell : '',
            idx === 0 && deal ? deal.totalBuyPrice : '',
            partyType,
            partyName,
            partyArea,
            ownershipType,
            idFlag,
            coFlag,
            authStatus,
            item.status,
            sale.soldDate,
            sale.actualChannel,
            sale.salePrice,
            sale.transactionId,
            remarkParts.join(' / '),
          ],
        });
      });
    }
  }

  // 商品紐づけなしの単体売上（雑品プール売上等）
  if (includeNonKobutsu && filterMode !== 'unsold_only') {
    for (const sale of sales) {
      if (sale.itemId !== null) continue;
      if (hasDateFilter && !isDateInRange(sale.soldDate, fromDate, toDate)) {
        continue;
      }
      if (filterMode === 'high_value_10k' && sale.salePrice < 10000) {
        continue;
      }
      const deal = sale.dealId ? dealMap.get(sale.dealId) : undefined;
      const customer = deal ? customerMap.get(deal.customerId) : undefined;
      sortableRows.push({
        sortDate: sale.soldDate,
        sortSlip: deal?.slipNo ?? '',
        sortSaleDate: sale.soldDate,
        cells: [
          sale.soldDate,
          deal?.slipNo ?? '',
          deal?.dealType ?? '雑品プール',
          '古物対象外・廃品',
          sale.note || '雑品プール一括売上',
          '',
          '',
          '',
          '',
          '',
          customer ? (customer.type === '法人元請け' ? '法人' : '個人') : '',
          customer?.name ?? '雑品プール',
          customer?.area ?? '',
          deal?.compliance.ownershipType ?? '',
          '',
          '',
          '',
          '売却済',
          sale.soldDate,
          sale.actualChannel,
          sale.salePrice,
          sale.transactionId,
          sale.note,
        ],
      });
    }
  }

  sortableRows.sort(
    (a, b) =>
      a.sortDate.localeCompare(b.sortDate) ||
      a.sortSlip.localeCompare(b.sortSlip) ||
      a.sortSaleDate.localeCompare(b.sortSaleDate),
  );

  return {
    csv: buildBomCsv(
      KOBUTSU_LEDGER_HEADERS,
      sortableRows.map((r) => r.cells),
    ),
    rowCount: sortableRows.length,
  };
}

// =============================================================================
// 2. 案件別収支・確定申告補助CSV
// =============================================================================

export const DEAL_PROFIT_TAX_HEADERS = [
  '案件日',
  '紙伝票No',
  'ステータス',
  '案件種別',
  '顧客名',
  '集客経路',
  '総買取支払額',
  '商品売上合計',
  '紹介料収入',
  '総収入',
  '販売手数料合計',
  '送料・市場費合計',
  '移動経費',
  'その他経費',
  '最終粗利',
  '粗利率(%)',
] as const;

export type DealProfitTaxFilterMode = 'all' | 'contract_only' | 'high_value_10k' | 'deficit_only';

export interface DealProfitTaxCsvOptions {
  customers: Customer[];
  deals: Deal[];
  sales: Sale[];
  fromDate?: string;
  toDate?: string;
  filterMode?: DealProfitTaxFilterMode;
}

export interface DealProfitTaxCsvResult {
  csv: string;
  dealCount: number;
  poolSalesCount: number;
  totalRevenue: number;
  totalGrossProfit: number;
}

export function buildDealProfitTaxCsv({
  customers,
  deals,
  sales,
  fromDate = '',
  toDate = '',
  filterMode = 'all',
}: DealProfitTaxCsvOptions): DealProfitTaxCsvResult {
  const customerMap = new Map(customers.map((c) => [c.id, c]));
  const hasDateFilter = Boolean(fromDate || toDate);

  const evaluatedDeals = [...deals]
    .filter((d) => (!hasDateFilter ? true : isDateInRange(d.dealDate, fromDate, toDate)))
    .map((deal) => ({
      deal,
      fin: calculateDealFinancials(deal, sales),
    }))
    .filter(({ deal, fin }) => {
      if (filterMode === 'contract_only') return deal.status === '成約';
      if (filterMode === 'high_value_10k') {
        return deal.totalBuyPrice >= 10000 || fin.cumulativeRevenue >= 10000;
      }
      if (filterMode === 'deficit_only') return fin.grossProfit < 0;
      return true;
    })
    .sort(
      (a, b) =>
        a.deal.dealDate.localeCompare(b.deal.dealDate) ||
        a.deal.slipNo.localeCompare(b.deal.slipNo),
    );

  const rawPoolSales = sales.filter(
    (s) => s.dealId === null && (!hasDateFilter || isDateInRange(s.soldDate, fromDate, toDate)),
  );

  const rows: Array<Array<string | number>> = [];

  let sumBuyPrice = 0;
  let sumItemSales = 0;
  let sumReferral = 0;
  let sumRevenue = 0;
  let sumFee = 0;
  let sumShipping = 0;
  let sumTravel = 0;
  let sumOtherExpense = 0;
  let sumGrossProfit = 0;

  for (const { deal, fin } of evaluatedDeals) {
    const customer = customerMap.get(deal.customerId);
    const marginRate: number | '' =
      fin.cumulativeRevenue > 0
        ? Number(((fin.grossProfit / fin.cumulativeRevenue) * 100).toFixed(1))
        : '';

    sumBuyPrice += deal.totalBuyPrice;
    sumItemSales += fin.salesTotal;
    sumReferral += deal.referralIncome;
    sumRevenue += fin.cumulativeRevenue;
    sumFee += fin.totalSalesFee;
    sumShipping += fin.totalSalesShipping;
    sumTravel += deal.travelCost;
    sumOtherExpense += deal.otherExpense;
    sumGrossProfit += fin.grossProfit;

    rows.push([
      deal.dealDate,
      deal.slipNo,
      deal.status,
      deal.dealType,
      customer?.name ?? '不明顧客',
      customer?.channel ?? '',
      deal.totalBuyPrice,
      fin.salesTotal,
      deal.referralIncome,
      fin.cumulativeRevenue,
      fin.totalSalesFee,
      fin.totalSalesShipping,
      deal.travelCost,
      deal.otherExpense,
      fin.grossProfit,
      marginRate,
    ]);
  }

  let includedPoolCount = 0;
  if (rawPoolSales.length > 0) {
    const filteredPoolSales =
      filterMode === 'high_value_10k'
        ? rawPoolSales.filter((s) => s.salePrice >= 10000)
        : rawPoolSales;

    if (filteredPoolSales.length > 0) {
      const poolSalePrice = filteredPoolSales.reduce((acc, s) => acc + s.salePrice, 0);
      const poolFee = filteredPoolSales.reduce((acc, s) => acc + s.fee, 0);
      const poolShipping = filteredPoolSales.reduce((acc, s) => acc + s.shippingCost, 0);
      const poolProfit = poolSalePrice - poolFee - poolShipping;

      const shouldIncludePool = filterMode === 'deficit_only' ? poolProfit < 0 : true;
      if (shouldIncludePool) {
        includedPoolCount = filteredPoolSales.length;
        const poolMargin: number | '' =
          poolSalePrice > 0 ? Number(((poolProfit / poolSalePrice) * 100).toFixed(1)) : '';
        const poolPeriodLabel = hasDateFilter
          ? `${fromDate || ''}〜${toDate || ''}`
          : '全期間';

        sumItemSales += poolSalePrice;
        sumRevenue += poolSalePrice;
        sumFee += poolFee;
        sumShipping += poolShipping;
        sumGrossProfit += poolProfit;

        rows.push([
          poolPeriodLabel,
          '',
          '確定',
          '案件外・雑品プール合算行',
          `案件外・雑品プール合算（${filteredPoolSales.length}件）`,
          '',
          0,
          poolSalePrice,
          0,
          poolSalePrice,
          poolFee,
          poolShipping,
          0,
          0,
          poolProfit,
          poolMargin,
        ]);
      }
    }
  }

  if (rows.length > 0) {
    const totalMargin: number | '' =
      sumRevenue > 0 ? Number(((sumGrossProfit / sumRevenue) * 100).toFixed(1)) : '';
    rows.push([
      '期間合計',
      '',
      '',
      '',
      `案件 ${evaluatedDeals.length}件${includedPoolCount > 0 ? ` + 雑品プール ${includedPoolCount}件` : ''}`,
      '',
      sumBuyPrice,
      sumItemSales,
      sumReferral,
      sumRevenue,
      sumFee,
      sumShipping,
      sumTravel,
      sumOtherExpense,
      sumGrossProfit,
      totalMargin,
    ]);
  }

  return {
    csv: buildBomCsv(DEAL_PROFIT_TAX_HEADERS, rows),
    dealCount: evaluatedDeals.length,
    poolSalesCount: includedPoolCount,
    totalRevenue: sumRevenue,
    totalGrossProfit: sumGrossProfit,
  };
}

// =============================================================================
// 3. 滞留在庫・棚卸評価CSV
// =============================================================================

export const INVENTORY_VALUATION_HEADERS = [
  '仕入日',
  '紙伝票No',
  '品名・特徴',
  '古物13区分',
  '予定出口',
  '現在ステータス',
  '保管場所',
  '未出品滞留日数',
  '販売滞留日数',
  '個別仕入配賦額',
  'パート出品指示メモ',
  '担当者',
] as const;

export type InventoryValuationFilterMode =
  | 'all'
  | 'stagnant_only'
  | 'unlisted_only'
  | 'high_value_10k';

export interface InventoryValuationCsvOptions {
  deals: Deal[];
  items: Item[];
  fromDate?: string;
  toDate?: string;
  filterMode?: InventoryValuationFilterMode;
  referenceDate?: string;
}

export interface InventoryValuationCsvResult {
  csv: string;
  itemCount: number;
  totalAllocatedBuyPrice: number;
  alertCount: number;
}

export function buildInventoryValuationCsv({
  deals,
  items,
  fromDate = '',
  toDate = '',
  filterMode = 'all',
  referenceDate = todayISO(),
}: InventoryValuationCsvOptions): InventoryValuationCsvResult {
  const dealMap = new Map(deals.map((d) => [d.id, d]));
  const hasDateFilter = Boolean(fromDate || toDate);

  interface SortableStockRow {
    sortDays: number;
    acquiredDate: string;
    cells: Array<string | number>;
  }

  const sortableRows: SortableStockRow[] = [];
  let totalAllocatedBuyPrice = 0;
  let alertCount = 0;

  for (const item of items) {
    if (item.status === '売却済' || item.status === '処分・廃棄') continue;

    const deal = item.dealId ? dealMap.get(item.dealId) : undefined;
    const acquiredDate = deal?.dealDate ?? item.acquiredDate;
    if (hasDateFilter && !isDateInRange(acquiredDate, fromDate, toDate)) {
      continue;
    }

    const stagnation = calculateStagnation(item, referenceDate);

    if (filterMode === 'stagnant_only' && stagnation.alertLevel === 'none') {
      continue;
    }
    if (
      filterMode === 'unlisted_only' &&
      item.status !== '未仕分け' &&
      item.status !== '出品準備中'
    ) {
      continue;
    }
    if (filterMode === 'high_value_10k' && (item.allocatedBuyPrice ?? 0) < 10000) {
      continue;
    }

    const unlistedDays: number | '' =
      item.status === '未仕分け' || item.status === '出品準備中'
        ? (daysBetweenISO(acquiredDate, referenceDate) ?? '')
        : '';

    const listedDays: number | '' =
      item.status === '出品中' && item.listedDate && item.listedDate.trim()
        ? (daysBetweenISO(item.listedDate.trim(), referenceDate) ?? '')
        : '';

    if (stagnation.alertLevel !== 'none') alertCount += 1;
    if (item.allocatedBuyPrice !== null) totalAllocatedBuyPrice += item.allocatedBuyPrice;

    const sortDays =
      typeof unlistedDays === 'number'
        ? unlistedDays
        : typeof listedDays === 'number'
          ? listedDays
          : (stagnation.days ?? 0);

    sortableRows.push({
      sortDays,
      acquiredDate,
      cells: [
        acquiredDate,
        deal?.slipNo ?? '',
        `${item.name}（${item.quantityOrWeight} / ランク${item.conditionRank}）`,
        item.kobutsuCategory,
        item.targetChannel,
        item.status,
        item.storageLocation,
        unlistedDays,
        listedDays,
        item.allocatedBuyPrice ?? '',
        item.staffInstruction,
        item.assignee?.trim() ?? '',
      ],
    });
  }

  sortableRows.sort(
    (a, b) => b.sortDays - a.sortDays || a.acquiredDate.localeCompare(b.acquiredDate),
  );

  return {
    csv: buildBomCsv(
      INVENTORY_VALUATION_HEADERS,
      sortableRows.map((r) => r.cells),
    ),
    itemCount: sortableRows.length,
    totalAllocatedBuyPrice,
    alertCount,
  };
}

// =============================================================================
// 4. 自社EC / Googleビジネスプロフィール掲載用CSV
// =============================================================================

export const EC_GBP_LISTING_HEADERS = [
  '商品名',
  '説明文',
  '価格',
  'カテゴリ',
  '状態',
  '在庫ステータス',
] as const;

const RANK_CONDITION_LABELS: Record<ConditionRank, string> = {
  S: '未使用に近い',
  A: '目立った傷や汚れなし',
  B: 'やや傷や汚れあり',
  C: '傷や汚れあり',
  D: '全体的に状態が悪い',
  E: 'ジャンク・現状品',
};

function extractSuggestedPriceFromMemo(text: string): number | '' {
  if (!text) return '';
  const match = /(?:開始|想定|売価|希望)[^\d０-９]{0,4}([0-9０-９,，]+)円?/.exec(text);
  if (!match) return '';
  const num = Number(normalizeNumericString(match[1]));
  return Number.isFinite(num) && num > 0 ? Math.round(num) : '';
}

export interface EcGbpListingCsvOptions {
  items: Item[];
  includePreparation?: boolean;
}

export interface EcGbpListingCsvResult {
  csv: string;
  rowCount: number;
}

/**
 * 出品中（オプションで出品準備中含む）の商品を、自社EC / Googleビジネスプロフィール商品掲載用の
 * UTF-8 BOM付きCSVとして出力する。
 */
export function buildEcGbpListingCsv({
  items,
  includePreparation = false,
}: EcGbpListingCsvOptions): EcGbpListingCsvResult {
  const targetItems = items
    .filter((item) =>
      includePreparation
        ? item.status === '出品中' || item.status === '出品準備中'
        : item.status === '出品中',
    )
    .sort((a, b) => (b.listedDate || b.acquiredDate).localeCompare(a.listedDate || a.acquiredDate));

  const rows = targetItems.map((item) => {
    const title = item.aiDraft?.title?.trim() || item.name;
    const description =
      item.aiDraft?.description?.trim() ||
      item.staffInstruction?.trim() ||
      `${item.name}（${item.quantityOrWeight}）`;
    const priceCell =
      item.aiDraft?.suggestedPriceMax ||
      item.aiDraft?.suggestedPriceMin ||
      extractSuggestedPriceFromMemo(item.staffInstruction);
    const category = item.aiDraft?.suggestedCategory?.trim() || item.kobutsuCategory;
    const rankLabel = `ランク${item.conditionRank}（${RANK_CONDITION_LABELS[item.conditionRank]}）`;
    const conditionText = item.aiDraft?.conditionNote?.trim()
      ? `${rankLabel} / ${item.aiDraft.conditionNote.replace(/\s+/g, ' ').slice(0, 80)}`
      : rankLabel;
    const stockStatus = item.status === '出品中' ? '在庫あり' : '出品準備中';

    return [title, description, priceCell, category, conditionText, stockStatus];
  });

  return {
    csv: buildBomCsv(EC_GBP_LISTING_HEADERS, rows),
    rowCount: rows.length,
  };
}

// =============================================================================
// 5. 最低保証（下限）価格早見表マスタ CSVエクスポート／インポート
// =============================================================================

export const PRICE_MASTER_CSV_HEADERS = [
  'ID',
  'カテゴリ',
  '品名',
  '条件メモ',
  '最低保証単価(税込)',
  '単位',
  '持ち込み先業者名',
  '更新日時',
] as const;

export interface PriceMasterCsvResult {
  csv: string;
  rowCount: number;
}

/**
 * PriceMasterItem 一覧を業者価格表更新・バックアップ対応の UTF-8 BOM付きCSV として出力する。
 */
export function buildPriceMasterCsv(items: PriceMasterItem[]): PriceMasterCsvResult {
  const rows = items.map((item) => [
    item.id,
    item.category,
    item.name,
    item.conditionNote,
    item.unitPrice,
    item.unitType,
    item.buyerName,
    item.updatedAt,
  ]);
  return {
    csv: buildBomCsv(PRICE_MASTER_CSV_HEADERS, rows),
    rowCount: rows.length,
  };
}

/**
 * RFC 4180 に準拠してCSV文字列を行・セルの2次元配列へパースする（BOM除去・引用符内改行/カンマ対応）。
 */
export function parseCsvRows(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(cell);
      if (row.some((c) => c.trim().length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      if (row.some((c) => c.trim().length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    if (row.some((c) => c.trim().length > 0)) rows.push(row);
  }
  return rows;
}

function normalizePriceUnitType(raw: string): PriceMasterUnitType {
  const trimmed = raw.trim().toLowerCase();
  if ((PRICE_MASTER_UNIT_TYPES as readonly string[]).includes(raw.trim())) {
    return raw.trim() as PriceMasterUnitType;
  }
  if (trimmed === 'ｋｇ' || trimmed.includes('キロ') || trimmed === 'kg') return 'kg';
  if (trimmed === 'ｇ' || trimmed.includes('グラム') || trimmed === 'g') return 'g';
  if (trimmed.includes('台')) return '台';
  return '個';
}

/**
 * 業者価格表やエクスポート済みCSVを読み込み、PriceMasterItem[] に変換する。
 * 既存IDまたは「品名+持ち込み先」が一致する場合はIDを維持して上書き更新できるようにする。
 */
export function parsePriceMasterCsv(
  rawCsv: string,
  existingItems: PriceMasterItem[] = [],
): PriceMasterItem[] {
  const rows = parseCsvRows(rawCsv);
  if (rows.length === 0) {
    throw new Error('CSVファイルに有効な行が見つかりません。');
  }

  const headerRow = rows[0].map((h) => h.trim());
  const looksLikeHeader = headerRow.some((h) =>
    /^(ID|id|カテゴリ|品名|品目名|単価|最低保証単価|単位|持ち込み先|業者)/.test(h),
  );

  const findCol = (patterns: RegExp[]): number =>
    headerRow.findIndex((h) => patterns.some((p) => p.test(h)));

  const colMap = looksLikeHeader
    ? {
        id: findCol([/^id$/i, /^マスタid$/i]),
        category: findCol([/カテゴリ/, /分類/]),
        name: findCol([/^品名$/, /^品目名$/, /商品名/]),
        conditionNote: findCol([/条件/, /備考/, /メモ/]),
        unitPrice: findCol([/単価/, /価格/, /保証/]),
        unitType: findCol([/単位/]),
        buyerName: findCol([/持ち込み先/, /業者/, /売却先/]),
      }
    : {
        id: 0,
        category: 1,
        name: 2,
        conditionNote: 3,
        unitPrice: 4,
        unitType: 5,
        buyerName: 6,
      };

  const dataRows = looksLikeHeader ? rows.slice(1) : rows;
  const existingById = new Map(existingItems.map((i) => [i.id, i]));
  const existingByComposite = new Map(
    existingItems.map((i) => [`${i.name.trim()}__${i.buyerName.trim()}`, i]),
  );

  const nowIso = new Date().toISOString();
  const parsedItems: PriceMasterItem[] = [];

  for (const row of dataRows) {
    const getCell = (idx: number): string => (idx >= 0 && idx < row.length ? row[idx].trim() : '');

    // ヘッダなし簡易4列〜7列にも対応（カテゴリ, 品名, 単価, 単位, 持ち込み先）
    let rawId = getCell(colMap.id);
    let category = getCell(colMap.category) || '貴金属・その他';
    let name = getCell(colMap.name);
    let conditionNote = getCell(colMap.conditionNote);
    let unitPrice = parseMoneyInput(getCell(colMap.unitPrice));
    let unitTypeRaw = getCell(colMap.unitType);
    let buyerName = getCell(colMap.buyerName);

    // もし標準8列ではなく先頭がIDでない場合（例: 品名,単価,単位,持ち込み先 等）のフォールバック
    if (!looksLikeHeader && row.length <= 5 && !name && row.length >= 2) {
      category = row[0]?.trim() || '貴金属・その他';
      name = row[1]?.trim() || '';
      unitPrice = parseMoneyInput(row[2] ?? '');
      unitTypeRaw = row[3] ?? '個';
      buyerName = row[4]?.trim() || '浜屋';
      conditionNote = '';
      rawId = '';
    }

    if (!name) continue;
    const cleanBuyer = buyerName || '浜屋';
    const matched =
      (rawId ? existingById.get(rawId) : undefined) ??
      existingByComposite.get(`${name}__${cleanBuyer}`);

    parsedItems.push({
      id: matched?.id ?? (rawId || generateId('pm')),
      category,
      name,
      conditionNote,
      unitPrice,
      unitType: normalizePriceUnitType(unitTypeRaw || '個'),
      buyerName: cleanBuyer,
      updatedAt: nowIso,
    });
  }

  if (parsedItems.length === 0) {
    throw new Error(
      'CSVから有効な価格マスタ行を取り込めませんでした。「品名」「最低保証単価」などの列が含まれているか確認してください。',
    );
  }

  return parsedItems;
}
