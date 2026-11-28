import {
  ACQUISITION_CHANNELS,
  CUSTOMER_ATTRIBUTES,
  type AcquisitionChannel,
  type ActualChannel,
  type AppraisalChannelId,
  type Customer,
  type CustomerAttribute,
  type Deal,
  type FloorPriceItem,
  type Item,
  type MarketingCost,
  type Sale,
  type TargetChannel,
  type UnitType,
} from '../types/domain';
import { parseLocalDate, todayISO } from './format';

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

export type StagnationAlertLevel = 'none' | 'warning' | 'danger';

export interface StagnationInfo {
  days: number | null;
  alertLevel: StagnationAlertLevel;
  label: string | null;
}

/**
 * 在庫滞留日数と警告判定を計算する（未売却・未処分のみ対象）。
 * - 「未仕分け」「出品準備中」で 14日超 → 注意バッジ (warning)
 * - 「出品中」で 30日超 → 市場流し検討アラート (danger)
 */
export function calculateStagnation(
  item: Item,
  referenceDateISO: string = todayISO(),
): StagnationInfo {
  if (item.status === '売却済' || item.status === '処分・廃棄') {
    return { days: null, alertLevel: 'none', label: null };
  }

  const acquired = parseLocalDate(item.acquiredDate);
  const reference = parseLocalDate(referenceDateISO);
  if (!acquired || !reference) {
    return { days: null, alertLevel: 'none', label: null };
  }

  const diffMs = reference.getTime() - acquired.getTime();
  const days = Math.max(0, Math.floor(diffMs / 86_400_000));

  if ((item.status === '未仕分け' || item.status === '出品準備中') && days > 14) {
    return {
      days,
      alertLevel: 'warning',
      label: `未出品 ${days}日超・注意`,
    };
  }

  if (item.status === '出品中' && days > 30) {
    return {
      days,
      alertLevel: 'danger',
      label: `出品 ${days}日超・市場流し検討`,
    };
  }

  return { days, alertLevel: 'none', label: null };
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
  stagnationWarningCount: number;
  stagnationDangerCount: number;
  stagnationTotalCount: number;
}

function matchesMonth(isoDate: string, monthKey: string): boolean {
  if (monthKey === 'all') return true;
  return isoDate.startsWith(`${monthKey}-`);
}

/**
 * ダッシュボード用の月次（または全期間）KPIを計算する。
 */
export function calculateMonthlyDashboardKpis(
  deals: Deal[],
  items: Item[],
  sales: Sale[],
  monthKey: string,
  referenceDateISO: string = todayISO(),
): DashboardKpis {
  const targetDeals = deals.filter((d) => matchesMonth(d.dealDate, monthKey));
  const targetSales = sales.filter((s) => matchesMonth(s.soldDate, monthKey));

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

  let stagnationWarningCount = 0;
  let stagnationDangerCount = 0;
  for (const item of items) {
    const info = calculateStagnation(item, referenceDateISO);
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
    stagnationWarningCount,
    stagnationDangerCount,
    stagnationTotalCount: stagnationWarningCount + stagnationDangerCount,
  };
}

/**
 * 予定出口から売上確定時のデフォルト実売販路を推定する。
 */
