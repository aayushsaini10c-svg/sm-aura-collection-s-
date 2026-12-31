import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import Razorpay from 'razorpay';
import Stripe from 'stripe';
import {
  getPublicCatalogProducts,
  registerInventoryRoutes,
} from './serverInventory.ts';
import {
  computeOrderPricing,
  type OrderPricingSummary,
  type PaymentMethod,
  type RequestedItem,
} from './src/lib/pricing.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

interface StoredOrder {
  razorpayOrderId: string;
  receipt: string;
  status: 'created' | 'paid' | 'failed';
  pricing: OrderPricingSummary;
  paymentId?: string;
  createdAt: number;
  customerEmail: string;
}

const ORDER_TTL_MS = 60 * 60 * 1000; // 1 hour
const MAX_STORED_ORDERS = 500;
const orderStore = new Map<string, StoredOrder>();

function pruneOrderStore(): void {
  const cutoff = Date.now() - ORDER_TTL_MS;
  for (const [id, order] of orderStore.entries()) {
    if (order.createdAt < cutoff) {
      orderStore.delete(id);
    }
  }
  while (orderStore.size > MAX_STORED_ORDERS) {
    const oldestKey = orderStore.keys().next().value;
    if (!oldestKey) break;
    orderStore.delete(oldestKey);
  }
}

function getRazorpayCredentials(): {
  keyId: string | null;
  keySecret: string | null;
  webhookSecret: string | null;
  mode: 'live' | 'test' | null;
} {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim() || null;
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || null;
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || null;
  const mode = keyId
    ? keyId.startsWith('rzp_live_')
      ? 'live'
      : keyId.startsWith('rzp_test_')
      ? 'test'
      : null
    : null;

  return { keyId, keySecret, webhookSecret, mode };
}

function createRazorpayClient(): { client: Razorpay; keyId: string; keySecret: string } | null {
  const { keyId, keySecret } = getRazorpayCredentials();
  if (!keyId || !keySecret) {
    return null;
  }
  const client = new Razorpay({ key_id: keyId, key_secret: keySecret });
  return { client, keyId, keySecret };
}

interface StoredStripeOrder {
  paymentIntentId: string;
  receipt: string;
  status: 'created' | 'paid' | 'failed';
  pricing: OrderPricingSummary;
  createdAt: number;
  customerEmail: string;
}

const stripeOrderStore = new Map<string, StoredStripeOrder>();

function pruneStripeOrderStore(): void {
  const cutoff = Date.now() - ORDER_TTL_MS;
  for (const [id, order] of stripeOrderStore.entries()) {
    if (order.createdAt < cutoff) {
      stripeOrderStore.delete(id);
    }
  }
  while (stripeOrderStore.size > MAX_STORED_ORDERS) {
    const oldestKey = stripeOrderStore.keys().next().value;
    if (!oldestKey) break;
    stripeOrderStore.delete(oldestKey);
  }
}

function getStripeCredentials(): {
  publishableKey: string | null;
  secretKey: string | null;
  webhookSecret: string | null;
  mode: 'live' | 'test' | null;
} {
  const publishableKey = process.env.STRIPE_PUBLISHABLE_KEY?.trim() || null;
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim() || null;
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim() || null;
  const mode = publishableKey
    ? publishableKey.startsWith('pk_live_')
      ? 'live'
      : publishableKey.startsWith('pk_test_')
      ? 'test'
      : null
    : secretKey
    ? secretKey.startsWith('sk_live_')
      ? 'live'
      : secretKey.startsWith('sk_test_')
      ? 'test'
      : null
    : null;

  return { publishableKey, secretKey, webhookSecret, mode };
}

function createStripeClient(): { client: Stripe; publishableKey: string; secretKey: string } | null {
  const { publishableKey, secretKey } = getStripeCredentials();
  if (!publishableKey || !secretKey) {
    return null;
  }
  const client = new Stripe(secretKey);
  return { client, publishableKey, secretKey };
}

