import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addMonthsISO,
  formatSignedYen,
  formatYen,
  parseDecimalInput,
  parseMoneyInput,
  parseOptionalMoneyInput,
} from '../src/utils/format';
import {
  buildDailySasageReportText,
  calculateAttributePerformance,
  calculateChannelFunnelMetrics,
  calculateCustomerReferralStats,
  calculateDealFinancials,
  calculateFloorEstimate,
  calculateFollowUpAlert,
  calculateMonthlyDashboardKpis,
  calculateReverseAppraisal,
  calculateSalesEfficiencyKpis,
  calculateSasageProfitability,
  calculateStagnation,
  matchesPeriod,
} from '../src/utils/calculations';
import {
  buildBomCsv,
  buildDealProfitTaxCsv,
  buildEcGbpListingCsv,
  buildInventoryValuationCsv,
  buildKobutsuLedgerCsv,
  buildPriceMasterCsv,
  DEAL_PROFIT_TAX_HEADERS,
  EC_GBP_LISTING_HEADERS,
  formatCsvPeriodSlug,
  INVENTORY_VALUATION_HEADERS,
  KOBUTSU_LEDGER_HEADERS,
  parseCsvRows,
  parsePriceMasterCsv,
  PRICE_MASTER_CSV_HEADERS,
} from '../src/utils/csvExport';
import {
  buildCopyableSasagePrompt,
  generateDemoSasageDraft,
  requiresAuthenticityHighlight,
} from '../src/services/aiService';
import {
  createSeedDataset,
  createSeedFloorPrices,
  createSeedPriceMasters,
  createSeedSettings,
} from '../src/repositories/seedData';
import { validateAndNormalizeDataset } from '../src/repositories/LocalStorageRepository';
import type { Customer, Deal, FloorPriceItem, Item, MarketingCost, Sale } from '../src/types/domain';

test('parseMoneyInput handles full-width numerals, commas, yen symbols, and invalid inputs', () => {
  assert.equal(parseMoneyInput('１２，３４５円'), 12345);
  assert.equal(parseMoneyInput('￥５，０００'), 5000);
  assert.equal(parseMoneyInput('  1,200,000 '), 1200000);
  assert.equal(parseMoneyInput(''), 0);
  assert.equal(parseMoneyInput('abc'), 0);
  assert.equal(parseMoneyInput('-500'), 0);

  assert.equal(parseOptionalMoneyInput(''), null);
  assert.equal(parseOptionalMoneyInput('　'), null);
  assert.equal(parseOptionalMoneyInput('３，５００円'), 3500);
});

test('formatYen and formatSignedYen format with 3-digit commas and yen suffix', () => {
  assert.equal(formatYen(12500), '12,500円');
  assert.equal(formatYen(-3000), '-3,000円');
  assert.equal(formatSignedYen(45200), '+45,200円');
  assert.equal(formatSignedYen(-2100), '-2,100円');
  assert.equal(formatSignedYen(0), '0円');
});

test('calculateDealFinancials computes cumulative revenue and gross profit accurately', () => {
  const deal: Deal = {
    id: 'd1',
    customerId: 'c1',
    dealDate: '2026-11-10',
    status: '成約',
    dealType: '片付け買取',
    slipNo: 'S-1',
    totalBuyPrice: 10000,
    travelCost: 1500,
    otherExpense: 500,
    referralIncome: 20000,
    compliance: {
      coolingOffChecked: true,
      idVerified: true,
      ownershipType: '本人',
      memo: '',
    },
    createdAt: '2026-11-10T00:00:00Z',
  };

  const sales: Sale[] = [
    {
      id: 's1',
      itemId: 'i1',
      dealId: 'd1',
      soldDate: '2026-11-12',
      actualChannel: 'ヤフオク',
      salePrice: 25000,
      fee: 2200,
      shippingCost: 1000,
      transactionId: 'T1',
      note: '',
      createdAt: '2026-11-12T00:00:00Z',
    },
    {
      id: 's2',
      itemId: 'i2',
      dealId: 'd1',
      soldDate: '2026-11-15',
      actualChannel: '古物市場',
      salePrice: 8000,
      fee: 800,
      shippingCost: 400,
      transactionId: 'T2',
      note: '',
      createdAt: '2026-11-15T00:00:00Z',
    },
    {
      id: 's_other',
      itemId: null,
      dealId: null,
      soldDate: '2026-11-18',
      actualChannel: '浜屋・スクラップ',
      salePrice: 99999,
      fee: 0,
      shippingCost: 0,
      transactionId: '',
      note: '',
      createdAt: '2026-11-18T00:00:00Z',
    },
  ];

  const fin = calculateDealFinancials(deal, sales);
  assert.equal(fin.salesTotal, 33000);
  assert.equal(fin.cumulativeRevenue, 53000); // 25000 + 8000 + 20000
  assert.equal(fin.totalSalesFee, 3000);
  assert.equal(fin.totalSalesShipping, 1400);
  // 53000 - 10000 - (3000 + 1400) - 1500 - 500 = 36600
  assert.equal(fin.grossProfit, 36600);
});

