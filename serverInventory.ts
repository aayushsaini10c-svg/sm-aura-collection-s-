import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Express, NextFunction, Request, Response } from 'express';
import nodemailer from 'nodemailer';
import { PRODUCTS } from './src/data/catalog.ts';
import type {
  InventoryOrderLedgerEntry,
  InventoryProduct,
  InventoryReport,
  Product,
  ReportPeriod,
  ReturnRecord,
} from './src/types.ts';

interface AdminAuthState {
  email: string;
  saltHex: string;
  hashHex: string;
  claimedAt: string;
}

interface PersistedInventoryData {
  version: number;
  admin: AdminAuthState | null;
  products: InventoryProduct[];
  orders: InventoryOrderLedgerEntry[];
  returns: ReturnRecord[];
}

interface AdminSession {
  email: string;
  expiresAt: number;
}

function resolveWritableDataDir(): string {
  const preferred = path.resolve(process.cwd(), '.data');
  try {
    fs.mkdirSync(preferred, { recursive: true });
    fs.accessSync(preferred, fs.constants.W_OK);
    return preferred;
  } catch {
    const fallback = path.join(os.tmpdir(), 'sm-aura-inventory');
    try {
      fs.mkdirSync(fallback, { recursive: true });
    } catch {
      // ignore — caller will fall back to in-memory state if fs is completely unavailable
    }
    return fallback;
  }
}

const DATA_DIR = resolveWritableDataDir();
const STORE_FILE = path.join(DATA_DIR, 'inventory-store.json');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB
const SESSION_SECRET =
  process.env.ADMIN_SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const activeSessions = new Map<string, AdminSession>();

interface RateLimitBucket {
  timestamps: number[];
}

const RESET_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const RESET_COOLDOWN_MS = 60 * 1000; // 60 seconds
const RESET_MAX_PER_WINDOW = 3;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILS_PER_IP = 15;

const resetBuckets = new Map<string, RateLimitBucket>();
const loginFailBuckets = new Map<string, RateLimitBucket>();

function pruneBucket(map: Map<string, RateLimitBucket>, key: string, windowMs: number): number[] {
  const cutoff = Date.now() - windowMs;
  const entry = map.get(key);
  if (!entry) return [];
  const fresh = entry.timestamps.filter((t) => t > cutoff);
  if (fresh.length === 0) {
    map.delete(key);
  } else {
    map.set(key, { timestamps: fresh });
  }
  return fresh;
}

function recordBucketEvent(map: Map<string, RateLimitBucket>, key: string, windowMs: number): void {
  const fresh = pruneBucket(map, key, windowMs);
  fresh.push(Date.now());
  map.set(key, { timestamps: fresh });
}

function checkResetRateLimit(key: string): { allowed: boolean; retryAfterSec?: number } {
  const recent = pruneBucket(resetBuckets, key, RESET_WINDOW_MS);
  if (recent.length >= RESET_MAX_PER_WINDOW) {
    const oldest = recent[0];
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((oldest + RESET_WINDOW_MS - Date.now()) / 1000)),
    };
  }
  if (recent.length > 0) {
    const latest = recent[recent.length - 1];
    const sinceLatest = Date.now() - latest;
    if (sinceLatest < RESET_COOLDOWN_MS) {
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil((RESET_COOLDOWN_MS - sinceLatest) / 1000)),
      };
    }
  }
  return { allowed: true };
}

function generateResetCode(): string {
  // 8 unambiguous uppercase chars (no 0/O/1/I) → 40 bits entropy
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 8; i += 1) {
    out += alphabet[crypto.randomInt(0, alphabet.length)];
  }
  return out;
}

function getSmtpConfig(): {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
} | null {
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  if (!user || !pass) return null;

  const host = process.env.SMTP_HOST?.trim() || 'smtp.gmail.com';
  const rawPort = Number(process.env.SMTP_PORT?.trim());
  const port = Number.isFinite(rawPort) && rawPort > 0 && rawPort < 65536 ? rawPort : 465;
  const secure = port === 465;
  const from = process.env.SMTP_FROM?.trim() || `SM Aura Collection's <${user}>`;
  return { host, port, secure, user, pass, from };
}

