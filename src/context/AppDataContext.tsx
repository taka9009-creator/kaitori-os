import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { kaitoriRepository } from '../repositories';
import {
  DEFAULT_APP_SETTINGS,
  DEFAULT_COMPANY_PROFILE,
  DEFAULT_SHIPPING_RATES,
  type AppSettings,
  type Customer,
  type Deal,
  type FloorPriceItem,
  type Item,
  type KaitoriDataset,
  type MarketingCost,
  type Sale,
} from '../types/domain';
import { todayISO } from '../utils/format';

export interface ToastMessage {
  id: number;
  type: 'success' | 'error';
  message: string;
}

interface AppDataContextValue {
  customers: Customer[];
  deals: Deal[];
  items: Item[];
  sales: Sale[];
  floorPrices: FloorPriceItem[];
  priceMasters: FloorPriceItem[];
  marketingCosts: MarketingCost[];
  settings: AppSettings;
  isLoading: boolean;
  toast: ToastMessage | null;
  dismissToast: () => void;
  notify: (type: 'success' | 'error', message: string) => void;

  getCustomerById: (id: string) => Customer | undefined;
  getDealById: (id: string | null) => Deal | undefined;
  getItemById: (id: string | null) => Item | undefined;

  saveCustomer: (customer: Customer, silent?: boolean) => Promise<Customer>;
  deleteCustomer: (id: string) => Promise<boolean>;

  saveDeal: (deal: Deal, silent?: boolean) => Promise<Deal>;
  deleteDeal: (id: string) => Promise<void>;

  saveItem: (item: Item, silent?: boolean) => Promise<Item>;
  saveItemsBulk: (items: Item[], silent?: boolean) => Promise<Item[]>;
  deleteItem: (id: string) => Promise<void>;

  saveSale: (sale: Sale, options?: { markItemAsSold?: boolean; silent?: boolean }) => Promise<Sale>;
  deleteSale: (id: string) => Promise<void>;

  saveFloorPrice: (item: FloorPriceItem, silent?: boolean) => Promise<FloorPriceItem>;
  deleteFloorPrice: (id: string) => Promise<void>;

  savePriceMaster: (item: FloorPriceItem, silent?: boolean) => Promise<FloorPriceItem>;
  savePriceMastersBulk: (
    items: FloorPriceItem[],
    mode?: 'merge' | 'replace',
    silent?: boolean,
  ) => Promise<FloorPriceItem[]>;
  deletePriceMaster: (id: string) => Promise<void>;

  saveMarketingCost: (cost: MarketingCost, silent?: boolean) => Promise<MarketingCost>;
  saveMarketingCostsBulk: (costs: MarketingCost[], silent?: boolean) => Promise<MarketingCost[]>;
  deleteMarketingCost: (id: string) => Promise<void>;

  saveSettings: (settings: AppSettings, silent?: boolean) => Promise<AppSettings>;

  resetToSeed: () => Promise<void>;
  clearAllData: () => Promise<void>;
  exportBackupJson: () => Promise<string>;
  importBackupJson: (rawJson: string) => Promise<void>;
}

const AppDataContext = createContext<AppDataContextValue | null>(null);

const EMPTY_DATASET: KaitoriDataset = {
  version: 4,
  exportedAt: '',
  customers: [],
  deals: [],
  items: [],
  sales: [],
  floorPrices: [],
  marketingCosts: [],
  settings: {
    ...DEFAULT_APP_SETTINGS,
    assignees: [...DEFAULT_APP_SETTINGS.assignees],
    shippingRates: { ...DEFAULT_SHIPPING_RATES },
    companyProfile: { ...DEFAULT_COMPANY_PROFILE },
  },
};

function normalizeItemForSave(item: Item): Item {
  if (item.status === '出品中' && !item.listedDate) {
    return {
      ...item,
      listedDate: todayISO(),
    };
  }
  return item;
}