test('calculateStagnation checks 2-stage thresholds (3d caution, 7d warning for unlisted; 30d listedDate for listed)', () => {
  const baseItem: Item = {
    id: 'i1',
    dealId: 'd1',
    name: 'テスト商品',
    kobutsuCategory: '道具類',
    unitType: '単品',
    quantityOrWeight: '1点',
    conditionRank: 'B',
    targetChannel: 'ネット単品',
    status: '未仕分け',
    allocatedBuyPrice: null,
    staffInstruction: '',
    storageLocation: '',
    acquiredDate: '2026-11-20',
    createdAt: '',
  };

  // 未仕分け：3日ちょうど(11/23)=none、4日(11/24)=caution、7日ちょうど(11/27)=caution、8日(11/28)=warning
  assert.equal(calculateStagnation(baseItem, '2026-11-23').alertLevel, 'none');
  assert.equal(calculateStagnation(baseItem, '2026-11-24').alertLevel, 'caution');
  assert.equal(calculateStagnation(baseItem, '2026-11-27').alertLevel, 'caution');
  assert.equal(calculateStagnation(baseItem, '2026-11-28').alertLevel, 'warning');

  const prepItem: Item = { ...baseItem, status: '出品準備中' };
  assert.equal(calculateStagnation(prepItem, '2026-11-24').alertLevel, 'caution');
  assert.equal(calculateStagnation(prepItem, '2026-11-28').alertLevel, 'warning');

  // 出品中：listedDate がある場合は listedDate 起算で 30日超を danger 判定する
  const listedItem: Item = {
    ...baseItem,
    status: '出品中',
    acquiredDate: '2026-10-01',
    listedDate: '2026-10-29',
  };
  // 10/29 -> 11/28 = 30日 (未警告), 11/29 = 31日 (danger)
  assert.equal(calculateStagnation(listedItem, '2026-11-28').alertLevel, 'none');
  assert.equal(calculateStagnation(listedItem, '2026-11-29').alertLevel, 'danger');

  const soldItem: Item = { ...listedItem, status: '売却済' };
  assert.equal(calculateStagnation(soldItem, '2026-11-29').alertLevel, 'none');
});

test('calculateMonthlyDashboardKpis aggregates visits, closing rate, pool sales, and gross profit', () => {
  const deals: Deal[] = [
    {
      id: 'd1',
      customerId: 'c1',
      dealDate: '2026-11-05',
      status: '成約',
      dealType: '通常出張',
      slipNo: '1',
      totalBuyPrice: 20000,
      travelCost: 1000,
      otherExpense: 0,
      referralIncome: 5000,
      compliance: { coolingOffChecked: true, idVerified: true, ownershipType: '本人', memo: '' },
      createdAt: '',
    },
    {
      id: 'd2',
      customerId: 'c2',
      dealDate: '2026-11-08',
      status: '失注',
      dealType: '通常出張',
      slipNo: '2',
      totalBuyPrice: 0,
      travelCost: 2000,
      otherExpense: 0,
      referralIncome: 0,
      compliance: { coolingOffChecked: false, idVerified: false, ownershipType: '本人', memo: '' },
      createdAt: '',
    },
    {
      id: 'd3',
      customerId: 'c3',
      dealDate: '2026-11-15',
      status: 'アポ確定',
      dealType: '通常出張',
      slipNo: '3',
      totalBuyPrice: 0,
      travelCost: 0,
      otherExpense: 0,
      referralIncome: 0,
      compliance: { coolingOffChecked: false, idVerified: false, ownershipType: '本人', memo: '' },
      createdAt: '',
    },
  ];

  const sales: Sale[] = [
    {
      id: 's1',
      itemId: 'i1',
      dealId: 'd1',
      soldDate: '2026-11-10',
      actualChannel: 'ヤフオク',
      salePrice: 40000,
      fee: 3500,
      shippingCost: 1000,
      transactionId: '',
      note: '',
      createdAt: '',
    },
    {
      id: 's_pool',
      itemId: null,
      dealId: null,
      soldDate: '2026-11-20',
      actualChannel: '浜屋・スクラップ',
      salePrice: 12000,
      fee: 0,
      shippingCost: 0,
      transactionId: '',
      note: '',
      createdAt: '',
    },
  ];

  const kpis = calculateMonthlyDashboardKpis(deals, [], sales, '2026-11', '2026-11-28');
  assert.equal(kpis.visitCount, 2); // 成約 + 失注 (アポ確定は含まない)
  assert.equal(kpis.pendingCount, 1);
  assert.equal(kpis.contractCount, 1);
  assert.equal(kpis.closingRate, 50);
  assert.equal(kpis.totalRevenue, 57000); // 40000 + 12000 + 5000
  // grossProfit = 57000 - 20000 - (1000 + 2000 + 3500 + 1000) = 29500
  assert.equal(kpis.grossProfit, 29500);
  assert.equal(kpis.avgGrossProfitPerVisit, 14750);
});

test('seed dataset has 7 customers, 9 deals, 15 items, 15 floor prices, 9 marketing costs, and valid schema validation', () => {
  const seed = createSeedDataset(new Date(2026, 10, 28));
  assert.equal(seed.customers.length, 7);
  assert.equal(seed.deals.length, 9);
  assert.equal(seed.items.length, 15);
  assert.equal(seed.floorPrices.length, 15);
  assert.equal(seed.marketingCosts.length, 9);
  assert.ok(seed.sales.some((s) => s.dealId === null));

  const validated = validateAndNormalizeDataset(seed);
  assert.equal(validated.items.length, 15);
  assert.equal(validated.floorPrices.length, 15);
  assert.equal(validated.marketingCosts.length, 9);

  // 旧v1バックアップ互換（floorPrices / marketingCosts / nextFollowUpDate なしでもインポート可能）
  const v1Compat = validateAndNormalizeDataset({
    version: 1,
    customers: seed.customers.map(({ nextFollowUpDate: _ignore, ...rest }) => rest),
    deals: seed.deals,
    items: seed.items,
    sales: seed.sales,
  });
  assert.deepEqual(v1Compat.floorPrices, []);
  assert.deepEqual(v1Compat.marketingCosts, []);
  assert.equal(v1Compat.customers[0].nextFollowUpDate, null);

  assert.throws(() => validateAndNormalizeDataset({ customers: [] }), /欠落/);
});

