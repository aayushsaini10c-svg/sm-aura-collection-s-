import writeXlsxFile, { type CellObject, type Row } from 'write-excel-file/browser';
import type {
  InventoryOrderLedgerEntry,
  InventoryProduct,
  InventoryReport,
  Product,
  ReportPeriod,
  ReturnRecord,
} from '../types';

export interface AdminStatus {
  envConfigured: boolean;
  claimed: boolean;
  authenticated: boolean;
  adminEmail: string | null;
}

export interface InventorySummary {
  totalSkus: number;
  totalUnits: number;
  lowStockCount: number;
  outOfStockCount: number;
  totalDefective: number;
}

export interface InventoryPayload {
  products: InventoryProduct[];
  orders: InventoryOrderLedgerEntry[];
  returns: ReturnRecord[];
  summary: InventorySummary;
}

export interface ProductFormInput {
  title: string;
  sku: string;
  productType: string;
  color: string;
  description: string;
  image: string;
  price: number;
  compareAtPrice: number;
  purchasePrice: number;
  stockQty: number;
  lowStockThreshold: number;
  collections: string[];
}

export interface ReturnFormInput {
  productId: string;
  orderId?: string;
  quantity: number;
  condition: 'restocked' | 'defective';
  remarks: string;
}

// Keep admin session token strictly in memory — never in localStorage/sessionStorage
let inMemoryAdminToken: string | null = null;

export function getAdminToken(): string | null {
  return inMemoryAdminToken;
}

export function setAdminToken(token: string | null): void {
  inMemoryAdminToken = token;
}

export function clearAdminToken(): void {
  inMemoryAdminToken = null;
}

function authHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...extra,
  };
  if (inMemoryAdminToken) {
    headers.Authorization = `Bearer ${inMemoryAdminToken}`;
  }
  return headers;
}

export class InventoryAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InventoryAuthError';
  }
}

async function parseJsonOrThrow<T>(res: Response, fallbackMsg: string): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (res.status === 401) {
    throw new InventoryAuthError(data.error || 'Admin session expired. Please sign in again.');
  }
  if (!res.ok) {
    throw new Error(data.error || fallbackMsg);
  }
  return data;
}

export async function fetchPublicCatalog(): Promise<Product[]> {
  const res = await fetch('/api/catalog');
  if (!res.ok) throw new Error('Could not load catalog');
  const data = (await res.json()) as { products?: Product[] };
  return Array.isArray(data.products) ? data.products : [];
}

export async function fetchAdminStatus(): Promise<AdminStatus> {
  const headers: Record<string, string> = {};
  if (inMemoryAdminToken) {
    headers.Authorization = `Bearer ${inMemoryAdminToken}`;
  }
  const res = await fetch('/api/admin/status', { headers });
  return parseJsonOrThrow<AdminStatus>(res, 'Could not check admin status.');
}

export async function setupAdminAccount(
  email: string,
  password: string,
): Promise<{ token: string; adminEmail: string }> {
  const res = await fetch('/api/admin/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = await parseJsonOrThrow<{ token: string; adminEmail: string }>(
    res,
    'Could not create admin account.',
  );
  setAdminToken(data.token);
  return data;
}

export async function loginAdmin(
  email: string,
  password: string,
): Promise<{ token: string; adminEmail: string }> {
  const res = await fetch('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    token?: string;
    adminEmail?: string;
    code?: string;
    error?: string;
  };
  if (!res.ok || !data.token || !data.adminEmail) {
    throw new Error(data.error || 'Could not sign in as admin.');
  }
  setAdminToken(data.token);
  return { token: data.token, adminEmail: data.adminEmail };
}

export async function logoutAdmin(): Promise<void> {
  const token = inMemoryAdminToken;
  clearAdminToken();
  if (!token) return;
  try {
    await fetch('/api/admin/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    // ignore network errors during logout
  }
}

export async function fetchInventory(): Promise<InventoryPayload> {
  const res = await fetch('/api/inventory', {
    headers: authHeaders(),
  });
  return parseJsonOrThrow<InventoryPayload>(res, 'Could not load inventory.');
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the selected image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read the selected image file.'));
    reader.readAsDataURL(file);
  });
}

