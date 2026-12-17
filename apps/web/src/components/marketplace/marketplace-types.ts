export type MarketProductStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
export type MarketOrderStatus = 'PENDING' | 'AWAITING_PAYMENT' | 'PAID' | 'PROCESSING' | 'READY_FOR_PICKUP' | 'PARTIALLY_FULFILLED' | 'FULFILLED' | 'CANCELLED';
export type MarketPaymentMethod = 'FAMILY_WALLET' | 'GATEWAY_ONLINE' | 'MANUAL_DEPOSIT';
export type MarketPaymentStatus = 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED';
export type MarketFulfillmentStatus = 'UNFULFILLED' | 'PARTIALLY_FULFILLED' | 'FULFILLED' | 'CANCELLED';

export interface MarketCategory {
  id: string;
  schoolId: string;
  name: string;
  code: string;
  description?: string | null;
  displayOrder: number;
  isActive: boolean;
  productCount?: number;
}

export interface MarketProductVariant {
  id: string;
  productId: string;
  sku: string;
  name: string;
  priceOverride?: number | null;
  effectivePrice?: number;
  stockOnHand: number;
  reservedStock: number;
  availableStock: number;
  isDefault: boolean;
  isActive: boolean;
}

export interface MarketProduct {
  id: string;
  schoolId: string;
  categoryId: string;
  category?: MarketCategory;
  title: string;
  slug: string;
  description?: string | null;
  basePrice: number;
  status: MarketProductStatus;
  targetClassId?: string | null;
  tags?: string[];
  variants?: MarketProductVariant[];
  inventory?: any[];
  totalStockOnHand?: number;
  totalAvailableStock?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface MarketOrderItem {
  id: string;
  orderId: string;
  productId: string;
  productTitle: string;
  variantId?: string | null;
  variantSku?: string | null;
  variantName?: string | null;
  studentId: string;
  studentName?: string;
  studentClass?: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  status: MarketFulfillmentStatus;
  fulfilledQuantity?: number;
  fulfilledAt?: string | null;
  fulfilledByStaffId?: string | null;
}

export interface MarketOrder {
  id: string;
  schoolId: string;
  orderNumber: string;
  guardianId: string;
  guardianName?: string;
  guardianEmail?: string;
  status: MarketOrderStatus;
  paymentMethod: MarketPaymentMethod;
  paymentStatus: MarketPaymentStatus;
  subtotal: number;
  totalAmount: number;
  processingFee?: number;
  fulfillmentStatus: MarketFulfillmentStatus;
  pickupLocation?: string | null;
  pickupPinPlaintext?: string | null; // ONLY present on initial checkout response
  pickupPinLockoutRemainingSeconds?: number | null;
  notes?: string | null;
  items: MarketOrderItem[];
  createdAt: string;
  updatedAt: string;
}

export interface CartItem {
  id: string; // generated key e.g. `${variantId}_${studentId}`
  productId: string;
  productTitle: string;
  variantId: string;
  variantTitle: string;
  sku: string;
  unitPrice: number;
  quantity: number;
  targetStudentId: string;
  targetStudentName: string;
  targetStudentClass?: string;
}