test('parseDecimalInput handles full-width decimals, commas, percentages, and invalid strings', () => {
  assert.equal(parseDecimalInput('１２．５'), 12.5);
  assert.equal(parseDecimalInput('10.5%'), 10.5);
  assert.equal(parseDecimalInput('１，２３４．５６７', 2), 1234.57);
  assert.equal(parseDecimalInput('-3.5'), 0);
  assert.equal(parseDecimalInput('abc'), 0);
});

test('calculateReverseAppraisal computes break-even, labor deduction, 50-100% range, and reference sub-ranges', () => {
  // 売価20,000円 / 自社EC 3.6%(720) / 送料1,000 / 作業費600 / 粗利率40%(8,000)
  const resEc = calculateReverseAppraisal({
    expectedSalePrice: 20000,
    feeRatePercent: 3.6,
    estimatedShippingCost: 1000,
    estimatedLaborCost: 600,
    targetMode: 'rate',
    targetMarginPercent: 40,
    targetProfitAmount: 0,
  });
  assert.equal(resEc.feeAmount, 720);
  assert.equal(resEc.estimatedLaborCost, 600);
  // 損益分岐点: 20000 - 720 - 1000 - 600 = 17680
  assert.equal(resEc.breakEvenBuyPrice, 17680);
  assert.equal(resEc.desiredProfit, 8000);
  // 推奨買取: 17680 - 8000 = 9680
  assert.equal(resEc.recommendedBuyPrice, 9680);
  assert.equal(resEc.offerRangeHalfMin, 4840); // 50%
  assert.equal(resEc.offerRangeMax, 9680); // 100%
  assert.equal(resEc.retail20Min, 4000);
  assert.equal(resEc.retail50Max, 10000);
  assert.equal(resEc.market60Price, 12000);
  assert.equal(resEc.marketBuy30Min, 6000);
  assert.equal(resEc.marketBuy40Max, 8000);
  assert.equal(resEc.isDeficitRisk, false);
  assert.equal(resEc.isTargetUnreachable, false);

  // 目標利益額モード（利益5,000円固定 / Amazon 15%）
  const resAmount = calculateReverseAppraisal({
    expectedSalePrice: 20000,
    feeRatePercent: 15,
    estimatedShippingCost: 1500,
    estimatedLaborCost: 0,
    targetMode: 'amount',
    targetMarginPercent: 0,
    targetProfitAmount: 5000,
  });
  assert.equal(resAmount.breakEvenBuyPrice, 15500);
  assert.equal(resAmount.recommendedBuyPrice, 10500);
  assert.equal(resAmount.offerRangeHalfMin, 5250);

  // 赤字リスク（売価より送料+手数料+作業費が大きい）
  const resDeficit = calculateReverseAppraisal({
    expectedSalePrice: 1000,
    feeRatePercent: 10,
    estimatedShippingCost: 800,
    estimatedLaborCost: 500,
    targetMode: 'rate',
    targetMarginPercent: 40,
    targetProfitAmount: 0,
  });
  assert.equal(resDeficit.breakEvenBuyPrice, 0);
  assert.equal(resDeficit.recommendedBuyPrice, 0);
  assert.equal(resDeficit.isDeficitRisk, true);
});

test('calculateFloorEstimate aggregates 台/個/kg/g items and buyerName subtotals cleanly', () => {
  const seeds = createSeedPriceMasters(new Date(2026, 10, 28));
  assert.equal(seeds.length, 15);
  assert.equal(createSeedFloorPrices(new Date(2026, 10, 28)).length, 15);

  // 4単位（台・個・kg・g）すべてがシードに含まれている
  const unitSet = new Set(seeds.map((s) => s.unitType));
  assert.ok(unitSet.has('台') && unitSet.has('個') && unitSet.has('kg') && unitSet.has('g'));

  const ac = seeds[0]; // エアコン100V 4,800円/台 (浜屋)
  const gold = seeds[5]; // K18 9,800円/g (地金業販)
  const copper = seeds[11]; // 被覆銅線 520円/kg (地元スクラップ)

  const est = calculateFloorEstimate([
    { item: ac, quantity: 2 }, // 9600
    { item: copper, quantity: 10.5 }, // 5460
    { item: gold, quantity: 3.5 }, // 34300
  ]);
  assert.equal(est.lines.length, 3);
  assert.equal(est.grandTotal, 49360);
  assert.equal(est.byDestination.length, 3);
  assert.equal(est.byDestination[0].buyerName, '地金業販');
  assert.equal(est.byDestination[0].subtotal, 34300);
});

