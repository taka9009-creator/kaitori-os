import {
  ACQUISITION_CHANNELS,
  CUSTOMER_ATTRIBUTES,
  DEFAULT_APP_SETTINGS,
  DEFAULT_SHIPPING_RATES,
  SHIPPING_SIZE_KEYS,
  type AcquisitionChannel,
  type ActualChannel,
  type AppSettings,
  type AppraisalChannelId,
  type Customer,
  type CustomerAttribute,
  type Deal,
  type FloorPriceItem,
  type Item,
  type MarketingCost,
  type Sale,
  type ShippingSizeKey,
  type TargetChannel,
  type UnitType,
} from '../types/domain';
import { formatYen, parseLocalDate, shiftMonthKey, todayISO } from './format';

export interface DealFinancials {
  salesCount: number;
  salesTotal: number;
  cumulativeRevenue: number;
  totalSalesFee: number;
  totalSalesShipping: number;
  totalDirectExpenses: number; // travelCost + otherExpense
  totalSalesDeductions: number; // fee + shippingCost
  totalAllCosts: number; // totalBuyPrice + travelCost + otherExpense + fee + shippingCost
  grossProfit: number;
}

/**
 * 案件（親）の収支サマリーを自動計算する。
 * - 累積売上 = 紐づく全Saleの salePrice 合計 + referralIncome
 * - 最終粗利 = 累積売上 - totalBuyPrice - 紐づく全Saleの(fee + shippingCost) - travelCost - otherExpense
 */
export function calculateDealFinancials(deal: Deal, sales: Sale[]): DealFinancials {
  const dealSales = sales.filter((s) => s.dealId === deal.id);
  const salesTotal = dealSales.reduce((acc, s) => acc + s.salePrice, 0);
  const totalSalesFee = dealSales.reduce((acc, s) => acc + s.fee, 0);
  const totalSalesShipping = dealSales.reduce((acc, s) => acc + s.shippingCost, 0);

  const cumulativeRevenue = salesTotal + deal.referralIncome;
  const totalDirectExpenses = deal.travelCost + deal.otherExpense;
  const totalSalesDeductions = totalSalesFee + totalSalesShipping;
  const totalAllCosts = deal.totalBuyPrice + totalDirectExpenses + totalSalesDeductions;
  const grossProfit =
    cumulativeRevenue -
    deal.totalBuyPrice -
    totalSalesDeductions -
    deal.travelCost -
    deal.otherExpense;

  return {
    salesCount: dealSales.length,
    salesTotal,
    cumulativeRevenue,
    totalSalesFee,
    totalSalesShipping,
    totalDirectExpenses,
    totalSalesDeductions,
    totalAllCosts,
    grossProfit,
  };
}

/**
 * 個別売上レコードの純手取額（売価 - 手数料 - 送料）を返す。
 */
export function calculateSaleNet(sale: Sale): number {
  return sale.salePrice - sale.fee - sale.shippingCost;
}

export type StagnationAlertLevel = 'none' | 'caution' | 'warning' | 'danger';
export type StagnationStage = 'none' | 'unlisted' | 'listed';

export interface StagnationInfo {
  days: number | null;
  alertLevel: StagnationAlertLevel;
  stage: StagnationStage;
  label: string | null;
}

/**
 * 2段階の在庫滞留日数と警告判定を計算する（未売却・未処分のみ対象）。
 * - 未出品滞留（仕入日→今日）：「未仕分け」「出品準備中」で 7日超→警告(warning)、3日超→注意(caution)
 * - 販売滞留（出品日→今日）：「出品中」で 30日超→値下げ・市場流し検討(danger)
 */
export function calculateStagnation(
  item: Item,
  referenceDateISO: string = todayISO(),
): StagnationInfo {
  if (item.status === '売却済' || item.status === '処分・廃棄') {
    return { days: null, alertLevel: 'none', stage: 'none', label: null };
  }

  const reference = parseLocalDate(referenceDateISO);
  if (!reference) {
    return { days: null, alertLevel: 'none', stage: 'none', label: null };
  }

  if (item.status === '未仕分け' || item.status === '出品準備中') {
    const acquired = parseLocalDate(item.acquiredDate);
    if (!acquired) {
      return { days: null, alertLevel: 'none', stage: 'unlisted', label: null };
    }
    const days = Math.max(0, Math.floor((reference.getTime() - acquired.getTime()) / 86_400_000));
    if (days > 7) {
      return {
        days,
        alertLevel: 'warning',
        stage: 'unlisted',
        label: `未出品 ${days}日超・警告`,
      };
    }
    if (days > 3) {
      return {
        days,
        alertLevel: 'caution',
        stage: 'unlisted',
        label: `未出品 ${days}日超・注意`,
      };
    }
    return { days, alertLevel: 'none', stage: 'unlisted', label: null };
  }

  // 「出品中」の販売滞留は listedDate を起算日とし、未設定時のみ acquiredDate へフォールバック
  const baseIso = item.listedDate || item.acquiredDate;
  const listedBase = parseLocalDate(baseIso);
  if (!listedBase) {
    return { days: null, alertLevel: 'none', stage: 'listed', label: null };
  }
  const days = Math.max(0, Math.floor((reference.getTime() - listedBase.getTime()) / 86_400_000));

  if (days > 30) {
    return {
      days,
      alertLevel: 'danger',
      stage: 'listed',
      label: `出品 ${days}日超・値下げ/市場流し検討`,
    };
  }

  return { days, alertLevel: 'none', stage: 'listed', label: null };
}

