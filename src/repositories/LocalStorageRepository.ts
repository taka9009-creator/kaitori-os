import {
  ACQUISITION_CHANNELS,
  ACTUAL_CHANNELS,
  AUTHENTICITY_STATUSES,
  CONDITION_RANKS,
  CUSTOMER_ATTRIBUTES,
  CUSTOMER_TYPES,
  DEAL_STATUSES,
  DEAL_TYPES,
  DEFAULT_APP_SETTINGS,
  DEFAULT_SHIPPING_RATES,
  ITEM_STATUSES,
  KOBUTSU_CATEGORIES,
  OWNERSHIP_TYPES,
  PRICE_MASTER_UNIT_TYPES,
  REPEAT_POTENTIALS,
  SHIPPING_SIZE_KEYS,
  TARGET_CHANNELS,
  UNIT_TYPES,
  type AppSettings,
  type CompanyProfile,
  type Customer,
  type Deal,
  type FloorPriceItem,
  type Item,
  type ItemAiDraft,
  type KaitoriDataset,
  type MarketingCost,
  type PriceMasterItem,
  type Sale,
} from '../types/domain';
import { daysAgoISO, daysFromNowISO, toISODate } from '../utils/format';
import {
  createSeedDataset,
  createSeedMarketingCosts,
  createSeedPriceMasters,
  createSeedSettings,
} from './seedData';
import type { IKaitoriRepository } from './types';

const DATA_STORAGE_KEY = 'kaitori_os_v1_data';
const INITIALIZED_STORAGE_KEY = 'kaitori_os_v1_initialized';

const LEGACY_PRICE_CATEGORY_MAP: Record<string, string> = {
  'エアコン・空調': 'エアコン・冷蔵庫',
  '大型・生活家電': 'エアコン・冷蔵庫',
  'PC・デジタル': 'TV・PC・スマホ',
  'ミシン・趣味': '家電・ミシン・楽器',
  '非鉄金属・銅線': '金属スクラップ',
  '鉄・雑品スクラップ': '基板・雑品',
  'その他': '貴金属・その他',
};

function normalizePriceCategory(raw: unknown): string {
  const str = typeof raw === 'string' ? raw.trim() : '';
  if (!str) return '貴金属・その他';
  return LEGACY_PRICE_CATEGORY_MAP[str] ?? str;
}

function emptyDataset(): KaitoriDataset {
  return {
    version: 6,
    exportedAt: new Date().toISOString(),
    customers: [],
    deals: [],
    items: [],
    sales: [],
    floorPrices: [],
    priceMasters: [],
    marketingCosts: [],
    settings: createSeedSettings(),
  };
}

function asNonEmptyString(value: unknown, fieldName: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`インポートデータ不正: 必須文字列「${fieldName}」が不足しています。`);
  }
  return value.trim();
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function asNonNegativeInt(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.round(num));
}