test('buildPriceMasterCsv and parsePriceMasterCsv roundtrip and normalize legacy datasets', () => {
  const seeds = createSeedPriceMasters(new Date(2026, 10, 28));
  const exported = buildPriceMasterCsv(seeds);
  assert.ok(exported.csv.startsWith('\uFEFF'));
  assert.equal(exported.rowCount, 15);
  const firstLine = exported.csv.slice(1).split('\r\n')[0];
  assert.equal(firstLine, PRICE_MASTER_CSV_HEADERS.join(','));

  // 単価改定＋新規行追加CSV（全角・カンマ単価＆IDマッチング確認）
  const customCsv = [
    '\uFEFFID,カテゴリ,品名,条件メモ,最低保証単価(税込),単位,持ち込み先業者名',
    `${seeds[0].id},エアコン・冷蔵庫,${seeds[0].name},更新テスト,"５，２００円",台,浜屋`,
    ',貴金属・その他,Pt900 プラチナスクラップ,刻印確認済,"4,500",g,地金業販',
  ].join('\r\n');

  const parsed = parsePriceMasterCsv(customCsv, seeds);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].id, seeds[0].id);
  assert.equal(parsed[0].unitPrice, 5200);
  assert.equal(parsed[1].unitType, 'g');
  assert.equal(parsed[1].unitPrice, 4500);
  assert.equal(parsed[1].buyerName, '地金業販');

  // 旧v2/v3形式の floorPrices（destination + 旧カテゴリ名）のマイグレーション検証
  const normalized = validateAndNormalizeDataset({
    version: 3,
    customers: [],
    deals: [],
    items: [],
    sales: [],
    floorPrices: [
      {
        id: 'fp_custom_1',
        name: '旧形式カスタムアルミ',
        category: '非鉄金属・銅線',
        destination: 'テストスクラップ業者',
        unitType: 'kg',
        unitPrice: 300,
        conditionNote: '',
        updatedAt: '2026-11-20T00:00:00Z',
      },
    ],
  });
  assert.equal(normalized.priceMasters?.length, 1);
  assert.equal(normalized.priceMasters?.[0].category, '金属スクラップ');
  assert.equal(normalized.priceMasters?.[0].buyerName, 'テストスクラップ業者');
});

test('calculateChannelFunnelMetrics computes funnel rates, CPA, avg profit, ROI, and alert flags', () => {
  const customers: Customer[] = [
    {
      id: 'c_flyer',
      name: 'チラシ顧客',
      type: '個人',
      channel: 'チラシ',
      attribute: '優良リピーター',
      phone: '',
      area: '',
      futureMemo: '',
      nextFollowUpDate: null,
      createdAt: '',
    },
    {
      id: 'c_ppc',
      name: 'リスティング顧客',
      type: '個人',
      channel: 'リスティング',
      attribute: '金額ちゃん',
      phone: '',
      area: '',
      futureMemo: '',
      nextFollowUpDate: null,
      createdAt: '',
    },
  ];

  const deals: Deal[] = [
    {
      id: 'd_flyer_1',
      customerId: 'c_flyer',
      dealDate: '2026-11-10',
      status: '成約',
      dealType: '通常出張',
      slipNo: '1',
      totalBuyPrice: 10000,
      travelCost: 1000,
      otherExpense: 0,
      referralIncome: 0,
      compliance: { coolingOffChecked: true, idVerified: true, ownershipType: '本人', memo: '' },
      createdAt: '',
    },
    {
      id: 'd_ppc_1',
      customerId: 'c_ppc',
      dealDate: '2026-11-11',
      status: '問合',
      dealType: '通常出張',
      slipNo: '',
      totalBuyPrice: 0,
      travelCost: 0,
      otherExpense: 0,
      referralIncome: 0,
      compliance: { coolingOffChecked: false, idVerified: false, ownershipType: '本人', memo: '' },
      createdAt: '',
    },
    {
      id: 'd_ppc_2',
      customerId: 'c_ppc',
      dealDate: '2026-11-12',
      status: '問合',
      dealType: '通常出張',
      slipNo: '',
      totalBuyPrice: 0,
      travelCost: 0,
      otherExpense: 0,
      referralIncome: 0,
      compliance: { coolingOffChecked: false, idVerified: false, ownershipType: '本人', memo: '' },
      createdAt: '',
    },
    {
      id: 'd_ppc_3',
      customerId: 'c_ppc',
      dealDate: '2026-11-13',
      status: '失注',
      dealType: '通常出張',
      slipNo: '2',
      totalBuyPrice: 0,
      travelCost: 2000,
      otherExpense: 0,
      referralIncome: 0,
      compliance: { coolingOffChecked: false, idVerified: false, ownershipType: '本人', memo: '' },
      createdAt: '',
    },
  ];

  const sales: Sale[] = [
    {
      id: 's_flyer',
      itemId: 'i1',
      dealId: 'd_flyer_1',
      soldDate: '2026-11-15',
      actualChannel: 'ヤフオク',
      salePrice: 40000,
      fee: 4000,
      shippingCost: 1000,
      transactionId: '',
      note: '',
      createdAt: '',
    },
  ];

  const costs: MarketingCost[] = [
    { id: 'mc1', yearMonth: '2026-11', monthKey: '2026-11', channel: 'チラシ', cost: 15000, volume: 5000, note: '', updatedAt: '' },
    { id: 'mc2', yearMonth: '2026-11', monthKey: '2026-11', channel: 'リスティング', cost: 30000, note: '', updatedAt: '' },
  ];

  const summary = calculateChannelFunnelMetrics(deals, customers, sales, costs, '2026-11');
  const flyer = summary.rows.find((r) => r.channel === 'チラシ')!;
  const ppc = summary.rows.find((r) => r.channel === 'リスティング')!;

  // チラシ: 問合1, アポ1(100%), 訪問1, 成約1(100%), 粗利=40000-10000-4000-1000-1000=24000, コスト=15000, CPA=15000, ROI=+9000
  assert.equal(flyer.inquiryCount, 1);
  assert.equal(flyer.appointmentRate, 100);
  assert.equal(flyer.closingRate, 100);
  assert.equal(flyer.cpa, 15000);
  assert.equal(flyer.totalGrossProfit, 24000);
  assert.equal(flyer.roi, 9000);
  assert.equal(flyer.isLowAppointmentRate, false);
  assert.equal(flyer.isNegativeRoi, false);

  // リスティング: 問合3, アポ1(33.3%), 訪問1, 成約0(0%), 粗利=-2000, コスト=30000, CPA=null, ROI=-32000
  assert.equal(ppc.inquiryCount, 3);
  assert.equal(ppc.appointmentCount, 1);
  assert.ok(ppc.appointmentRate !== null && Math.round(ppc.appointmentRate) === 33);
  assert.equal(ppc.cpa, null);
  assert.equal(ppc.avgGrossProfitPerVisit, -2000);
  assert.equal(ppc.roi, -32000);
  assert.equal(ppc.isLowAppointmentRate, true);
  assert.equal(ppc.isNegativeRoi, true);

  // 属性別集計確認
  const attrRows = calculateAttributePerformance(deals, customers, sales, '2026-11');
  const repeater = attrRows.find((r) => r.attribute === '優良リピーター')!;
  const moneyCh = attrRows.find((r) => r.attribute === '金額ちゃん')!;
  assert.equal(repeater.closingRate, 100);
  assert.equal(repeater.avgGrossProfitPerVisit, 24000);
  assert.equal(moneyCh.closingRate, 0);
  assert.equal(moneyCh.avgGrossProfitPerVisit, -2000);
});

