import type {
  AppSettings,
  Customer,
  Deal,
  FloorPriceItem,
  Item,
  KaitoriDataset,
  MarketingCost,
  PriceMasterItem,
  Sale,
} from '../types/domain';

/**
 * 将来 Firebase (Firestore / Auth) へ差し替えるためのリポジトリ抽象インターフェース。
 * すべての操作を非同期（Promise）で定義し、UI/Context 層は実装詳細に依存しない。
 */
export interface IKaitoriRepository {
  getAll(): Promise<KaitoriDataset>;
  seedInitialDataIfNeeded(): Promise<KaitoriDataset>;

  listCustomers(): Promise<Customer[]>;
  saveCustomer(customer: Customer): Promise<Customer>;
  deleteCustomer(id: string): Promise<void>;

  listDeals(): Promise<Deal[]>;
  saveDeal(deal: Deal): Promise<Deal>;
  deleteDeal(id: string): Promise<void>;

  listItems(): Promise<Item[]>;
  saveItem(item: Item): Promise<Item>;
  saveItemsBulk(items: Item[]): Promise<Item[]>;
  deleteItem(id: string): Promise<void>;

  listSales(): Promise<Sale[]>;
  saveSale(sale: Sale): Promise<Sale>;
  deleteSale(id: string): Promise<void>;

  listPriceMasters(): Promise<PriceMasterItem[]>;
  savePriceMaster(item: PriceMasterItem): Promise<PriceMasterItem>;
  savePriceMastersBulk(
    items: PriceMasterItem[],
    mode?: 'merge' | 'replace',
  ): Promise<PriceMasterItem[]>;
  deletePriceMaster(id: string): Promise<void>;

  // 既存互換メソッド
  listFloorPrices(): Promise<FloorPriceItem[]>;
  saveFloorPrice(item: FloorPriceItem): Promise<FloorPriceItem>;
  deleteFloorPrice(id: string): Promise<void>;

  listMarketingCosts(): Promise<MarketingCost[]>;
  saveMarketingCost(cost: MarketingCost): Promise<MarketingCost>;
  saveMarketingCostsBulk(costs: MarketingCost[]): Promise<MarketingCost[]>;
  deleteMarketingCost(id: string): Promise<void>;

  getSettings(): Promise<AppSettings>;
  saveSettings(settings: AppSettings): Promise<AppSettings>;

  replaceAll(dataset: KaitoriDataset): Promise<KaitoriDataset>;
  resetToSeed(): Promise<KaitoriDataset>;
  clearAll(): Promise<KaitoriDataset>;
  exportJson(): Promise<string>;
  importJson(rawJson: string): Promise<KaitoriDataset>;
}