function pickOne<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function validateAndNormalizeDataset(raw: unknown): KaitoriDataset {
  if (!raw || typeof raw !== 'object') {
    throw new Error('JSONデータの形式が正しくありません（オブジェクトが必要です）。');
  }
  const obj = raw as Record<string, unknown>;
  if (
    !Array.isArray(obj.customers) ||
    !Array.isArray(obj.deals) ||
    !Array.isArray(obj.items) ||
    !Array.isArray(obj.sales)
  ) {
    throw new Error(
      'JSONデータに必要な配列（customers, deals, items, sales）のいずれかが欠落しています。',
    );
  }

  const nowIso = new Date().toISOString();

  const customers: Customer[] = obj.customers.map((entry) => {
    const c = (entry ?? {}) as Record<string, unknown>;
    const followUpReason =
      typeof c.followUpReason === 'string' && c.followUpReason.trim()
        ? c.followUpReason.trim()
        : undefined;
    const referredByCustomerId =
      typeof c.referredByCustomerId === 'string' && c.referredByCustomerId.trim()
        ? c.referredByCustomerId.trim()
        : undefined;
    const repeatPotential =
      typeof c.repeatPotential === 'string' &&
      (REPEAT_POTENTIALS as readonly string[]).includes(c.repeatPotential)
        ? (c.repeatPotential as Customer['repeatPotential'])
        : undefined;

    const base: Customer = {
      id: asNonEmptyString(c.id, 'customer.id'),
      name: asNonEmptyString(c.name, 'customer.name'),
      type: pickOne(c.type, CUSTOMER_TYPES, '個人'),
      channel: pickOne(c.channel, ACQUISITION_CHANNELS, 'チラシ'),
      attribute: pickOne(c.attribute, CUSTOMER_ATTRIBUTES, '優良リピーター'),
      phone: asString(c.phone),
      area: asString(c.area),
      futureMemo: asString(c.futureMemo),
      nextFollowUpDate:
        typeof c.nextFollowUpDate === 'string' && c.nextFollowUpDate.trim()
          ? c.nextFollowUpDate.trim()
          : null,
      createdAt: asString(c.createdAt, nowIso),
    };
    if (followUpReason !== undefined) base.followUpReason = followUpReason;
    if (referredByCustomerId !== undefined) base.referredByCustomerId = referredByCustomerId;
    if (repeatPotential !== undefined) base.repeatPotential = repeatPotential;
    return base;
  });

  const deals: Deal[] = obj.deals.map((entry) => {
    const d = (entry ?? {}) as Record<string, unknown>;
    const comp = (d.compliance && typeof d.compliance === 'object'
      ? d.compliance
      : {}) as Record<string, unknown>;
    return {
      id: asNonEmptyString(d.id, 'deal.id'),
      customerId: asNonEmptyString(d.customerId, 'deal.customerId'),
      dealDate: asNonEmptyString(d.dealDate, 'deal.dealDate'),
      status: pickOne(d.status, DEAL_STATUSES, '成約'),
      dealType: pickOne(d.dealType, DEAL_TYPES, '通常出張'),
      slipNo: asString(d.slipNo),
      totalBuyPrice: asNonNegativeInt(d.totalBuyPrice),
      travelCost: asNonNegativeInt(d.travelCost),
      otherExpense: asNonNegativeInt(d.otherExpense),
      referralIncome: asNonNegativeInt(d.referralIncome),
      compliance: {
        coolingOffChecked: Boolean(comp.coolingOffChecked),
        idVerified: Boolean(comp.idVerified),
        ownershipType: pickOne(comp.ownershipType, OWNERSHIP_TYPES, '本人'),
        memo: asString(comp.memo),
      },
      createdAt: asString(d.createdAt, nowIso),
    };
  });

  const items: Item[] = obj.items.map((entry) => {
    const it = (entry ?? {}) as Record<string, unknown>;
    const rawAlloc = it.allocatedBuyPrice;
    const allocatedBuyPrice =
      rawAlloc === null || rawAlloc === undefined || rawAlloc === ''
        ? null
        : asNonNegativeInt(rawAlloc);

    const listedDate =
      typeof it.listedDate === 'string' && it.listedDate.trim()
        ? it.listedDate.trim()
        : undefined;
    const assignee =
      typeof it.assignee === 'string' && it.assignee.trim() ? it.assignee.trim() : undefined;
    const prepMinutes =
      typeof it.prepMinutes === 'number' && Number.isFinite(it.prepMinutes)
        ? Math.max(0, Math.round(it.prepMinutes * 10) / 10)
        : undefined;
    const shippingSize =
      typeof it.shippingSize === 'string' && it.shippingSize.trim()
        ? it.shippingSize.trim()
        : undefined;
    const estimatedShipping =
      typeof it.estimatedShipping === 'number' && Number.isFinite(it.estimatedShipping)
        ? Math.max(0, Math.round(it.estimatedShipping))
        : undefined;
    const authenticityStatus =
      typeof it.authenticityStatus === 'string' &&
      (AUTHENTICITY_STATUSES as readonly string[]).includes(it.authenticityStatus)
        ? (it.authenticityStatus as Item['authenticityStatus'])
        : undefined;

    let aiDraft: ItemAiDraft | undefined;
    if (it.aiDraft && typeof it.aiDraft === 'object') {
      const d = it.aiDraft as Record<string, unknown>;
      aiDraft = {
        title: asString(d.title),
        description: asString(d.description),
        suggestedCategory: asString(d.suggestedCategory),
        conditionNote: asString(d.conditionNote),
        suggestedPriceMin: asNonNegativeInt(d.suggestedPriceMin),
        suggestedPriceMax: asNonNegativeInt(d.suggestedPriceMax),
        generatedAt: asString(d.generatedAt, nowIso),
      };
    }

    const base: Item = {
      id: asNonEmptyString(it.id, 'item.id'),
      dealId: typeof it.dealId === 'string' && it.dealId.trim() ? it.dealId.trim() : null,
      name: asNonEmptyString(it.name, 'item.name'),
      kobutsuCategory: pickOne(it.kobutsuCategory, KOBUTSU_CATEGORIES, '道具類'),
      unitType: pickOne(it.unitType, UNIT_TYPES, '単品'),
      quantityOrWeight: asString(it.quantityOrWeight, '1点'),
      conditionRank: pickOne(it.conditionRank, CONDITION_RANKS, 'C'),
      targetChannel: pickOne(it.targetChannel, TARGET_CHANNELS, 'ネット単品'),
      status: pickOne(it.status, ITEM_STATUSES, '未仕分け'),
      allocatedBuyPrice,
      staffInstruction: asString(it.staffInstruction),
      storageLocation: asString(it.storageLocation),
      acquiredDate: asNonEmptyString(it.acquiredDate, 'item.acquiredDate'),
      createdAt: asString(it.createdAt, nowIso),
    };

    if (listedDate !== undefined) base.listedDate = listedDate;
    if (assignee !== undefined) base.assignee = assignee;
    if (prepMinutes !== undefined) base.prepMinutes = prepMinutes;
    if (shippingSize !== undefined) base.shippingSize = shippingSize;
    if (estimatedShipping !== undefined) base.estimatedShipping = estimatedShipping;
    if (authenticityStatus !== undefined) base.authenticityStatus = authenticityStatus;
    if (aiDraft !== undefined) base.aiDraft = aiDraft;

    return base;
  });

  const sales: Sale[] = obj.sales.map((entry) => {
    const s = (entry ?? {}) as Record<string, unknown>;
    return {
      id: asNonEmptyString(s.id, 'sale.id'),
      itemId: typeof s.itemId === 'string' && s.itemId.trim() ? s.itemId.trim() : null,
      dealId: typeof s.dealId === 'string' && s.dealId.trim() ? s.dealId.trim() : null,
      soldDate: asNonEmptyString(s.soldDate, 'sale.soldDate'),
      actualChannel: pickOne(s.actualChannel, ACTUAL_CHANNELS, 'その他'),
      salePrice: asNonNegativeInt(s.salePrice),
      fee: asNonNegativeInt(s.fee),
      shippingCost: asNonNegativeInt(s.shippingCost),
      transactionId: asString(s.transactionId),
      note: asString(s.note),
      createdAt: asString(s.createdAt, nowIso),
    };
  });

  const rawPriceList = Array.isArray(obj.priceMasters)
    ? obj.priceMasters
    : Array.isArray(obj.floorPrices)
      ? obj.floorPrices
      : [];

  const priceMasters: PriceMasterItem[] = rawPriceList.map((entry) => {
    const fp = (entry ?? {}) as Record<string, unknown>;
    const buyerName =
      asString(fp.buyerName).trim() || asString(fp.destination).trim() || '浜屋';
    return {
      id: asNonEmptyString(fp.id, 'priceMaster.id'),
      category: normalizePriceCategory(fp.category),
      name: asNonEmptyString(fp.name, 'priceMaster.name'),
      conditionNote: asString(fp.conditionNote),
      unitPrice: asNonNegativeInt(fp.unitPrice),
      unitType: pickOne(fp.unitType, PRICE_MASTER_UNIT_TYPES, '個'),
      buyerName,
      updatedAt: asString(fp.updatedAt, nowIso),
    };
  });

  const marketingCosts: MarketingCost[] = Array.isArray(obj.marketingCosts)
    ? obj.marketingCosts.map((entry) => {
        const mc = (entry ?? {}) as Record<string, unknown>;
        const ym = asNonEmptyString(
          mc.yearMonth ?? mc.monthKey,
          'marketingCost.yearMonth',
        );
        const rawVol = mc.volume;
        const volume =
          rawVol !== undefined && rawVol !== null && rawVol !== ''
            ? asNonNegativeInt(rawVol)
            : undefined;
        const result: MarketingCost = {
          id: asNonEmptyString(mc.id, 'marketingCost.id'),
          yearMonth: ym,
          monthKey: ym,
          channel: pickOne(mc.channel, ACQUISITION_CHANNELS, 'チラシ'),
          cost: asNonNegativeInt(mc.cost),
          note: asString(mc.note),
          updatedAt: asString(mc.updatedAt, nowIso),
        };
        if (volume !== undefined && volume > 0) {
          result.volume = volume;
        }
        return result;
      })
    : [];

  const rawSettings =
    obj.settings && typeof obj.settings === 'object'
      ? (obj.settings as Record<string, unknown>)
      : null;

  const rawRates =
    rawSettings?.shippingRates && typeof rawSettings.shippingRates === 'object'
      ? (rawSettings.shippingRates as Record<string, unknown>)
      : {};

  const shippingRates = { ...DEFAULT_SHIPPING_RATES };
  for (const key of SHIPPING_SIZE_KEYS) {
    if (rawRates[key] !== undefined) {
      shippingRates[key] = asNonNegativeInt(rawRates[key]);
    }
  }

  const assignees = Array.isArray(rawSettings?.assignees)
    ? rawSettings.assignees
        .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
        .map((v) => v.trim())
    : [...DEFAULT_APP_SETTINGS.assignees];

  const rawCompanyProfile =
    rawSettings?.companyProfile && typeof rawSettings.companyProfile === 'object'
      ? (rawSettings.companyProfile as Record<string, unknown>)
      : {};

  const companyProfile: CompanyProfile = {
    businessName: asString(rawCompanyProfile.businessName),
    representativeName: asString(rawCompanyProfile.representativeName),
    kobutsuLicenseNo: asString(rawCompanyProfile.kobutsuLicenseNo),
    address: asString(rawCompanyProfile.address),
    phone: asString(rawCompanyProfile.phone),
    invoiceRegNo: asString(rawCompanyProfile.invoiceRegNo),
  };

  const settings: AppSettings = {
    hourlyWage:
      rawSettings?.hourlyWage !== undefined
        ? Math.max(0, asNonNegativeInt(rawSettings.hourlyWage))
        : DEFAULT_APP_SETTINGS.hourlyWage,
    assignees: assignees.length > 0 ? assignees : [...DEFAULT_APP_SETTINGS.assignees],
    shippingRates,
    companyProfile,
    updatedAt: asString(rawSettings?.updatedAt, nowIso),
  };

  return {
    version: typeof obj.version === 'number' ? obj.version : 6,
    exportedAt: asString(obj.exportedAt, nowIso),
    customers,
    deals,
    items,
    sales,
    floorPrices: priceMasters,
    priceMasters,
    marketingCosts,
    settings,
  };
}