test('calculateFollowUpAlert and addMonthsISO handle reminders and month rollover safely', () => {
  assert.equal(addMonthsISO(6, new Date(2026, 7, 31)), '2027-02-28'); // 8/31 + 6ヶ月 = 2/28

  assert.equal(
    calculateFollowUpAlert({ nextFollowUpDate: null }, '2026-11-28').alertLevel,
    'none',
  );
  assert.equal(
    calculateFollowUpAlert({ nextFollowUpDate: '2026-11-26' }, '2026-11-28').alertLevel,
    'overdue',
  );
  assert.equal(
    calculateFollowUpAlert({ nextFollowUpDate: '2026-11-28' }, '2026-11-28').label,
    '本日連絡予定',
  );
  assert.equal(
    calculateFollowUpAlert({ nextFollowUpDate: '2026-12-12' }, '2026-11-28').alertLevel,
    'due-soon',
  );
  assert.equal(
    calculateFollowUpAlert({ nextFollowUpDate: '2026-12-13' }, '2026-11-28').alertLevel,
    'scheduled',
  );
});

test('buildBomCsv emits UTF-8 BOM, CRLF, and escapes RFC 4180 special characters', () => {
  const csv = buildBomCsv(['品名', '備考'], [['カメラ, "F3"', '改行\nあり']]);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('\r\n'));
  assert.ok(csv.includes('"カメラ, ""F3""","改行\nあり"'));
});

test('buildKobutsuLedgerCsv outputs 23 required columns with split multi-sales, unsold blanks, and filter modes', () => {
  const seed = createSeedDataset(new Date(2026, 10, 28));
  const resAll = buildKobutsuLedgerCsv({
    customers: seed.customers,
    deals: seed.deals,
    items: seed.items,
    sales: seed.sales,
    includeNonKobutsu: true,
  });

  assert.ok(resAll.csv.startsWith('\uFEFF'));
  assert.equal(KOBUTSU_LEDGER_HEADERS.length, 23);
  const rows = parseCsvRows(resAll.csv);
  assert.deepEqual(rows[0], [...KOBUTSU_LEDGER_HEADERS]);
  // 15商品 + 商品紐づけなし雑品プール売上1件 = 16行
  assert.equal(resAll.rowCount, 16);
  assert.equal(rows.length, 17);

  // カメラ売却行に取引IDと横並び売却先・売却額が含まれる
  const camRow = rows.find((r) => r[21] === 'YA-98412035');
  assert.ok(camRow);
  assert.equal(camRow[19], 'ヤフオク');
  assert.equal(camRow[20], '64800');

  // 未売却行は売却列(index 18-21)が空欄
  const unsoldRow = rows.find((r) => r[17] === '未仕分け');
  assert.ok(unsoldRow);
  assert.equal(unsoldRow[18], '');
  assert.equal(unsoldRow[19], '');
  assert.equal(unsoldRow[20], '');
  assert.equal(unsoldRow[21], '');

  // 1商品に複数売上が紐づく場合は行を分ける（2行目は仕入配賦・案件総額空欄）
  const splitSales = [
    ...seed.sales,
    {
      ...seed.sales[0],
      id: 'sale_split_2',
      soldDate: '2026-11-27',
      salePrice: 12000,
      transactionId: 'SPLIT-02',
    },
  ];
  const resSplit = buildKobutsuLedgerCsv({
    customers: seed.customers,
    deals: seed.deals,
    items: seed.items,
    sales: splitSales,
    includeNonKobutsu: true,
  });
  assert.equal(resSplit.rowCount, 17);
  const splitRows = parseCsvRows(resSplit.csv).filter((r) => r[21] === 'YA-98412035' || r[21] === 'SPLIT-02');
  assert.equal(splitRows.length, 2);
  assert.ok(splitRows[0][8].length > 0);
  assert.equal(splitRows[1][8], '');

  // filterMode: sold_only と high_value_10k
  const resSold = buildKobutsuLedgerCsv({
    customers: seed.customers,
    deals: seed.deals,
    items: seed.items,
    sales: seed.sales,
    filterMode: 'sold_only',
  });
  assert.equal(resSold.rowCount, 8);

  const resHighVal = buildKobutsuLedgerCsv({
    customers: seed.customers,
    deals: seed.deals,
    items: seed.items,
    sales: seed.sales,
    filterMode: 'high_value_10k',
  });
  assert.ok(resHighVal.rowCount > 0 && resHighVal.rowCount < 16);

  // 古物対象外・廃品除外フィルタ
  const resKobutsuOnly = buildKobutsuLedgerCsv({
    customers: seed.customers,
    deals: seed.deals,
    items: seed.items,
    sales: seed.sales,
    includeNonKobutsu: false,
  });
  assert.equal(resKobutsuOnly.rowCount, 13);
});