export interface DashboardKpis {
  monthKey: string;
  visitCount: number;
  pendingCount: number;
  contractCount: number;
  closingRate: number; // 0-100
  dealSalesRevenue: number;
  poolSalesRevenue: number;
  referralRevenue: number;
  totalRevenue: number;
  totalBuyPrice: number;
  totalExpenses: number; // travelCost + otherExpense + fee + shippingCost
  grossProfit: number;
  avgGrossProfitPerVisit: number;
  stagnationCautionCount: number;
  stagnationWarningCount: number;
  stagnationDangerCount: number;
  stagnationTotalCount: number;
}

export function matchesPeriod(
  isoDateOrMonth: string,
  period: string,
  referenceDateISO: string = todayISO(),
): boolean {
  if (!isoDateOrMonth) return false;
  if (period === 'all') return true;
  const currentYm = referenceDateISO.slice(0, 7);
  if (period === 'this_month') {
    return isoDateOrMonth === currentYm || isoDateOrMonth.startsWith(`${currentYm}-`);
  }
  if (period === 'last_month') {
    const prevYm = shiftMonthKey(currentYm, -1);
    return isoDateOrMonth === prevYm || isoDateOrMonth.startsWith(`${prevYm}-`);
  }
  if (period === 'last_3_months') {
    const m0 = currentYm;
    const m1 = shiftMonthKey(currentYm, -1);
    const m2 = shiftMonthKey(currentYm, -2);
    return (
      isoDateOrMonth === m0 ||
      isoDateOrMonth.startsWith(`${m0}-`) ||
      isoDateOrMonth === m1 ||
      isoDateOrMonth.startsWith(`${m1}-`) ||
      isoDateOrMonth === m2 ||
      isoDateOrMonth.startsWith(`${m2}-`)
    );
  }
  return isoDateOrMonth === period || isoDateOrMonth.startsWith(`${period}-`);
}

/**
 * ダッシュボード用の期間別（今月・先月・過去3ヶ月・月指定・全期間）KPIを計算する。
 */
export function calculateMonthlyDashboardKpis(
  deals: Deal[],
  items: Item[],
  sales: Sale[],
  monthKey: string,
  referenceDateISO: string = todayISO(),
): DashboardKpis {
  const targetDeals = deals.filter((d) => matchesPeriod(d.dealDate, monthKey, referenceDateISO));
  const targetSales = sales.filter((s) => matchesPeriod(s.soldDate, monthKey, referenceDateISO));

  const visitDeals = targetDeals.filter(
    (d) => d.status === '訪問済' || d.status === '成約' || d.status === '失注',
  );
  const pendingDeals = targetDeals.filter(
    (d) => d.status === '問合' || d.status === 'アポ確定',
  );
  const contractDeals = targetDeals.filter((d) => d.status === '成約');

  const visitCount = visitDeals.length;
  const pendingCount = pendingDeals.length;
  const contractCount = contractDeals.length;
  const closingRate = visitCount > 0 ? (contractCount / visitCount) * 100 : 0;

  const dealSalesRevenue = targetSales
    .filter((s) => s.dealId !== null)
    .reduce((acc, s) => acc + s.salePrice, 0);
  const poolSalesRevenue = targetSales
    .filter((s) => s.dealId === null)
    .reduce((acc, s) => acc + s.salePrice, 0);
  const referralRevenue = targetDeals.reduce((acc, d) => acc + d.referralIncome, 0);
  const totalRevenue = dealSalesRevenue + poolSalesRevenue + referralRevenue;

  const totalBuyPrice = targetDeals.reduce((acc, d) => acc + d.totalBuyPrice, 0);
  const dealExpenses = targetDeals.reduce((acc, d) => acc + d.travelCost + d.otherExpense, 0);
  const saleDeductions = targetSales.reduce((acc, s) => acc + s.fee + s.shippingCost, 0);
  const totalExpenses = dealExpenses + saleDeductions;

  const grossProfit = totalRevenue - totalBuyPrice - totalExpenses;
  const avgGrossProfitPerVisit = visitCount > 0 ? Math.round(grossProfit / visitCount) : 0;

  let stagnationCautionCount = 0;
  let stagnationWarningCount = 0;
  let stagnationDangerCount = 0;
  for (const item of items) {
    const info = calculateStagnation(item, referenceDateISO);
    if (info.alertLevel === 'caution') stagnationCautionCount += 1;
    if (info.alertLevel === 'warning') stagnationWarningCount += 1;
    if (info.alertLevel === 'danger') stagnationDangerCount += 1;
  }

  return {
    monthKey,
    visitCount,
    pendingCount,
    contractCount,
    closingRate,
    dealSalesRevenue,
    poolSalesRevenue,
    referralRevenue,
    totalRevenue,
    totalBuyPrice,
    totalExpenses,
    grossProfit,
    avgGrossProfitPerVisit,
    stagnationCautionCount,
    stagnationWarningCount,
    stagnationDangerCount,
    stagnationTotalCount:
      stagnationCautionCount + stagnationWarningCount + stagnationDangerCount,
  };
}

