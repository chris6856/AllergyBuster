import {ProductCategory, ProductRecord} from './product';

export type ApprovalStatus = 'approved' | 'needs_review' | 'avoid';

export const APPROVAL_LABELS: Record<ApprovalStatus, string> = {
  approved: 'Approved',
  needs_review: 'Needs review',
  avoid: 'Avoid',
};

export type SnapshotOrigin = 'lookup' | 'photo';

/** A product the user has saved, with its latest data and their decision. */
export interface SavedProduct {
  gtin: string;
  name: string;
  brand: string;
  imageUrl: string | null;
  category: ProductCategory;
  /** Most recent data we have for the product. */
  latest: ProductRecord;
  latestSnapshotId: number;
  /** User's decision, or null if saved without one. */
  approval: {status: ApprovalStatus; note: string; decidedAt: string} | null;
  /**
   * True when the product's ingredients/allergens changed since the user
   * decided. The decision is kept but should be re-confirmed.
   */
  recheckNeeded: boolean;
  updatedAt: string;
}

export type Fulfilment = 'in_store' | 'pickup' | 'delivery';

export const FULFILMENT_LABELS: Record<Fulfilment, string> = {
  in_store: 'In store',
  pickup: 'Pickup',
  delivery: 'Delivery',
};

export interface ShoppingList {
  id: string;
  name: string;
  itemCount: number;
  uncheckedCount: number;
  /** The saved store this list is for (M15), if any. */
  storeId: string | null;
  fulfilment: Fulfilment;
}

/** A retailer location the user saved (M15). */
export interface Store {
  id: string;
  retailer: 'kroger';
  locationId: string;
  name: string;
  address: string;
}

export interface ShoppingListItem {
  id: string;
  listId: string;
  gtin: string | null;
  label: string;
  quantity: number;
  checked: boolean;
  /** Joined from the saved product, when the item is one. */
  approvalStatus: ApprovalStatus | null;
  recheckNeeded: boolean;
  category: ProductCategory | null;
  /** Latest FDA recall naming this exact barcode, if any. */
  recall: ItemRecall | null;
}

export interface ItemRecall {
  id: string;
  classification: string;
  status: string;
  reason: string;
  reportDate: string | null;
}