test('buildDealProfitTaxCsv outputs 16 columns, pool summary row, bottom totals row, and filter modes', () => {
  const seed = createSeedDataset(new Date(2026, 10, 28));
  const res = buildDealProfitTaxCsv({
    customers: seed.customers,
    deals: seed.deals,
    sales: seed.sales,
    fromDate: '2026-01-01',
    toDate: '2026-12-31',
  });

  assert.ok(res.csv.startsWith('\uFEFF'));
  assert.equal(DEAL_PROFIT_TAX_HEADERS.length, 16);
  const rows = parseCsvRows(res.csv);
  assert.deepEqual(rows[0], [...DEAL_PROFIT_TAX_HEADERS]);
  assert.equal(res.dealCount, 9);
  assert.equal(res.poolSalesCount, 1);
  // header(1) + 9 deals + 1 pool row + 1 totals row = 12 rows
  assert.equal(rows.length, 12);
  assert.equal(rows[10][3], '案件外・雑品プール合算行');
  assert.equal(rows[11][0], '期間合計');
  assert.ok(rows[11][15] !== '');

  // 赤字案件フィルタ
  const resDeficit = buildDealProfitTaxCsv({
    customers: seed.customers,
    deals: seed.deals,
    sales: seed.sales,
    filterMode: 'deficit_only',
  });
  assert.ok(resDeficit.dealCount >= 1 && resDeficit.dealCount < 9);
});

test('buildInventoryValuationCsv outputs 12 columns and safely leaves blank missing listedDate/assignee', () => {
  const seed = createSeedDataset(new Date(2026, 10, 28));
  // 2026-11-28（当日）時点：15商品のうち売却済7点を除く8点が未売却在庫
  const resAll = buildInventoryValuationCsv({
    deals: seed.deals,
    items: seed.items,
    referenceDate: '2026-11-28',
  });
  assert.ok(resAll.csv.startsWith('\uFEFF'));
  assert.equal(INVENTORY_VALUATION_HEADERS.length, 12);
  const rows = parseCsvRows(resAll.csv);
  assert.deepEqual(rows[0], [...INVENTORY_VALUATION_HEADERS]);
  assert.equal(resAll.itemCount, 8);
  assert.equal(resAll.alertCount, 5);

  // listedDate / assignee 未設定アイテムでエラーが出ず空欄出力されること
  const customItems = [
    {
      ...seed.items[0],
      id: 'i_blank_meta',
      status: '出品中' as const,
      listedDate: undefined,
      assignee: undefined,
    },
  ];
  const resBlank = buildInventoryValuationCsv({
    deals: seed.deals,
    items: customItems,
    referenceDate: '2026-11-28',
  });
  const blankRows = parseCsvRows(resBlank.csv);
  assert.equal(blankRows[1][7], ''); // 未出品滞留日数
  assert.equal(blankRows[1][8], ''); // listedDate未入力なので販売滞留日数も空欄
  assert.equal(blankRows[1][11], ''); // 担当者空欄

  // filterMode: stagnant_only
  const resStagnant = buildInventoryValuationCsv({
    deals: seed.deals,
    items: seed.items,
    filterMode: 'stagnant_only',
    referenceDate: '2026-11-28',
  });
  assert.equal(resStagnant.itemCount, 5);
});

test('calculateSasageProfitability determines net profit and bulk market cutoff accurately', () => {
  // 売価15,000円 - 手数料10%(1,500) - 送料750 - 作業費(15分/60*1200=300) = 12,450円 (黒字)
  const profitCase = calculateSasageProfitability({
    expectedSalePrice: 15000,
    feeRatePercent: 10,
    shippingCost: 750,
    prepMinutes: 15,
    hourlyWage: 1200,
    allocatedBuyPrice: 5000,
  });
  assert.equal(profitCase.feeAmount, 1500);
  assert.equal(profitCase.laborCost, 300);
  assert.equal(profitCase.netProceedsAfterPrep, 12450);
  assert.equal(profitCase.profitAfterBuyCost, 7450);
  assert.equal(profitCase.recommendation, 'ec_single');

  // 売価1,000円 - 手数料10%(100) - 送料750 - 作業費(30分*1200=600) = -450円 (コスト負け→市場山売り)
  const deficitCase = calculateSasageProfitability({
    expectedSalePrice: 1000,
    feeRatePercent: 10,
    shippingCost: 750,
    prepMinutes: 30,
    hourlyWage: 1200,
    allocatedBuyPrice: null,
  });
  assert.equal(deficitCase.netProceedsAfterPrep, -450);
  assert.equal(deficitCase.recommendation, 'bulk_market');
});