export async function uploadProductImage(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Please upload a JPEG, PNG, or WEBP image file.');
  }
  if (file.size > 2 * 1024 * 1024) {
    throw new Error('Image must be 2 MB or smaller.');
  }
  const dataBase64 = await fileToDataUrl(file);
  const res = await fetch('/api/inventory/upload', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ dataBase64 }),
  });
  const data = await parseJsonOrThrow<{ url: string }>(res, 'Image upload failed.');
  return data.url;
}

export async function createInventoryProduct(
  input: ProductFormInput,
): Promise<{ product: InventoryProduct; publicProducts: Product[] }> {
  const res = await fetch('/api/inventory/products', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(input),
  });
  return parseJsonOrThrow<{ product: InventoryProduct; publicProducts: Product[] }>(
    res,
    'Could not create product.',
  );
}

export async function updateInventoryProduct(
  id: string,
  input: Partial<ProductFormInput>,
): Promise<{ product: InventoryProduct; publicProducts: Product[] }> {
  const res = await fetch(`/api/inventory/products/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: authHeaders(),
    body: JSON.stringify(input),
  });
  return parseJsonOrThrow<{ product: InventoryProduct; publicProducts: Product[] }>(
    res,
    'Could not update product.',
  );
}

export async function adjustInventoryStock(
  id: string,
  payload: { delta?: number; stockQty?: number },
): Promise<{ product: InventoryProduct; publicProducts: Product[] }> {
  const res = await fetch(`/api/inventory/products/${encodeURIComponent(id)}/stock`, {
    method: 'PATCH',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ product: InventoryProduct; publicProducts: Product[] }>(
    res,
    'Could not adjust stock quantity.',
  );
}

export async function deleteInventoryProduct(
  id: string,
): Promise<{ ok: boolean; publicProducts: Product[] }> {
  const res = await fetch(`/api/inventory/products/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  return parseJsonOrThrow<{ ok: boolean; publicProducts: Product[] }>(
    res,
    'Could not delete product.',
  );
}

export async function submitReturnRecord(
  input: ReturnFormInput,
): Promise<{ returnRecord: ReturnRecord; product: InventoryProduct; publicProducts: Product[] }> {
  const res = await fetch('/api/inventory/returns', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(input),
  });
  return parseJsonOrThrow<{
    returnRecord: ReturnRecord;
    product: InventoryProduct;
    publicProducts: Product[];
  }>(res, 'Could not record return.');
}

export async function fetchInventoryReport(
  period: ReportPeriod,
  date: string,
): Promise<InventoryReport> {
  const qs = new URLSearchParams({ period, date });
  const res = await fetch(`/api/inventory/reports?${qs.toString()}`, {
    headers: authHeaders(),
  });
  return parseJsonOrThrow<InventoryReport>(res, 'Could not load sales report.');
}

/* ---------- Spreadsheet Export Helpers (with formula-injection protection) ---------- */