export function AppDataProvider({ children }: { children: React.ReactNode }) {
  const [dataset, setDataset] = useState<KaitoriDataset>(EMPTY_DATASET);
  const [isLoading, setIsLoading] = useState(true);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const notify = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ id: Date.now(), type, message });
  }, []);

  const dismissToast = useCallback(() => {
    setToast(null);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => {
      setToast((prev) => (prev?.id === toast.id ? null : prev));
    }, 3600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const reload = useCallback(async () => {
    const latest = await kaitoriRepository.getAll();
    setDataset(latest);
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const initial = await kaitoriRepository.seedInitialDataIfNeeded();
        if (mounted) {
          setDataset(initial);
        }
      } catch (err) {
        if (mounted) {
          notify('error', err instanceof Error ? err.message : 'データの読み込みに失敗しました');
        }
      } finally {
        if (mounted) {
          setIsLoading(false);
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, [notify]);

  const customerMap = useMemo(
    () => new Map(dataset.customers.map((c) => [c.id, c])),
    [dataset.customers],
  );
  const dealMap = useMemo(
    () => new Map(dataset.deals.map((d) => [d.id, d])),
    [dataset.deals],
  );
  const itemMap = useMemo(
    () => new Map(dataset.items.map((i) => [i.id, i])),
    [dataset.items],
  );

  const getCustomerById = useCallback((id: string) => customerMap.get(id), [customerMap]);
  const getDealById = useCallback(
    (id: string | null) => (id ? dealMap.get(id) : undefined),
    [dealMap],
  );
  const getItemById = useCallback(
    (id: string | null) => (id ? itemMap.get(id) : undefined),
    [itemMap],
  );

  const saveCustomer = useCallback(
    async (customer: Customer, silent = false) => {
      const saved = await kaitoriRepository.saveCustomer(customer);
      await reload();
      if (!silent) notify('success', `顧客「${customer.name}」を保存しました`);
      return saved;
    },
    [notify, reload],
  );

  const deleteCustomer = useCallback(
    async (id: string) => {
      const linkedDeals = dataset.deals.filter((d) => d.customerId === id);
      if (linkedDeals.length > 0) {
        notify(
          'error',
          `この顧客には${linkedDeals.length}件の案件が紐づいているため削除できません。先に案件を削除してください。`,
        );
        return false;
      }
      await kaitoriRepository.deleteCustomer(id);
      await reload();
      notify('success', '顧客を削除しました');
      return true;
    },
    [dataset.deals, notify, reload],
  );

  const saveDeal = useCallback(
    async (deal: Deal, silent = false) => {
      const saved = await kaitoriRepository.saveDeal(deal);
      await reload();
      if (!silent) notify('success', '案件情報を保存しました');
      return saved;
    },
    [notify, reload],
  );

  const deleteDeal = useCallback(
    async (id: string) => {
      await kaitoriRepository.deleteDeal(id);
      await reload();
      notify('success', '案件および紐づく商品・売上を削除しました');
    },
    [notify, reload],
  );

  const saveItem = useCallback(
    async (item: Item, silent = false) => {
      const normalized = normalizeItemForSave(item);
      const saved = await kaitoriRepository.saveItem(normalized);
      await reload();
      if (!silent) notify('success', `商品「${item.name}」を更新しました`);
      return saved;
    },
    [notify, reload],
  );

  const saveItemsBulk = useCallback(
    async (itemsToSave: Item[], silent = false) => {
      const normalized = itemsToSave.map(normalizeItemForSave);
      const saved = await kaitoriRepository.saveItemsBulk(normalized);
      await reload();
      if (!silent) notify('success', `${itemsToSave.length}件の商品を登録しました`);
      return saved;
    },
    [notify, reload],
  );

  const deleteItem = useCallback(
    async (id: string) => {
      await kaitoriRepository.deleteItem(id);
      await reload();
      notify('success', '商品を削除しました');
    },
    [notify, reload],
  );

  const saveSale = useCallback(
    async (
      sale: Sale,
      options?: { markItemAsSold?: boolean; silent?: boolean },
    ) => {
      const saved = await kaitoriRepository.saveSale(sale);
      if (options?.markItemAsSold && sale.itemId) {
        const targetItem = itemMap.get(sale.itemId);
        if (targetItem && targetItem.status !== '売却済') {
          await kaitoriRepository.saveItem({
            ...targetItem,
            status: '売却済',
          });
        }
      }
      await reload();
      if (!options?.silent) notify('success', '売上を確定しました');
      return saved;
    },
    [itemMap, notify, reload],
  );

  const deleteSale = useCallback(
    async (id: string) => {
      const targetSale = dataset.sales.find((s) => s.id === id);
      await kaitoriRepository.deleteSale(id);
      if (targetSale?.itemId) {
        const remainingSalesForItem = dataset.sales.filter(
          (s) => s.id !== id && s.itemId === targetSale.itemId,
        );
        const linkedItem = itemMap.get(targetSale.itemId);
        if (linkedItem && linkedItem.status === '売却済' && remainingSalesForItem.length === 0) {
          await kaitoriRepository.saveItem({
            ...linkedItem,
            status: '出品中',
          });
        }
      }
      await reload();
      notify('success', '売上記録を削除しました');
    },
    [dataset.sales, itemMap, notify, reload],
  );

  const savePriceMaster = useCallback(
    async (item: FloorPriceItem, silent = false) => {
      const saved = await kaitoriRepository.savePriceMaster(item);
      await reload();
      if (!silent) notify('success', `最低保証単価「${item.name}」を保存しました`);
      return saved;
    },
    [notify, reload],
  );

  const savePriceMastersBulk = useCallback(
    async (itemsToSave: FloorPriceItem[], mode: 'merge' | 'replace' = 'merge', silent = false) => {
      const saved = await kaitoriRepository.savePriceMastersBulk(itemsToSave, mode);
      await reload();
      if (!silent) notify('success', `${itemsToSave.length}件の価格マスタを取り込みました`);
      return saved;
    },
    [notify, reload],
  );

  const deletePriceMaster = useCallback(
    async (id: string) => {
      await kaitoriRepository.deletePriceMaster(id);
      await reload();
      notify('success', '最低保証単価を削除しました');
    },
    [notify, reload],
  );

  const saveFloorPrice = savePriceMaster;
  const deleteFloorPrice = deletePriceMaster;

  const saveMarketingCost = useCallback(
    async (cost: MarketingCost, silent = false) => {
      const saved = await kaitoriRepository.saveMarketingCost(cost);
      await reload();
      if (!silent) notify('success', `${cost.channel}の集客コストを保存しました`);
      return saved;
    },
    [notify, reload],
  );

  const saveMarketingCostsBulk = useCallback(
    async (costs: MarketingCost[], silent = false) => {
      const saved = await kaitoriRepository.saveMarketingCostsBulk(costs);
      await reload();
      if (!silent) notify('success', '月次集客コストを保存しました');
      return saved;
    },
    [notify, reload],
  );

  const deleteMarketingCost = useCallback(
    async (id: string) => {
      await kaitoriRepository.deleteMarketingCost(id);
      await reload();
      notify('success', '集客コスト記録を削除しました');
    },
    [notify, reload],
  );

  const saveSettings = useCallback(
    async (nextSettings: AppSettings, silent = false) => {
      const saved = await kaitoriRepository.saveSettings(nextSettings);
      await reload();
      if (!silent) notify('success', '運賃・作業時給設定を保存しました');
      return saved;
    },
    [notify, reload],
  );

  const resetToSeed = useCallback(async () => {
    const next = await kaitoriRepository.resetToSeed();
    setDataset(next);
    notify('success', 'サンプルデータを再投入しました');
  }, [notify]);

  const clearAllData = useCallback(async () => {
    const next = await kaitoriRepository.clearAll();
    setDataset(next);
    notify('success', '全データを初期化しました');
  }, [notify]);

  const exportBackupJson = useCallback(async () => {
    return kaitoriRepository.exportJson();
  }, []);

  const importBackupJson = useCallback(
    async (rawJson: string) => {
      const next = await kaitoriRepository.importJson(rawJson);
      setDataset(next);
      notify('success', 'JSONバックアップを復元しました');
    },
    [notify],
  );

  const resolvedSettings = useMemo<AppSettings>(() => {
    const raw = dataset.settings;
    return {
      hourlyWage: raw?.hourlyWage ?? DEFAULT_APP_SETTINGS.hourlyWage,
      assignees:
        raw?.assignees && raw.assignees.length > 0
          ? raw.assignees
          : DEFAULT_APP_SETTINGS.assignees,
      shippingRates: {
        ...DEFAULT_SHIPPING_RATES,
        ...(raw?.shippingRates ?? {}),
      },
      companyProfile: {
        ...DEFAULT_COMPANY_PROFILE,
        ...(raw?.companyProfile ?? {}),
      },
      updatedAt: raw?.updatedAt ?? '',
    };
  }, [dataset.settings]);

  const value: AppDataContextValue = {
    customers: dataset.customers,
    deals: dataset.deals,
    items: dataset.items,
    sales: dataset.sales,
    floorPrices: dataset.priceMasters ?? dataset.floorPrices,
    priceMasters: dataset.priceMasters ?? dataset.floorPrices,
    marketingCosts: dataset.marketingCosts,
    settings: resolvedSettings,
    isLoading,
    toast,
    dismissToast,
    notify,
    getCustomerById,
    getDealById,
    getItemById,
    saveCustomer,
    deleteCustomer,
    saveDeal,
    deleteDeal,
    saveItem,
    saveItemsBulk,
    deleteItem,
    saveSale,
    deleteSale,
    saveFloorPrice,
    deleteFloorPrice,
    savePriceMaster,
    savePriceMastersBulk,
    deletePriceMaster,
    saveMarketingCost,
    saveMarketingCostsBulk,
    deleteMarketingCost,
    saveSettings,
    resetToSeed,
    clearAllData,
    exportBackupJson,
    importBackupJson,
  };

  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>;
}

export function useAppData(): AppDataContextValue {
  const ctx = useContext(AppDataContext);
  if (!ctx) {
    throw new Error('useAppData must be used within AppDataProvider');
  }
  return ctx;
}