test('calculateSalesEfficiencyKpis and buildDailySasageReportText aggregate EC ratio, stagnation, and staff productivity', () => {
  const seed = createSeedDataset(new Date(2026, 10, 28));
  const settings = createSeedSettings(new Date(2026, 10, 28));
  const kpis = calculateMonthlyDashboardKpis(seed.deals, seed.items, seed.sales, '2026-11', '2026-11-28');
  const eff = calculateSalesEfficiencyKpis(seed.items, seed.sales, settings, '2026-11-28');

  assert.equal(eff.unlistedWarningCount, 2); // item_seed_7(18d), item_seed_8(16d)
  assert.equal(eff.unlistedCautionCount, 1); // item_seed_11(5d)
  assert.equal(eff.listedDangerCount, 2); // item_seed_12(35d), item_seed_13(32d)
  assert.equal(eff.listedTodayCount, 1); // item_seed_2
  assert.ok(eff.ecRatePercent > 50 && eff.ecRatePercent <= 100);
  assert.ok(eff.assigneeStats.some((a) => a.assignee === 'パート佐藤' && a.avgMinutes === 10));

  const report = buildDailySasageReportText({
    kpis,
    efficiency: eff,
    hourlyWage: settings.hourlyWage,
    referenceDateISO: '2026-11-28',
  });
  assert.ok(report.includes('本日出品完了：1品'));
  assert.ok(report.includes('パート佐藤'));
});

test('buildEcGbpListingCsv exports active listings with BOM and AI draft fallback prices', () => {
  const seed = createSeedDataset(new Date(2026, 10, 28));
  const res = buildEcGbpListingCsv({ items: seed.items });
  assert.ok(res.csv.startsWith('\uFEFF'));
  const lines = res.csv.slice(1).trimEnd().split('\r\n');
  assert.equal(lines[0], EC_GBP_LISTING_HEADERS.join(','));
  assert.equal(res.rowCount, 4); // 出品中の4件
  assert.ok(lines.some((l) => l.includes('SEIKO セイコー プレザージュ') && l.includes('28000')));
  assert.ok(lines.some((l) => l.includes('42800') && l.includes('在庫あり')));
});

test('demo AI draft, authenticity highlight, and v3->v4 dataset backward compatibility work reliably', () => {
  const itemBrand: Item = {
    id: 'i_brand',
    dealId: null,
    name: 'ロレックス デイトジャスト 16233',
    kobutsuCategory: '時計・宝飾品類',
    unitType: '単品',
    quantityOrWeight: '1本',
    conditionRank: 'A',
    targetChannel: '自社EC・地域直販',
    status: '未仕分け',
    allocatedBuyPrice: 350000,
    staffInstruction: '開始680,000円 / 下限620,000円。日差良好',
    storageLocation: '金庫',
    acquiredDate: '2026-11-28',
    createdAt: '',
  };
  assert.equal(requiresAuthenticityHighlight(itemBrand), true);

  const draft = generateDemoSasageDraft({
    itemName: itemBrand.name,
    kobutsuCategory: itemBrand.kobutsuCategory,
    conditionRank: itemBrand.conditionRank,
    unitType: itemBrand.unitType,
    quantityOrWeight: itemBrand.quantityOrWeight,
    allocatedBuyPrice: itemBrand.allocatedBuyPrice,
    staffInstruction: itemBrand.staffInstruction,
    images: [],
  });
  assert.equal(draft.suggestedPriceMin, 620000);
  assert.equal(draft.suggestedPriceMax, 680000);
  assert.ok(draft.title.includes('ロレックス'));

  const prompt = buildCopyableSasagePrompt({
    itemName: itemBrand.name,
    kobutsuCategory: itemBrand.kobutsuCategory,
    conditionRank: itemBrand.conditionRank,
    unitType: itemBrand.unitType,
    quantityOrWeight: itemBrand.quantityOrWeight,
    allocatedBuyPrice: itemBrand.allocatedBuyPrice,
    staffInstruction: itemBrand.staffInstruction,
    images: [],
  });
  assert.ok(prompt.includes('680,000'));

  // 旧v3形式（settings・新規オプショナル項目なし）を読み込んでも欠損せず正規化される
  const legacyV3 = {
    version: 3,
    exportedAt: '2026-11-20T00:00:00Z',
    customers: [],
    deals: [],
    items: [
      {
        id: 'legacy_1',
        dealId: null,
        name: '旧形式テスト品',
        kobutsuCategory: '道具類',
        unitType: '単品',
        quantityOrWeight: '1点',
        conditionRank: 'B',
        targetChannel: 'ネット単品',
        status: '未仕分け',
        allocatedBuyPrice: 1000,
        staffInstruction: '',
        storageLocation: '',
        acquiredDate: '2026-11-20',
        createdAt: '2026-11-20T00:00:00Z',
      },
    ],
    sales: [],
  };
  const normalized = validateAndNormalizeDataset(legacyV3);
  assert.equal(normalized.items.length, 1);
  assert.equal(normalized.settings?.hourlyWage, 1200);
  assert.equal(normalized.settings?.shippingRates['クリックポスト'], 185);
});