function sanitizeCell(value: unknown): string {
  const str = String(value ?? '').replace(/[\r\n]+/g, ' ').trim();
  if (/^[=+\-@\t]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

function escapeCsvCell(value: unknown): string {
  const safe = sanitizeCell(value);
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export async function exportInventoryReportToExcel(report: InventoryReport): Promise<string> {
  const headerCell = (value: string): CellObject => ({
    value,
    fontWeight: 'bold',
    backgroundColor: '#9C1B57',
    textColor: '#FFFFFF',
    align: 'left',
  });

  const summaryData: Row[] = [
    [headerCell('Metric'), headerCell('Value')],
    [{ value: 'Report Period', fontWeight: 'bold' }, { value: sanitizeCell(report.period.toUpperCase()) }],
    [{ value: 'Date Range', fontWeight: 'bold' }, { value: sanitizeCell(report.rangeLabel) }],
    [{ value: 'Total Orders', fontWeight: 'bold' }, { type: Number, value: report.totalOrders }],
    [{ value: 'Total Units Sold', fontWeight: 'bold' }, { type: Number, value: report.totalUnitsSold }],
    [{ value: 'Total Sale Price (INR)', fontWeight: 'bold' }, { type: Number, value: report.totalSalePrice, format: '#,##0.00' }],
    [{ value: 'Total Purchase Price (INR)', fontWeight: 'bold' }, { type: Number, value: report.totalPurchasePrice, format: '#,##0.00' }],
    [{ value: 'Gross Profit (INR)', fontWeight: 'bold' }, { type: Number, value: report.grossProfit, format: '#,##0.00' }],
    [{ value: 'Profit Margin (%)', fontWeight: 'bold' }, { type: Number, value: report.profitMarginPercent }],
    [{ value: 'Returned & Restocked Units', fontWeight: 'bold' }, { type: Number, value: report.restockedReturns }],
    [{ value: 'Defective / Damaged Returns', fontWeight: 'bold' }, { type: Number, value: report.defectiveReturns }],
  ];

  const orderHeaders: Row = [
    headerCell('Order Date'),
    headerCell('Order ID'),
    headerCell('Customer'),
    headerCell('Phone'),
    headerCell('Items'),
    headerCell('Qty'),
    headerCell('Sale Price (INR)'),
    headerCell('Purchase Price (INR)'),
    headerCell('Profit (INR)'),
    headerCell('Payment'),
    headerCell('Status'),
  ];

  const orderRows: Row[] = report.orders.map((ord) => {
    const itemsText = ord.items
      .map((i) => `${i.title} [${i.sku}] x ${i.quantity}`)
      .join('; ');
    const profit = Number((ord.totalSalePrice - ord.totalPurchasePrice).toFixed(2));
    return [
      { value: sanitizeCell(ord.dateKey) },
      { value: sanitizeCell(ord.id) },
      { value: sanitizeCell(ord.customerName) },
      { value: sanitizeCell(ord.customerPhone) },
      { value: sanitizeCell(itemsText) },
      { type: Number, value: ord.totalQty },
      { type: Number, value: ord.totalSalePrice, format: '#,##0.00' },
      { type: Number, value: ord.totalPurchasePrice, format: '#,##0.00' },
      { type: Number, value: profit, format: '#,##0.00' },
      { value: sanitizeCell(ord.paymentMethod) },
      { value: sanitizeCell(ord.paymentStatus) },
    ];
  });

  const fileName = `SM-Aura-Report-${report.period}-${report.anchorDate}.xlsx`;
  await writeXlsxFile([
    {
      sheet: 'Summary',
      data: summaryData,
      columns: [{ width: 32 }, { width: 28 }],
    },
    {
      sheet: 'Orders Breakdown',
      data: [orderHeaders, ...orderRows],
      columns: [
        { width: 14 },
        { width: 14 },
        { width: 22 },
        { width: 16 },
        { width: 38 },
        { width: 8 },
        { width: 18 },
        { width: 20 },
        { width: 16 },
        { width: 14 },
        { width: 14 },
      ],
    },
  ]).toFile(fileName);

  return fileName;
}

export function exportInventoryReportToCsv(report: InventoryReport): string {
  const headers = [
    'Order Date',
    'Order ID',
    'Customer',
    'Phone',
    'Items',
    'Total Qty',
    'Total Sale Price (INR)',
    'Total Purchase Price (INR)',
    'Gross Profit (INR)',
    'Payment Method',
    'Payment Status',
  ];

  const rows = report.orders.map((ord) => {
    const itemsText = ord.items
      .map((i) => `${i.title} [${i.sku}] x ${i.quantity}`)
      .join('; ');
    const profit = Number((ord.totalSalePrice - ord.totalPurchasePrice).toFixed(2));
    return [
      ord.dateKey,
      ord.id,
      ord.customerName,
      ord.customerPhone,
      itemsText,
      ord.totalQty,
      ord.totalSalePrice.toFixed(2),
      ord.totalPurchasePrice.toFixed(2),
      profit.toFixed(2),
      ord.paymentMethod,
      ord.paymentStatus,
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  const summaryFooter = [
    '',
    '',
    'TOTAL SUMMARY',
    report.rangeLabel,
    `${report.totalOrders} orders`,
    String(report.totalUnitsSold),
    report.totalSalePrice.toFixed(2),
    report.totalPurchasePrice.toFixed(2),
    report.grossProfit.toFixed(2),
    `Restocked: ${report.restockedReturns}`,
    `Defective: ${report.defectiveReturns}`,
  ]
    .map(escapeCsvCell)
    .join(',');

  const csvContent = [headers.map(escapeCsvCell).join(','), ...rows, summaryFooter].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const fileName = `SM-Aura-Report-${report.period}-${report.anchorDate}.csv`;
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  return fileName;
}
