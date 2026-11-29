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

export const REPEAT_POTENTIALS = ['高', '中', '低'] as const;
export type RepeatPotential = (typeof REPEAT_POTENTIALS)[number];

export interface Customer {
  id: string;
  name: string;
  type: CustomerType;
  channel: AcquisitionChannel;
  attribute: CustomerAttribute;
  phone: string;
  area: string;
  futureMemo: string;
  nextFollowUpDate?: string | null; // YYYY-MM-DD | null
  followUpReason?: string;
  referredByCustomerId?: string;
  repeatPotential?: RepeatPotential;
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
  '自社EC・地域直販',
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

export const SHIPPING_SIZE_KEYS = [
  'クリックポスト',
  '宅急便コンパクト',
  '60サイズ',
  '80サイズ',
  '100サイズ',
  '120サイズ',
  '140サイズ',
  '160サイズ',
  '大型家財・直接引取',
] as const;
export type ShippingSizeKey = (typeof SHIPPING_SIZE_KEYS)[number];

export const DEFAULT_SHIPPING_RATES: Record<ShippingSizeKey, number> = {
  クリックポスト: 185,
  宅急便コンパクト: 450,
  '60サイズ': 750,
  '80サイズ': 950,
  '100サイズ': 1180,
  '120サイズ': 1450,
  '140サイズ': 1700,
  '160サイズ': 1950,
  '大型家財・直接引取': 0,
};

export const DISCOUNT_CONTRACT_SHIPPING_RATES: Record<ShippingSizeKey, number> = {
  クリックポスト: 185,
  宅急便コンパクト: 380,
  '60サイズ': 580,
  '80サイズ': 740,
  '100サイズ': 920,
  '120サイズ': 1140,
  '140サイズ': 1350,
  '160サイズ': 1550,
  '大型家財・直接引取': 0,
};

export const AUTHENTICITY_STATUSES = [
  '不要',
  '要確認',
  '確認済(自社)',
  '確認済(外部API/鑑定)',
] as const;
export type AuthenticityStatus = (typeof AUTHENTICITY_STATUSES)[number];

export interface ItemAiDraft {
  title: string;
  description: string;
  suggestedCategory: string;
  conditionNote: string;
  suggestedPriceMin: number;
  suggestedPriceMax: number;
  generatedAt: string;
}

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
  // v4 ささげ・AI出品拡張項目（既存データとの後方互換維持）
  listedDate?: string;
  assignee?: string;
  prepMinutes?: number;
  shippingSize?: string;
  estimatedShipping?: number;
  authenticityStatus?: AuthenticityStatus;
  aiDraft?: ItemAiDraft;
}

export const ACTUAL_CHANNELS = [
  'ヤフオク',
  'メルカリShops',
  'Amazon',
  'eBay',
  '自社EC・地域直販',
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
  { id: 'Amazon', label: 'Amazon', feeRate: 15 },
  { id: '古物市場', label: '古物市場', feeRate: 10 },
  { id: '業販・スクラップ', label: '業販・スクラップ', feeRate: 0 },
  { id: '自社EC', label: '自社EC', feeRate: 3.6 },
  { id: '手動入力', label: '手動入力', feeRate: null },
] as const;
export type AppraisalChannelId = (typeof APPRAISAL_CHANNEL_PRESETS)[number]['id'];

export const PRICE_MASTER_CATEGORIES = [
  'エアコン・冷蔵庫',
  'TV・PC・スマホ',
  'ゲーム機',
  '家電・ミシン・楽器',
  '金属スクラップ',
  '基板・雑品',
  '貴金属・その他',
] as const;
export type PriceMasterCategory = (typeof PRICE_MASTER_CATEGORIES)[number];

export const PRICE_MASTER_UNIT_TYPES = ['個', 'kg', 'g', '台'] as const;
export type PriceMasterUnitType = (typeof PRICE_MASTER_UNIT_TYPES)[number];

export interface PriceMasterItem {
  id: string;
  category: string;
  name: string;
  conditionNote: string;
  unitPrice: number;
  unitType: PriceMasterUnitType;
  buyerName: string;
  updatedAt: string;
}

// 既存コード互換エイリアス
export const FLOOR_PRICE_CATEGORIES = PRICE_MASTER_CATEGORIES;
export type FloorPriceCategory = PriceMasterCategory;
export const FLOOR_PRICE_UNIT_TYPES = PRICE_MASTER_UNIT_TYPES;
export type FloorPriceUnitType = PriceMasterUnitType;
export type FloorPriceItem = PriceMasterItem;

export interface QuickEntryDraft {
  totalBuyPrice: number;
  itemsMemoText?: string;
  defaultTargetChannel?: TargetChannel;
  complianceMemo?: string;
  sourceLabel?: string;
}

export interface MarketingCost {
  id: string;
  yearMonth: string; // YYYY-MM
  monthKey: string; // 既存互換（常に yearMonth と同値）
  channel: AcquisitionChannel;
  cost: number;
  volume?: number; // 配布枚数・クリック数等（任意）
  note?: string;
  updatedAt: string;
}

export type FunnelPeriodFilter = 'this_month' | 'last_month' | 'last_3_months' | 'all' | string;

export interface CompanyProfile {
  businessName: string; // 屋号・法人名
  representativeName: string; // 代表者・担当者名
  kobutsuLicenseNo: string; // 古物商許可番号
  address: string; // 所在地
  phone: string; // 連絡先電話番号
  invoiceRegNo: string; // 適格請求書登録番号等（任意）
}

export const DEFAULT_COMPANY_PROFILE: CompanyProfile = {
  businessName: '',
  representativeName: '',
  kobutsuLicenseNo: '',
  address: '',
  phone: '',
  invoiceRegNo: '',
};

export interface AppSettings {
  hourlyWage: number;
  assignees: string[];
  shippingRates: Record<ShippingSizeKey, number>;
  companyProfile?: CompanyProfile;
  updatedAt: string;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  hourlyWage: 1200,
  assignees: ['自分', 'パート佐藤', 'パート鈴木'],
  shippingRates: { ...DEFAULT_SHIPPING_RATES },
  companyProfile: { ...DEFAULT_COMPANY_PROFILE },
  updatedAt: '',
};

export interface KaitoriDataset {
  version: number;
  exportedAt: string;
  customers: Customer[];
  deals: Deal[];
  items: Item[];
  sales: Sale[];
  floorPrices: PriceMasterItem[];
  priceMasters?: PriceMasterItem[];
  marketingCosts: MarketingCost[];
  settings?: AppSettings;
}

export type AppTab =
  | 'dashboard'
  | 'deals'
  | 'quick-entry'
  | 'appraisal'
  | 'sasage-studio'
  | 'inventory'
  | 'sales-master';
