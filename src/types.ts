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
  title: string;
  price: number;
  compareAtPrice: number;
  discountPercent: number;
  badge?: 'New Arrival' | 'Best Seller' | 'Sold out';
  rating?: number;
  reviewCount?: number;
  productType: string;
  color: string;
  inStock: boolean;
  image: string;
  variants?: ProductVariant[];
  collections: string[];
  occasions: string[];
  description: string;
  details: string[];
  dateAdded: number;
  isGenZ?: boolean;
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

