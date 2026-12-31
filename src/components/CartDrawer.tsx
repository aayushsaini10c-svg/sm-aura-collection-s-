import { useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  Gift,
  Loader2,
  Lock,
  Mail,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Tag,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { PRODUCTS } from '../data/catalog';
import { loadRazorpayScript, type RazorpayFailureResponse, type RazorpaySuccessResponse } from '../lib/razorpay';
import { StripePaymentForm } from './StripePaymentForm';
import type { CartItem, OrderRecord, Product, ProductVariant } from '../types';

interface CartDrawerProps {
  open: boolean;
  items: CartItem[];
  products?: Product[];
  onClose: () => void;
  onUpdateQty: (key: string, delta: number) => void;
  onRemoveItem: (key: string) => void;
  onQuickAddProduct: (product: Product, variant?: ProductVariant) => void;
  onOrderPlaced: (order: OrderRecord) => void;
  onEmailOrder?: (order: OrderRecord) => void;
  initialCoupon?: string;
}

const PROMO_MESSAGES = [
  'FREE SHIPPING above ₹500',
  'Extra 7% Discount on Prepaid Orders',
  'FREE GIFT + 25% off on orders above ₹1500',
];

const MILESTONES = [
  { id: 'start', label: 'Start Point', amount: 0, shortLabel: 'Start', perk: '₹0' },
  { id: 'off15', label: '15% Off on ₹500', amount: 500, shortLabel: '15% Off', perk: '₹500' },
  { id: 'off20', label: '20% Off on ₹1000', amount: 1000, shortLabel: '20% Off', perk: '₹1000' },
  { id: 'off25', label: '25% Off on ₹1500', amount: 1500, shortLabel: '25% Off', perk: '₹1500' },
  { id: 'gift', label: 'Free Gift above ₹1500', amount: 1501, shortLabel: 'Free Gift', perk: '₹1500+' },
];

const AVAILABLE_COUPONS = [
  {
    code: 'AURA50',
    title: 'Flat ₹50 Off',
    desc: 'Extra ₹50 off on orders above ₹799',
    minSubtotal: 799,
  },
  {
    code: 'NCM499',
    title: 'Combo Deal ₹100 Off',
    desc: 'Flat ₹100 off on orders above ₹499',
    minSubtotal: 499,
  },
  {
    code: 'PREPAID7',
    title: 'Extra 7% Prepaid Off',
    desc: 'Automatically unlocked on UPI & Card checkout',
    minSubtotal: 0,
  },
];

function formatMoney(amount: number): string {
  return `₹${amount.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function CartDrawer({
  open,
  items,
  products = PRODUCTS,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onQuickAddProduct,
  onOrderPlaced,
  onEmailOrder,
  initialCoupon = '',
}: CartDrawerProps) {
  const [step, setStep] = useState<'cart' | 'checkout' | 'stripe' | 'success'>('cart');
  const [couponInput, setCouponInput] = useState(initialCoupon);
  const [appliedCoupon, setAppliedCoupon] = useState<string | null>(null);
  const [couponMessage, setCouponMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [offersExpanded, setOffersExpanded] = useState(false);
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const [giftMessage, setGiftMessage] = useState('');
  const [lastOrder, setLastOrder] = useState<OrderRecord | null>(null);
  const [promoIndex, setPromoIndex] = useState(0);
  const backdropRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);

  // Inline option selector inside the drawer for "Customers Also Viewed" multi-variant products
  const [recOptionProduct, setRecOptionProduct] = useState<Product | null>(null);

  const [customer, setCustomer] = useState({
    name: '',
    phone: '',
    email: '',
    address: '',
    city: '',
    state: '',
    pincode: '',
    paymentMethod: 'COD' as 'COD' | 'UPI' | 'Card' | 'Stripe',
  });

  const [razorpayConfig, setRazorpayConfig] = useState<{
    checked: boolean;
    configured: boolean;
    mode: 'live' | 'test' | null;
  }>({ checked: false, configured: false, mode: null });
  const [stripeConfig, setStripeConfig] = useState<{
    checked: boolean;
    configured: boolean;
    mode: 'live' | 'test' | null;
  }>({ checked: false, configured: false, mode: null });
  const [stripeSession, setStripeSession] = useState<{
    publishableKey: string;
    clientSecret: string;
    paymentIntentId: string;
    receipt: string;
    amountInr: number;
  } | null>(null);
  const [paymentLoading, setPaymentLoading] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    fetch('/api/payments/razorpay/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { configured?: boolean; mode?: 'live' | 'test' | null } | null) => {
        if (!active || !data) return;
        setRazorpayConfig({
          checked: true,
          configured: Boolean(data.configured),
          mode: data.mode ?? null,
        });
      })
      .catch(() => {
        if (!active) return;
        setRazorpayConfig({ checked: true, configured: false, mode: null });
      });

    fetch('/api/payments/stripe/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { configured?: boolean; mode?: 'live' | 'test' | null } | null) => {
        if (!active || !data) return;
        setStripeConfig({
          checked: true,
          configured: Boolean(data.configured),
          mode: data.mode ?? null,
        });
      })
      .catch(() => {
        if (!active) return;
        setStripeConfig({ checked: true, configured: false, mode: null });
      });

    return () => {
      active = false;
    };
  }, [open]);

  useEffect(() => {
    if (open && step === 'success') {
      setStep('cart');
    }
    if (!open) {
      setRecOptionProduct(null);
      setStripeSession(null);
    }
  }, [open]);

  useEffect(() => {
    if (initialCoupon) {
      setCouponInput(initialCoupon);
    }
  }, [initialCoupon]);

  useEffect(() => {
    if (!open) return;
    const interval = window.setInterval(() => {
      setPromoIndex((i) => (i + 1) % PROMO_MESSAGES.length);
    }, 3200);
    return () => window.clearInterval(interval);
  }, [open]);

  // GSAP Drawer entrance timeline when opening
  useEffect(() => {
    if (!open) return;
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const tl = gsap.timeline();
    if (backdropRef.current) {
      tl.fromTo(
        backdropRef.current,
        { opacity: 0 },
        { opacity: 1, duration: 0.25, ease: 'power2.out' },
        0,
      );
    }
    if (panelRef.current) {
      tl.fromTo(
        panelRef.current,
        { x: '100%' },
        { x: '0%', duration: 0.36, ease: 'power3.out', clearProps: 'transform' },
        0,
      );
      const headerEls = panelRef.current.querySelectorAll('.drawer-stagger');
      if (headerEls.length > 0) {
        tl.fromTo(
          headerEls,
          { opacity: 0, y: 10 },
          {
            opacity: 1,
            y: 0,
            duration: 0.28,
            stagger: 0.045,
            ease: 'power2.out',
            clearProps: 'transform,opacity',
          },
          '-=0.22',
        );
      }
    }

    return () => {
      tl.kill();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (recOptionProduct) {
          setRecOptionProduct(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, recOptionProduct]);

  const itemCount = useMemo(
    () => items.reduce((sum, item) => sum + item.quantity, 0),
    [items],
  );

  // Recommendations: in-stock items prioritized so customer sees diverse options
  const recommendations = useMemo(() => {
    const inCartIds = new Set(items.map((i) => i.productId));
    const preferred = products.filter((p) => p.inStock && !inCartIds.has(p.id));
    return (preferred.length >= 4 ? preferred : products.filter((p) => p.inStock)).slice(0, 8);
  }, [items, products]);

  if (!open) return null;

  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);

  // Automatic Buy More Save More discount tiers
  let tierPercent = 0;
  if (subtotal >= 1500) tierPercent = 25;
  else if (subtotal >= 1000) tierPercent = 20;
  else if (subtotal >= 500) tierPercent = 15;

  const tierDiscount = Math.round(subtotal * tierPercent) / 100;
  const freeGiftUnlocked = subtotal > 1500;
  const freeShippingUnlocked = subtotal >= 500;
  const shipping = subtotal === 0 ? 0 : freeShippingUnlocked ? 0 : 49;

  // Next milestone math (matches exact prompt example: ₹599 -> ₹401 away from ₹1000)
  let nextMilestoneAmount: number | null = null;
  let nextMilestoneLabel = '';
  let progressPercent = 0;

  if (subtotal === 0) {
    nextMilestoneAmount = 500;
    nextMilestoneLabel = '15% Off on ₹500';
    progressPercent = 0;
  } else if (subtotal < 500) {
    nextMilestoneAmount = 500;
    nextMilestoneLabel = '15% Off';
    progressPercent = (subtotal / 500) * 25;
  } else if (subtotal < 1000) {
    nextMilestoneAmount = 1000;
    nextMilestoneLabel = '20% Off';
    progressPercent = 25 + ((subtotal - 500) / 500) * 25;
  } else if (subtotal < 1500) {
    nextMilestoneAmount = 1500;
    nextMilestoneLabel = '25% Off';
    progressPercent = 50 + ((subtotal - 1000) / 500) * 25;
  } else if (subtotal === 1500) {
    nextMilestoneAmount = 1501;
    nextMilestoneLabel = 'Free Gift';
    progressPercent = 82;
  } else {
    nextMilestoneAmount = null;
    nextMilestoneLabel = '';
    progressPercent = 100;
  }

  const remainingToNext =
    nextMilestoneAmount !== null ? Math.max(0, nextMilestoneAmount - subtotal) : 0;

  // Applied coupon discount (re-validated dynamically against current subtotal!)
  let couponDiscount = 0;
  let activeCouponCode: string | undefined;
  if (appliedCoupon === 'AURA50' && subtotal >= 799) {
    couponDiscount = 50;
    activeCouponCode = 'AURA50';
  } else if (appliedCoupon === 'NCM499' && subtotal >= 499) {
    couponDiscount = 100;
    activeCouponCode = 'NCM499';
  } else if (appliedCoupon === 'PREPAID7') {
    activeCouponCode = 'PREPAID7';
  }

  // Extra 7% Prepaid Discount (applied automatically on UPI / Card / Stripe in checkout/stripe step, or if PREPAID7 selected)
  const isPrepaidSelected =
    (step === 'checkout' || step === 'stripe') &&
    (customer.paymentMethod === 'UPI' ||
      customer.paymentMethod === 'Card' ||
      customer.paymentMethod === 'Stripe');
  const afterTierAndCoupon = Math.max(0, subtotal - tierDiscount - couponDiscount);
  const prepaidDiscount =
    isPrepaidSelected || appliedCoupon === 'PREPAID7'
      ? Math.round(afterTierAndCoupon * 7) / 100
      : 0;

  // Keep cart-view "Estimated Total" exact to tier + coupon (+ prepaid if PREPAID7 applied)
  const totalSavings = Number((tierDiscount + couponDiscount + prepaidDiscount).toFixed(2));
  const estimatedTotal = Number(Math.max(0, subtotal - totalSavings + shipping).toFixed(2));

  const applyCode = (rawCode: string) => {
    const code = rawCode.trim().toUpperCase();
    if (!code) {
      setCouponMessage({ type: 'error', text: 'Please enter a coupon code.' });
      return;
    }
    if (code === 'AURA50') {
      if (subtotal < 799) {
        setCouponMessage({
          type: 'error',
          text: `Add ₹${(799 - subtotal).toLocaleString('en-IN')} more to unlock AURA50 (Flat ₹50 off).`,
        });
        setAppliedCoupon(null);
      } else {
        setAppliedCoupon('AURA50');
        setCouponInput('AURA50');
        setCouponMessage({ type: 'success', text: 'AURA50 applied — Flat ₹50.00 off!' });
      }
      return;
    }
    if (code === 'NCM499') {
      if (subtotal < 499) {
        setCouponMessage({
          type: 'error',
          text: `Add ₹${(499 - subtotal).toLocaleString('en-IN')} more to unlock NCM499 (₹100 off).`,
        });
        setAppliedCoupon(null);
      } else {
        setAppliedCoupon('NCM499');
        setCouponInput('NCM499');
        setCouponMessage({ type: 'success', text: 'NCM499 applied — ₹100.00 off!' });
      }
      return;
    }
    if (code === 'PREPAID7') {
      setAppliedCoupon('PREPAID7');
      setCouponInput('PREPAID7');
      setCouponMessage({
        type: 'success',
        text: 'PREPAID7 applied — Extra 7% off on UPI / Card orders!',
      });
      return;
    }
    setAppliedCoupon(null);
    setCouponMessage({
      type: 'error',
      text: 'Invalid coupon code. Tap "+3 offer(s) available" to pick a valid offer.',
    });
  };

  const handleApplyCoupon = (e: React.FormEvent) => {
    e.preventDefault();
    applyCode(couponInput);
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setPaymentError(null);

    // Cash on Delivery path
    if (customer.paymentMethod === 'COD') {
      const orderId = `SMA-${Math.floor(10000 + Math.random() * 90000)}`;
      const order: OrderRecord = {
        id: orderId,
        date: new Date().toLocaleDateString('en-IN', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        }),
        items: [...items],
        subtotal,
        tierDiscount,
        prepaidDiscount,
        discount: totalSavings,
        couponCode: activeCouponCode,
        freeGift: freeGiftUnlocked,
        shipping,
        total: estimatedTotal,
        giftMessage: giftMessage.trim() || undefined,
        paymentProvider: 'cod',
        paymentStatus: 'cod_pending',
        customer: { ...customer },
      };
      setLastOrder(order);
      onOrderPlaced(order);
      setAppliedCoupon(null);
      setCouponInput('');
      setCouponMessage(null);
      setStep('success');
      return;
    }

    // Inline Stripe Elements payment path
    if (customer.paymentMethod === 'Stripe') {
      setPaymentLoading(true);
      try {
        const intentRes = await fetch('/api/payments/stripe/intent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items: items.map((i) => ({
              productId: i.productId,
              variantLabel: i.variantLabel,
              quantity: i.quantity,
            })),
            couponCode: activeCouponCode,
            customer: {
              name: customer.name,
              phone: customer.phone,
              email: customer.email,
              address: customer.address,
              city: customer.city,
              state: customer.state,
              pincode: customer.pincode,
            },
          }),
        });

        const intentData = (await intentRes.json()) as {
          clientSecret?: string;
          paymentIntentId?: string;
          receipt?: string;
          amount?: number;
          publishableKey?: string;
          error?: string;
        };

        if (
          !intentRes.ok ||
          !intentData.clientSecret ||
          !intentData.paymentIntentId ||
          !intentData.publishableKey
        ) {
          throw new Error(
            intentData.error ||
              'Unable to start Stripe checkout. Please try again or pick another payment method.',
          );
        }

        setStripeSession({
          publishableKey: intentData.publishableKey,
          clientSecret: intentData.clientSecret,
          paymentIntentId: intentData.paymentIntentId,
          receipt: intentData.receipt ?? `SMA-${Math.floor(10000 + Math.random() * 90000)}`,
          amountInr: intentData.amount ? intentData.amount / 100 : estimatedTotal,
        });
        setPaymentLoading(false);
        setStep('stripe');
      } catch (err) {
        setPaymentLoading(false);
        setPaymentError(
          err instanceof Error ? err.message : 'Unable to connect to Stripe right now.',
        );
      }
      return;
    }

    // Online prepaid payment path via Razorpay (UPI / Card)
    setPaymentLoading(true);
    try {
      const orderRes = await fetch('/api/payments/razorpay/order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: items.map((i) => ({
            productId: i.productId,
            variantLabel: i.variantLabel,
            quantity: i.quantity,
          })),
          couponCode: activeCouponCode,
          paymentMethod: customer.paymentMethod,
          customer: {
            name: customer.name,
            phone: customer.phone,
            email: customer.email,
            address: customer.address,
            city: customer.city,
            state: customer.state,
            pincode: customer.pincode,
          },
        }),
      });

      const orderData = (await orderRes.json()) as {
        orderId?: string;
        receipt?: string;
        amount?: number;
        currency?: string;
        keyId?: string;
        error?: string;
      };

      if (!orderRes.ok || !orderData.orderId || !orderData.keyId || !orderData.amount) {
        throw new Error(
          orderData.error || 'Unable to start Razorpay checkout. Please try again or choose Cash on Delivery.',
        );
      }

      await loadRazorpayScript();

      if (!window.Razorpay) {
        throw new Error('Razorpay Checkout could not initialize in this browser.');
      }

      const preferredBlock = customer.paymentMethod === 'UPI' ? 'upi' : 'card';

      const rz = new window.Razorpay({
        key: orderData.keyId,
        amount: orderData.amount,
        currency: orderData.currency ?? 'INR',
        name: "SM Aura Collection's",
        description: `Jewellery Gift Order (${itemCount} ${itemCount === 1 ? 'item' : 'items'})`,
        order_id: orderData.orderId,
        prefill: {
          name: customer.name,
          email: customer.email,
          contact: customer.phone,
        },
        notes: {
          receipt: orderData.receipt ?? '',
          city: customer.city,
        },
        theme: {
          color: '#9C1B57',
        },
        config: {
          display: {
            preferences: {
              show_default_blocks: true,
            },
            sequence: [preferredBlock, 'upi', 'card', 'netbanking', 'wallet'].filter(
              (v, idx, arr) => arr.indexOf(v) === idx,
            ),
          },
        },
        modal: {
          escape: true,
          confirm_close: true,
          ondismiss: () => {
            setPaymentLoading(false);
            setPaymentError('Payment was cancelled before completion. Your basket is still saved.');
          },
        },
        handler: async (response: RazorpaySuccessResponse) => {
          try {
            const verifyRes = await fetch('/api/payments/razorpay/verify', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(response),
            });
            const verifyData = (await verifyRes.json()) as {
              verified?: boolean;
              receipt?: string;
              orderId?: string;
              paymentId?: string;
              error?: string;
            };

            if (!verifyRes.ok || !verifyData.verified) {
              throw new Error(
                verifyData.error || 'Payment verification failed. Please contact support with your payment ID.',
              );
            }

            const order: OrderRecord = {
              id: verifyData.receipt ?? orderData.receipt ?? `SMA-${Math.floor(10000 + Math.random() * 90000)}`,
              date: new Date().toLocaleDateString('en-IN', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              }),
              items: [...items],
              subtotal,
              tierDiscount,
              prepaidDiscount,
              discount: totalSavings,
              couponCode: activeCouponCode,
              freeGift: freeGiftUnlocked,
              shipping,
              total: estimatedTotal,
              giftMessage: giftMessage.trim() || undefined,
              paymentProvider: 'razorpay',
              paymentStatus: 'paid',
              razorpayOrderId: verifyData.orderId ?? response.razorpay_order_id,
              razorpayPaymentId: verifyData.paymentId ?? response.razorpay_payment_id,
              customer: { ...customer },
            };

            setLastOrder(order);
            onOrderPlaced(order);
            setAppliedCoupon(null);
            setCouponInput('');
            setCouponMessage(null);
            setPaymentLoading(false);
            setStep('success');
          } catch (verifyErr) {
            setPaymentLoading(false);
            setPaymentError(
              verifyErr instanceof Error
                ? verifyErr.message
                : 'Could not verify payment. Please contact support.',
            );
          }
        },
      });

      rz.on('payment.failed', (failure: RazorpayFailureResponse) => {
        setPaymentLoading(false);
        setPaymentError(
          failure?.error?.description || 'Payment failed. Please retry or select another payment method.',
        );
      });

      rz.open();
    } catch (err) {
      setPaymentLoading(false);
      setPaymentError(
        err instanceof Error ? err.message : 'Unable to process online payment right now.',
      );
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        ref={backdropRef}
        className="fixed inset-0 bg-black/45 backdrop-blur-[1px]"
        onClick={onClose}
      />
      <aside
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Your Shopping Basket"
        className="relative z-10 w-full max-w-[460px] bg-white h-full flex flex-col shadow-2xl"
      >
        {/* Top Drawer Header */}
        <div className="drawer-stagger flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-[#EFEAE4] bg-white shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <ShoppingBag className="w-5 h-5 text-[#9C1B57] shrink-0" strokeWidth={1.75} />
            <h2 className="font-serif text-[22px] sm:text-[24px] font-semibold text-[#1E1E1E] truncate">
              {step === 'cart'
                ? `Your Shopping Basket (${itemCount})`
                : step === 'checkout'
                ? 'Checkout'
                : step === 'stripe'
                ? 'Stripe Payment'
                : 'Order Confirmed'}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close shopping basket"
            onClick={onClose}
            className="p-1.5 rounded-full text-[#555] hover:text-[#111] hover:bg-[#F5F1ED] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Promotional Announcements Strip (all 3 offers clearly displayed) */}
        {step === 'cart' && (
          <div className="drawer-stagger bg-[#9C1B57] text-white px-4 py-2 shrink-0">
            <p
              key={promoIndex}
              className="text-center text-[11.5px] sm:text-xs font-medium tracking-wide animate-fade-in"
            >
              {PROMO_MESSAGES[promoIndex]}
            </p>
            <div className="flex items-center justify-center gap-3 mt-1 text-[10px] text-white/80">
              {PROMO_MESSAGES.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  aria-label={`Show promotion ${idx + 1}`}
                  onClick={() => setPromoIndex(idx)}
                  className={`h-1 rounded-full transition-all cursor-pointer ${
                    idx === promoIndex ? 'w-4 bg-white' : 'w-1.5 bg-white/40'
                  }`}
                />
              ))}
            </div>
          </div>
        )}

        {/* SUCCESS VIEW */}
        {step === 'success' && lastOrder ? (
          <div className="flex-1 overflow-y-auto p-6 flex flex-col items-center text-center">
            <CheckCircle2 className="w-14 h-14 text-[#E91E73] mb-3" strokeWidth={1.5} />
            <h3 className="font-serif text-3xl text-[#1E1E1E]">
              Thank you, {lastOrder.customer.name}!
            </h3>
            <p className="text-sm text-[#555] mt-1.5">
              Order{' '}
              <span className="font-semibold text-[#111] tabular-nums">{lastOrder.id}</span>{' '}
              confirmed — preparing your SM Aura Collection’s gift box.
            </p>

            <div className="w-full mt-6 p-4 rounded-xl bg-[#FAF8F6] border border-[#EAE4DD] text-left space-y-2 text-xs text-[#444] tabular-nums">
              <div className="flex justify-between">
                <span>Payment Mode</span>
                <span className="font-semibold text-[#222]">
                  {lastOrder.paymentProvider === 'razorpay'
                    ? `${lastOrder.customer.paymentMethod} · Paid (Razorpay)`
                    : lastOrder.paymentProvider === 'stripe'
                    ? 'Card · Paid (Stripe)'
                    : lastOrder.customer.paymentMethod}
                </span>
              </div>
              {lastOrder.razorpayPaymentId && (
                <div className="flex justify-between">
                  <span>Payment ID</span>
                  <span className="font-mono text-[11px] text-[#333]">{lastOrder.razorpayPaymentId}</span>
                </div>
              )}
              {lastOrder.stripePaymentIntentId && (
                <div className="flex justify-between">
                  <span>Stripe Ref</span>
                  <span className="font-mono text-[11px] text-[#333] truncate max-w-[210px]">
                    {lastOrder.stripePaymentIntentId}
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span>Original Subtotal</span>
                <span>{formatMoney(lastOrder.subtotal)}</span>
              </div>
              {lastOrder.discount > 0 && (
                <div className="flex justify-between text-[#9C1B57] font-medium">
                  <span>Total Savings</span>
                  <span>−{formatMoney(lastOrder.discount)}</span>
                </div>
              )}
              {lastOrder.freeGift && (
                <div className="flex justify-between text-[#9C1B57] font-medium">
                  <span>Free Gift</span>
                  <span>Included (FREE)</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>Shipping</span>
                <span>{lastOrder.shipping === 0 ? 'FREE' : formatMoney(lastOrder.shipping)}</span>
              </div>
              {lastOrder.giftMessage && (
                <div className="pt-2 border-t border-[#E6DFD7]">
                  <span className="text-[#9C1B57] font-medium">Gift Note:</span> “{lastOrder.giftMessage}”
                </div>
              )}
              <div className="flex justify-between pt-2 border-t border-[#E6DFD7] text-sm font-bold text-[#1E1E1E]">
                <span>Total Payable</span>
                <span>{formatMoney(lastOrder.total)}</span>
              </div>
            </div>

            {onEmailOrder && (
              <button
                type="button"
                onClick={() => onEmailOrder(lastOrder)}
                className="mt-6 w-full py-2.5 rounded-full border border-[#F2BFD2] bg-[#FFF5F8] hover:bg-[#FCE4EC] text-[#9C1B57] text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Mail className="w-4 h-4" />
                Email Receipt via Gmail
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className={`${onEmailOrder ? 'mt-3' : 'mt-7'} w-full py-3 rounded-full bg-[#9C1B57] hover:bg-[#7D1545] text-white text-sm font-semibold cursor-pointer`}
            >
              Continue Shopping
            </button>
          </div>
        ) : step === 'checkout' ? (
          /* CHECKOUT VIEW */
          <form onSubmit={handlePlaceOrder} className="flex-1 overflow-y-auto flex flex-col">
            <div className="p-4 sm:p-5 space-y-4 flex-1">
              <button
                type="button"
                onClick={() => setStep('cart')}
                className="text-xs font-medium text-[#9C1B57] hover:underline cursor-pointer"
              >
                ← Back to shopping basket
              </button>

              <div className="space-y-3">
                <input
                  type="text"
                  required
                  placeholder="Full Name"
                  value={customer.name}
                  onChange={(e) => setCustomer({ ...customer, name: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm border border-[#DED8D0] rounded-lg focus:outline-none focus:border-[#E91E73]"
                />
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="tel"
                    required
                    placeholder="Phone Number"
                    value={customer.phone}
                    onChange={(e) => setCustomer({ ...customer, phone: e.target.value })}
                    className="w-full px-3.5 py-2.5 text-sm border border-[#DED8D0] rounded-lg focus:outline-none focus:border-[#E91E73]"
                  />
                  <input
                    type="email"
                    required
                    placeholder="Email Address"
                    value={customer.email}
                    onChange={(e) => setCustomer({ ...customer, email: e.target.value })}
                    className="w-full px-3.5 py-2.5 text-sm border border-[#DED8D0] rounded-lg focus:outline-none focus:border-[#E91E73]"
                  />
                </div>
                <textarea
                  required
                  rows={2}
                  placeholder="Full Delivery Address (House / Flat, Street, Landmark)"
                  value={customer.address}
                  onChange={(e) => setCustomer({ ...customer, address: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm border border-[#DED8D0] rounded-lg focus:outline-none focus:border-[#E91E73] resize-none"
                />
                <div className="grid grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    required
                    placeholder="City"
                    value={customer.city}
                    onChange={(e) => setCustomer({ ...customer, city: e.target.value })}
                    className="w-full px-3 py-2.5 text-sm border border-[#DED8D0] rounded-lg focus:outline-none focus:border-[#E91E73]"
                  />
                  <input
                    type="text"
                    required
                    placeholder="State"
                    value={customer.state}
                    onChange={(e) => setCustomer({ ...customer, state: e.target.value })}
                    className="w-full px-3 py-2.5 text-sm border border-[#DED8D0] rounded-lg focus:outline-none focus:border-[#E91E73]"
                  />
                  <input
                    type="text"
                    required
                    pattern="[0-9]{6}"
                    placeholder="Pincode"
                    value={customer.pincode}
                    onChange={(e) => setCustomer({ ...customer, pincode: e.target.value })}
                    className="w-full px-3 py-2.5 text-sm border border-[#DED8D0] rounded-lg focus:outline-none focus:border-[#E91E73]"
                  />
                </div>
              </div>

              {/* Payment method with automatic Extra 7% Prepaid Discount */}
              <div className="pt-1">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs font-semibold text-[#333]">Payment Method</p>
                  <span className="text-[11px] font-medium text-[#9C1B57]">
                    Extra 7% off on Prepaid (UPI / Card)
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {([
                    { id: 'UPI', label: 'UPI (Razorpay)', prepaid: true },
                    { id: 'Card', label: 'Card (Razorpay)', prepaid: true },
                    { id: 'Stripe', label: 'Stripe (Cards)', prepaid: true },
                    { id: 'COD', label: 'Cash on Delivery', prepaid: false },
                  ] as const).map((option) => {
                    const active = customer.paymentMethod === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => {
                          setPaymentError(null);
                          setCustomer({ ...customer, paymentMethod: option.id });
                        }}
                        className={`py-2.5 px-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer flex flex-col items-center gap-0.5 ${
                          active
                            ? 'border-[#9C1B57] bg-[#FFF5F8] text-[#9C1B57]'
                            : 'border-[#E0DAD3] text-[#444] hover:border-[#AAA]'
                        }`}
                      >
                        <span>{option.label}</span>
                        {option.prepaid && (
                          <span className="text-[10px] font-medium text-[#E91E73]">
                            Save extra 7%
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Gateway status strip for online prepaid methods */}
                {customer.paymentMethod === 'Stripe' && (
                  <div className="mt-2.5 px-3 py-2 rounded-lg border border-[#EED9E2] bg-[#FFF9FB] text-[11px] text-[#5E2841] flex items-start gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#9C1B57] shrink-0 mt-0.5" />
                    <div className="leading-snug">
                      {stripeConfig.checked && !stripeConfig.configured ? (
                        <span>
                          Stripe keys are not added yet. Add{' '}
                          <span className="font-semibold">STRIPE_PUBLISHABLE_KEY</span> and{' '}
                          <span className="font-semibold">STRIPE_SECRET_KEY</span> in Settings → Secrets to accept card payments, or pick another option.
                        </span>
                      ) : (
                        <span>
                          <span className="font-semibold">Secured by Stripe</span> · Inline card &amp; wallet checkout with zero redirects
                          {stripeConfig.mode === 'test' && ' (Test Mode)'}
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {(customer.paymentMethod === 'UPI' || customer.paymentMethod === 'Card') && (
                  <div className="mt-2.5 px-3 py-2 rounded-lg border border-[#EED9E2] bg-[#FFF9FB] text-[11px] text-[#5E2841] flex items-start gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#9C1B57] shrink-0 mt-0.5" />
                    <div className="leading-snug">
                      {razorpayConfig.checked && !razorpayConfig.configured ? (
                        <span>
                          Razorpay keys are not added yet. Add{' '}
                          <span className="font-semibold">RAZORPAY_KEY_ID</span> and{' '}
                          <span className="font-semibold">RAZORPAY_KEY_SECRET</span> in Settings → Secrets to accept live or test payments, or select Cash on Delivery.
                        </span>
                      ) : (
                        <span>
                          <span className="font-semibold">Secured by Razorpay</span> · UPI, Credit/Debit Cards, Netbanking &amp; Wallets
                          {razorpayConfig.mode === 'test' && ' (Test Mode)'}
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {paymentError && (
                  <div
                    role="alert"
                    className="mt-2.5 px-3 py-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[11.5px] text-[#B91C1C] flex items-start gap-2"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{paymentError}</span>
                  </div>
                )}
              </div>

              {/* Checkout Summary */}
              <div className="p-3.5 rounded-xl bg-[#FAF8F6] border border-[#EAE4DD] space-y-1.5 text-xs text-[#555] tabular-nums">
                <div className="flex justify-between">
                  <span>Original Subtotal ({itemCount} items)</span>
                  <span>{formatMoney(subtotal)}</span>
                </div>
                {tierDiscount > 0 && (
                  <div className="flex justify-between text-[#9C1B57] font-medium">
                    <span>Buy More Save More ({tierPercent}%)</span>
                    <span>−{formatMoney(tierDiscount)}</span>
                  </div>
                )}
                {couponDiscount > 0 && (
                  <div className="flex justify-between text-[#9C1B57] font-medium">
                    <span>Coupon ({activeCouponCode})</span>
                    <span>−{formatMoney(couponDiscount)}</span>
                  </div>
                )}
                {prepaidDiscount > 0 && (
                  <div className="flex justify-between text-[#9C1B57] font-medium">
                    <span>Prepaid Extra Discount (7%)</span>
                    <span>−{formatMoney(prepaidDiscount)}</span>
                  </div>
                )}
                {freeGiftUnlocked && (
                  <div className="flex justify-between text-[#9C1B57] font-medium">
                    <span>Free Gift (Orders &gt; ₹1500)</span>
                    <span>FREE</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>Shipping</span>
                  <span>{shipping === 0 ? 'FREE' : formatMoney(shipping)}</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-[#E6DFD7] text-sm font-bold text-[#1E1E1E]">
                  <span>Total Payable</span>
                  <span>{formatMoney(estimatedTotal)}</span>
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-[#EFEAE4] bg-white shrink-0">
              <button
                type="submit"
                disabled={paymentLoading}
                className="w-full py-3 rounded-full bg-[#9C1B57] hover:bg-[#7D1545] disabled:bg-[#C67B9B] disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors cursor-pointer tabular-nums flex items-center justify-center gap-2"
              >
                {paymentLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {customer.paymentMethod === 'Stripe'
                      ? 'Preparing Stripe...'
                      : 'Connecting to Razorpay...'}
                  </>
                ) : customer.paymentMethod === 'COD' ? (
                  `Place Order · ${formatMoney(estimatedTotal)}`
                ) : customer.paymentMethod === 'Stripe' ? (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    {`Continue to Stripe · ${formatMoney(estimatedTotal)}`}
                  </>
                ) : (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    {`Pay with Razorpay · ${formatMoney(estimatedTotal)}`}
                  </>
                )}
              </button>
            </div>
          </form>
        ) : step === 'stripe' && stripeSession ? (
          /* INLINE STRIPE ELEMENTS PAYMENT STEP */
          <div className="flex-1 overflow-y-auto flex flex-col">
            <StripePaymentForm
              publishableKey={stripeSession.publishableKey}
              clientSecret={stripeSession.clientSecret}
              paymentIntentId={stripeSession.paymentIntentId}
              receipt={stripeSession.receipt}
              amountFormatted={formatMoney(stripeSession.amountInr)}
              customerEmail={customer.email}
              onCancel={() => {
                setStripeSession(null);
                setStep('checkout');
              }}
              onVerified={({ paymentIntentId, receipt }) => {
                const order: OrderRecord = {
                  id: receipt,
                  date: new Date().toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  }),
                  items: [...items],
                  subtotal,
                  tierDiscount,
                  prepaidDiscount,
                  discount: totalSavings,
                  couponCode: activeCouponCode,
                  freeGift: freeGiftUnlocked,
                  shipping,
                  total: stripeSession.amountInr,
                  giftMessage: giftMessage.trim() || undefined,
                  paymentProvider: 'stripe',
                  paymentStatus: 'paid',
                  stripePaymentIntentId: paymentIntentId,
                  customer: { ...customer },
                };
                setLastOrder(order);
                onOrderPlaced(order);
                setStripeSession(null);
                setAppliedCoupon(null);
                setCouponInput('');
                setCouponMessage(null);
                setStep('success');
              }}
            />
          </div>
        ) : (
          /* MAIN SHOPPING BASKET VIEW */
          <>
            <div className="flex-1 overflow-y-auto flex flex-col">
              {/* Buy More Save More Milestone Progress Bar */}
              <div className="px-4 sm:px-5 pt-4 pb-3.5 bg-[#FFF9FB] border-b border-[#F5E0E8]">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <p className="text-[13px] font-bold text-[#222]">Buy More Save More</p>
                  {tierPercent > 0 && (
                    <span className="text-[11px] font-semibold text-[#9C1B57]">
                      {tierPercent}% Off Unlocked
                    </span>
                  )}
                </div>

                <p className="text-[12px] text-[#5E2841] mb-3 tabular-nums">
                  {nextMilestoneAmount === null ? (
                    <span className="font-semibold text-[#9C1B57]">
                      🎉 All milestones unlocked — 25% Off + Free Gift + Free Shipping!
                    </span>
                  ) : subtotal === 0 ? (
                    <>Add items worth <strong>₹500</strong> to unlock 15% Off &amp; FREE shipping.</>
                  ) : (
                    <>
                      You&apos;re <strong>₹{remainingToNext.toLocaleString('en-IN')}</strong> away
                      to unlock next milestone
                      {nextMilestoneLabel ? ` (${nextMilestoneLabel}).` : '.'}
                    </>
                  )}
                </p>

                {/* Visual Milestone Bar */}
                <div className="relative pt-1 pb-1">
                  <div className="h-2 w-full rounded-full bg-[#EFE3E8] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#E91E73] to-[#9C1B57] transition-all duration-300"
                      style={{ width: `${Math.min(100, Math.max(0, progressPercent))}%` }}
                    />
                  </div>
                  <div className="grid grid-cols-5 gap-1 mt-2">
                    {MILESTONES.map((m) => {
                      const unlocked =
                        m.id === 'start'
                          ? true
                          : m.id === 'gift'
                          ? subtotal > 1500
                          : subtotal >= m.amount;
                      return (
                        <div key={m.id} className="flex flex-col items-center text-center">
                          <span
                            className={`w-4 h-4 rounded-full flex items-center justify-center border mb-1 transition-colors ${
                              unlocked
                                ? 'bg-[#9C1B57] border-[#9C1B57] text-white'
                                : 'bg-white border-[#D6C3CB] text-transparent'
                            }`}
                          >
                            <Check className="w-2.5 h-2.5" strokeWidth={3} />
                          </span>
                          <span
                            className={`text-[10px] leading-tight font-semibold ${
                              unlocked ? 'text-[#9C1B57]' : 'text-[#8C7A82]'
                            }`}
                          >
                            {m.shortLabel}
                          </span>
                          <span className="text-[9.5px] text-[#9A8B91] tabular-nums">
                            {m.perk}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Empty State vs Basket Items */}
              {items.length === 0 ? (
                <div className="py-10 px-6 flex flex-col items-center text-center">
                  <div className="w-14 h-14 rounded-full bg-[#FFF5F8] flex items-center justify-center mb-3">
                    <ShoppingBag className="w-6 h-6 text-[#E91E73]" strokeWidth={1.5} />
                  </div>
                  <p className="font-serif text-2xl text-[#222]">Your basket is empty</p>
                  <p className="text-xs text-[#666] mt-1 max-w-[260px]">
                    Add your favorite pieces below or continue browsing to unlock up to 25% off and a Free Gift.
                  </p>
                  <button
                    type="button"
                    onClick={onClose}
                    className="mt-4 px-5 py-2 rounded-full border border-[#F2BFD2] bg-[#FFF5F8] hover:bg-[#FCE4EC] text-[#9C1B57] text-xs font-semibold cursor-pointer"
                  >
                    Continue Shopping
                  </button>
                </div>
              ) : (
                <>
                  {/* Basket Items List */}
                  <div className="px-4 sm:px-5 divide-y divide-[#EFEAE4]">
                    {items.map((item) => (
                      <div key={item.key} className="py-3.5 flex gap-3">
                        <img
                          src={item.image}
                          alt={item.title}
                          className="w-[74px] h-[74px] rounded-lg object-cover border border-[#E4D3B3] bg-[#FAF8F5] shrink-0"
                          referrerPolicy="no-referrer"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-[13px] font-medium text-[#222] leading-snug line-clamp-2">
                              {item.title}
                            </p>
                            <button
                              type="button"
                              aria-label={`Remove ${item.title}`}
                              onClick={() => onRemoveItem(item.key)}
                              className="text-[#999] hover:text-[#E91E73] p-0.5 cursor-pointer shrink-0 transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>

                          {item.variantLabel && (
                            <p className="text-[11px] text-[#777] mt-0.5">{item.variantLabel}</p>
                          )}

                          <div className="flex items-center justify-between mt-2.5">
                            <div className="flex items-center border border-[#DED8D0] rounded-full bg-white">
                              <button
                                type="button"
                                aria-label="Decrease quantity"
                                onClick={() => onUpdateQty(item.key, -1)}
                                className="w-7 h-7 flex items-center justify-center text-[#333] hover:bg-[#F7F3EF] rounded-l-full cursor-pointer"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="w-6 text-center text-xs font-semibold tabular-nums">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                aria-label="Increase quantity"
                                onClick={() => onUpdateQty(item.key, 1)}
                                className="w-7 h-7 flex items-center justify-center text-[#333] hover:bg-[#F7F3EF] rounded-r-full cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>

                            <div className="text-right tabular-nums">
                              {item.compareAtPrice > item.price && (
                                <span className="text-[11px] text-[#9A9A9A] line-through mr-1.5">
                                  {formatMoney(item.compareAtPrice * item.quantity)}
                                </span>
                              )}
                              <span className="text-[13.5px] font-semibold text-[#1E1E1E]">
                                {formatMoney(item.price * item.quantity)}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}

                    {/* Free Gift Row (strictly appears ONLY when subtotal > 1500) */}
                    {freeGiftUnlocked && (
                      <div className="py-3 flex items-center gap-3 bg-[#FFF8FA] -mx-4 sm:-mx-5 px-4 sm:px-5 border-t border-[#F4D9E4]">
                        <div className="w-12 h-12 rounded-lg bg-[#FCE4EC] flex items-center justify-center shrink-0">
                          <Gift className="w-6 h-6 text-[#9C1B57]" strokeWidth={1.75} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-bold text-[#9C1B57]">
                            FREE GIFT Unlocked!
                          </p>
                          <p className="text-[12px] text-[#444] truncate">
                            Surprise Jewellery Gift Box (Orders above ₹1500)
                          </p>
                        </div>
                        <span className="text-xs font-bold text-[#9C1B57] shrink-0">FREE</span>
                      </div>
                    )}
                  </div>

                  {/* Coupon Section */}
                  <div className="px-4 sm:px-5 py-3.5 border-t border-[#EFEAE4] bg-[#FCFBFA]">
                    <form onSubmit={handleApplyCoupon} className="flex gap-2">
                      <div className="relative flex-1">
                        <Tag className="w-3.5 h-3.5 text-[#888] absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={couponInput}
                          onChange={(e) => setCouponInput(e.target.value)}
                          placeholder="Enter coupon code"
                          aria-label="Enter coupon code"
                          className="w-full pl-8 pr-3 py-2 text-xs uppercase bg-white border border-[#DED8D0] rounded-full focus:outline-none focus:border-[#E91E73]"
                        />
                      </div>
                      <button
                        type="submit"
                        className="px-4 py-2 rounded-full bg-[#222] hover:bg-[#9C1B57] text-white text-xs font-semibold transition-colors cursor-pointer shrink-0"
                      >
                        Apply
                      </button>
                    </form>

                    <div className="flex items-center justify-between mt-2">
                      <span className="text-[11px] text-[#666]">Enter a coupon</span>
                      <button
                        type="button"
                        onClick={() => setOffersExpanded((prev) => !prev)}
                        className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#9C1B57] hover:underline cursor-pointer"
                      >
                        +3 offer(s) available
                        <ChevronDown
                          className={`w-3.5 h-3.5 transition-transform ${
                            offersExpanded ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                    </div>

                    {couponMessage && (
                      <div
                        className={`mt-2 px-3 py-1.5 rounded-lg text-[11.5px] flex items-center justify-between gap-2 ${
                          couponMessage.type === 'success'
                            ? 'bg-[#FFF5F8] text-[#9C1B57] border border-[#F2BFD2]'
                            : 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]'
                        }`}
                      >
                        <span>{couponMessage.text}</span>
                        {appliedCoupon && couponMessage.type === 'success' && (
                          <button
                            type="button"
                            onClick={() => {
                              setAppliedCoupon(null);
                              setCouponInput('');
                              setCouponMessage(null);
                            }}
                            className="font-semibold underline shrink-0 cursor-pointer"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    )}

                    {/* Expandable Available Offers */}
                    {offersExpanded && (
                      <div className="mt-2.5 space-y-2 animate-fade-in">
                        {AVAILABLE_COUPONS.map((offer) => {
                          const isApplied = appliedCoupon === offer.code;
                          const unlocked = subtotal >= offer.minSubtotal;
                          return (
                            <div
                              key={offer.code}
                              className="p-2.5 rounded-lg border border-[#E8DCE1] bg-white flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-[#222]">
                                  {offer.code} · <span className="text-[#9C1B57]">{offer.title}</span>
                                </p>
                                <p className="text-[11px] text-[#666] truncate">{offer.desc}</p>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  applyCode(offer.code);
                                  if (unlocked) setOffersExpanded(false);
                                }}
                                className={`px-3 py-1 rounded-full text-[11px] font-semibold shrink-0 cursor-pointer transition-colors ${
                                  isApplied
                                    ? 'bg-[#9C1B57] text-white'
                                    : 'border border-[#F2BFD2] bg-[#FFF5F8] text-[#9C1B57] hover:bg-[#FCE4EC]'
                                }`}
                              >
                                {isApplied ? 'Applied' : 'Apply'}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Personalized Gift Note */}
                  <div className="px-4 sm:px-5 py-3 border-t border-[#EFEAE4]">
                    <label className="flex items-center gap-1.5 text-[11.5px] font-semibold text-[#333] mb-1.5">
                      <Gift className="w-3.5 h-3.5 text-[#E91E73]" />
                      Complimentary Gift Card Note
                    </label>
                    <textarea
                      rows={1}
                      value={giftMessage}
                      onChange={(e) => setGiftMessage(e.target.value)}
                      placeholder="Add a personal message for her..."
                      className="w-full px-3 py-1.5 text-xs border border-[#E0DAD3] rounded-lg focus:outline-none focus:border-[#E91E73] resize-none"
                    />
                  </div>
                </>
              )}

              {/* Customers Also Viewed (Horizontal Scroll Recommendations) */}
              <div className="px-4 sm:px-5 py-4 border-t border-[#EFEAE4] bg-white">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-[14px] font-bold text-[#222]">Customers Also Viewed</h3>
                  <span className="text-[11px] text-[#888]">Swipe →</span>
                </div>

                {/* Inline Option Picker if user tapped a multi-option recommendation */}
                {recOptionProduct && recOptionProduct.variants && (
                  <div className="mb-3 p-3 rounded-xl bg-[#FFF5F8] border border-[#F2BFD2] animate-fade-in">
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-xs font-semibold text-[#7A1E46] truncate pr-2">
                        Pick option: {recOptionProduct.title}
                      </p>
                      <button
                        type="button"
                        onClick={() => setRecOptionProduct(null)}
                        className="p-0.5 text-[#7A1E46] cursor-pointer"
                        aria-label="Close option picker"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      {recOptionProduct.variants.map((v) => {
                        const vPrice = v.price ?? recOptionProduct.price;
                        return (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => {
                              onQuickAddProduct(recOptionProduct, v);
                              setRecOptionProduct(null);
                            }}
                            className="w-full flex items-center gap-2.5 p-1.5 rounded-lg bg-white border border-[#EED2DE] hover:border-[#E91E73] text-left cursor-pointer"
                          >
                            <img
                              src={v.image}
                              alt={v.label}
                              className="w-9 h-9 rounded object-cover shrink-0"
                              referrerPolicy="no-referrer"
                            />
                            <span className="text-xs font-medium text-[#222] flex-1 truncate">
                              {v.label}
                            </span>
                            <span className="text-xs font-semibold text-[#111] tabular-nums">
                              ₹{vPrice.toLocaleString('en-IN')}
                            </span>
                            <span className="text-[11px] font-semibold text-[#9C1B57] shrink-0">
                              + Add
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="flex gap-3 overflow-x-auto pb-2 snap-x">
                  {recommendations.map((rec) => {
                    const hasOptions = rec.variants && rec.variants.length > 1;
                    const extraCount = hasOptions ? rec.variants!.length - 1 : 0;
                    return (
                      <div
                        key={rec.id}
                        className="w-[148px] shrink-0 snap-start rounded-xl border border-[#E4D3B3] bg-white overflow-hidden flex flex-col"
                      >
                        <div className="relative aspect-square bg-[#FAF8F5]">
                          <img
                            src={rec.image}
                            alt={rec.title}
                            className="w-full h-full object-cover"
                            referrerPolicy="no-referrer"
                          />
                          <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-white/95 text-[10px] font-semibold text-[#9C1B57] tabular-nums">
                            {rec.discountPercent}% off
                          </span>
                        </div>
                        <div className="p-2.5 flex-1 flex flex-col">
                          <p className="text-[11.5px] font-medium text-[#222] line-clamp-2 leading-tight">
                            {rec.title}
                          </p>
                          <p className="text-[10.5px] text-[#777] mt-0.5 truncate">
                            {rec.color}
                            {hasOptions && (
                              <span className="text-[#9C1B57]"> · +{extraCount} {extraCount === 1 ? 'option' : 'options'}</span>
                            )}
                          </p>
                          <div className="flex items-baseline gap-1.5 mt-1 tabular-nums">
                            <span className="text-[12px] font-bold text-[#1E1E1E]">
                              ₹{rec.price.toLocaleString('en-IN')}
                            </span>
                            <span className="text-[10px] text-[#9A9A9A] line-through">
                              ₹{rec.compareAtPrice.toLocaleString('en-IN')}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              if (hasOptions) {
                                setRecOptionProduct(rec);
                              } else {
                                onQuickAddProduct(rec);
                              }
                            }}
                            className="mt-auto pt-2 w-full"
                          >
                            <span className="w-full block py-1.5 rounded-full border border-[#F2BFD2] bg-[#FFF5F8] hover:bg-[#FCE4EC] text-[#9C1B57] text-[11px] font-semibold text-center transition-colors cursor-pointer">
                              {hasOptions ? 'Select Option' : '+ Add'}
                            </span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Sticky Bottom Savings & Estimated Total Footer */}
            {items.length > 0 && (
              <div className="border-t border-[#E6DFD7] bg-white px-4 sm:px-5 pt-3 pb-4 shrink-0 shadow-[0_-6px_24px_rgba(0,0,0,0.06)]">
                {/* Savings banner */}
                {totalSavings > 0 && (
                  <div className="mb-2.5 px-3 py-1.5 rounded-lg bg-[#FFF5F8] border border-[#F4D1DF] text-center text-[12.5px] font-semibold text-[#9C1B57] tabular-nums">
                    🎉 You&apos;re saving {formatMoney(totalSavings)}!
                  </div>
                )}

                {/* Collapsible Breakdown */}
                <button
                  type="button"
                  onClick={() => setBreakdownOpen((p) => !p)}
                  className="w-full flex items-center justify-between text-left cursor-pointer"
                >
                  <div>
                    <span className="text-[13px] font-semibold text-[#222] flex items-center gap-1">
                      Estimated Total
                      <ChevronDown
                        className={`w-3.5 h-3.5 text-[#666] transition-transform ${
                          breakdownOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </span>
                    <span className="text-[10.5px] text-[#777] flex items-center gap-1 mt-0.5">
                      <Truck className="w-3 h-3 text-[#9C1B57]" />
                      {freeShippingUnlocked
                        ? 'Free shipping unlocked'
                        : `Shipping: ₹49.00 (Free above ₹500)`}
                    </span>
                  </div>
                  <div className="text-right tabular-nums">
                    {totalSavings > 0 && (
                      <span className="block text-[12px] text-[#9A9A9A] line-through leading-tight">
                        {formatMoney(subtotal)}
                      </span>
                    )}
                    <span className="text-[18px] font-bold text-[#1E1E1E] leading-tight">
                      {formatMoney(estimatedTotal)}
                    </span>
                  </div>
                </button>

                {breakdownOpen && (
                  <div className="mt-2.5 pt-2.5 border-t border-[#EFEAE4] space-y-1 text-[11.5px] text-[#555] tabular-nums animate-fade-in">
                    <div className="flex justify-between">
                      <span>Original subtotal</span>
                      <span>{formatMoney(subtotal)}</span>
                    </div>
                    {tierDiscount > 0 && (
                      <div className="flex justify-between text-[#9C1B57]">
                        <span>Buy More Save More ({tierPercent}%)</span>
                        <span>−{formatMoney(tierDiscount)}</span>
                      </div>
                    )}
                    {couponDiscount > 0 && (
                      <div className="flex justify-between text-[#9C1B57]">
                        <span>Coupon ({activeCouponCode})</span>
                        <span>−{formatMoney(couponDiscount)}</span>
                      </div>
                    )}
                    {prepaidDiscount > 0 && (
                      <div className="flex justify-between text-[#9C1B57]">
                        <span>Prepaid discount (7%)</span>
                        <span>−{formatMoney(prepaidDiscount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span>Shipping charges</span>
                      <span>{shipping === 0 ? 'FREE' : formatMoney(shipping)}</span>
                    </div>
                    {freeGiftUnlocked && (
                      <div className="flex justify-between text-[#9C1B57] font-medium">
                        <span>Free Gift Offer</span>
                        <span>Included</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Gift offer callout */}
                <p className="text-center text-[11px] font-bold tracking-wide text-[#9C1B57] mt-2">
                  {freeGiftUnlocked
                    ? 'FREE GIFT INCLUDED IN YOUR BASKET'
                    : 'FREE GIFT ABOVE ₹1500'}
                </p>

                {/* Primary Buy Now CTA + Continue Shopping */}
                <button
                  type="button"
                  onClick={() => setStep('checkout')}
                  className="w-full mt-2.5 py-3 rounded-full bg-[#9C1B57] hover:bg-[#7D1545] text-white text-sm font-semibold transition-colors cursor-pointer shadow-sm"
                >
                  Buy Now
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full mt-1.5 py-1 text-[11.5px] font-medium text-[#666] hover:text-[#9C1B57] transition-colors cursor-pointer"
                >
                  Continue Shopping
                </button>
              </div>
            )}
          </>
        )}
      </aside>
    </div>
  );
}
