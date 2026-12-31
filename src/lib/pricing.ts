import type { Product } from '../types.ts';

export type PaymentMethod = 'UPI' | 'Card' | 'Stripe' | 'COD';

export interface PricedLineItem {
  productId: string;
  variantLabel?: string;
  title: string;
  unitPrice: number;
  compareAtPrice: number;
  quantity: number;
  image: string;
}

export interface OrderPricingSummary {
  items: PricedLineItem[];
  subtotal: number;
  tierPercent: number;
  tierDiscount: number;
  couponCode?: string;
  couponDiscount: number;
  prepaidDiscount: number;
  freeGift: boolean;
  freeShipping: boolean;
  shipping: number;
  totalSavings: number;
  totalInr: number;
  amountPaise: number;
}

export interface RequestedItem {
  productId: string;
  variantLabel?: string;
  quantity: number;
}

export function roundMoney(amount: number): number {
  return Math.round(amount * 100) / 100;
}

/**
 * Computes authoritative basket totals from catalog products.
 * Used identically by both the browser basket drawer and the Express payment server
 * so amounts charged by Razorpay always match verified catalog pricing.
 */
export function computeOrderPricing(
  requestedItems: RequestedItem[],
  catalog: Product[],
  options: {
    couponCode?: string | null;
    paymentMethod: PaymentMethod;
  },
): OrderPricingSummary {
  if (!Array.isArray(requestedItems) || requestedItems.length === 0) {
    throw new Error('Basket is empty.');
  }

  const productMap = new Map(catalog.map((p) => [p.id, p]));
  const items: PricedLineItem[] = [];

  for (const req of requestedItems) {
    if (
      !req ||
      typeof req.productId !== 'string' ||
      !Number.isInteger(req.quantity) ||
      req.quantity < 1 ||
      req.quantity > 20
    ) {
      throw new Error('Invalid item or quantity in basket.');
    }

    const product = productMap.get(req.productId);
    if (!product) {
      throw new Error(`Product not found: ${req.productId}`);
    }
    if (!product.inStock) {
      throw new Error(`"${product.title}" is currently sold out.`);
    }

    const matchedVariant = req.variantLabel
      ? product.variants?.find((v) => v.label === req.variantLabel)
      : undefined;

    if (req.variantLabel && product.variants && product.variants.length > 0 && !matchedVariant) {
      throw new Error(`Selected option "${req.variantLabel}" is unavailable for "${product.title}".`);
    }
    if (matchedVariant && matchedVariant.inStock === false) {
      throw new Error(`Selected option "${matchedVariant.label}" for "${product.title}" is sold out.`);
    }

    const unitPrice = matchedVariant?.price ?? product.price;
    const compareAtPrice = matchedVariant?.compareAtPrice ?? product.compareAtPrice;

    items.push({
      productId: product.id,
      variantLabel: matchedVariant?.label,
      title: product.title,
      unitPrice,
      compareAtPrice,
      quantity: req.quantity,
      image: matchedVariant?.image ?? product.image,
    });
  }

  const subtotal = roundMoney(items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0));

  // Buy More Save More milestones
  let tierPercent = 0;
  if (subtotal >= 1500) {
    tierPercent = 25;
  } else if (subtotal >= 1000) {
    tierPercent = 20;
  } else if (subtotal >= 500) {
    tierPercent = 15;
  }

  const tierDiscount = roundMoney((subtotal * tierPercent) / 100);
  const freeGift = subtotal > 1500;
  const freeShipping = subtotal >= 500;
  const shipping = freeShipping ? 0 : 49;

  // Validate coupon against current subtotal
  const normalizedCoupon = (options.couponCode ?? '').trim().toUpperCase();
  let couponDiscount = 0;
  let couponCode: string | undefined;

  if (normalizedCoupon === 'AURA50' && subtotal >= 799) {
    couponDiscount = 50;
    couponCode = 'AURA50';
  } else if (normalizedCoupon === 'NCM499' && subtotal >= 499) {
    couponDiscount = 100;
    couponCode = 'NCM499';
  } else if (normalizedCoupon === 'PREPAID7') {
    couponCode = 'PREPAID7';
  }

  // Extra 7% Prepaid Discount (UPI / Card / Stripe or PREPAID7 coupon)
  const isPrepaid =
    options.paymentMethod === 'UPI' ||
    options.paymentMethod === 'Card' ||
    options.paymentMethod === 'Stripe';
  const afterTierAndCoupon = Math.max(0, subtotal - tierDiscount - couponDiscount);
  const prepaidDiscount =
    isPrepaid || couponCode === 'PREPAID7' ? roundMoney(afterTierAndCoupon * 0.07) : 0;

  const totalSavings = roundMoney(tierDiscount + couponDiscount + prepaidDiscount);
  const totalInr = roundMoney(Math.max(1, subtotal - totalSavings + shipping));
  const amountPaise = Math.round(totalInr * 100);

  return {
    items,
    subtotal,
    tierPercent,
    tierDiscount,
    couponCode,
    couponDiscount,
    prepaidDiscount,
    freeGift,
    freeShipping,
    shipping,
    totalSavings,
    totalInr,
    amountPaise,
  };
}