function safeCompareHex(expectedHex: string, receivedHex: string): boolean {
  if (!expectedHex || !receivedHex) return false;
  const a = Buffer.from(expectedHex, 'utf8');
  const b = Buffer.from(receivedHex, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function isValidEmail(email: string): boolean {
  return email.length <= 160 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function isValidPhone(phone: string): boolean {
  const digits = phone.replace(/[^\d]/g, '');
  return digits.length >= 10 && digits.length <= 13;
}

function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Basic security headers for API responses (avoiding X-Frame-Options so AI Studio iframe works)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Razorpay Webhook MUST receive raw body bytes for HMAC-SHA256 signature verification
  app.post(
    '/api/payments/razorpay/webhook',
    express.raw({ type: 'application/json', limit: '256kb' }),
    (req, res) => {
      const { webhookSecret } = getRazorpayCredentials();
      if (!webhookSecret) {
        res.status(503).json({ error: 'Webhook secret not configured.' });
        return;
      }

      const signature = req.header('x-razorpay-signature') ?? '';
      const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const expectedSignature = crypto
        .createHmac('sha256', webhookSecret)
        .update(rawBody)
        .digest('hex');

      if (!safeCompareHex(expectedSignature, signature)) {
        res.status(400).json({ error: 'Invalid webhook signature.' });
        return;
      }

      try {
        const payload = JSON.parse(rawBody.toString('utf8')) as {
          event?: string;
          payload?: {
            payment?: {
              entity?: {
                id?: string;
                order_id?: string;
                status?: string;
              };
            };
          };
        };

        const eventName = payload.event ?? '';
        const paymentEntity = payload.payload?.payment?.entity;
        const orderId = paymentEntity?.order_id;

        if (orderId && orderStore.has(orderId)) {
          const stored = orderStore.get(orderId)!;
          if (eventName === 'payment.captured' || eventName === 'order.paid') {
            stored.status = 'paid';
            if (paymentEntity?.id) {
              stored.paymentId = paymentEntity.id;
            }
          } else if (eventName === 'payment.failed' && stored.status !== 'paid') {
            stored.status = 'failed';
          }
        }

        res.json({ received: true });
      } catch {
        res.status(400).json({ error: 'Malformed webhook payload.' });
      }
    },
  );

  // Stripe Webhook MUST receive raw body bytes for signature verification
  app.post(
    '/api/payments/stripe/webhook',
    express.raw({ type: 'application/json', limit: '256kb' }),
    (req, res) => {
      const { secretKey, webhookSecret } = getStripeCredentials();
      if (!secretKey || !webhookSecret) {
        res.status(503).json({ error: 'Stripe webhook secret not configured.' });
        return;
      }

      const signature = req.header('stripe-signature');
      if (!signature) {
        res.status(400).json({ error: 'Missing stripe-signature header.' });
        return;
      }

      try {
        const stripe = new Stripe(secretKey);
        const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        const event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);

        if (event.type === 'payment_intent.succeeded') {
          const intent = event.data.object as Stripe.PaymentIntent;
          const stored = stripeOrderStore.get(intent.id);
          if (stored) {
            stored.status = 'paid';
          }
        } else if (event.type === 'payment_intent.payment_failed') {
          const intent = event.data.object as Stripe.PaymentIntent;
          const stored = stripeOrderStore.get(intent.id);
          if (stored && stored.status !== 'paid') {
            stored.status = 'failed';
          }
        }

        res.json({ received: true });
      } catch {
        res.status(400).json({ error: 'Invalid Stripe webhook signature.' });
      }
    },
  );

  // Higher JSON limit solely for authenticated product image uploads (2 MB binary ≈ 2.7 MB base64)
  app.use('/api/inventory/upload', express.json({ limit: '4mb' }));

  // JSON parser for standard API routes
  const standardJsonParser = express.json({ limit: '100kb' });
  app.use('/api', (req, res, next) => {
    if (req.path === '/inventory/upload') {
      next();
      return;
    }
    standardJsonParser(req, res, next);
  });

  const DEFAULT_APPS_SCRIPT_ID =
    'AKfycbwaXy9Vt4HXdnjvXA8AqEtCBvligQeBZ8ZpIco5GbL3tKXGP9ae77HRGYrFlfWvo3Hc';

  function getAppsScriptUrl(): string | null {
    const rawId =
      process.env.GOOGLE_APPS_SCRIPT_DEPLOYMENT_ID?.trim() || DEFAULT_APPS_SCRIPT_ID;
    if (!/^[A-Za-z0-9_-]{30,160}$/.test(rawId)) {
      return null;
    }
    return `https://script.google.com/macros/s/${rawId}/exec`;
  }

  // Built-in Inventory Management, Admin Auth & Reporting routes
  registerInventoryRoutes(app, { getAppsScriptUrl });

  // Expose only public publishable configuration status (never secrets!)
  app.get('/api/payments/razorpay/config', (_req, res) => {
    const { keyId, keySecret, mode } = getRazorpayCredentials();
    const configured = Boolean(keyId && keySecret);
    res.json({
      configured,
      keyId: configured ? keyId : null,
      mode: configured ? mode : null,
    });
  });

  // Create Razorpay order using authoritative server-side catalog pricing
  app.post('/api/payments/razorpay/order', async (req, res) => {
    const rz = createRazorpayClient();
    if (!rz) {
      res.status(503).json({
        code: 'RAZORPAY_NOT_CONFIGURED',
        error:
          'Online payment is not connected yet. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Settings → Secrets.',
      });
      return;
    }

    try {
      const body = req.body as {
        items?: unknown;
        couponCode?: unknown;
        paymentMethod?: unknown;
        customer?: {
          name?: unknown;
          phone?: unknown;
          email?: unknown;
          address?: unknown;
          city?: unknown;
          state?: unknown;
          pincode?: unknown;
        };
      };

      const rawMethod = cleanText(body?.paymentMethod, 16);
      if (rawMethod !== 'UPI' && rawMethod !== 'Card') {
        res.status(400).json({ error: 'Please select UPI or Card for online payment.' });
        return;
      }
      const paymentMethod: PaymentMethod = rawMethod;

      if (!Array.isArray(body?.items) || body.items.length === 0 || body.items.length > 30) {
        res.status(400).json({ error: 'Your basket must contain between 1 and 30 items.' });
        return;
      }

      const requestedItems: RequestedItem[] = body.items.map((item) => {
        const entry = item as { productId?: unknown; variantLabel?: unknown; quantity?: unknown };
        const variantLabel = cleanText(entry?.variantLabel, 80);
        return {
          productId: cleanText(entry?.productId, 80),
          variantLabel: variantLabel || undefined,
          quantity: Number(entry?.quantity),
        };
      });

      const customerName = cleanText(body?.customer?.name, 100);
      const customerEmail = cleanText(body?.customer?.email, 160);
      const customerPhone = cleanText(body?.customer?.phone, 20);
      const customerAddress = cleanText(body?.customer?.address, 300);
      const customerCity = cleanText(body?.customer?.city, 80);
      const customerState = cleanText(body?.customer?.state, 80);
      const customerPincode = cleanText(body?.customer?.pincode, 10);

      if (
        !customerName ||
        !isValidEmail(customerEmail) ||
        !isValidPhone(customerPhone) ||
        !customerAddress ||
        !customerCity ||
        !customerState ||
        !/^\d{6}$/.test(customerPincode)
      ) {
        res.status(400).json({ error: 'Please complete all delivery details with a valid email, phone, and 6-digit pincode.' });
        return;
      }

      const couponCode = cleanText(body?.couponCode, 32) || undefined;
      const pricing = computeOrderPricing(requestedItems, getPublicCatalogProducts(), {
        couponCode,
        paymentMethod,
      });

      if (pricing.amountPaise < 100) {
        res.status(400).json({ error: 'Minimum payable amount for online checkout is ₹1.00.' });
        return;
      }

      const receipt = `SMA-${crypto.randomInt(100000, 999999)}`;
      const razorpayOrder = await rz.client.orders.create({
        amount: pricing.amountPaise,
        currency: 'INR',
        receipt,
        notes: {
          brand: "SM Aura Collection's",
          customer_name: customerName,
          customer_city: customerCity,
          coupon: pricing.couponCode ?? 'none',
          free_gift: pricing.freeGift ? 'yes' : 'no',
          method_preference: paymentMethod,
        },
      });

      pruneOrderStore();
      orderStore.set(razorpayOrder.id, {
        razorpayOrderId: razorpayOrder.id,
        receipt,
        status: 'created',
        pricing,
        createdAt: Date.now(),
        customerEmail,
      });

      res.status(201).json({
        orderId: razorpayOrder.id,
        receipt,
        amount: razorpayOrder.amount,
        currency: razorpayOrder.currency,
        keyId: rz.keyId,
        pricing,
      });
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Unable to create Razorpay order right now.';
      const isUserError =
        message.includes('Basket') ||
        message.includes('Invalid item') ||
        message.includes('Product not found') ||
        message.includes('sold out') ||
        message.includes('unavailable');
      res.status(isUserError ? 400 : 502).json({
        error: isUserError
          ? message
          : 'Could not reach Razorpay to start checkout. Please verify your keys or try again.',
      });
    }
  });

  // Verify Razorpay Checkout signature using HMAC-SHA256 + timingSafeEqual
  app.post('/api/payments/razorpay/verify', (req, res) => {
    const rz = createRazorpayClient();
    if (!rz) {
      res.status(503).json({ error: 'Razorpay is not configured on the server.' });
      return;
    }

    const body = req.body as {
      razorpay_order_id?: unknown;
      razorpay_payment_id?: unknown;
      razorpay_signature?: unknown;
    };

    const orderId = cleanText(body?.razorpay_order_id, 64);
    const paymentId = cleanText(body?.razorpay_payment_id, 64);
    const signature = cleanText(body?.razorpay_signature, 128);

    if (
      !/^order_[A-Za-z0-9]+$/.test(orderId) ||
      !/^pay_[A-Za-z0-9]+$/.test(paymentId) ||
      !/^[a-f0-9]{64}$/i.test(signature)
    ) {
      res.status(400).json({ verified: false, error: 'Invalid payment verification details.' });
      return;
    }

    const expectedSignature = crypto
      .createHmac('sha256', rz.keySecret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    if (!safeCompareHex(expectedSignature, signature.toLowerCase())) {
      res.status(400).json({
        verified: false,
        error: 'Payment signature could not be verified. Please contact support.',
      });
      return;
    }

    const stored = orderStore.get(orderId);
    if (stored) {
      stored.status = 'paid';
      stored.paymentId = paymentId;
    }

    res.json({
      verified: true,
      status: 'paid',
      orderId,
      paymentId,
      receipt: stored?.receipt ?? `SMA-${crypto.randomInt(10000, 99999)}`,
      pricing: stored?.pricing ?? null,
    });
  });

  // Expose only public Stripe configuration status (never secret keys!)
  app.get('/api/payments/stripe/config', (_req, res) => {
    const { publishableKey, secretKey, mode } = getStripeCredentials();
    const configured = Boolean(publishableKey && secretKey);
    res.json({
      configured,
      publishableKey: configured ? publishableKey : null,
      mode: configured ? mode : null,
    });
  });

  // Create Stripe PaymentIntent using authoritative server-side catalog pricing
  app.post('/api/payments/stripe/intent', async (req, res) => {
    const st = createStripeClient();
    if (!st) {
      res.status(503).json({
        code: 'STRIPE_NOT_CONFIGURED',
        error:
          'Stripe is not connected yet. Add STRIPE_PUBLISHABLE_KEY and STRIPE_SECRET_KEY in Settings → Secrets.',
      });
      return;
    }

    try {
      const body = req.body as {
        items?: unknown;
        couponCode?: unknown;
        customer?: {
          name?: unknown;
          phone?: unknown;
          email?: unknown;
          address?: unknown;
          city?: unknown;
          state?: unknown;
          pincode?: unknown;
        };
      };

      if (!Array.isArray(body?.items) || body.items.length === 0 || body.items.length > 30) {
        res.status(400).json({ error: 'Your basket must contain between 1 and 30 items.' });
        return;
      }

      const requestedItems: RequestedItem[] = body.items.map((item) => {
        const entry = item as { productId?: unknown; variantLabel?: unknown; quantity?: unknown };
        const variantLabel = cleanText(entry?.variantLabel, 80);
        return {
          productId: cleanText(entry?.productId, 80),
          variantLabel: variantLabel || undefined,
          quantity: Number(entry?.quantity),
        };
      });

      const customerName = cleanText(body?.customer?.name, 100);
      const customerEmail = cleanText(body?.customer?.email, 160);
      const customerPhone = cleanText(body?.customer?.phone, 20);
      const customerAddress = cleanText(body?.customer?.address, 300);
      const customerCity = cleanText(body?.customer?.city, 80);
      const customerState = cleanText(body?.customer?.state, 80);
      const customerPincode = cleanText(body?.customer?.pincode, 10);

      if (
        !customerName ||
        !isValidEmail(customerEmail) ||
        !isValidPhone(customerPhone) ||
        !customerAddress ||
        !customerCity ||
        !customerState ||
        !/^\d{6}$/.test(customerPincode)
      ) {
        res.status(400).json({
          error: 'Please complete all delivery details with a valid email, phone, and 6-digit pincode.',
        });
        return;
      }

      const couponCode = cleanText(body?.couponCode, 32) || undefined;
      const pricing = computeOrderPricing(requestedItems, getPublicCatalogProducts(), {
        couponCode,
        paymentMethod: 'Stripe',
      });

      // Stripe requires a minimum of ₹50 (5000 paise) or equivalent ~USD $0.50 for INR intents
      if (pricing.amountPaise < 5000) {
        res.status(400).json({
          error: 'Stripe online card payments require a minimum order total of ₹50.00.',
        });
        return;
      }

      const receipt = `SMA-${crypto.randomInt(100000, 999999)}`;
      const paymentIntent = await st.client.paymentIntents.create({
        amount: pricing.amountPaise,
        currency: 'inr',
        automatic_payment_methods: {
          enabled: true,
        },
        receipt_email: customerEmail,
        description: `SM Aura Collection's Order ${receipt}`,
        shipping: {
          name: customerName,
          phone: customerPhone,
          address: {
            line1: customerAddress,
            city: customerCity,
            state: customerState,
            postal_code: customerPincode,
            country: 'IN',
          },
        },
        metadata: {
          brand: "SM Aura Collection's",
          receipt,
          customer_name: customerName,
          coupon: pricing.couponCode ?? 'none',
          free_gift: pricing.freeGift ? 'yes' : 'no',
        },
      });

      pruneStripeOrderStore();
      stripeOrderStore.set(paymentIntent.id, {
        paymentIntentId: paymentIntent.id,
        receipt,
        status: 'created',
        pricing,
        createdAt: Date.now(),
        customerEmail,
      });

      res.status(201).json({
        clientSecret: paymentIntent.client_secret,
        paymentIntentId: paymentIntent.id,
        receipt,
        amount: paymentIntent.amount,
        currency: paymentIntent.currency,
        publishableKey: st.publishableKey,
        pricing,
      });
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Unable to initialize Stripe payment right now.';
      const isUserError =
        message.includes('Basket') ||
        message.includes('Invalid item') ||
        message.includes('Product not found') ||
        message.includes('sold out') ||
        message.includes('unavailable');
      res.status(isUserError ? 400 : 502).json({
        error: isUserError
          ? message
          : 'Could not connect to Stripe to start checkout. Please verify your keys or try again.',
      });
    }
  });

  // Verify Stripe PaymentIntent directly with Stripe API before confirming order
  app.post('/api/payments/stripe/verify', async (req, res) => {
    const st = createStripeClient();
    if (!st) {
      res.status(503).json({ verified: false, error: 'Stripe is not configured on the server.' });
      return;
    }

    const body = req.body as { paymentIntentId?: unknown };
    const paymentIntentId = cleanText(body?.paymentIntentId, 80);

    if (!/^pi_[A-Za-z0-9_]+$/.test(paymentIntentId)) {
      res.status(400).json({ verified: false, error: 'Invalid Stripe payment reference.' });
      return;
    }

    try {
      const intent = await st.client.paymentIntents.retrieve(paymentIntentId);
      const stored = stripeOrderStore.get(paymentIntentId);

      if (intent.status !== 'succeeded') {
        res.status(400).json({
          verified: false,
          error: `Payment is not completed yet (status: ${intent.status}).`,
        });
        return;
      }

      if (intent.currency !== 'inr') {
        res.status(400).json({ verified: false, error: 'Unexpected payment currency.' });
        return;
      }

      if (stored && intent.amount_received < stored.pricing.amountPaise) {
        res.status(400).json({
          verified: false,
          error: 'Received amount does not match the verified order total.',
        });
        return;
      }

      if (stored) {
        stored.status = 'paid';
      }

      res.json({
        verified: true,
        status: 'paid',
        paymentIntentId: intent.id,
        receipt:
          stored?.receipt ||
          intent.metadata?.receipt ||
          `SMA-${crypto.randomInt(10000, 99999)}`,
        pricing: stored?.pricing ?? null,
      });
    } catch {
      res.status(502).json({
        verified: false,
        error: 'Unable to verify payment with Stripe. Please contact support.',
      });
    }
  });

  // Google Apps Script Web App real-time order sync (server-side proxy avoids CORS/302 issues)
  function sanitizeSheetCell(value: unknown, maxLen = 400): string {
    const str = String(value ?? '')
      .replace(/[\r\n]+/g, ' ')
      .trim()
      .slice(0, maxLen);
    if (/^[=+\-@\t]/.test(str)) {
      return `'${str}`;
    }
    return str;
  }

  app.get('/api/orders/sheet-config', (_req, res) => {
    res.json({
      configured: Boolean(getAppsScriptUrl()),
      mode: 'apps_script',
    });
  });

  app.post('/api/orders/sheet-sync', async (req, res) => {
    const scriptUrl = getAppsScriptUrl();
    if (!scriptUrl) {
      res.status(503).json({
        synced: false,
        error: 'Google Apps Script deployment ID is not configured.',
      });
      return;
    }

    const body = req.body as {
      id?: unknown;
      date?: unknown;
      orderTime?: unknown;
      customer?: {
        name?: unknown;
        phone?: unknown;
        email?: unknown;
        address?: unknown;
        city?: unknown;
        state?: unknown;
        pincode?: unknown;
        paymentMethod?: unknown;
      };
      items?: Array<{
        title?: unknown;
        variantLabel?: unknown;
        quantity?: unknown;
        price?: unknown;
      }>;
      subtotal?: unknown;
      discount?: unknown;
      shipping?: unknown;
      total?: unknown;
      paymentProvider?: unknown;
      paymentStatus?: unknown;
      razorpayPaymentId?: unknown;
      stripePaymentIntentId?: unknown;
      giftMessage?: unknown;
    };

    const orderId = sanitizeSheetCell(body?.id, 40);
    const customerName = sanitizeSheetCell(body?.customer?.name, 120);
    const customerPhone = sanitizeSheetCell(body?.customer?.phone, 24);
    const customerEmail = cleanText(body?.customer?.email, 160);
    const customerAddress = sanitizeSheetCell(body?.customer?.address, 300);
    const customerCity = sanitizeSheetCell(body?.customer?.city, 80);
    const customerState = sanitizeSheetCell(body?.customer?.state, 80);
    const customerPincode = sanitizeSheetCell(body?.customer?.pincode, 12);

    if (
      !orderId ||
      !customerName ||
      !isValidPhone(customerPhone) ||
      !isValidEmail(customerEmail) ||
      !Array.isArray(body?.items) ||
      body.items.length === 0 ||
      body.items.length > 50
    ) {
      res.status(400).json({
        synced: false,
        error: 'Invalid order details for spreadsheet sync.',
      });
      return;
    }

    const now = new Date();
    const orderDate = sanitizeSheetCell(
      body?.date ||
        now.toLocaleDateString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        }),
      40,
    );
    const orderTime = sanitizeSheetCell(
      body?.orderTime ||
        now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
      24,
    );

    let totalQty = 0;
    const itemSummaries: string[] = [];
    for (const item of body.items) {
      const title = sanitizeSheetCell(item?.title, 120);
      const variant = sanitizeSheetCell(item?.variantLabel, 80);
      const qty = Math.max(1, Math.min(999, Math.floor(Number(item?.quantity) || 1)));
      totalQty += qty;
      itemSummaries.push(`${title}${variant ? ` (${variant})` : ''} x ${qty}`);
    }
    const itemsOrdered = sanitizeSheetCell(itemSummaries.join('; '), 1000);

    const rawMethod = sanitizeSheetCell(body?.customer?.paymentMethod || 'COD', 40);
    const provider = cleanText(body?.paymentProvider, 20);
    const paymentMethod =
      provider === 'razorpay'
        ? `${rawMethod} (Razorpay)`
        : provider === 'stripe'
        ? 'Card (Stripe)'
        : rawMethod;

    const rawStatus = cleanText(body?.paymentStatus, 24);
    const paymentStatus =
      rawStatus === 'paid'
        ? 'Paid'
        : rawStatus === 'cod_pending'
        ? 'COD Pending'
        : 'Confirmed';

    const subtotal = Number((Number(body?.subtotal) || 0).toFixed(2));
    const discount = Number((Number(body?.discount) || 0).toFixed(2));
    const shipping = Number((Number(body?.shipping) || 0).toFixed(2));
    const total = Number((Number(body?.total) || 0).toFixed(2));
    const giftNote = sanitizeSheetCell(body?.giftMessage ?? '', 300);

    const orderedRow = [
      orderDate,
      orderTime,
      orderId,
      customerName,
      customerPhone,
      sanitizeSheetCell(customerEmail, 160),
      itemsOrdered,
      totalQty,
      customerAddress,
      customerCity,
      customerState,
      customerPincode,
      paymentMethod,
      paymentStatus,
      subtotal,
      discount,
      total,
      giftNote,
    ];

    const payload = {
      orderDate,
      orderTime,
      orderId,
      date: orderDate,
      time: orderTime,
      id: orderId,
      name: customerName,
      customerName,
      phone: customerPhone,
      email: sanitizeSheetCell(customerEmail, 160),
      items: itemsOrdered,
      itemsOrdered,
      quantity: totalQty,
      totalQty,
      address: customerAddress,
      city: customerCity,
      state: customerState,
      pincode: customerPincode,
      paymentMethod,
      paymentStatus,
      subtotal,
      discount,
      shipping,
      total,
      giftMessage: giftNote,
      giftNote,
      paymentRef: sanitizeSheetCell(
        body?.razorpayPaymentId || body?.stripePaymentIntentId || '',
        80,
      ),
      row: orderedRow,
    };

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12000);
      const upstream = await fetch(scriptUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        redirect: 'follow',
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      clearTimeout(timeout);

      const finalUrl = upstream.url || '';
      const responseText = await upstream.text();
      const looksLikeLoginRedirect =
        finalUrl.includes('accounts.google.com') ||
        responseText.includes('ServiceLogin') ||
        responseText.includes('Page not found') ||
        responseText.includes('Sorry, unable to open the file at present');

      if (upstream.status === 401 || upstream.status === 403 || looksLikeLoginRedirect) {
        res.status(502).json({
          synced: false,
          code: 'APPS_SCRIPT_ACCESS_DENIED',
          error:
            'Google Apps Script blocked the order (401/login required). Open Apps Script → Deploy → Manage deployments → Edit → set "Execute as: Me" and "Who has access: Anyone", then redeploy.',
        });
        return;
      }

      if (responseText.includes('Script function not found: doPost')) {
        res.status(502).json({
          synced: false,
          code: 'APPS_SCRIPT_NO_DOPOST',
          error:
            'Your Apps Script is missing the doPost(e) function. Paste the order script, save it, and deploy a New version.',
        });
        return;
      }

      if (/<title>\s*Error\s*<\/title>/i.test(responseText)) {
        res.status(502).json({
          synced: false,
          code: 'APPS_SCRIPT_RUNTIME_ERROR',
          error: 'Google Apps Script returned a runtime error. Check the Executions log in Apps Script.',
        });
        return;
      }

      if (!upstream.ok) {
        res.status(502).json({
          synced: false,
          error: `Google Sheet webhook returned status ${upstream.status}.`,
        });
        return;
      }

      res.json({
        synced: true,
        orderId,
        upstreamStatus: upstream.status,
        note: responseText.slice(0, 120),
      });
    } catch {
      res.status(502).json({
        synced: false,
        error: 'Could not reach the Google Apps Script Web App right now.',
      });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(/^(?!\/api(?:\/|$)).*/, (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    const rz = getRazorpayCredentials();
    const st = getStripeCredentials();
    const rzStatus = rz.keyId && rz.keySecret ? `${rz.mode ?? 'custom'}` : 'awaiting secrets';
    const stStatus = st.publishableKey && st.secretKey ? `${st.mode ?? 'custom'}` : 'awaiting secrets';
    console.log(
      `SM Aura Collection's server running on http://0.0.0.0:${PORT} [Razorpay: ${rzStatus} | Stripe: ${stStatus}]`,
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