async function sendAdminResetEmail(
  toEmail: string,
  code: string,
  appsScriptUrl: string | null,
): Promise<{ sent: true; channel: 'smtp' | 'apps_script' }> {
  const subject = "SM Aura Collection's — New Admin Login Password";
  const text = [
    "Hello,",
    "",
    "A password reset was requested for the SM Aura Collection's Admin Inventory Panel.",
    "",
    `Your new admin login code / password is: ${code}`,
    "",
    "Use this code directly as your new password to sign in. Your previous admin password has been replaced and any active admin sessions have been signed out.",
    "",
    "If you did not request this reset, please review your server secrets immediately.",
  ].join('\n');

  const html = `
    <div style="font-family: Georgia, serif; color: #222; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #EFEAE4; border-radius: 12px;">
      <h2 style="margin: 0 0 12px; color: #9C1B57; font-size: 22px;">SM Aura Collection's</h2>
      <p style="font-family: Arial, sans-serif; font-size: 14px; line-height: 1.6; margin: 0 0 16px;">
        A password reset was requested for your Admin Inventory Panel. Use the code below directly as your new password to sign in:
      </p>
      <div style="font-family: monospace; font-size: 24px; font-weight: bold; letter-spacing: 4px; color: #1E1E1E; background: #FFF5F8; border: 1px solid #F2BFD2; border-radius: 10px; padding: 14px 18px; text-align: center; margin: 0 0 18px;">
        ${code}
      </div>
      <p style="font-family: Arial, sans-serif; font-size: 12px; color: #666; line-height: 1.5; margin: 0;">
        Your previous admin password has been replaced and all active admin sessions have been signed out.
      </p>
    </div>
  `;

  const smtp = getSmtpConfig();
  if (smtp) {
    const transporter = nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure,
      auth: {
        user: smtp.user,
        pass: smtp.pass,
      },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
    });
    await transporter.sendMail({
      from: smtp.from,
      to: toEmail,
      subject,
      text,
      html,
    });
    return { sent: true, channel: 'smtp' };
  }

  if (appsScriptUrl) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const upstream = await fetch(appsScriptUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        redirect: 'follow',
        body: JSON.stringify({
          action: 'admin_password_reset',
          email: toEmail,
          code,
          subject,
          text,
        }),
        signal: controller.signal,
      });
      const responseText = await upstream.text();
      if (!upstream.ok) {
        throw new Error('APPS_SCRIPT_FAILED');
      }
      if (
        responseText.includes('Script function not found: doPost') ||
        responseText.trim().startsWith('<')
      ) {
        throw new Error('APPS_SCRIPT_RESET_NOT_ENABLED');
      }
      let parsed: { sent?: boolean; emailSent?: boolean };
      try {
        parsed = JSON.parse(responseText) as { sent?: boolean; emailSent?: boolean };
      } catch {
        throw new Error('APPS_SCRIPT_RESET_NOT_ENABLED');
      }
      if (parsed.sent === true || parsed.emailSent === true) {
        return { sent: true, channel: 'apps_script' };
      }
      throw new Error('APPS_SCRIPT_RESET_NOT_ENABLED');
    } finally {
      clearTimeout(timeout);
    }
  }

  throw new Error('EMAIL_NOT_CONFIGURED');
}