export function guessDefaultActualChannel(targetChannel: TargetChannel): ActualChannel {
  switch (targetChannel) {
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
  targetMode: 'rate' | 'amount';
  targetMarginPercent: number;
  targetProfitAmount: number;
}

export interface ReverseAppraisalResult {
  expectedSalePrice: number;
  feeRatePercent: number;
  feeAmount: number;
  estimatedShippingCost: number;
  desiredProfit: number;
  breakEvenBuyPrice: number;
  recommendedBuyPrice: number;
  offerRangeMin: number;
  offerRangeMax: number;
  expectedProfitAtRecommended: number;
  expectedMarginAtRecommended: number;
  isDeficitRisk: boolean;
  isTargetUnreachable: boolean;
}

/**
 * 想定売価・販路手数料・送料・目標粗利から、損益分岐点と推奨買取価格を逆算する。
 */
export function calculateReverseAppraisal(
  input: ReverseAppraisalInput,
): ReverseAppraisalResult {
  const expectedSalePrice = Math.max(0, Math.round(input.expectedSalePrice));
  const feeRatePercent = Math.min(100, Math.max(0, input.feeRatePercent));
  const estimatedShippingCost = Math.max(0, Math.round(input.estimatedShippingCost));

  const feeAmount = Math.round(expectedSalePrice * (feeRatePercent / 100));
  const rawBreakEven = expectedSalePrice - feeAmount - estimatedShippingCost;
  const breakEvenBuyPrice = Math.max(0, rawBreakEven);

  const clampedMarginPercent = Math.min(95, Math.max(0, input.targetMarginPercent));
  const desiredProfit =
    input.targetMode === 'rate'
      ? Math.round(expectedSalePrice * (clampedMarginPercent / 100))
      : Math.max(0, Math.round(input.targetProfitAmount));

  const rawRecommended = rawBreakEven - desiredProfit;
  const recommendedBuyPrice = Math.max(0, rawRecommended);
  const offerRangeMin = Math.round(recommendedBuyPrice * 0.7);
  const offerRangeMax = recommendedBuyPrice;

  const expectedProfitAtRecommended = rawBreakEven - recommendedBuyPrice;
  const expectedMarginAtRecommended =
    expectedSalePrice > 0 ? (expectedProfitAtRecommended / expectedSalePrice) * 100 : 0;

  return {
    expectedSalePrice,
    feeRatePercent,
    feeAmount,
    estimatedShippingCost,
    desiredProfit,
    breakEvenBuyPrice,
    recommendedBuyPrice,
    offerRangeMin,
    offerRangeMax,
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
 * 最低保証早見表から選択した品目と数量・kgの合計額および持ち込み先別小計を算出する。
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
    const destName = line.item.destination.trim() || '持ち込み先未設定';
    const current = destMap.get(destName);
    if (current) {
      current.subtotal += line.subtotal;
      current.itemCount += 1;
    } else {
      destMap.set(destName, {
        destination: destName,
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

/**
 * 逆算電卓の販路プリセットから、現場クイック入力用の初期予定出口を返す。
 */
export function mapAppraisalChannelToTargetChannel(
  channel: AppraisalChannelId,
): TargetChannel {
  switch (channel) {
    case '古物市場':
      return '市場山売り';
    case '業販':
      return '業販';
    case '浜屋・スクラップ':
      return '浜屋・スクラップ';
    case 'ヤフオク':
    case 'メルカリShops':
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
  monthKey: string,
): ChannelFunnelSummary {
  const customerMap = new Map(customers.map((c) => [c.id, c]));
  const targetDeals = deals.filter((d) => matchesMonth(d.dealDate, monthKey));
  const targetCosts = marketingCosts.filter((mc) =>
    monthKey === 'all' ? true : mc.monthKey === monthKey,
  );

  const dealsByChannel = new Map<AcquisitionChannel, Deal[]>();
  const costByChannel = new Map<AcquisitionChannel, number>();
  for (const ch of ACQUISITION_CHANNELS) {
    dealsByChannel.set(ch, []);
    costByChannel.set(ch, 0);
  }

  for (const deal of targetDeals) {
    const cust = customerMap.get(deal.customerId);
    if (!cust) continue;
    dealsByChannel.get(cust.channel)?.push(deal);
  }

  for (const mc of targetCosts) {
    costByChannel.set(mc.channel, (costByChannel.get(mc.channel) ?? 0) + mc.cost);
  }

  const rows: ChannelFunnelRow[] = ACQUISITION_CHANNELS.map((channel) => {
    const chDeals = dealsByChannel.get(channel) ?? [];
    const inquiryCount = chDeals.length;
    const appointmentCount = chDeals.filter(
      (d) =>
        d.status === 'アポ確定' ||
        d.status === '訪問済' ||
        d.status === '成約' ||
        d.status === '失注',
    ).length;
    const appointmentRate =
      inquiryCount > 0 ? (appointmentCount / inquiryCount) * 100 : null;

    const visitCount = chDeals.filter(
      (d) => d.status === '訪問済' || d.status === '成約' || d.status === '失注',
    ).length;
    const contractCount = chDeals.filter((d) => d.status === '成約').length;
    const closingRate = visitCount > 0 ? (contractCount / visitCount) * 100 : null;

    const marketingCost = costByChannel.get(channel) ?? 0;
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
  const totalGrossProfit = rows.reduce((acc, r) => acc + r.totalGrossProfit, 0);

  return {
    monthKey,
    rows,
    totals: {
      inquiryCount: totalInquiry,
      appointmentCount: totalAppointment,
      appointmentRate: totalInquiry > 0 ? (totalAppointment / totalInquiry) * 100 : null,
      visitCount: totalVisit,
      contractCount: totalContract,
      closingRate: totalVisit > 0 ? (totalContract / totalVisit) * 100 : null,
      marketingCost: totalMarketingCost,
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
  avgGrossProfitPerVisit: number | null;
}

/**
 * 顧客属性別の成約率・平均粗利を集計する。
 */
export function calculateAttributePerformance(
  deals: Deal[],
  customers: Customer[],
  sales: Sale[],
  monthKey: string,
): AttributePerformanceRow[] {
  const customerMap = new Map(customers.map((c) => [c.id, c]));
  const targetDeals = deals.filter((d) => matchesMonth(d.dealDate, monthKey));

  const dealsByAttr = new Map<CustomerAttribute, Deal[]>();
  for (const attr of CUSTOMER_ATTRIBUTES) {
    dealsByAttr.set(attr, []);
  }

  for (const deal of targetDeals) {
    const cust = customerMap.get(deal.customerId);
    if (!cust) continue;
    dealsByAttr.get(cust.attribute)?.push(deal);
  }

  return CUSTOMER_ATTRIBUTES.map((attribute) => {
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

    return {
      attribute,
      label: attribute === '法人' ? '法人元請け' : attribute,
      dealCount,
      visitCount,
      contractCount,
      closingRate,
      totalGrossProfit,
      avgGrossProfitPerVisit,
    };
  });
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