/**
 * 予定出口から売上確定時のデフォルト実売販路を推定する。
 */
export function guessDefaultActualChannel(targetChannel: TargetChannel): ActualChannel {
  switch (targetChannel) {
    case '自社EC・地域直販':
      return '自社EC・地域直販';
    case 'ネット単品':
    case 'パート出品棚':
      return 'ヤフオク';
    case '市場山売り':
      return '古物市場';
    case '浜屋・スクラップ':
      return '浜屋・スクラップ';
    case '業販':
      return '業販';
    case '寝かせ・保留':
    default:
      return 'その他';
  }
}

/**
 * 現場クイックメモの1行テキストから単位区分を推定する。
 */
export function guessUnitTypeFromText(line: string): UnitType {
  if (/(\bkg\b|ＫＧ|キロ|銅|雑線|鉄|真鍮|アルミ|スクラップ)/i.test(line)) {
    return 'kg計量';
  }
  if (/(山|まとめ|一式|セット|段ボール|箱|コンテナ|袋)/i.test(line)) {
    return 'まとめ山';
  }
  return '単品';
}

export interface ReverseAppraisalInput {
  expectedSalePrice: number;
  feeRatePercent: number;
  estimatedShippingCost: number;
  estimatedLaborCost?: number;
  targetMode: 'rate' | 'amount';
  targetMarginPercent: number;
  targetProfitAmount: number;
}

export interface ReverseAppraisalResult {
  expectedSalePrice: number;
  feeRatePercent: number;
  feeAmount: number;
  estimatedShippingCost: number;
  estimatedLaborCost: number;
  desiredProfit: number;
  breakEvenBuyPrice: number;
  recommendedBuyPrice: number;
  offerRangeHalfMin: number; // 推奨買取価格の50%
  offerRangeMin: number; // 推奨買取価格の70%（既存互換）
  offerRangeMax: number; // 推奨買取価格の100%
  retail20Min: number; // 中古販売相場の20%目安
  retail50Max: number; // 中古販売相場の50%目安
  market60Price: number; // 市場相場6割目安
  marketBuy30Min: number; // 市場相場6割時の買取3割目安
  marketBuy40Max: number; // 市場相場6割時の買取4割目安
  expectedProfitAtRecommended: number;
  expectedMarginAtRecommended: number;
  isDeficitRisk: boolean;
  isTargetUnreachable: boolean;
}

/**
 * 想定売価・販路手数料・送料・作業コスト・目標粗利から、損益分岐点と推奨買取価格を逆算する。
 */
export function calculateReverseAppraisal(
  input: ReverseAppraisalInput,
): ReverseAppraisalResult {
  const expectedSalePrice = Math.max(0, Math.round(input.expectedSalePrice));
  const feeRatePercent = Math.min(100, Math.max(0, input.feeRatePercent));
  const estimatedShippingCost = Math.max(0, Math.round(input.estimatedShippingCost));
  const estimatedLaborCost = Math.max(0, Math.round(input.estimatedLaborCost ?? 0));

  const feeAmount = Math.round(expectedSalePrice * (feeRatePercent / 100));
  const rawBreakEven =
    expectedSalePrice - feeAmount - estimatedShippingCost - estimatedLaborCost;
  const breakEvenBuyPrice = Math.max(0, rawBreakEven);

  const clampedMarginPercent = Math.min(95, Math.max(0, input.targetMarginPercent));
  const desiredProfit =
    input.targetMode === 'rate'
      ? Math.round(expectedSalePrice * (clampedMarginPercent / 100))
      : Math.max(0, Math.round(input.targetProfitAmount));

  const rawRecommended = rawBreakEven - desiredProfit;
  const recommendedBuyPrice = Math.max(0, rawRecommended);
  const offerRangeHalfMin = Math.round(recommendedBuyPrice * 0.5);
  const offerRangeMin = Math.round(recommendedBuyPrice * 0.7);
  const offerRangeMax = recommendedBuyPrice;

  const retail20Min = Math.round(expectedSalePrice * 0.2);
  const retail50Max = Math.round(expectedSalePrice * 0.5);
  const market60Price = Math.round(expectedSalePrice * 0.6);
  const marketBuy30Min = Math.round(expectedSalePrice * 0.3);
  const marketBuy40Max = Math.round(expectedSalePrice * 0.4);

  const expectedProfitAtRecommended = rawBreakEven - recommendedBuyPrice;
  const expectedMarginAtRecommended =
    expectedSalePrice > 0 ? (expectedProfitAtRecommended / expectedSalePrice) * 100 : 0;

  return {
    expectedSalePrice,
    feeRatePercent,
    feeAmount,
    estimatedShippingCost,
    estimatedLaborCost,
    desiredProfit,
    breakEvenBuyPrice,
    recommendedBuyPrice,
    offerRangeHalfMin,
    offerRangeMin,
    offerRangeMax,
    retail20Min,
    retail50Max,
    market60Price,
    marketBuy30Min,
    marketBuy40Max,
    expectedProfitAtRecommended,
    expectedMarginAtRecommended,
    isDeficitRisk: expectedSalePrice > 0 && rawBreakEven <= 0,
    isTargetUnreachable: expectedSalePrice > 0 && rawBreakEven > 0 && rawRecommended < 0,
  };
}

