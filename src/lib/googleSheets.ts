import {
  EXCEL_HEADERS,
  formatItemsOrdered,
  formatReadableDate,
  getOrderDateKey,
  sortOrdersByDate,
} from './exportOrders';
import type { OrderRecord } from '../types';

export interface GoogleSheetConfig {
  spreadsheetId: string;
  spreadsheetUrl: string;
  spreadsheetTitle: string;
  sheetName: string;
  autoSync: boolean;
  lastSyncedAt: string | null;
}

export interface SpreadsheetMeta {
  spreadsheetId: string;
  title: string;
  sheets: string[];
  spreadsheetUrl: string;
}

export class SheetsAuthError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'SheetsAuthError';
    this.status = status;
  }
}

const SHEET_CONFIG_KEY = 'smaura_google_sheet_config';

export function loadSavedSheetConfig(): GoogleSheetConfig | null {
  try {
    const raw = localStorage.getItem(SHEET_CONFIG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GoogleSheetConfig>;
    if (!parsed.spreadsheetId || !parsed.sheetName) return null;
    return {
      spreadsheetId: parsed.spreadsheetId,
      spreadsheetUrl:
        parsed.spreadsheetUrl ||
        `https://docs.google.com/spreadsheets/d/${parsed.spreadsheetId}/edit`,
      spreadsheetTitle: parsed.spreadsheetTitle || 'Connected Google Sheet',
      sheetName: parsed.sheetName,
      autoSync: parsed.autoSync !== false,
      lastSyncedAt: parsed.lastSyncedAt ?? null,
    };
  } catch {
    return null;
  }
}

export function saveSheetConfig(config: GoogleSheetConfig | null): void {
  try {
    if (!config) {
      localStorage.removeItem(SHEET_CONFIG_KEY);
    } else {
      localStorage.setItem(SHEET_CONFIG_KEY, JSON.stringify(config));
    }
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Safely extract a Google Spreadsheet ID from either a full docs.google.com URL
 * or a raw spreadsheet ID. Rejects non-Google hosts.
 */
export function parseSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Allow direct spreadsheet IDs
  if (/^[a-zA-Z0-9-_]{20,120}$/.test(trimmed)) {
    return trimmed;
  }

  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (url.hostname !== 'docs.google.com') return null;
    const match = url.pathname.match(/^\/spreadsheets\/d\/([a-zA-Z0-9-_]{20,120})/);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

function sanitizeSheetCell(value: string): string {
  const str = String(value ?? '').replace(/[\r\n]+/g, ' ').trim();
  if (/^[=+\-@\t]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

function formatPaymentMethod(order: OrderRecord): string {
  if (order.paymentProvider === 'razorpay') {
    return `${order.customer.paymentMethod} (Razorpay)`;
  }
  if (order.paymentProvider === 'stripe') {
    return 'Card (Stripe)';
  }
  return order.customer.paymentMethod || 'COD';
}

function formatPaymentStatus(order: OrderRecord): string {
  if (order.paymentStatus === 'paid') return 'Paid';
  if (order.paymentStatus === 'cod_pending') return 'COD Pending';
  return 'Confirmed';
}

function getOrderTime(order: OrderRecord): string {
  if (order.orderTime) return order.orderTime;
  if (order.createdAtIso) {
    const dt = new Date(order.createdAtIso);
    if (!Number.isNaN(dt.getTime())) {
      return dt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    }
  }
  return '';
}

function quoteSheetName(sheetName: string): string {
  return `'${sheetName.replace(/'/g, "''")}'`;
}

export function buildOrderRowValues(order: OrderRecord): Array<string | number> {
  const qty = order.items.reduce((sum, item) => sum + item.quantity, 0);
  return [
    sanitizeSheetCell(formatReadableDate(getOrderDateKey(order))),
    sanitizeSheetCell(getOrderTime(order)),
    sanitizeSheetCell(order.id),
    sanitizeSheetCell(order.customer.name),
    sanitizeSheetCell(order.customer.phone),
    sanitizeSheetCell(order.customer.email),
    sanitizeSheetCell(formatItemsOrdered(order)),
    qty,
    sanitizeSheetCell(order.customer.address),
    sanitizeSheetCell(order.customer.city),
    sanitizeSheetCell(order.customer.state),
    sanitizeSheetCell(order.customer.pincode),
    sanitizeSheetCell(formatPaymentMethod(order)),
    sanitizeSheetCell(formatPaymentStatus(order)),
    Number(order.subtotal.toFixed(2)),
    Number(order.discount.toFixed(2)),
    Number(order.total.toFixed(2)),
    sanitizeSheetCell(order.giftMessage ?? ''),
  ];
}

async function checkSheetError(res: Response, fallbackMessage: string): Promise<never> {
  if (res.status === 401 || res.status === 403) {
    throw new SheetsAuthError(
      'Google Sheets permission expired or missing. Please sign in again with Google.',
      res.status,
    );
  }
  if (res.status === 404) {
    throw new Error('Spreadsheet not found. Please check your Google Sheet URL and access.');
  }
  let detail = '';
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    detail = body.error?.message ?? '';
  } catch {
    detail = '';
  }
  throw new Error(detail || fallbackMessage);
}

/**
 * Fetch spreadsheet title and real tab names (never hardcoding "Sheet1").
 */
export async function fetchSpreadsheetMeta(
  accessToken: string,
  spreadsheetId: string,
): Promise<SpreadsheetMeta> {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId,
  )}?fields=properties.title,spreadsheetUrl,sheets.properties(title)`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    await checkSheetError(res, 'Could not read Google Sheet details.');
  }

  const data = (await res.json()) as {
    properties?: { title?: string };
    spreadsheetUrl?: string;
    sheets?: Array<{ properties?: { title?: string } }>;
  };

  const sheets = (data.sheets ?? [])
    .map((s) => s.properties?.title)
    .filter((t): t is string => Boolean(t));

  if (sheets.length === 0) {
    throw new Error('This Google Sheet has no tabs to write orders to.');
  }

  return {
    spreadsheetId,
    title: data.properties?.title || 'Untitled Spreadsheet',
    sheets,
    spreadsheetUrl:
      data.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
  };
}

/**
 * Ensure row 1 of the chosen sheet tab contains our column headers if currently blank.
 */
export async function ensureHeaderRow(
  accessToken: string,
  spreadsheetId: string,
  sheetName: string,
): Promise<void> {
  const range = `${quoteSheetName(sheetName)}!A1:R1`;
  const readRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId,
    )}/values/${encodeURIComponent(range)}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );

  if (!readRes.ok) {
    await checkSheetError(readRes, 'Could not inspect the selected sheet tab.');
  }

  const readData = (await readRes.json()) as { values?: string[][] };
  const firstRow = readData.values?.[0] ?? [];
  const hasHeaders = firstRow.some((cell) => String(cell).trim().length > 0);
  if (hasHeaders) return;

  const writeRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId,
    )}/values/${encodeURIComponent(range)}?valueInputOption=RAW`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ values: [EXCEL_HEADERS] }),
    },
  );

  if (!writeRes.ok) {
    await checkSheetError(writeRes, 'Could not write header columns to the Google Sheet.');
  }
}

