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
// 1. 古物台帳用CSV
// =============================================================================

export const KOBUTSU_LEDGER_HEADERS = [
  '取引日',
  '取引区分',
  '紙伝票No.',
  '古物13区分',
  '品名・特徴',
  '数量/重量',
  '買取金額',
  '相手方区分',
  '相手方氏名/社名',
  '住所エリア',
  '本人確認済フラグ',
  'クーリングオフ書面交付フラグ',
  '売却日',
  '売却先',
  '売却金額',
  '取引ID（匿名配送対応）',
] as const;

export interface KobutsuLedgerCsvOptions {
  customers: Customer[];
  deals: Deal[];
  items: Item[];
  sales: Sale[];
  fromDate?: string;
  toDate?: string;
  includeNonKobutsu?: boolean;
}

export interface KobutsuLedgerCsvResult {
  csv: string;
  rowCount: number;
}

function isDateInRange(dateStr: string, fromDate?: string, toDate?: string): boolean {
  if (!dateStr) return false;
  if (fromDate && dateStr < fromDate) return false;
  if (toDate && dateStr > toDate) return false;
  return true;
}

export function buildKobutsuLedgerCsv({
  customers,
  deals,
  items,
  sales,
  fromDate = '',
  toDate = '',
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
    const itemDesc = `${item.name}（ランク${item.conditionRank} / ${item.unitType}）${bulkSuffix}`;

    const partyType = customer ? (customer.type === '法人元請け' ? '法人' : '個人') : '';
    const partyName = customer?.name ?? (item.dealId ? '' : '雑品プール');
    const partyArea = customer?.area ?? '';
    const idFlag = deal ? (deal.compliance.idVerified ? '済' : '未') : '';
    const coFlag = deal ? (deal.compliance.coolingOffChecked ? '済' : '未') : '';

    const itemSales = salesByItemMap.get(item.id) ?? [];

    if (itemSales.length === 0) {
      if (hasDateFilter && !isDateInRange(acquiredDate, fromDate, toDate)) {
        continue;
      }
      sortableRows.push({
        sortDate: acquiredDate,
        sortSlip: slipNo,
        sortSaleDate: '',
        cells: [
          acquiredDate,
          '買受',
          slipNo,
          item.kobutsuCategory,
          itemDesc,
          item.quantityOrWeight,
          buyAmountCell,
          partyType,
          partyName,
          partyArea,
          idFlag,
          coFlag,
          '',
          '',
          '',
          '',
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
        sortableRows.push({
          sortDate: acquiredDate,
          sortSlip: slipNo,
          sortSaleDate: sale.soldDate,
          cells: [
            acquiredDate,
            '買受/売却',
            slipNo,
            item.kobutsuCategory,
            itemDesc,
            item.quantityOrWeight,
            idx === 0 ? buyAmountCell : '',
            partyType,
            partyName,
            partyArea,
            idFlag,
            coFlag,
            sale.soldDate,
            sale.actualChannel,
            sale.salePrice,
            sale.transactionId,
          ],
        });
      });
    }
  }

  // 商品紐づけなしの単体売上（雑品プール売上等）
  if (includeNonKobutsu) {
    for (const sale of sales) {
      if (sale.itemId !== null) continue;
      if (hasDateFilter && !isDateInRange(sale.soldDate, fromDate, toDate)) {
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
          '売却',
          deal?.slipNo ?? '',
          '古物対象外・廃品',
          sale.note || '雑品プール一括売上',
          '',
          '',
          customer ? (customer.type === '法人元請け' ? '法人' : '個人') : '',
          customer?.name ?? '雑品プール',
          customer?.area ?? '',
          '',
          '',
          sale.soldDate,
          sale.actualChannel,
          sale.salePrice,
          sale.transactionId,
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
  '紙伝票No.',
  'ステータス',
  '案件種別',
  '顧客名/社名',
  '相手方区分',
  '集客経路',
  '総買取額',
  '商品売上合計',
  '紹介料収入',
  '総売上',
  '販売手数料',
  '送料',
  '移動・交通費',
  'その他諸経費',
  '移動・諸経費計',
  '最終粗利',
] as const;

export interface DealProfitTaxCsvOptions {
  customers: Customer[];
  deals: Deal[];
  sales: Sale[];
  periodMode: 'month' | 'year' | 'all';
  monthKey: string;
  year: string;
}

export interface DealProfitTaxCsvResult {
  csv: string;
  dealCount: number;
  poolSalesCount: number;
  totalRevenue: number;
  totalGrossProfit: number;
}

function matchesTaxPeriod(
  isoDate: string,
  periodMode: 'month' | 'year' | 'all',
  monthKey: string,
  year: string,
): boolean {
  if (periodMode === 'all') return true;
  if (periodMode === 'month') return isoDate.startsWith(`${monthKey}-`);
  return isoDate.startsWith(`${year}-`);
}

export function buildDealProfitTaxCsv({
  customers,
  deals,
  sales,
  periodMode,
  monthKey,
  year,
}: DealProfitTaxCsvOptions): DealProfitTaxCsvResult {
  const customerMap = new Map(customers.map((c) => [c.id, c]));

  const targetDeals = [...deals]
    .filter((d) => matchesTaxPeriod(d.dealDate, periodMode, monthKey, year))
    .sort((a, b) => a.dealDate.localeCompare(b.dealDate) || a.slipNo.localeCompare(b.slipNo));

  const poolSales = sales.filter(
    (s) => s.dealId === null && matchesTaxPeriod(s.soldDate, periodMode, monthKey, year),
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
  let sumTotalExpenses = 0;
  let sumGrossProfit = 0;

  for (const deal of targetDeals) {
    const customer = customerMap.get(deal.customerId);
    const fin = calculateDealFinancials(deal, sales);
    const allExpenses = deal.travelCost + deal.otherExpense + fin.totalSalesFee + fin.totalSalesShipping;

    sumBuyPrice += deal.totalBuyPrice;
    sumItemSales += fin.salesTotal;
    sumReferral += deal.referralIncome;
    sumRevenue += fin.cumulativeRevenue;
    sumFee += fin.totalSalesFee;
    sumShipping += fin.totalSalesShipping;
    sumTravel += deal.travelCost;
    sumOtherExpense += deal.otherExpense;
    sumTotalExpenses += allExpenses;
    sumGrossProfit += fin.grossProfit;

    rows.push([
      deal.dealDate,
      deal.slipNo,
      deal.status,
      deal.dealType,
      customer?.name ?? '不明顧客',
      customer?.type ?? '',
      customer?.channel ?? '',
      deal.totalBuyPrice,
      fin.salesTotal,
      deal.referralIncome,
      fin.cumulativeRevenue,
      fin.totalSalesFee,
      fin.totalSalesShipping,
      deal.travelCost,
      deal.otherExpense,
      allExpenses,
      fin.grossProfit,
    ]);
  }

  if (poolSales.length > 0) {
    const poolSalePrice = poolSales.reduce((acc, s) => acc + s.salePrice, 0);
    const poolFee = poolSales.reduce((acc, s) => acc + s.fee, 0);
    const poolShipping = poolSales.reduce((acc, s) => acc + s.shippingCost, 0);
    const poolExpenses = poolFee + poolShipping;
    const poolProfit = poolSalePrice - poolExpenses;

    sumItemSales += poolSalePrice;
    sumRevenue += poolSalePrice;
    sumFee += poolFee;
    sumShipping += poolShipping;
    sumTotalExpenses += poolExpenses;
    sumGrossProfit += poolProfit;

    const poolDateLabel =
      periodMode === 'month' ? monthKey : periodMode === 'year' ? year : '全期間';

    rows.push([
      poolDateLabel,
      '',
      '確定',
      '雑品プール',
      `雑品プール（案件外合算・${poolSales.length}件）`,
      '',
      '',
      0,
      poolSalePrice,
      0,
      poolSalePrice,
      poolFee,
      poolShipping,
      0,
      0,
      poolExpenses,
      poolProfit,
    ]);
  }

  if (rows.length > 0) {
    rows.push([
      '合計',
      '',
      '',
      '',
      `案件 ${targetDeals.length}件${poolSales.length > 0 ? ` + 雑品売上 ${poolSales.length}件` : ''}`,
      '',
      '',
      sumBuyPrice,
      sumItemSales,
      sumReferral,
      sumRevenue,
      sumFee,
      sumShipping,
      sumTravel,
      sumOtherExpense,
      sumTotalExpenses,
      sumGrossProfit,
    ]);
  }

  return {
    csv: buildBomCsv(DEAL_PROFIT_TAX_HEADERS, rows),
    dealCount: targetDeals.length,
    poolSalesCount: poolSales.length,
    totalRevenue: sumRevenue,
    totalGrossProfit: sumGrossProfit,
  };
}

// =============================================================================
// 3. 滞留在庫棚卸CSV
// =============================================================================

export const INVENTORY_VALUATION_HEADERS = [
  '棚卸基準日',
  '仕入日',
  '経過日数',
  '滞留アラート',
  '保管場所',
  '予定出口',
  'ステータス',
  '古物13区分',
  '品名・山',
  '単位区分',
  '数量/重量',
  '状態ランク',
  '個別仕入配賦額',
  'パート出品指示メモ',
  '案件・顧客',
  '紙伝票No.',
] as const;

export interface InventoryValuationCsvOptions {
  customers: Customer[];
  deals: Deal[];
  items: Item[];
  sales: Sale[];
  asOfDate?: string;
}

export interface InventoryValuationCsvResult {
  csv: string;
  itemCount: number;
  totalAllocatedBuyPrice: number;
  alertCount: number;
}

export function buildInventoryValuationCsv({
  customers,
  deals,
  items,
  sales,
  asOfDate = todayISO(),
}: InventoryValuationCsvOptions): InventoryValuationCsvResult {
  const customerMap = new Map(customers.map((c) => [c.id, c]));
  const dealMap = new Map(deals.map((d) => [d.id, d]));

  const salesByItemMap = new Map<string, Sale[]>();
  for (const sale of sales) {
    if (!sale.itemId) continue;
    const list = salesByItemMap.get(sale.itemId) ?? [];
    list.push(sale);
    salesByItemMap.set(sale.itemId, list);
  }

  interface SortableStockRow {
    elapsedDays: number;
    acquiredDate: string;
    cells: Array<string | number>;
  }

  const sortableRows: SortableStockRow[] = [];
  let totalAllocatedBuyPrice = 0;
  let alertCount = 0;

  for (const item of items) {
    if (item.acquiredDate > asOfDate) continue;
    if (item.status === '処分・廃棄') continue;

    const itemSales = salesByItemMap.get(item.id) ?? [];
    const soldBeforeOrOnAsOf = itemSales.some((s) => s.soldDate <= asOfDate);
    if (soldBeforeOrOnAsOf) continue;
    if (item.status === '売却済' && itemSales.length === 0) continue;

    // 基準日時点では未売却だった在庫（後に売れた品は「出品中」として経過日数を評価）
    const effectiveStatus = item.status === '売却済' ? '出品中' : item.status;
    const stagnation = calculateStagnation({ ...item, status: effectiveStatus }, asOfDate);
    const elapsedDays = stagnation.days ?? 0;

    if (stagnation.alertLevel !== 'none') alertCount += 1;
    if (item.allocatedBuyPrice !== null) totalAllocatedBuyPrice += item.allocatedBuyPrice;

    const deal = item.dealId ? dealMap.get(item.dealId) : undefined;
    const customer = deal ? customerMap.get(deal.customerId) : undefined;

    sortableRows.push({
      elapsedDays,
      acquiredDate: item.acquiredDate,
      cells: [
        asOfDate,
        item.acquiredDate,
        elapsedDays,
        stagnation.label ?? '',
        item.storageLocation,
        item.targetChannel,
        effectiveStatus,
        item.kobutsuCategory,
        item.name,
        item.unitType,
        item.quantityOrWeight,
        item.conditionRank,
        item.allocatedBuyPrice ?? '',
        item.staffInstruction,
        customer ? customer.name : item.dealId ? '不明顧客' : '雑品プール',
        deal?.slipNo ?? '',
      ],
    });
  }

  sortableRows.sort(
    (a, b) => b.elapsedDays - a.elapsedDays || a.acquiredDate.localeCompare(b.acquiredDate),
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