export interface FloorEstimateLine {
  item: FloorPriceItem;
  quantity: number;
  subtotal: number;
}

export interface FloorEstimateDestinationSummary {
  buyerName: string;
  destination: string;
  subtotal: number;
  itemCount: number;
}

export interface FloorEstimateResult {
  lines: FloorEstimateLine[];
  grandTotal: number;
  byDestination: FloorEstimateDestinationSummary[];
}

/**
 * 最低保証早見表から選択した品目と数量（個・kg・g・台）の合計額および持ち込み先業者別小計を算出する。
 */
export function calculateFloorEstimate(
  entries: Array<{ item: FloorPriceItem; quantity: number }>,
): FloorEstimateResult {
  const lines: FloorEstimateLine[] = entries
    .filter((entry) => entry.quantity > 0)
    .map((entry) => ({
      item: entry.item,
      quantity: entry.quantity,
      subtotal: Math.round(entry.item.unitPrice * Math.max(0, entry.quantity)),
    }));

  let grandTotal = 0;
  const destMap = new Map<string, FloorEstimateDestinationSummary>();

  for (const line of lines) {
    grandTotal += line.subtotal;
    const buyer = line.item.buyerName.trim() || '持ち込み先未設定';
    const current = destMap.get(buyer);
    if (current) {
      current.subtotal += line.subtotal;
      current.itemCount += 1;
    } else {
      destMap.set(buyer, {
        buyerName: buyer,
        destination: buyer,
        subtotal: line.subtotal,
        itemCount: 1,
      });
    }
  }

  const byDestination = Array.from(destMap.values()).sort(
    (a, b) => b.subtotal - a.subtotal,
  );

  return {
    lines,
    grandTotal,
    byDestination,
  };
}

export const calculatePriceMasterEstimate = calculateFloorEstimate;

/**
 * 逆算電卓の販路プリセットから、現場クイック入力用の初期予定出口を返す。
 */
export function mapAppraisalChannelToTargetChannel(
  channel: AppraisalChannelId,
): TargetChannel {
  switch (channel) {
    case '自社EC':
      return '自社EC・地域直販';
    case '古物市場':
      return '市場山売り';
    case '業販・スクラップ':
      return '浜屋・スクラップ';
    case 'ヤフオク':
    case 'メルカリShops':
    case 'Amazon':
    case '手動入力':
    default:
      return 'ネット単品';
  }
}

export interface ChannelFunnelRow {
  channel: AcquisitionChannel;
  inquiryCount: number;
  appointmentCount: number;
  appointmentRate: number | null;
  visitCount: number;
  contractCount: number;
  closingRate: number | null;
  marketingCost: number;
  totalVolume: number;
  cpa: number | null;
  totalGrossProfit: number;
  avgGrossProfitPerVisit: number | null;
  roi: number;
  isLowAppointmentRate: boolean;
  isNegativeRoi: boolean;
  hasActivity: boolean;
}

export interface ChannelFunnelSummary {
  monthKey: string;
  rows: ChannelFunnelRow[];
  totals: {
    inquiryCount: number;
    appointmentCount: number;
    appointmentRate: number | null;
    visitCount: number;
    contractCount: number;
    closingRate: number | null;
    marketingCost: number;
    totalVolume: number;
    cpa: number | null;
    totalGrossProfit: number;
    avgGrossProfitPerVisit: number | null;
    roi: number;
  };
}

/**
 * 集客経路別のファネル転換率（問合→アポ→訪問→成約）、CPA、1訪問平均粗利、ROIを算出する。
 */