function ensureDirs(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

function defaultPurchasePrice(salePrice: number): number {
  return Math.max(1, Math.round((salePrice * 0.45) / 10) * 10);
}

function buildInitialProducts(): InventoryProduct[] {
  const now = new Date().toISOString();
  return PRODUCTS.map((product, index) => ({
    ...product,
    sku: product.sku || `SMA-${String(index + 1).padStart(3, '0')}`,
    purchasePrice: product.purchasePrice ?? defaultPurchasePrice(product.price),
    stockQty: product.stockQty ?? (product.inStock ? 15 : 0),
    lowStockThreshold: product.lowStockThreshold ?? 5,
    defectiveCount: product.defectiveCount ?? 0,
    updatedAt: now,
  }));
}

function loadStore(): PersistedInventoryData {
  try {
    ensureDirs();
    if (fs.existsSync(STORE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8')) as Partial<PersistedInventoryData>;
      if (Array.isArray(parsed.products) && parsed.products.length > 0) {
        return {
          version: 1,
          admin: parsed.admin ?? null,
          products: parsed.products,
          orders: Array.isArray(parsed.orders) ? parsed.orders : [],
          returns: Array.isArray(parsed.returns) ? parsed.returns : [],
        };
      }
    }
  } catch {
    // fall through and re-seed safely
  }
  const initial: PersistedInventoryData = {
    version: 1,
    admin: null,
    products: buildInitialProducts(),
    orders: [],
    returns: [],
  };
  saveStore(initial);
  return initial;
}

function saveStore(data: PersistedInventoryData): void {
  try {
    ensureDirs();
    const tmpFile = `${STORE_FILE}.${crypto.randomUUID()}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmpFile, STORE_FILE);
  } catch {
    // Keep serving from in-memory store if the host filesystem is read-only
  }
}

const store: PersistedInventoryData = loadStore();

function hashPassword(password: string, saltHex: string): string {
  return crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), 64).toString('hex');
}

function safeCompareText(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function issueSessionToken(email: string): string {
  pruneSessions();
  const nonce = crypto.randomBytes(24).toString('base64url');
  const payload = `${nonce}.${Buffer.from(email).toString('base64url')}`;
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const token = `${payload}.${sig}`;
  activeSessions.set(token, {
    email,
    expiresAt: Date.now() + SESSION_TTL_MS,
  });
  return token;
}

function pruneSessions(): void {
  const now = Date.now();
  for (const [token, session] of activeSessions.entries()) {
    if (session.expiresAt < now) {
      activeSessions.delete(token);
    }
  }
}

function verifyBearerSession(req: Request): AdminSession | null {
  const header = req.header('authorization') ?? '';
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  if (!token) return null;

  const session = activeSessions.get(token);
  if (!session) return null;
  if (session.expiresAt < Date.now()) {
    activeSessions.delete(token);
    return null;
  }

  const lastDot = token.lastIndexOf('.');
  if (lastDot === -1) return null;
  const payload = token.slice(0, lastDot);
  const sig = token.slice(lastDot + 1);
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  if (!safeCompareText(sig, expected)) return null;

  return session;
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const session = verifyBearerSession(req);
  if (!session) {
    res.status(401).json({ error: 'Admin sign-in required.' });
    return;
  }
  (req as Request & { adminSession?: AdminSession }).adminSession = session;
  next();
}

function cleanStr(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function isSafeImageUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith('/')) {
    return !url.startsWith('//') && !url.includes('..');
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function toPublicProduct(p: InventoryProduct): Product {
  const inStock = p.stockQty > 0;
  return {
    id: p.id,
    sku: p.sku,
    title: p.title,
    price: p.price,
    compareAtPrice: p.compareAtPrice,
    discountPercent: p.discountPercent,
    badge: !inStock ? 'Sold out' : p.badge === 'Sold out' ? undefined : p.badge,
    rating: p.rating,
    reviewCount: p.reviewCount,
    productType: p.productType,
    color: p.color,
    inStock,
    stockQty: p.stockQty,
    image: p.image,
    variants: p.variants,
    collections: p.collections,
    occasions: p.occasions,
    description: p.description,
    details: p.details,
    dateAdded: p.dateAdded,
    isGenZ: p.isGenZ,
  };
}

export function getPublicCatalogProducts(): Product[] {
  return store.products.map(toPublicProduct);
}

function toDateKeyLocal(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseAnchorDate(raw?: string): Date {
  if (raw && /^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [y, m, d] = raw.split('-').map(Number);
    const parsed = new Date(y, m - 1, d);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return new Date();
}

function detectImageExtension(buf: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a
  ) {
    return 'png';
  }
  // WEBP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

function computeReport(period: ReportPeriod, rawDate?: string): InventoryReport {
  const anchor = parseAnchorDate(rawDate);
  let start = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate());
  let end = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate());
  let rangeLabel = '';

  if (period === 'daily') {
    rangeLabel = start.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } else if (period === 'weekly') {
    // Monday through Sunday
    const day = start.getDay();
    const diffToMonday = day === 0 ? -6 : 1 - day;
    start.setDate(start.getDate() + diffToMonday);
    end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
    rangeLabel = `${start.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })} – ${end.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}`;
  } else {
    start = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    end = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
    rangeLabel = start.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  }

  const startKey = toDateKeyLocal(start);
  const endKey = toDateKeyLocal(end);

  const matchingOrders = store.orders
    .filter((o) => o.dateKey >= startKey && o.dateKey <= endKey)
    .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));

  let totalUnitsSold = 0;
  let totalSalePrice = 0;
  let totalPurchasePrice = 0;

  for (const ord of matchingOrders) {
    totalUnitsSold += ord.totalQty;
    totalSalePrice += ord.totalSalePrice;
    totalPurchasePrice += ord.totalPurchasePrice;
  }

  const matchingReturns = store.returns.filter((r) => {
    const dt = new Date(r.recordedAt);
    const key = Number.isNaN(dt.getTime()) ? '' : toDateKeyLocal(dt);
    return key >= startKey && key <= endKey;
  });

  const restockedReturns = matchingReturns
    .filter((r) => r.condition === 'restocked')
    .reduce((sum, r) => sum + r.quantity, 0);
  const defectiveReturns = matchingReturns
    .filter((r) => r.condition === 'defective')
    .reduce((sum, r) => sum + r.quantity, 0);

  const grossProfit = Number((totalSalePrice - totalPurchasePrice).toFixed(2));
  const profitMarginPercent =
    totalSalePrice > 0 ? Number(((grossProfit / totalSalePrice) * 100).toFixed(1)) : 0;

  return {
    period,
    anchorDate: toDateKeyLocal(anchor),
    rangeLabel,
    startDate: startKey,
    endDate: endKey,
    totalOrders: matchingOrders.length,
    totalUnitsSold,
    totalSalePrice: Number(totalSalePrice.toFixed(2)),
    totalPurchasePrice: Number(totalPurchasePrice.toFixed(2)),
    grossProfit,
    profitMarginPercent,
    restockedReturns,
    defectiveReturns,
    orders: matchingOrders,
  };
}

export interface RegisterInventoryOptions {
  getAppsScriptUrl?: () => string | null;
}

function getEnvAdminPasscode(): string | null {
  return (
    process.env.ADMIN_PASSCODE?.trim() ||
    process.env.ADMIN_PASSWORD?.trim() ||
    process.env.ADMIN?.trim() ||
    process.env.admin?.trim() ||
    process.env.Admin?.trim() ||
    null
  );
}

export function registerInventoryRoutes(
  app: Express,
  options: RegisterInventoryOptions = {},
): void {
  const resolveAppsScriptUrl = (): string | null =>
    options.getAppsScriptUrl ? options.getAppsScriptUrl() : null;

  // Admin Auth Status (public check, never leaks secrets)
  app.get('/api/admin/status', (req, res) => {
    const envPasscode = getEnvAdminPasscode();
    const session = verifyBearerSession(req);
    res.json({
      envConfigured: Boolean(envPasscode),
      claimed: Boolean(store.admin),
      authenticated: Boolean(session),
      adminEmail: session?.email ?? null,
      resetEmailConfigured: Boolean(getSmtpConfig() || resolveAppsScriptUrl()),
    });
  });

  // First-run Admin Setup / Claim (locked once claimed OR whenever an admin secret is set)
  app.post('/api/admin/setup', (req, res) => {
    if (getEnvAdminPasscode()) {
      res.status(403).json({
        error: 'Admin passcode is already configured in server secrets. Please sign in.',
      });
      return;
    }
    if (store.admin) {
      res.status(403).json({
        error: 'Admin account has already been set up. Please sign in.',
      });
      return;
    }

    const email = cleanStr(req.body?.email, 120).toLowerCase() || 'satinder0277@gmail.com';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please enter a valid admin email address.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Admin password must be at least 6 characters long.' });
      return;
    }

    const saltHex = crypto.randomBytes(16).toString('hex');
    const hashHex = hashPassword(password, saltHex);
    store.admin = {
      email,
      saltHex,
      hashHex,
      claimedAt: new Date().toISOString(),
    };
    saveStore(store);

    const token = issueSessionToken(email);
    res.status(201).json({ token, adminEmail: email });
  });

  // Admin Login
  app.post('/api/admin/login', (req, res) => {
    const ipKey = `ip:${req.ip || 'unknown'}`;
    if (pruneBucket(loginFailBuckets, ipKey, LOGIN_WINDOW_MS).length >= LOGIN_MAX_FAILS_PER_IP) {
      res.status(429).json({
        error: 'Too many failed sign-in attempts. Please wait 15 minutes and try again.',
      });
      return;
    }

    const emailInput = cleanStr(req.body?.email, 120).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) {
      res.status(400).json({ error: 'Please enter your admin password.' });
      return;
    }

    const envPasscode = getEnvAdminPasscode();
    if (envPasscode) {
      if (!safeCompareText(password.trim(), envPasscode)) {
        recordBucketEvent(loginFailBuckets, ipKey, LOGIN_WINDOW_MS);
        res.status(401).json({ error: 'Incorrect admin passcode.' });
        return;
      }
      loginFailBuckets.delete(ipKey);
      const email = emailInput || store.admin?.email || 'satinder0277@gmail.com';
      const token = issueSessionToken(email);
      res.json({ token, adminEmail: email });
      return;
    }

    if (!store.admin) {
      res.status(403).json({
        code: 'NEEDS_SETUP',
        error: 'No admin password has been set yet. Complete the first-run setup first.',
      });
      return;
    }

    if (emailInput && !safeCompareText(emailInput, store.admin.email)) {
      recordBucketEvent(loginFailBuckets, ipKey, LOGIN_WINDOW_MS);
      res.status(401).json({ error: 'Incorrect admin email or password.' });
      return;
    }

    const candidateHash = hashPassword(password, store.admin.saltHex);
    if (!safeCompareText(candidateHash, store.admin.hashHex)) {
      recordBucketEvent(loginFailBuckets, ipKey, LOGIN_WINDOW_MS);
      res.status(401).json({ error: 'Incorrect admin email or password.' });
      return;
    }

    loginFailBuckets.delete(ipKey);
    const token = issueSessionToken(store.admin.email);
    res.json({ token, adminEmail: store.admin.email });
  });

  // Forgot Password: sends a fresh random login code to the registered admin email
  // and updates the admin password hash ONLY after email delivery is confirmed.
  app.post('/api/admin/forgot-password', async (req, res) => {
    const emailInput = cleanStr(req.body?.email, 120).toLowerCase();
    if (!emailInput || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailInput)) {
      res.status(400).json({ error: 'Please enter a valid admin email address.' });
      return;
    }

    if (getEnvAdminPasscode()) {
      res.status(400).json({
        error:
          'Admin login is currently controlled by your admin secret in Settings → Secrets. Update that secret to change the passcode.',
      });
      return;
    }

    if (!store.admin) {
      res.status(400).json({
        error: 'No admin account has been set up yet. Complete the first-run setup first.',
      });
      return;
    }

    const smtpConfig = getSmtpConfig();
    const appsScriptUrl = resolveAppsScriptUrl();
    if (!smtpConfig && !appsScriptUrl) {
      res.status(503).json({
        code: 'EMAIL_NOT_CONFIGURED',
        error:
          'Email delivery is not configured yet. Add SMTP_USER and SMTP_PASS (Gmail App Password) in Settings → Secrets to send password reset codes.',
      });
      return;
    }

    const ipKey = `reset-ip:${req.ip || 'unknown'}`;
    const emailKey = `reset-email:${emailInput}`;
    const ipLimit = checkResetRateLimit(ipKey);
    if (!ipLimit.allowed) {
      res.status(429).json({
        error: `Please wait ${ipLimit.retryAfterSec} seconds before requesting another reset code.`,
      });
      return;
    }
    const emailLimit = checkResetRateLimit(emailKey);
    if (!emailLimit.allowed) {
      res.status(429).json({
        error: `Please wait ${emailLimit.retryAfterSec} seconds before requesting another reset code.`,
      });
      return;
    }

    recordBucketEvent(resetBuckets, ipKey, RESET_WINDOW_MS);
    recordBucketEvent(resetBuckets, emailKey, RESET_WINDOW_MS);

    const genericSuccess = {
      ok: true,
      message:
        'If that email matches the registered admin account, a new login code has been sent. Use that code as your new password to sign in.',
    };

    // Never leak whether an arbitrary email is registered; never change password on mismatch
    if (!safeCompareText(emailInput, store.admin.email)) {
      res.json(genericSuccess);
      return;
    }

    const newCode = generateResetCode();
    try {
      await sendAdminResetEmail(store.admin.email, newCode, appsScriptUrl);
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'APPS_SCRIPT_RESET_NOT_ENABLED' || code === 'EMAIL_NOT_CONFIGURED') {
        res.status(503).json({
          code: 'EMAIL_NOT_CONFIGURED',
          error:
            'Email delivery for password resets is not enabled yet. Add SMTP_USER and SMTP_PASS (your Gmail App Password) in Settings → Secrets, or add the admin_password_reset handler to your Google Apps Script.',
        });
        return;
      }
      res.status(502).json({
        error:
          'Could not send the reset code email right now. Your existing admin password has not been changed.',
      });
      return;
    }

    // Only replace the stored password hash AFTER the reset email was confirmed sent
    const saltHex = crypto.randomBytes(16).toString('hex');
    const hashHex = hashPassword(newCode, saltHex);
    store.admin = {
      email: store.admin.email,
      saltHex,
      hashHex,
      claimedAt: new Date().toISOString(),
    };
    saveStore(store);

    // Revoke all active admin sessions immediately
    activeSessions.clear();

    res.json(genericSuccess);
  });

  // Admin Logout
  app.post('/api/admin/logout', (req, res) => {
    const header = req.header('authorization') ?? '';
    if (header.startsWith('Bearer ')) {
      activeSessions.delete(header.slice('Bearer '.length).trim());
    }
    res.json({ ok: true });
  });

  // Public Catalog with live stock quantities (strips purchasePrice & admin fields)
  app.get('/api/catalog', (_req, res) => {
    res.json({ products: getPublicCatalogProducts() });
  });

  // Serve uploaded product images safely (strict UUID regex + path.sep confinement)
  app.get('/api/inventory/uploads/:file', (req, res) => {
    const rawFile = path.basename(String(req.params.file ?? ''));
    if (!/^[a-f0-9-]{36}\.(jpg|png|webp)$/.test(rawFile)) {
      res.status(404).end();
      return;
    }
    const resolved = path.resolve(UPLOAD_DIR, rawFile);
    if (!resolved.startsWith(UPLOAD_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).end();
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    const contentType =
      ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    res.setHeader('Content-Type', contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(resolved);
  });

  // Public Checkout Sync: deduct stock and record sale/purchase totals for Reports
  app.post('/api/orders/deduct-stock', (req, res) => {
    const body = req.body as {
      id?: unknown;
      createdAtIso?: unknown;
      customer?: { name?: unknown; phone?: unknown; email?: unknown; paymentMethod?: unknown };
      items?: Array<{
        productId?: unknown;
        title?: unknown;
        quantity?: unknown;
        price?: unknown;
      }>;
      total?: unknown;
      paymentStatus?: unknown;
    };

    const orderId = cleanStr(body?.id, 40);
    if (!orderId || !Array.isArray(body?.items) || body.items.length === 0 || body.items.length > 50) {
      res.status(400).json({ error: 'Invalid order payload for stock deduction.' });
      return;
    }

    // Prevent double-deducting the same order ID
    if (store.orders.some((o) => o.id === orderId)) {
      res.json({ ok: true, alreadyProcessed: true, products: getPublicCatalogProducts() });
      return;
    }

    const nowDate = body.createdAtIso ? new Date(String(body.createdAtIso)) : new Date();
    const validDate = Number.isNaN(nowDate.getTime()) ? new Date() : nowDate;
    const nowIso = validDate.toISOString();

    let totalQty = 0;
    let totalSalePrice = 0;
    let totalPurchasePrice = 0;
    const ledgerItems: InventoryOrderLedgerEntry['items'] = [];

    for (const rawItem of body.items) {
      const productId = cleanStr(rawItem?.productId, 100);
      const qty = Math.max(1, Math.min(999, Math.floor(Number(rawItem?.quantity) || 1)));
      const product = store.products.find((p) => p.id === productId);

      const unitSale = product ? product.price : Math.max(0, Number(rawItem?.price) || 0);
      const unitPurchase = product ? product.purchasePrice : defaultPurchasePrice(unitSale);
      const title = product ? product.title : cleanStr(rawItem?.title, 160) || 'Jewelry Item';
      const sku = product ? product.sku : 'CUSTOM';

      if (product) {
        product.stockQty = Math.max(0, product.stockQty - qty);
        product.inStock = product.stockQty > 0;
        if (product.stockQty === 0) {
          product.badge = 'Sold out';
        } else if (product.badge === 'Sold out') {
          product.badge = undefined;
        }
        product.updatedAt = nowIso;
      }

      totalQty += qty;
      totalSalePrice += unitSale * qty;
      totalPurchasePrice += unitPurchase * qty;
      ledgerItems.push({
        productId,
        title,
        sku,
        quantity: qty,
        salePrice: Number(unitSale.toFixed(2)),
        purchasePrice: Number(unitPurchase.toFixed(2)),
      });
    }

    const reportedTotal = Number(body?.total);
    const effectiveSaleTotal =
      !Number.isNaN(reportedTotal) && reportedTotal > 0 ? reportedTotal : totalSalePrice;

    store.orders.unshift({
      id: orderId,
      createdAtIso: nowIso,
      dateKey: toDateKeyLocal(validDate),
      customerName: cleanStr(body?.customer?.name, 120) || 'Guest Customer',
      customerPhone: cleanStr(body?.customer?.phone, 24),
      customerEmail: cleanStr(body?.customer?.email, 160),
      items: ledgerItems,
      totalQty,
      totalSalePrice: Number(effectiveSaleTotal.toFixed(2)),
      totalPurchasePrice: Number(totalPurchasePrice.toFixed(2)),
      paymentMethod: cleanStr(body?.customer?.paymentMethod, 32) || 'COD',
      paymentStatus: body?.paymentStatus === 'paid' ? 'Paid' : 'COD Pending',
    });

    // Keep ledger bounded reasonably
    if (store.orders.length > 5000) {
      store.orders = store.orders.slice(0, 5000);
    }

    saveStore(store);
    res.json({ ok: true, products: getPublicCatalogProducts() });
  });

  // --- Protected Admin Routes ---

  app.get('/api/inventory', requireAdmin, (_req, res) => {
    const lowStockCount = store.products.filter(
      (p) => p.stockQty > 0 && p.stockQty <= p.lowStockThreshold,
    ).length;
    const outOfStockCount = store.products.filter((p) => p.stockQty === 0).length;
    const totalUnits = store.products.reduce((sum, p) => sum + p.stockQty, 0);
    const totalDefective = store.products.reduce((sum, p) => sum + (p.defectiveCount || 0), 0);

    res.json({
      products: store.products,
      orders: store.orders.slice(0, 200),
      returns: store.returns.slice(0, 200),
      summary: {
        totalSkus: store.products.length,
        totalUnits,
        lowStockCount,
        outOfStockCount,
        totalDefective,
      },
    });
  });

  app.post('/api/inventory/upload', requireAdmin, (req, res) => {
    const rawData = typeof req.body?.dataBase64 === 'string' ? req.body.dataBase64 : '';
    const cleaned = rawData.replace(/^data:image\/(png|jpeg|jpg|webp);base64,/i, '').trim();
    if (!cleaned) {
      res.status(400).json({ error: 'No image data received.' });
      return;
    }

    let buf: Buffer;
    try {
      buf = Buffer.from(cleaned, 'base64');
    } catch {
      res.status(400).json({ error: 'Invalid base64 image payload.' });
      return;
    }

    if (buf.length === 0 || buf.length > MAX_UPLOAD_BYTES) {
      res.status(400).json({ error: 'Image must be a valid JPEG, PNG, or WEBP file under 2 MB.' });
      return;
    }

    const ext = detectImageExtension(buf);
    if (!ext) {
      res.status(400).json({ error: 'Only JPEG, PNG, or WEBP images are allowed.' });
      return;
    }

    ensureDirs();
    const fileName = `${crypto.randomUUID()}.${ext}`;
    const target = path.resolve(UPLOAD_DIR, fileName);
    if (!target.startsWith(UPLOAD_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid file destination.' });
      return;
    }

    fs.writeFileSync(target, buf);
    res.status(201).json({ url: `/api/inventory/uploads/${fileName}` });
  });

  app.post('/api/inventory/products', requireAdmin, (req, res) => {
    const b = req.body ?? {};
    const title = cleanStr(b.title, 140);
    const sku = cleanStr(b.sku, 40).toUpperCase();
    const productType = cleanStr(b.productType, 60) || 'Jewellery Set';
    const color = cleanStr(b.color, 40) || 'Rose gold';
    const description = cleanStr(b.description, 600) || 'Handcrafted anti-tarnish jewelry piece from SM Aura Collection’s.';
    const image = cleanStr(b.image, 500);
    const price = Number(b.price);
    const compareAtPrice = Number(b.compareAtPrice) || Math.round(price * 1.6);
    const purchasePrice = Number(b.purchasePrice);
    const stockQty = Math.max(0, Math.floor(Number(b.stockQty) || 0));
    const lowStockThreshold = Math.max(0, Math.floor(Number(b.lowStockThreshold) || 5));

    if (!title) {
      res.status(400).json({ error: 'Product name is required.' });
      return;
    }
    if (!sku) {
      res.status(400).json({ error: 'Unique SKU is required.' });
      return;
    }
    if (store.products.some((p) => p.sku.toUpperCase() === sku)) {
      res.status(400).json({ error: `SKU "${sku}" is already used by another product.` });
      return;
    }
    if (!Number.isFinite(price) || price <= 0) {
      res.status(400).json({ error: 'Sale price must be greater than zero.' });
      return;
    }
    if (!Number.isFinite(purchasePrice) || purchasePrice < 0) {
      res.status(400).json({ error: 'Purchase price must be zero or greater.' });
      return;
    }
    if (!isSafeImageUrl(image)) {
      res.status(400).json({ error: 'Please upload a valid image or provide an http(s) image URL.' });
      return;
    }

    const baseSlug = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48);
    const id = `${baseSlug || 'item'}-${crypto.randomInt(1000, 9999)}`;
    const maxDateAdded = store.products.reduce((m, p) => Math.max(m, p.dateAdded || 0), 0);
    const discountPercent =
      compareAtPrice > price ? Math.round(((compareAtPrice - price) / compareAtPrice) * 100) : 0;

    const collections = Array.isArray(b.collections)
      ? b.collections.map((c: unknown) => cleanStr(c, 40)).filter(Boolean).slice(0, 6)
      : ['Daily Wear'];

    const newProduct: InventoryProduct = {
      id,
      sku,
      title,
      price: Number(price.toFixed(2)),
      compareAtPrice: Number(Math.max(price, compareAtPrice).toFixed(2)),
      purchasePrice: Number(purchasePrice.toFixed(2)),
      discountPercent,
      badge: stockQty === 0 ? 'Sold out' : 'New Arrival',
      productType,
      color,
      inStock: stockQty > 0,
      stockQty,
      lowStockThreshold,
      defectiveCount: 0,
      image,
      collections: collections.length > 0 ? collections : ['Daily Wear'],
      occasions: ['Birthday Gift', 'New Arrivals'],
      description,
      details: [
        'Anti-tarnish protective finish',
        'Hypoallergenic & skin-safe alloy',
        'Signature SM Aura Collection’s gift box packaging',
      ],
      dateAdded: maxDateAdded + 1,
      updatedAt: new Date().toISOString(),
    };

    store.products.unshift(newProduct);
    saveStore(store);
    res.status(201).json({ product: newProduct, publicProducts: getPublicCatalogProducts() });
  });

  app.put('/api/inventory/products/:id', requireAdmin, (req, res) => {
    const id = cleanStr(req.params.id, 120);
    const product = store.products.find((p) => p.id === id);
    if (!product) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    const b = req.body ?? {};
    const title = b.title !== undefined ? cleanStr(b.title, 140) : product.title;
    const sku = b.sku !== undefined ? cleanStr(b.sku, 40).toUpperCase() : product.sku;
    const productType = b.productType !== undefined ? cleanStr(b.productType, 60) : product.productType;
    const color = b.color !== undefined ? cleanStr(b.color, 40) : product.color;
    const description = b.description !== undefined ? cleanStr(b.description, 600) : product.description;
    const image = b.image !== undefined ? cleanStr(b.image, 500) : product.image;
    const price = b.price !== undefined ? Number(b.price) : product.price;
    const compareAtPrice =
      b.compareAtPrice !== undefined ? Number(b.compareAtPrice) : product.compareAtPrice;
    const purchasePrice =
      b.purchasePrice !== undefined ? Number(b.purchasePrice) : product.purchasePrice;
    const stockQty =
      b.stockQty !== undefined ? Math.max(0, Math.floor(Number(b.stockQty))) : product.stockQty;
    const lowStockThreshold =
      b.lowStockThreshold !== undefined
        ? Math.max(0, Math.floor(Number(b.lowStockThreshold)))
        : product.lowStockThreshold;

    if (!title || !sku) {
      res.status(400).json({ error: 'Title and SKU are required.' });
      return;
    }
    if (store.products.some((p) => p.id !== id && p.sku.toUpperCase() === sku)) {
      res.status(400).json({ error: `SKU "${sku}" is already used by another product.` });
      return;
    }
    if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(purchasePrice) || purchasePrice < 0) {
      res.status(400).json({ error: 'Please enter valid sale and purchase prices.' });
      return;
    }
    if (!isSafeImageUrl(image)) {
      res.status(400).json({ error: 'Please provide a valid image.' });
      return;
    }

    product.title = title;
    product.sku = sku;
    product.productType = productType;
    product.color = color;
    product.description = description;
    product.image = image;
    product.price = Number(price.toFixed(2));
    product.compareAtPrice = Number(Math.max(price, compareAtPrice).toFixed(2));
    product.purchasePrice = Number(purchasePrice.toFixed(2));
    product.discountPercent =
      product.compareAtPrice > product.price
        ? Math.round(((product.compareAtPrice - product.price) / product.compareAtPrice) * 100)
        : 0;
    product.stockQty = stockQty;
    product.lowStockThreshold = lowStockThreshold;
    product.inStock = stockQty > 0;
    product.badge =
      stockQty === 0 ? 'Sold out' : product.badge === 'Sold out' ? undefined : product.badge;
    if (Array.isArray(b.collections)) {
      const cleanedCols = b.collections
        .map((c: unknown) => cleanStr(c, 40))
        .filter(Boolean)
        .slice(0, 6);
      if (cleanedCols.length > 0) product.collections = cleanedCols;
    }
    product.updatedAt = new Date().toISOString();

    saveStore(store);
    res.json({ product, publicProducts: getPublicCatalogProducts() });
  });

  app.patch('/api/inventory/products/:id/stock', requireAdmin, (req, res) => {
    const id = cleanStr(req.params.id, 120);
    const product = store.products.find((p) => p.id === id);
    if (!product) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    let nextQty = product.stockQty;
    if (typeof req.body?.stockQty === 'number' && Number.isFinite(req.body.stockQty)) {
      nextQty = Math.max(0, Math.min(99999, Math.floor(req.body.stockQty)));
    } else if (typeof req.body?.delta === 'number' && Number.isFinite(req.body.delta)) {
      nextQty = Math.max(0, Math.min(99999, product.stockQty + Math.trunc(req.body.delta)));
    } else {
      res.status(400).json({ error: 'Provide either stockQty or delta.' });
      return;
    }

    product.stockQty = nextQty;
    product.inStock = nextQty > 0;
    product.badge =
      nextQty === 0 ? 'Sold out' : product.badge === 'Sold out' ? undefined : product.badge;
    product.updatedAt = new Date().toISOString();

    saveStore(store);
    res.json({ product, publicProducts: getPublicCatalogProducts() });
  });

  app.delete('/api/inventory/products/:id', requireAdmin, (req, res) => {
    const id = cleanStr(req.params.id, 120);
    const idx = store.products.findIndex((p) => p.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    store.products.splice(idx, 1);
    saveStore(store);
    res.json({ ok: true, publicProducts: getPublicCatalogProducts() });
  });

  // Returns & Defective Item Logging
  app.get('/api/inventory/returns', requireAdmin, (_req, res) => {
    res.json({ returns: store.returns });
  });

  app.post('/api/inventory/returns', requireAdmin, (req, res) => {
    const adminSession = (req as Request & { adminSession?: AdminSession }).adminSession;
    const productId = cleanStr(req.body?.productId, 120);
    const orderId = cleanStr(req.body?.orderId, 40) || undefined;
    const quantity = Math.max(1, Math.min(999, Math.floor(Number(req.body?.quantity) || 1)));
    const condition = req.body?.condition === 'defective' ? 'defective' : 'restocked';
    const remarks = cleanStr(req.body?.remarks, 500);

    const product = store.products.find((p) => p.id === productId);
    if (!product) {
      res.status(404).json({ error: 'Selected product was not found.' });
      return;
    }
    if (condition === 'defective' && !remarks) {
      res.status(400).json({
        error: 'Please enter Remarks / Return Condition describing the defect or damage.',
      });
      return;
    }

    if (condition === 'restocked') {
      product.stockQty += quantity;
      product.inStock = true;
      if (product.badge === 'Sold out') product.badge = undefined;
    } else {
      // Defective items are logged separately and NEVER added back to sellable stock
      product.defectiveCount = (product.defectiveCount || 0) + quantity;
    }
    product.updatedAt = new Date().toISOString();

    const record: ReturnRecord = {
      id: `RET-${crypto.randomInt(100000, 999999)}`,
      orderId,
      productId: product.id,
      productTitle: product.title,
      sku: product.sku,
      quantity,
      condition,
      remarks: remarks || 'Inspected & returned in sellable condition.',
      recordedAt: new Date().toISOString(),
      recordedBy: adminSession?.email || 'admin',
    };

    store.returns.unshift(record);
    saveStore(store);

    res.status(201).json({
      returnRecord: record,
      product,
      publicProducts: getPublicCatalogProducts(),
    });
  });

  // Daily / Weekly / Monthly Sales & Purchase Reports
  app.get('/api/inventory/reports', requireAdmin, (req, res) => {
    const rawPeriod = cleanStr(req.query.period, 16);
    const period: ReportPeriod =
      rawPeriod === 'weekly' || rawPeriod === 'monthly' ? rawPeriod : 'daily';
    const date = cleanStr(req.query.date, 16) || undefined;
    res.json(computeReport(period, date));
  });
}