function upsertById<T extends { id: string }>(list: T[], entity: T): T[] {
  const index = list.findIndex((item) => item.id === entity.id);
  if (index === -1) {
    return [entity, ...list];
  }
  const next = [...list];
  next[index] = entity;
  return next;
}

export class LocalStorageRepository implements IKaitoriRepository {
  private readRaw(): KaitoriDataset | null {
    if (typeof window === 'undefined' || !window.localStorage) {
      return null;
    }
    const raw = window.localStorage.getItem(DATA_STORAGE_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      return validateAndNormalizeDataset(parsed);
    } catch {
      return null;
    }
  }

  private writeRaw(dataset: KaitoriDataset): KaitoriDataset {
    const normalizedPriceMasters = dataset.priceMasters ?? dataset.floorPrices ?? [];
    const updated: KaitoriDataset = {
      ...dataset,
      floorPrices: normalizedPriceMasters,
      priceMasters: normalizedPriceMasters,
      version: 6,
      exportedAt: new Date().toISOString(),
    };
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(DATA_STORAGE_KEY, JSON.stringify(updated));
      window.localStorage.setItem(INITIALIZED_STORAGE_KEY, 'true');
    }
    return updated;
  }

  async getAll(): Promise<KaitoriDataset> {
    return this.readRaw() ?? emptyDataset();
  }

  async seedInitialDataIfNeeded(): Promise<KaitoriDataset> {
    if (typeof window === 'undefined' || !window.localStorage) {
      return createSeedDataset();
    }
    const alreadyInitialized = window.localStorage.getItem(INITIALIZED_STORAGE_KEY) === 'true';
    const rawStr = window.localStorage.getItem(DATA_STORAGE_KEY);
    let hasFloorPricesArray = false;
    let hasPriceMastersArray = false;
    let hasMarketingCostsArray = false;
    let hasSettingsObject = false;
    if (rawStr) {
      try {
        const parsedRaw = JSON.parse(rawStr);
        hasFloorPricesArray = Boolean(
          parsedRaw && typeof parsedRaw === 'object' && Array.isArray(parsedRaw.floorPrices),
        );
        hasPriceMastersArray = Boolean(
          parsedRaw && typeof parsedRaw === 'object' && Array.isArray(parsedRaw.priceMasters),
        );
        hasMarketingCostsArray = Boolean(
          parsedRaw && typeof parsedRaw === 'object' && Array.isArray(parsedRaw.marketingCosts),
        );
        hasSettingsObject = Boolean(
          parsedRaw &&
            typeof parsedRaw === 'object' &&
            parsedRaw.settings &&
            typeof parsedRaw.settings === 'object',
        );
      } catch {
        hasFloorPricesArray = false;
        hasPriceMastersArray = false;
        hasMarketingCostsArray = false;
        hasSettingsObject = false;
      }
    }

    const migrateExisting = (dataset: KaitoriDataset): KaitoriDataset => {
      let changed = false;
      let next = dataset;
      if (!hasFloorPricesArray && !hasPriceMastersArray) {
        const seedMasters = createSeedPriceMasters();
        next = { ...next, floorPrices: seedMasters, priceMasters: seedMasters };
        changed = true;
      } else if (!hasPriceMastersArray) {
        // v1〜v4からの移行：ユーザー追加分を保持しつつ旧fp_seed_*を新PriceMasterItem 15件へ更新
        const customUserMasters = next.floorPrices.filter(
          (item) => !item.id.startsWith('fp_seed_') && !item.id.startsWith('pm_seed_'),
        );
        const upgradedMasters = [...customUserMasters, ...createSeedPriceMasters()];
        next = { ...next, floorPrices: upgradedMasters, priceMasters: upgradedMasters };
        changed = true;
      }
      if (!hasMarketingCostsArray) {
        const defaultFollowUps: Record<string, string> = {
          cust_seed_1: daysFromNowISO(4),
          cust_seed_2: daysFromNowISO(0),
          cust_seed_3: daysFromNowISO(-2),
          cust_seed_4: daysFromNowISO(45),
        };
        next = {
          ...next,
          marketingCosts: createSeedMarketingCosts(),
          customers: next.customers.map((c) =>
            !c.nextFollowUpDate && defaultFollowUps[c.id]
              ? { ...c, nextFollowUpDate: defaultFollowUps[c.id] }
              : c,
          ),
        };
        changed = true;
      }
      if (!hasSettingsObject) {
        const nowDate = new Date();
        const defaultSasageSeedMeta: Record<string, Partial<Item>> = {
          item_seed_1: { listedDate: next.items.find((i) => i.id === 'item_seed_1')?.acquiredDate, assignee: '自分', prepMinutes: 14, shippingSize: '80サイズ', estimatedShipping: 950, authenticityStatus: '不要' },
          item_seed_2: { listedDate: toISODate(nowDate), assignee: 'パート佐藤', prepMinutes: 11, shippingSize: '宅急便コンパクト', estimatedShipping: 450, authenticityStatus: '確認済(自社)' },
          item_seed_3: { assignee: '自分', prepMinutes: 6 },
          item_seed_4: { assignee: '自分', prepMinutes: 4 },
          item_seed_5: { listedDate: daysAgoISO(15, nowDate), assignee: '自分', prepMinutes: 10, shippingSize: '100サイズ', estimatedShipping: 1180 },
          item_seed_8: { assignee: 'パート鈴木', shippingSize: '120サイズ', estimatedShipping: 1450 },
          item_seed_9: { assignee: 'パート鈴木', prepMinutes: 9, shippingSize: '100サイズ', estimatedShipping: 1180 },
          item_seed_10: { assignee: '自分', prepMinutes: 15, shippingSize: '80サイズ', estimatedShipping: 950, authenticityStatus: '確認済(自社)' },
          item_seed_12: { listedDate: daysAgoISO(35, nowDate), assignee: '自分', prepMinutes: 18, shippingSize: '80サイズ', estimatedShipping: 950, authenticityStatus: '確認済(自社)' },
          item_seed_13: { listedDate: daysAgoISO(32, nowDate), assignee: 'パート佐藤', prepMinutes: 9, shippingSize: '宅急便コンパクト', estimatedShipping: 450, authenticityStatus: '不要' },
          item_seed_14: { assignee: 'パート鈴木', prepMinutes: 8, shippingSize: '100サイズ', estimatedShipping: 1180 },
        };
        next = {
          ...next,
          settings: createSeedSettings(nowDate),
          items: next.items.map((item) => {
            const meta = defaultSasageSeedMeta[item.id];
            if (!meta) return item;
            return {
              ...item,
              listedDate: item.listedDate ?? meta.listedDate,
              assignee: item.assignee ?? meta.assignee,
              prepMinutes: item.prepMinutes ?? meta.prepMinutes,
              shippingSize: item.shippingSize ?? meta.shippingSize,
              estimatedShipping: item.estimatedShipping ?? meta.estimatedShipping,
              authenticityStatus: item.authenticityStatus ?? meta.authenticityStatus,
            };
          }),
        };
        changed = true;
      }
      if (next.version < 6) {
        const nowDate = new Date();
        const seedCosts = createSeedMarketingCosts(nowDate);
        const existingCostMap = new Map(next.marketingCosts.map((c) => [c.id, c]));
        const nextCosts = [...next.marketingCosts];
        for (const sc of seedCosts) {
          const existing = existingCostMap.get(sc.id);
          if (!existing) {
            if (sc.id.startsWith('mc_seed_prev_')) {
              nextCosts.push(sc);
            }
          } else if (existing.volume === undefined && sc.volume !== undefined) {
            const idx = nextCosts.findIndex((c) => c.id === sc.id);
            if (idx >= 0) nextCosts[idx] = { ...existing, volume: sc.volume };
          }
        }
        const seedFollowMeta: Record<string, Partial<Customer>> = {
          cust_seed_1: {
            followUpReason: '実家売却の相談・蔵整理の事前査定',
            referredByCustomerId: 'cust_seed_2',
            repeatPotential: '高',
          },
          cust_seed_2: {
            followUpReason: '元請けへの手土産挨拶・来月解体現場ヒアリング',
            repeatPotential: '高',
          },
          cust_seed_3: {
            followUpReason: '物置内の園芸工具・陶器追加査定リマインド',
            referredByCustomerId: 'cust_seed_1',
            repeatPotential: '中',
          },
          cust_seed_4: {
            followUpReason: '2年越しリピート確認・クローゼット整理案内',
            repeatPotential: '中',
          },
          cust_seed_5: {
            nextFollowUpDate: daysFromNowISO(13, nowDate),
            followUpReason: '小型オフィス閉業・管財案件の再挨拶',
            repeatPotential: '高',
          },
          cust_seed_6: {
            followUpReason: '相場変動時の再査定フォロー',
            repeatPotential: '低',
          },
          cust_seed_7: { repeatPotential: '低' },
        };
        next = {
          ...next,
          marketingCosts: nextCosts,
          customers: next.customers.map((c) => {
            const meta = seedFollowMeta[c.id];
            if (!meta) return c;
            return {
              ...c,
              nextFollowUpDate: c.nextFollowUpDate ?? meta.nextFollowUpDate ?? null,
              followUpReason: c.followUpReason ?? meta.followUpReason,
              referredByCustomerId: c.referredByCustomerId ?? meta.referredByCustomerId,
              repeatPotential: c.repeatPotential ?? meta.repeatPotential,
            };
          }),
        };
        changed = true;
      }
      return changed ? this.writeRaw(next) : next;
    };

    const existing = this.readRaw();
    if (alreadyInitialized) {
      return existing ? migrateExisting(existing) : emptyDataset();
    }
    if (existing) {
      window.localStorage.setItem(INITIALIZED_STORAGE_KEY, 'true');
      return migrateExisting(existing);
    }
    const seed = createSeedDataset();
    return this.writeRaw(seed);
  }

  async listCustomers(): Promise<Customer[]> {
    return (await this.getAll()).customers;
  }

  async saveCustomer(customer: Customer): Promise<Customer> {
    const data = await this.getAll();
    data.customers = upsertById(data.customers, customer);
    this.writeRaw(data);
    return customer;
  }

  async deleteCustomer(id: string): Promise<void> {
    const data = await this.getAll();
    data.customers = data.customers.filter((c) => c.id !== id);
    this.writeRaw(data);
  }

  async listDeals(): Promise<Deal[]> {
    return (await this.getAll()).deals;
  }

  async saveDeal(deal: Deal): Promise<Deal> {
    const data = await this.getAll();
    data.deals = upsertById(data.deals, deal);
    this.writeRaw(data);
    return deal;
  }

  async deleteDeal(id: string): Promise<void> {
    const data = await this.getAll();
    data.deals = data.deals.filter((d) => d.id !== id);
    data.items = data.items.filter((i) => i.dealId !== id);
    data.sales = data.sales.filter((s) => s.dealId !== id);
    this.writeRaw(data);
  }

  async listItems(): Promise<Item[]> {
    return (await this.getAll()).items;
  }

  async saveItem(item: Item): Promise<Item> {
    const data = await this.getAll();
    data.items = upsertById(data.items, item);
    this.writeRaw(data);
    return item;
  }

  async saveItemsBulk(itemsToSave: Item[]): Promise<Item[]> {
    const data = await this.getAll();
    let nextItems = [...data.items];
    for (const item of itemsToSave) {
      nextItems = upsertById(nextItems, item);
    }
    data.items = nextItems;
    this.writeRaw(data);
    return itemsToSave;
  }

  async deleteItem(id: string): Promise<void> {
    const data = await this.getAll();
    data.items = data.items.filter((i) => i.id !== id);
    data.sales = data.sales.filter((s) => s.itemId !== id);
    this.writeRaw(data);
  }

  async listSales(): Promise<Sale[]> {
    return (await this.getAll()).sales;
  }

  async saveSale(sale: Sale): Promise<Sale> {
    const data = await this.getAll();
    data.sales = upsertById(data.sales, sale);
    this.writeRaw(data);
    return sale;
  }

  async deleteSale(id: string): Promise<void> {
    const data = await this.getAll();
    data.sales = data.sales.filter((s) => s.id !== id);
    this.writeRaw(data);
  }

  async listPriceMasters(): Promise<PriceMasterItem[]> {
    const data = await this.getAll();
    return data.priceMasters ?? data.floorPrices;
  }

  async savePriceMaster(item: PriceMasterItem): Promise<PriceMasterItem> {
    const data = await this.getAll();
    const current = data.priceMasters ?? data.floorPrices;
    const next = upsertById(current, item);
    data.floorPrices = next;
    data.priceMasters = next;
    this.writeRaw(data);
    return item;
  }

  async savePriceMastersBulk(
    itemsToSave: PriceMasterItem[],
    mode: 'merge' | 'replace' = 'merge',
  ): Promise<PriceMasterItem[]> {
    const data = await this.getAll();
    let next: PriceMasterItem[];
    if (mode === 'replace') {
      next = [...itemsToSave];
    } else {
      next = [...(data.priceMasters ?? data.floorPrices)];
      for (const item of itemsToSave) {
        next = upsertById(next, item);
      }
    }
    data.floorPrices = next;
    data.priceMasters = next;
    this.writeRaw(data);
    return next;
  }

  async deletePriceMaster(id: string): Promise<void> {
    const data = await this.getAll();
    const next = (data.priceMasters ?? data.floorPrices).filter((fp) => fp.id !== id);
    data.floorPrices = next;
    data.priceMasters = next;
    this.writeRaw(data);
  }

  async listFloorPrices(): Promise<FloorPriceItem[]> {
    return this.listPriceMasters();
  }

  async saveFloorPrice(item: FloorPriceItem): Promise<FloorPriceItem> {
    return this.savePriceMaster(item);
  }

  async deleteFloorPrice(id: string): Promise<void> {
    return this.deletePriceMaster(id);
  }

  async listMarketingCosts(): Promise<MarketingCost[]> {
    return (await this.getAll()).marketingCosts;
  }

  async saveMarketingCost(cost: MarketingCost): Promise<MarketingCost> {
    const data = await this.getAll();
    const ym = cost.yearMonth || cost.monthKey;
    const normalized: MarketingCost = { ...cost, yearMonth: ym, monthKey: ym };
    data.marketingCosts = upsertById(data.marketingCosts, normalized);
    this.writeRaw(data);
    return normalized;
  }

  async saveMarketingCostsBulk(costs: MarketingCost[]): Promise<MarketingCost[]> {
    const data = await this.getAll();
    let nextCosts = [...data.marketingCosts];
    const normalizedList = costs.map((c) => {
      const ym = c.yearMonth || c.monthKey;
      return { ...c, yearMonth: ym, monthKey: ym };
    });
    for (const c of normalizedList) {
      nextCosts = upsertById(nextCosts, c);
    }
    data.marketingCosts = nextCosts;
    this.writeRaw(data);
    return normalizedList;
  }

  async deleteMarketingCost(id: string): Promise<void> {
    const data = await this.getAll();
    data.marketingCosts = data.marketingCosts.filter((mc) => mc.id !== id);
    this.writeRaw(data);
  }

  async getSettings(): Promise<AppSettings> {
    const data = await this.getAll();
    return data.settings ?? createSeedSettings();
  }

  async saveSettings(settings: AppSettings): Promise<AppSettings> {
    const data = await this.getAll();
    const updated: AppSettings = {
      ...settings,
      updatedAt: new Date().toISOString(),
    };
    data.settings = updated;
    this.writeRaw(data);
    return updated;
  }

  async replaceAll(dataset: KaitoriDataset): Promise<KaitoriDataset> {
    const validated = validateAndNormalizeDataset(dataset);
    return this.writeRaw(validated);
  }

  async resetToSeed(): Promise<KaitoriDataset> {
    const seed = createSeedDataset();
    return this.writeRaw(seed);
  }

  async clearAll(): Promise<KaitoriDataset> {
    return this.writeRaw(emptyDataset());
  }

  async exportJson(): Promise<string> {
    const data = await this.getAll();
    return JSON.stringify(
      {
        ...data,
        exportedAt: new Date().toISOString(),
      },
      null,
      2,
    );
  }

  async importJson(rawJson: string): Promise<KaitoriDataset> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      throw new Error('JSONファイルの構文エラーです。正しいバックアップJSONを選択してください。');
    }
    const validated = validateAndNormalizeDataset(parsed);
    return this.writeRaw(validated);
  }
}

export { validateAndNormalizeDataset };