export function calculateChannelFunnelMetrics(
  deals: Deal[],
  customers: Customer[],
  sales: Sale[],
  marketingCosts: MarketingCost[],
  periodKey: string,
  referenceDateISO: string = todayISO(),
): ChannelFunnelSummary {
  const customerMap = new Map(customers.map((c) => [c.id, c]));
  const targetDeals = deals.filter((d) => matchesPeriod(d.dealDate, periodKey, referenceDateISO));
  const targetCosts = marketingCosts.filter((mc) =>
    matchesPeriod(mc.yearMonth || mc.monthKey, periodKey, referenceDateISO),
  );

  const dealsByChannel = new Map<AcquisitionChannel, Deal[]>();
  const costByChannel = new Map<AcquisitionChannel, number>();
  const volumeByChannel = new Map<AcquisitionChannel, number>();
  for (const ch of ACQUISITION_CHANNELS) {
    dealsByChannel.set(ch, []);
    costByChannel.set(ch, 0);
    volumeByChannel.set(ch, 0);
  }

  for (const deal of targetDeals) {
    const cust = customerMap.get(deal.customerId);
    if (!cust) continue;
    dealsByChannel.get(cust.channel)?.push(deal);
  }

  for (const mc of targetCosts) {
    costByChannel.set(mc.channel, (costByChannel.get(mc.channel) ?? 0) + mc.cost);
    volumeByChannel.set(
      mc.channel,
      (volumeByChannel.get(mc.channel) ?? 0) + (mc.volume ?? 0),
    );
  }

  const rows: ChannelFunnelRow[] = ACQUISITION_CHANNELS.map((channel) => {
    const chDeals = dealsByChannel.get(channel) ?? [];
    const inquiryCount = chDeals.length;
    const appointmentCount = chDeals.filter((d) => d.status !== '問合').length;
    const appointmentRate =
      inquiryCount > 0 ? (appointmentCount / inquiryCount) * 100 : null;

    const visitCount = chDeals.filter(
      (d) => d.status === '訪問済' || d.status === '成約' || d.status === '失注',
    ).length;
    const contractCount = chDeals.filter((d) => d.status === '成約').length;
    const closingRate = visitCount > 0 ? (contractCount / visitCount) * 100 : null;

    const marketingCost = costByChannel.get(channel) ?? 0;
    const totalVolume = volumeByChannel.get(channel) ?? 0;
    const cpa = contractCount > 0 ? Math.round(marketingCost / contractCount) : null;
    const totalGrossProfit = chDeals.reduce(
      (acc, deal) => acc + calculateDealFinancials(deal, sales).grossProfit,
      0,
    );
    const avgGrossProfitPerVisit =
      visitCount > 0 ? Math.round(totalGrossProfit / visitCount) : null;
    const roi = totalGrossProfit - marketingCost;

    return {
      channel,
      inquiryCount,
      appointmentCount,
      appointmentRate,
      visitCount,
      contractCount,
      closingRate,
      marketingCost,
      totalVolume,
      cpa,
      totalGrossProfit,
      avgGrossProfitPerVisit,
      roi,
      isLowAppointmentRate: appointmentRate !== null && appointmentRate < 50,
      isNegativeRoi: roi < 0,
      hasActivity: inquiryCount > 0 || marketingCost > 0,
    };
  });

  const totalInquiry = rows.reduce((acc, r) => acc + r.inquiryCount, 0);
  const totalAppointment = rows.reduce((acc, r) => acc + r.appointmentCount, 0);
  const totalVisit = rows.reduce((acc, r) => acc + r.visitCount, 0);
  const totalContract = rows.reduce((acc, r) => acc + r.contractCount, 0);
  const totalMarketingCost = rows.reduce((acc, r) => acc + r.marketingCost, 0);
  const totalVolume = rows.reduce((acc, r) => acc + r.totalVolume, 0);
  const totalGrossProfit = rows.reduce((acc, r) => acc + r.totalGrossProfit, 0);

  return {
    monthKey: periodKey,
    rows,
    totals: {
      inquiryCount: totalInquiry,
      appointmentCount: totalAppointment,
      appointmentRate: totalInquiry > 0 ? (totalAppointment / totalInquiry) * 100 : null,
      visitCount: totalVisit,
      contractCount: totalContract,
      closingRate: totalVisit > 0 ? (totalContract / totalVisit) * 100 : null,
      marketingCost: totalMarketingCost,
      totalVolume,
      cpa: totalContract > 0 ? Math.round(totalMarketingCost / totalContract) : null,
      totalGrossProfit,
      avgGrossProfitPerVisit:
        totalVisit > 0 ? Math.round(totalGrossProfit / totalVisit) : null,
      roi: totalGrossProfit - totalMarketingCost,
    },
  };
}

export interface AttributePerformanceRow {
  attribute: CustomerAttribute;
  label: string;
  dealCount: number;
  visitCount: number;
  contractCount: number;
  closingRate: number | null;
  totalGrossProfit: number;
  avgGrossProfit: number | null;
  avgGrossProfitPerVisit: number | null;
  profitSharePercent: number;
}

/**
 * 顧客属性別の件数・成約率・平均最終粗利・総粗利構成比を集計する。
 */
export function calculateAttributePerformance(
  deals: Deal[],
  customers: Customer[],
  sales: Sale[],
  periodKey: string,
  referenceDateISO: string = todayISO(),
): AttributePerformanceRow[] {
  const customerMap = new Map(customers.map((c) => [c.id, c]));
  const targetDeals = deals.filter((d) => matchesPeriod(d.dealDate, periodKey, referenceDateISO));

  const dealsByAttr = new Map<CustomerAttribute, Deal[]>();
  for (const attr of CUSTOMER_ATTRIBUTES) {
    dealsByAttr.set(attr, []);
  }

  for (const deal of targetDeals) {
    const cust = customerMap.get(deal.customerId);
    if (!cust) continue;
    dealsByAttr.get(cust.attribute)?.push(deal);
  }

  const baseRows = CUSTOMER_ATTRIBUTES.map((attribute) => {
    const attrDeals = dealsByAttr.get(attribute) ?? [];
    const dealCount = attrDeals.length;
    const visitCount = attrDeals.filter(
      (d) => d.status === '訪問済' || d.status === '成約' || d.status === '失注',
    ).length;
    const contractCount = attrDeals.filter((d) => d.status === '成約').length;
    const closingRate = visitCount > 0 ? (contractCount / visitCount) * 100 : null;
    const totalGrossProfit = attrDeals.reduce(
      (acc, d) => acc + calculateDealFinancials(d, sales).grossProfit,
      0,
    );
    const avgGrossProfitPerVisit =
      visitCount > 0 ? Math.round(totalGrossProfit / visitCount) : null;
    const avgGrossProfit =
      visitCount > 0
        ? Math.round(totalGrossProfit / visitCount)
        : dealCount > 0
          ? Math.round(totalGrossProfit / dealCount)
          : null;

    return {
      attribute,
      label: attribute === '法人' ? '法人元請け' : attribute,
      dealCount,
      visitCount,
      contractCount,
      closingRate,
      totalGrossProfit,
      avgGrossProfit,
      avgGrossProfitPerVisit,
    };
  });

  const positiveTotalProfit = baseRows.reduce(
    (acc, row) => (row.totalGrossProfit > 0 ? acc + row.totalGrossProfit : acc),
    0,
  );

  return baseRows.map((row) => ({
    ...row,
    profitSharePercent:
      positiveTotalProfit > 0 && row.totalGrossProfit > 0
        ? (row.totalGrossProfit / positiveTotalProfit) * 100
        : 0,
  }));
}