/**
 * Append a single order row to the connected Google Sheet in real time using RAW input
 * so customer-supplied values can never execute as spreadsheet formulas.
 */
export async function appendOrderToGoogleSheet(
  accessToken: string,
  config: Pick<GoogleSheetConfig, 'spreadsheetId' | 'sheetName'>,
  order: OrderRecord,
): Promise<void> {
  await ensureHeaderRow(accessToken, config.spreadsheetId, config.sheetName);

  const range = `${quoteSheetName(config.sheetName)}!A:R`;
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      config.spreadsheetId,
    )}/values/${encodeURIComponent(range)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        values: [buildOrderRowValues(order)],
      }),
    },
  );

  if (!res.ok) {
    await checkSheetError(res, 'Could not append order to Google Sheet.');
  }
}

/**
 * Sync missing orders into the connected Google Sheet (deduplicating by Order ID in column C).
 */
export async function syncOrdersToGoogleSheet(
  accessToken: string,
  config: Pick<GoogleSheetConfig, 'spreadsheetId' | 'sheetName'>,
  orders: OrderRecord[],
): Promise<{ appendedCount: number; skippedCount: number }> {
  await ensureHeaderRow(accessToken, config.spreadsheetId, config.sheetName);

  const idRange = `${quoteSheetName(config.sheetName)}!C2:C`;
  const existingRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      config.spreadsheetId,
    )}/values/${encodeURIComponent(idRange)}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );

  if (!existingRes.ok) {
    await checkSheetError(existingRes, 'Could not read existing orders from Google Sheet.');
  }

  const existingData = (await existingRes.json()) as { values?: string[][] };
  const existingIds = new Set(
    (existingData.values ?? []).map((row) => String(row[0] ?? '').trim()).filter(Boolean),
  );

  const sortedAsc = sortOrdersByDate(orders, 'asc');
  const toAppend = sortedAsc.filter((o) => !existingIds.has(o.id.trim()));
  const skippedCount = sortedAsc.length - toAppend.length;

  if (toAppend.length === 0) {
    return { appendedCount: 0, skippedCount };
  }

  const appendRange = `${quoteSheetName(config.sheetName)}!A:R`;
  const appendRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      config.spreadsheetId,
    )}/values/${encodeURIComponent(appendRange)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        values: toAppend.map(buildOrderRowValues),
      }),
    },
  );

  if (!appendRes.ok) {
    await checkSheetError(appendRes, 'Could not sync orders to Google Sheet.');
  }

  return { appendedCount: toAppend.length, skippedCount };
}
