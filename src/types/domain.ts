export const CUSTOMER_TYPES = ['個人', '法人元請け'] as const;
export type CustomerType = (typeof CUSTOMER_TYPES)[number];

export const ACQUISITION_CHANNELS = [
  '異業種交流会',
  '解体・不動産紹介',
  'リスティング',
  'ポータルサイト',
  'MEO・HP',
  'チラシ',
  '催事',
  'リピート・紹介',
] as const;
export type AcquisitionChannel = (typeof ACQUISITION_CHANNELS)[number];

export const CUSTOMER_ATTRIBUTES = [
  '困ったちゃん',
  '金額ちゃん',
  'ワンチャンちゃん',
  '相見積ちゃん',
  '優良リピーター',
  '法人',
] as const;
export type CustomerAttribute = (typeof CUSTOMER_ATTRIBUTES)[number];

export interface Customer {
  id: string;
  name: string;
  type: CustomerType;
  channel: AcquisitionChannel;
  attribute: CustomerAttribute;
  phone: string;
  area: string;
  futureMemo: string;
  nextFollowUpDate: string | null; // YYYY-MM-DD | null
  createdAt: string;
}

export const ACQUISITION_CHANNEL_HINTS: Record<AcquisitionChannel, string> = {
  異業種交流会: '会費・懇親会費等',
  '解体・不動産紹介': '紹介謝礼・営業手土産等',
  リスティング: 'Google/Yahoo検索広告',
  ポータルサイト: 'おいくら/ヒカカク等',
  'MEO・HP': 'GBP運用・SEO制作費',
  チラシ: '印刷・ポスティング/折込',
  催事: '会場費・設営・運営費等',
  'リピート・紹介': 'DM・お礼状等',
};

export const DEAL_STATUSES = ['問合', 'アポ確定', '訪問済', '成約', '失注'] as const;
export type DealStatus = (typeof DEAL_STATUSES)[number];

export const DEAL_TYPES = [
  '通常出張',
  '片付け買取',
  '残置物・合ドロ',
  '管財・閉業',
  '催事',
] as const;
export type DealType = (typeof DEAL_TYPES)[number];

export const OWNERSHIP_TYPES = ['本人', '親族', '不動産会社', '法人'] as const;
export type OwnershipType = (typeof OWNERSHIP_TYPES)[number];

export interface DealCompliance {
  coolingOffChecked: boolean;
  idVerified: boolean;
  ownershipType: OwnershipType;
  memo: string;
}

export interface Deal {
  id: string;
  customerId: string;
  dealDate: string; // YYYY-MM-DD
  status: DealStatus;
  dealType: DealType;
  slipNo: string;
  totalBuyPrice: number;
  travelCost: number;
  otherExpense: number;
  referralIncome: number;
  compliance: DealCompliance;
  createdAt: string;
}

export const KOBUTSU_CATEGORIES = [
  '美術品類',
  '衣類',
  '時計・宝飾品類',
  '自動車',
  '自動二輪・原付',
  '自転車類',
  '写真機類',
  '事務機器類',
  '機械工具類',
  '道具類',
  '皮革・ゴム製品類',
  '書籍',
  '金券類',
  '古物対象外・廃品',
] as const;
export type KobutsuCategory = (typeof KOBUTSU_CATEGORIES)[number];

export const UNIT_TYPES = ['単品', 'まとめ山', 'kg計量'] as const;
export type UnitType = (typeof UNIT_TYPES)[number];

export const CONDITION_RANKS = ['S', 'A', 'B', 'C', 'D', 'E'] as const;
export type ConditionRank = (typeof CONDITION_RANKS)[number];

export const TARGET_CHANNELS = [
  'ネット単品',
  '市場山売り',
  '浜屋・スクラップ',
  '業販',
  'パート出品棚',
  '寝かせ・保留',
] as const;
export type TargetChannel = (typeof TARGET_CHANNELS)[number];

export const ITEM_STATUSES = [
  '未仕分け',
  '出品準備中',
  '出品中',
  '売却済',
  '処分・廃棄',
] as const;
export type ItemStatus = (typeof ITEM_STATUSES)[number];

export interface Item {
  id: string;
  dealId: string | null;
  name: string;
  kobutsuCategory: KobutsuCategory;
  unitType: UnitType;
  quantityOrWeight: string;
  conditionRank: ConditionRank;
  targetChannel: TargetChannel;
  status: ItemStatus;
  allocatedBuyPrice: number | null;
  staffInstruction: string;
  storageLocation: string;
  acquiredDate: string; // YYYY-MM-DD
  createdAt: string;
}

export const ACTUAL_CHANNELS = [
  'ヤフオク',
  'メルカリShops',
  'Amazon',
  'eBay',
  '古物市場',
  '浜屋・スクラップ',
  '業販',
  'その他',
] as const;
export type ActualChannel = (typeof ACTUAL_CHANNELS)[number];

export interface Sale {
  id: string;
  itemId: string | null;
  dealId: string | null;
  soldDate: string; // YYYY-MM-DD
  actualChannel: ActualChannel;
  salePrice: number;
  fee: number;
  shippingCost: number;
  transactionId: string;
  note: string;
  createdAt: string;
}

export const APPRAISAL_CHANNEL_PRESETS = [
  { id: 'ヤフオク', label: 'ヤフオク', feeRate: 10 },
  { id: 'メルカリShops', label: 'メルカリShops', feeRate: 10 },
  { id: '古物市場', label: '古物市場', feeRate: 10 },
  { id: '業販', label: '業販', feeRate: 0 },
  { id: '浜屋・スクラップ', label: '浜屋・スクラップ', feeRate: 0 },
  { id: '手動入力', label: '手動入力', feeRate: null },
] as const;
export type AppraisalChannelId = (typeof APPRAISAL_CHANNEL_PRESETS)[number]['id'];

export const FLOOR_PRICE_CATEGORIES = [
  'エアコン・空調',
  '大型・生活家電',
  'PC・デジタル',
  'ゲーム機',
  'ミシン・趣味',
  '非鉄金属・銅線',
  '鉄・雑品スクラップ',
  'その他',
] as const;
export type FloorPriceCategory = (typeof FLOOR_PRICE_CATEGORIES)[number];

export const FLOOR_PRICE_UNIT_TYPES = ['個', 'kg'] as const;
export type FloorPriceUnitType = (typeof FLOOR_PRICE_UNIT_TYPES)[number];

export interface FloorPriceItem {
  id: string;
  name: string;
  category: FloorPriceCategory;
  destination: string;
  unitType: FloorPriceUnitType;
  unitPrice: number;
  conditionNote: string;
  updatedAt: string;
}

export interface QuickEntryDraft {
  totalBuyPrice: number;
  itemsMemoText?: string;
  defaultTargetChannel?: TargetChannel;
  complianceMemo?: string;
  sourceLabel?: string;
}

export interface MarketingCost {
  id: string;
  monthKey: string; // YYYY-MM
  channel: AcquisitionChannel;
  cost: number;
  note: string;
  updatedAt: string;
}

export interface KaitoriDataset {
  version: number;
  exportedAt: string;
  customers: Customer[];
  deals: Deal[];
  items: Item[];
  sales: Sale[];
  floorPrices: FloorPriceItem[];
  marketingCosts: MarketingCost[];
}

export type AppTab =
  | 'dashboard'
  | 'deals'
  | 'quick-entry'
  | 'appraisal'
  | 'inventory'
  | 'sales-master';