export type FollowUpAlertLevel = 'none' | 'overdue' | 'due-soon' | 'scheduled';

export interface FollowUpAlertInfo {
  daysUntil: number | null;
  alertLevel: FollowUpAlertLevel;
  label: string | null;
}

/**
 * 顧客の次回連絡予定日（nextFollowUpDate）に基づくリマインド判定を行う。
 */
export function calculateFollowUpAlert(
  customer: Pick<Customer, 'nextFollowUpDate'>,
  referenceDateISO: string = todayISO(),
  leadDays = 14,
): FollowUpAlertInfo {
  if (!customer.nextFollowUpDate) {
    return { daysUntil: null, alertLevel: 'none', label: null };
  }
  const target = parseLocalDate(customer.nextFollowUpDate);
  const reference = parseLocalDate(referenceDateISO);
  if (!target || !reference) {
    return { daysUntil: null, alertLevel: 'none', label: null };
  }

  const daysUntil = Math.round((target.getTime() - reference.getTime()) / 86_400_000);
  if (daysUntil < 0) {
    return {
      daysUntil,
      alertLevel: 'overdue',
      label: `期限超過（${Math.abs(daysUntil)}日経過）`,
    };
  }
  if (daysUntil === 0) {
    return {
      daysUntil: 0,
      alertLevel: 'due-soon',
      label: '本日連絡予定',
    };
  }
  if (daysUntil <= leadDays) {
    return {
      daysUntil,
      alertLevel: 'due-soon',
      label: `あと${daysUntil}日`,
    };
  }
  return {
    daysUntil,
    alertLevel: 'scheduled',
    label: `あと${daysUntil}日`,
  };
}

export interface CustomerReferralStats {
  customerId: string;
  referredCustomerCount: number;
  referredCustomerIds: string[];
  referredDealCount: number;
  referredContractCount: number;
  referredGrossProfit: number;
}

/**
 * 各顧客・元請けが紹介した別の顧客（referredByCustomerId）の数・案件数・累計紹介粗利を集計する。
 */
export function calculateCustomerReferralStats(
  customers: Customer[],
  deals: Deal[],
  sales: Sale[],
): Map<string, CustomerReferralStats> {
  const map = new Map<string, CustomerReferralStats>();
  for (const c of customers) {
    map.set(c.id, {
      customerId: c.id,
      referredCustomerCount: 0,
      referredCustomerIds: [],
      referredDealCount: 0,
      referredContractCount: 0,
      referredGrossProfit: 0,
    });
  }

  const referrerOfCustomer = new Map<string, string>();
  for (const c of customers) {
    if (c.referredByCustomerId && c.referredByCustomerId !== c.id) {
      const parentStat = map.get(c.referredByCustomerId);
      if (parentStat) {
        parentStat.referredCustomerCount += 1;
        parentStat.referredCustomerIds.push(c.id);
        referrerOfCustomer.set(c.id, c.referredByCustomerId);
      }
    }
  }

  for (const deal of deals) {
    const referrerId = referrerOfCustomer.get(deal.customerId);
    if (!referrerId) continue;
    const parentStat = map.get(referrerId);
    if (!parentStat) continue;
    parentStat.referredDealCount += 1;
    if (deal.status === '成約') {
      parentStat.referredContractCount += 1;
    }
    parentStat.referredGrossProfit += calculateDealFinancials(deal, sales).grossProfit;
  }

  return map;
}

// =============================================================================
// ささげ出品採算チェック・販売効率化KPI・作業日報
// =============================================================================

export function getShippingRateForSize(
  size: string | undefined,
  settings: AppSettings = DEFAULT_APP_SETTINGS,
): number {
  if (!size) return settings.shippingRates['80サイズ'] ?? DEFAULT_SHIPPING_RATES['80サイズ'];
  if ((SHIPPING_SIZE_KEYS as readonly string[]).includes(size)) {
    const key = size as ShippingSizeKey;
    return settings.shippingRates[key] ?? DEFAULT_SHIPPING_RATES[key];
  }
  return DEFAULT_SHIPPING_RATES['80サイズ'];
}

export interface SasageProfitabilityInput {
  expectedSalePrice: number;
  feeRatePercent: number;
  shippingCost: number;
  prepMinutes: number;
  hourlyWage: number;
  allocatedBuyPrice?: number | null;
}

