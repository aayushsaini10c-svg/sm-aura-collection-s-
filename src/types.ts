export type SortOption =
  | 'date-desc'
  | 'date-asc'
  | 'price-asc'
  | 'price-desc'
  | 'best-selling'
  | 'rating-desc'
  | 'discount-desc';

export type GridCols = 2 | 3 | 4;

export interface ProductVariant {
  id: string;
  label: string;
  color: string;
  swatchHex: string;
  image: string;
  price?: number;
  compareAtPrice?: number;
  inStock?: boolean;
}

export interface Product {
  id: string;
  sku?: string;
  title: string;
  price: number;
  compareAtPrice: number;
  purchasePrice?: number;
  discountPercent: number;
  badge?: 'New Arrival' | 'Best Seller' | 'Sold out';
  rating?: number;
  reviewCount?: number;
  productType: string;
  color: string;
  inStock: boolean;
  stockQty?: number;
  lowStockThreshold?: number;
  defectiveCount?: number;
  image: string;
  variants?: ProductVariant[];
  collections: string[];
  occasions: string[];
  description: string;
  details: string[];
  dateAdded: number;
  isGenZ?: boolean;
}

export interface InventoryProduct extends Product {
  sku: string;
  purchasePrice: number;
  stockQty: number;
  lowStockThreshold: number;
  defectiveCount: number;
  updatedAt: string;
}

export interface ReturnRecord {
  id: string;
  orderId?: string;
  productId: string;
  productTitle: string;
  sku: string;
  quantity: number;
  condition: 'restocked' | 'defective';
  remarks: string;
  recordedAt: string;
  recordedBy: string;
}

export interface InventoryOrderLedgerEntry {
  id: string;
  createdAtIso: string;
  dateKey: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  items: Array<{
    productId: string;
    title: string;
    sku: string;
    quantity: number;
    salePrice: number;
    purchasePrice: number;
  }>;
  totalQty: number;
  totalSalePrice: number;
  totalPurchasePrice: number;
  paymentMethod: string;
  paymentStatus: string;
}

export type ReportPeriod = 'daily' | 'weekly' | 'monthly';

export interface InventoryReport {
  period: ReportPeriod;
  anchorDate: string;
  rangeLabel: string;
  startDate: string;
  endDate: string;
  totalOrders: number;
  totalUnitsSold: number;
  totalSalePrice: number;
  totalPurchasePrice: number;
  grossProfit: number;
  profitMarginPercent: number;
  restockedReturns: number;
  defectiveReturns: number;
  orders: InventoryOrderLedgerEntry[];
}

export interface CartItem {
  key: string;
  productId: string;
  variantLabel?: string;
  title: string;
  price: number;
  compareAtPrice: number;
  image: string;
  quantity: number;
}

export interface OrderRecord {
  id: string;
  date: string;
  createdAtIso?: string;
  orderTime?: string;
  items: CartItem[];
  subtotal: number;
  tierDiscount?: number;
  prepaidDiscount?: number;
  discount: number;
  couponCode?: string;
  freeGift?: boolean;
  shipping: number;
  total: number;
  giftMessage?: string;
  paymentProvider?: 'razorpay' | 'stripe' | 'cod';
  paymentStatus?: 'paid' | 'cod_pending';
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  stripePaymentIntentId?: string;
  customer: {
    name: string;
    phone: string;
    email: string;
    address: string;
    city: string;
    state: string;
    pincode: string;
    paymentMethod: 'COD' | 'UPI' | 'Card' | 'Stripe';
  };
}

export interface CollectionCard {
  name: string;
  image: string;
  subtitle: string;
  filterKey: string;
}

export interface InfoModalContent {
  title: string;
  subtitle?: string;
  paragraphs: string[];
}

export interface CustomerProfile {
  uid: string;
  fullName: string;
  email: string;
  phone?: string;
  authProvider: 'password' | 'google';
  createdAt: string;
  updatedAt: string;
}