test('matchesPeriod handles presets across year rollover cleanly', () => {
  assert.equal(matchesPeriod('2026-01-15', 'this_month', '2026-01-20'), true);
  assert.equal(matchesPeriod('2025-12-31', 'this_month', '2026-01-20'), false);
  assert.equal(matchesPeriod('2025-12-31', 'last_month', '2026-01-20'), true);
  assert.equal(matchesPeriod('2025-11-01', 'last_3_months', '2026-01-20'), true);
  assert.equal(matchesPeriod('2025-10-31', 'last_3_months', '2026-01-20'), false);
  assert.equal(matchesPeriod('2024-03-01', 'all', '2026-01-20'), true);
  assert.equal(matchesPeriod('2025-12', 'last_month', '2026-01-20'), true);
});

test('funnel ROI, attribute profit share, referral stats, and v5->v6 backward compatibility are division-safe', () => {
  const seed = createSeedDataset(new Date(2026, 10, 28));

  // 全期間ファネル計算とvolume集計
  const funnelAll = calculateChannelFunnelMetrics(
    seed.deals,
    seed.customers,
    seed.sales,
    seed.marketingCosts,
    'all',
    '2026-11-28',
  );
  assert.ok(funnelAll.totals.totalVolume > 0);
  assert.ok(Number.isFinite(funnelAll.totals.roi));

  // ゼロ除算セーフティ確認（データ空でもNaN/Infinityが出ない）
  const emptyFunnel = calculateChannelFunnelMetrics([], [], [], [], 'this_month', '2026-11-28');
  assert.equal(emptyFunnel.totals.appointmentRate, null);
  assert.equal(emptyFunnel.totals.closingRate, null);
  assert.equal(emptyFunnel.totals.cpa, null);
  assert.equal(emptyFunnel.totals.avgGrossProfitPerVisit, null);
  assert.equal(emptyFunnel.totals.roi, 0);

  // 属性別パフォーマンスの平均粗利・構成比確認
  const attrRows = calculateAttributePerformance(seed.deals, seed.customers, seed.sales, 'all', '2026-11-28');
  const shareSum = attrRows.reduce((acc, r) => acc + r.profitSharePercent, 0);
  assert.ok(Math.abs(shareSum - 100) < 0.5);

  const emptyAttr = calculateAttributePerformance([], [], [], 'this_month', '2026-11-28');
  assert.ok(emptyAttr.every((r) => r.avgGrossProfit === null && r.profitSharePercent === 0));

  // 紹介実績マップ確認（seedの法人元請けが1件以上の紹介を持つ）
  const refMap = calculateCustomerReferralStats(seed.customers, seed.deals, seed.sales);
  const referrerEntry = Array.from(refMap.values()).find((s) => s.referredCustomerCount > 0);
  assert.ok(referrerEntry && referrerEntry.referredCustomerCount >= 1);

  // 旧v5形式（yearMonth なし、Customer の紹介・フォロー拡張項目なし）の互換性確認
  const legacyV5 = {
    version: 5,
    exportedAt: '2026-11-20T00:00:00Z',
    customers: [
      {
        id: 'c_old',
        name: '旧v5顧客',
        type: '個人',
        attribute: '優良リピーター',
        channel: 'チラシ',
        phone: '090-0000-0000',
        area: '渋谷区',
        futureMemo: '来年春連絡',
        nextFollowUpDate: '2026-12-01',
        createdAt: '2026-11-01T00:00:00Z',
      },
    ],
    deals: [],
    items: [],
    sales: [],
    marketingCosts: [
      {
        id: 'mc_old',
        monthKey: '2026-10',
        channel: 'チラシ',
        cost: 25000,
        note: '10月ポスティング',
        updatedAt: '2026-10-31T00:00:00Z',
      },
    ],
  };
  const v6Normalized = validateAndNormalizeDataset(legacyV5);
  assert.equal(v6Normalized.marketingCosts[0].yearMonth, '2026-10');
  assert.equal(v6Normalized.marketingCosts[0].monthKey, '2026-10');
  assert.equal(v6Normalized.customers[0].name, '旧v5顧客');
  assert.equal(v6Normalized.customers[0].followUpReason, undefined);
  assert.equal(v6Normalized.settings?.companyProfile?.businessName, '');
});

test('formatCsvPeriodSlug and companyProfile persistence normalize reliably', () => {
  assert.equal(formatCsvPeriodSlug('2026-11-01', '2026-11-30'), '202611');
  assert.equal(formatCsvPeriodSlug('2026-01-01', '2026-12-31'), '2026');
  assert.equal(formatCsvPeriodSlug('2026-11-05', '2026-11-15'), '20261105_20261115');
  assert.equal(formatCsvPeriodSlug('', ''), 'all');

  const seed = createSeedDataset(new Date(2026, 10, 29));
  const withCompany = validateAndNormalizeDataset({
    ...seed,
    settings: {
      ...seed.settings!,
      companyProfile: {
        businessName: '東京テスト買取店',
        representativeName: '山田 太郎',
        kobutsuLicenseNo: '東京都公安委員会 第301112223334号',
        address: '東京都新宿区1-2-3',
        phone: '03-1111-2222',
        invoiceRegNo: 'T1234567890123',
      },
    },
  });
  assert.equal(withCompany.settings?.companyProfile?.businessName, '東京テスト買取店');
  assert.equal(
    withCompany.settings?.companyProfile?.kobutsuLicenseNo,
    '東京都公安委員会 第301112223334号',
  );
});