export interface SasageProfitabilityResult {
  expectedSalePrice: number;
  feeAmount: number;
  shippingCost: number;
  laborCost: number;
  netProceedsAfterPrep: number; // 想定売価 - 手数料 - 送料 - 推定出品作業コスト
  profitAfterBuyCost: number | null; // 配賦仕入がある場合の実質残余粗利
  recommendation: 'ec_single' | 'bulk_market';
}

/**
 * 最安送料＆ささげ人件費を含めた出品採算（足切りライン）を計算する。
 */
export function calculateSasageProfitability(
  input: SasageProfitabilityInput,
): SasageProfitabilityResult {
  const expectedSalePrice = Math.max(0, Math.round(input.expectedSalePrice));
  const feeRatePercent = Math.min(100, Math.max(0, input.feeRatePercent));
  const shippingCost = Math.max(0, Math.round(input.shippingCost));
  const prepMinutes = Math.max(0, input.prepMinutes);
  const hourlyWage = Math.max(0, Math.round(input.hourlyWage));

  const feeAmount = Math.round(expectedSalePrice * (feeRatePercent / 100));
  const laborCost = Math.round((prepMinutes / 60) * hourlyWage);
  const netProceedsAfterPrep = expectedSalePrice - feeAmount - shippingCost - laborCost;
  const profitAfterBuyCost =
    input.allocatedBuyPrice !== null && input.allocatedBuyPrice !== undefined
      ? netProceedsAfterPrep - Math.round(input.allocatedBuyPrice)
      : null;

  return {
    expectedSalePrice,
    feeAmount,
    shippingCost,
    laborCost,
    netProceedsAfterPrep,
    profitAfterBuyCost,
    recommendation:
      expectedSalePrice > 0 && netProceedsAfterPrep > 0 ? 'ec_single' : 'bulk_market',
  };
}

export const EC_ACTUAL_CHANNELS: readonly ActualChannel[] = [
  'ヤフオク',
  'メルカリShops',
  'Amazon',
  'eBay',
  '自社EC・地域直販',
];

export const EC_TARGET_CHANNELS: readonly TargetChannel[] = [
  'ネット単品',
  'パート出品棚',
  '自社EC・地域直販',
];

export interface AssigneeProductivityRow {
  assignee: string;
  itemCount: number;
  measuredCount: number;
  totalMinutes: number;
  avgMinutes: number;
  avgLaborCost: number;
}

export interface SalesEfficiencyKpis {
  ecCount: number;
  nonEcCount: number;
  evaluatedCount: number;
  ecRatePercent: number; // 0-100（出品済＋売却済アイテムベース）
  soldEcCount: number;
  soldTotalCount: number;
  soldEcRatePercent: number; // 0-100（売却済・確定売上ベース）
  unlistedTotalCount: number;
  unlistedCautionCount: number; // 4〜7日（3日超）
  unlistedWarningCount: number; // 8日〜（7日超）
  listedTotalCount: number;
  listedDangerCount: number; // 31日〜（30日超）
  listedTodayCount: number;
  assigneeStats: AssigneeProductivityRow[];
  overallLoggedCount: number;
  overallAvgMinutes: number;
  overallAvgLaborCost: number;
}

/**
 * ダッシュボード用の「自社EC化率」「2段階滞留」「担当者別ささげ生産性」を集計する。
 */
