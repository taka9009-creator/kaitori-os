import { LocalStorageRepository } from './LocalStorageRepository';
import type { IKaitoriRepository } from './types';

/**
 * データアクセス層エントリポイント。
 * 将来 Firebase (Firestore / Auth) へ移行する際は、FirestoreRepository を実装しここで差し替える。
 */
export const kaitoriRepository: IKaitoriRepository = new LocalStorageRepository();

export type { IKaitoriRepository } from './types';
export {
  createSeedDataset,
  createSeedFloorPrices,
  createSeedMarketingCosts,
  createSeedPriceMasters,
  createSeedSettings,
} from './seedData';
export { LocalStorageRepository, validateAndNormalizeDataset } from './LocalStorageRepository';