export function calculateSalesEfficiencyKpis(
  items: Item[],
  sales: Sale[],
  settings: AppSettings = DEFAULT_APP_SETTINGS,
  referenceDateISO: string = todayISO(),
): SalesEfficiencyKpis {
  const latestSaleByItem = new Map<string, Sale>();
  for (const s of sales) {
    if (!s.itemId) continue;
    const prev = latestSaleByItem.get(s.itemId);
    if (!prev || s.soldDate > prev.soldDate) {
      latestSaleByItem.set(s.itemId, s);
    }
  }

  let ecCount = 0;
  let nonEcCount = 0;
  let soldEcCount = 0;
  let soldTotalCount = 0;
  let unlistedTotalCount = 0;
  let unlistedCautionCount = 0;
  let unlistedWarningCount = 0;
  let listedTotalCount = 0;
  let listedDangerCount = 0;
  let listedTodayCount = 0;

  const assigneeMap = new Map<
    string,
    { itemCount: number; measuredCount: number; totalMinutes: number }
  >();

  let overallLoggedCount = 0;
  let overallMeasuredCount = 0;
  let overallTotalMinutes = 0;

  for (const item of items) {
    const stagnation = calculateStagnation(item, referenceDateISO);

    if (item.status === '未仕分け' || item.status === '出品準備中') {
      unlistedTotalCount += 1;
      if (stagnation.alertLevel === 'caution') unlistedCautionCount += 1;
      if (stagnation.alertLevel === 'warning') unlistedWarningCount += 1;
    } else if (item.status === '出品中') {
      listedTotalCount += 1;
      if (stagnation.alertLevel === 'danger') listedDangerCount += 1;
    }

    if (item.status === '出品中' || item.status === '売却済') {
      const linkedSale = latestSaleByItem.get(item.id);
      const isEc = linkedSale
        ? (EC_ACTUAL_CHANNELS as readonly string[]).includes(linkedSale.actualChannel)
        : (EC_TARGET_CHANNELS as readonly string[]).includes(item.targetChannel);

      if (isEc) ecCount += 1;
      else nonEcCount += 1;

      if (item.status === '売却済') {
        soldTotalCount += 1;
        if (isEc) soldEcCount += 1;
      }

      if (item.listedDate === referenceDateISO) {
        listedTodayCount += 1;
      }

      if (item.assignee || typeof item.prepMinutes === 'number') {
        const assigneeName = (item.assignee ?? '').trim() || '未指定';
        const cur = assigneeMap.get(assigneeName) ?? {
          itemCount: 0,
          measuredCount: 0,
          totalMinutes: 0,
        };
        cur.itemCount += 1;
        overallLoggedCount += 1;
        if (typeof item.prepMinutes === 'number' && Number.isFinite(item.prepMinutes) && item.prepMinutes >= 0) {
          cur.measuredCount += 1;
          cur.totalMinutes += item.prepMinutes;
          overallMeasuredCount += 1;
          overallTotalMinutes += item.prepMinutes;
        }
        assigneeMap.set(assigneeName, cur);
      }
    }
  }

  const evaluatedCount = ecCount + nonEcCount;
  const ecRatePercent = evaluatedCount > 0 ? (ecCount / evaluatedCount) * 100 : 0;
  const soldEcRatePercent = soldTotalCount > 0 ? (soldEcCount / soldTotalCount) * 100 : 0;

  const hourlyWage = Math.max(0, settings.hourlyWage);
  const assigneeStats: AssigneeProductivityRow[] = Array.from(assigneeMap.entries())
    .map(([assignee, stat]) => {
      const avgMinutes =
        stat.measuredCount > 0 ? Math.round((stat.totalMinutes / stat.measuredCount) * 10) / 10 : 0;
      const avgLaborCost = Math.round((avgMinutes / 60) * hourlyWage);
      return {
        assignee,
        itemCount: stat.itemCount,
        measuredCount: stat.measuredCount,
        totalMinutes: Math.round(stat.totalMinutes),
        avgMinutes,
        avgLaborCost,
      };
    })
    .sort((a, b) => b.itemCount - a.itemCount || a.assignee.localeCompare(b.assignee, 'ja'));

  const overallAvgMinutes =
    overallMeasuredCount > 0
      ? Math.round((overallTotalMinutes / overallMeasuredCount) * 10) / 10
      : 0;
  const overallAvgLaborCost = Math.round((overallAvgMinutes / 60) * hourlyWage);

  return {
    ecCount,
    nonEcCount,
    evaluatedCount,
    ecRatePercent,
    soldEcCount,
    soldTotalCount,
    soldEcRatePercent,
    unlistedTotalCount,
    unlistedCautionCount,
    unlistedWarningCount,
    listedTotalCount,
    listedDangerCount,
    listedTodayCount,
    assigneeStats,
    overallLoggedCount,
    overallAvgMinutes,
    overallAvgLaborCost,
  };
}

/**
 * ダッシュボードからワンクリックコピーできる「本日の作業日報テキスト」を生成する。
 */
export function buildDailySasageReportText({
  kpis,
  efficiency,
  hourlyWage,
  referenceDateISO = todayISO(),
}: {
  kpis: DashboardKpis;
  efficiency: SalesEfficiencyKpis;
  hourlyWage: number;
  referenceDateISO?: string;
}): string {
  const assigneeLines =
    efficiency.assigneeStats.length > 0
      ? efficiency.assigneeStats.map(
          (row) =>
            `  - ${row.assignee}: ${row.itemCount}品 / 平均${row.avgMinutes}分（推定コスト ${formatYen(row.avgLaborCost)}/品）`,
        )
      : ['  - 担当者別ログなし'];

  return [
    `【出張買取OS 本日の業務・ささげ作業日報】(${referenceDateISO})`,
    `■ 本日出品完了：${efficiency.listedTodayCount}品（累計出品中 ${efficiency.listedTotalCount}品 / 未出品残 ${efficiency.unlistedTotalCount}品）`,
    `■ 自社EC・ネット単品化率：${efficiency.ecRatePercent.toFixed(1)}%（ネット単品系 ${efficiency.ecCount}品 / 市場・卸・スクラップ ${efficiency.nonEcCount}品）`,
    `■ 滞留ボトルネック状況：`,
    `  - 未出品滞留：7日超(警告) ${efficiency.unlistedWarningCount}品 / 3日超(注意) ${efficiency.unlistedCautionCount}品`,
    `  - 販売滞留：出品30日超(値下げ・市場流し検討) ${efficiency.listedDangerCount}品`,
    `■ 担当者別ささげ生産性（時給 ${formatYen(hourlyWage)} 換算 / 全体平均 ${efficiency.overallAvgMinutes}分・${formatYen(efficiency.overallAvgLaborCost)}）：`,
    ...assigneeLines,
    `■ 集計月サマリー（${kpis.monthKey === 'all' ? '全期間' : kpis.monthKey}）：訪問 ${kpis.visitCount}件 / 成約 ${kpis.contractCount}件 / 最終粗利 ${formatYen(kpis.grossProfit)}`,
  ].join('\n');
}
