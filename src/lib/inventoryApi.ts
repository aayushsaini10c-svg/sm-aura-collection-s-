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
  resetEmailConfigured?: boolean;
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
  const contentType = res.headers.get('content-type') || '';
  if (!res.ok) {
    const errBody = contentType.includes('application/json')
      ? ((await res.json().catch(() => ({}))) as { error?: string })
      : {};
    throw new Error(errBody.error || `Admin server returned HTTP ${res.status}.`);
  }
  if (!contentType.includes('application/json')) {
    throw new Error('Admin server API is not responding with JSON on this deployment.');
  }
  return (await res.json()) as AdminStatus;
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
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error(
      `Admin login API returned HTTP ${res.status} (non-JSON response). Make sure the app is republished with its server running.`,
    );
  }
  const data = (await res.json().catch(() => ({}))) as {
    token?: string;
    adminEmail?: string;
    code?: string;
    error?: string;
  };
  if (!res.ok || !data.token || !data.adminEmail) {
    throw new Error(data.error || `Could not sign in as admin (HTTP ${res.status}).`);
  }
  setAdminToken(data.token);
  return { token: data.token, adminEmail: data.adminEmail };
}

export async function requestAdminPasswordReset(
  email: string,
): Promise<{ ok: boolean; message: string }> {
  const res = await fetch('/api/admin/forgot-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    message?: string;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Could not send reset code email right now.');
  }
  return {
    ok: Boolean(data.ok),
    message:
      data.message ||
      'If that email matches the registered admin account, a new login code has been sent.',
  };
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

function makeReportHeaderCell(value: string): CellObject {
  return {
    value,
    fontWeight: 'bold',
    backgroundColor: '#9C1B57',
    textColor: '#FFFFFF',
    align: 'left',
  };
}

function stockStatusLabel(p: InventoryProduct): string {
  if (p.stockQty === 0) return 'Out of Stock';
  if (p.stockQty <= p.lowStockThreshold) return 'Low Stock';
  return 'In Stock';
}

function buildStockSheetData(products: InventoryProduct[]): Row[] {
  const headers: Row = [
    makeReportHeaderCell('SKU'),
    makeReportHeaderCell('Product Name'),
    makeReportHeaderCell('Type'),
    makeReportHeaderCell('Color'),
    makeReportHeaderCell('Stock Qty'),
    makeReportHeaderCell('Low Alert'),
    makeReportHeaderCell('Status'),
    makeReportHeaderCell('Purchase Price (INR)'),
    makeReportHeaderCell('Sale Price (INR)'),
    makeReportHeaderCell('Stock Cost Value (INR)'),
    makeReportHeaderCell('Stock Sale Value (INR)'),
    makeReportHeaderCell('Defective Logged'),
  ];

  const rows: Row[] = products.map((p) => [
    { value: sanitizeCell(p.sku) },
    { value: sanitizeCell(p.title) },
    { value: sanitizeCell(p.productType) },
    { value: sanitizeCell(p.color) },
    { type: Number, value: p.stockQty },
    { type: Number, value: p.lowStockThreshold },
    { value: stockStatusLabel(p) },
    { type: Number, value: p.purchasePrice, format: '#,##0.00' },
    { type: Number, value: p.price, format: '#,##0.00' },
    { type: Number, value: Number((p.purchasePrice * p.stockQty).toFixed(2)), format: '#,##0.00' },
    { type: Number, value: Number((p.price * p.stockQty).toFixed(2)), format: '#,##0.00' },
    { type: Number, value: p.defectiveCount || 0 },
  ]);

  return [headers, ...rows];
}

function buildReturnsSheetData(returns: ReturnRecord[]): Row[] {
  const headers: Row = [
    makeReportHeaderCell('Return Ref'),
    makeReportHeaderCell('Date'),
    makeReportHeaderCell('Order ID'),
    makeReportHeaderCell('SKU'),
    makeReportHeaderCell('Product Name'),
    makeReportHeaderCell('Qty'),
    makeReportHeaderCell('Condition'),
    makeReportHeaderCell('Remarks / Return Condition'),
    makeReportHeaderCell('Recorded By'),
  ];

  const rows: Row[] = returns.map((r) => [
    { value: sanitizeCell(r.id) },
    { value: sanitizeCell(r.recordedAt.slice(0, 10)) },
    { value: sanitizeCell(r.orderId || '—') },
    { value: sanitizeCell(r.sku) },
    { value: sanitizeCell(r.productTitle) },
    { type: Number, value: r.quantity },
    { value: r.condition === 'defective' ? 'Defective (Not Restocked)' : 'Restocked' },
    { value: sanitizeCell(r.remarks) },
    { value: sanitizeCell(r.recordedBy) },
  ]);

  return [headers, ...rows];
}

function triggerCsvDownload(csvContent: string, fileName: string): string {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  return fileName;
}

function todayStamp(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export async function exportStockReportToExcel(products: InventoryProduct[]): Promise<string> {
  const fileName = `SM-Aura-Stock-Report-${todayStamp()}.xlsx`;
  await writeXlsxFile([
    {
      sheet: 'Current Stock',
      data: buildStockSheetData(products),
      columns: [
        { width: 12 },
        { width: 34 },
        { width: 16 },
        { width: 12 },
        { width: 10 },
        { width: 10 },
        { width: 14 },
        { width: 18 },
        { width: 16 },
        { width: 20 },
        { width: 20 },
        { width: 15 },
      ],
    },
  ]).toFile(fileName);
  return fileName;
}

export function exportStockReportToCsv(products: InventoryProduct[]): string {
  const headers = [
    'SKU',
    'Product Name',
    'Type',
    'Color',
    'Stock Qty',
    'Low Alert',
    'Status',
    'Purchase Price (INR)',
    'Sale Price (INR)',
    'Stock Cost Value (INR)',
    'Stock Sale Value (INR)',
    'Defective Logged',
  ];
  const rows = products.map((p) =>
    [
      p.sku,
      p.title,
      p.productType,
      p.color,
      p.stockQty,
      p.lowStockThreshold,
      stockStatusLabel(p),
      p.purchasePrice.toFixed(2),
      p.price.toFixed(2),
      (p.purchasePrice * p.stockQty).toFixed(2),
      (p.price * p.stockQty).toFixed(2),
      p.defectiveCount || 0,
    ]
      .map(escapeCsvCell)
      .join(','),
  );
  return triggerCsvDownload(
    [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n'),
    `SM-Aura-Stock-Report-${todayStamp()}.csv`,
  );
}

export async function exportReturnsReportToExcel(returns: ReturnRecord[]): Promise<string> {
  const fileName = `SM-Aura-Returns-Report-${todayStamp()}.xlsx`;
  await writeXlsxFile([
    {
      sheet: 'Returns & Defective',
      data: buildReturnsSheetData(returns),
      columns: [
        { width: 14 },
        { width: 14 },
        { width: 14 },
        { width: 12 },
        { width: 32 },
        { width: 8 },
        { width: 24 },
        { width: 38 },
        { width: 24 },
      ],
    },
  ]).toFile(fileName);
  return fileName;
}

export function exportReturnsReportToCsv(returns: ReturnRecord[]): string {
  const headers = [
    'Return Ref',
    'Date',
    'Order ID',
    'SKU',
    'Product Name',
    'Qty',
    'Condition',
    'Remarks / Return Condition',
    'Recorded By',
  ];
  const rows = returns.map((r) =>
    [
      r.id,
      r.recordedAt.slice(0, 10),
      r.orderId || '',
      r.sku,
      r.productTitle,
      r.quantity,
      r.condition === 'defective' ? 'Defective (Not Restocked)' : 'Restocked',
      r.remarks,
      r.recordedBy,
    ]
      .map(escapeCsvCell)
      .join(','),
  );
  return triggerCsvDownload(
    [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n'),
    `SM-Aura-Returns-Report-${todayStamp()}.csv`,
  );
}

export async function exportFullInventoryToExcel(
  products: InventoryProduct[],
  orders: InventoryOrderLedgerEntry[],
  returns: ReturnRecord[],
): Promise<string> {
  const totalUnits = products.reduce((sum, p) => sum + p.stockQty, 0);
  const lowCount = products.filter(
    (p) => p.stockQty > 0 && p.stockQty <= p.lowStockThreshold,
  ).length;
  const outCount = products.filter((p) => p.stockQty === 0).length;
  const defectiveTotal = products.reduce((sum, p) => sum + (p.defectiveCount || 0), 0);
  const stockCostValue = Number(
    products.reduce((sum, p) => sum + p.purchasePrice * p.stockQty, 0).toFixed(2),
  );
  const stockSaleValue = Number(
    products.reduce((sum, p) => sum + p.price * p.stockQty, 0).toFixed(2),
  );
  const totalOrderRevenue = Number(
    orders.reduce((sum, o) => sum + o.totalSalePrice, 0).toFixed(2),
  );
  const totalOrderCost = Number(
    orders.reduce((sum, o) => sum + o.totalPurchasePrice, 0).toFixed(2),
  );

  const summaryRows: Row[] = [
    [makeReportHeaderCell('Inventory Overview Metric'), makeReportHeaderCell('Value')],
    [{ value: 'Generated On', fontWeight: 'bold' }, { value: todayStamp() }],
    [{ value: 'Total SKUs', fontWeight: 'bold' }, { type: Number, value: products.length }],
    [{ value: 'Total Sellable Units in Stock', fontWeight: 'bold' }, { type: Number, value: totalUnits }],
    [{ value: 'Low-Stock Items', fontWeight: 'bold' }, { type: Number, value: lowCount }],
    [{ value: 'Out-of-Stock Items', fontWeight: 'bold' }, { type: Number, value: outCount }],
    [{ value: 'Total Defective Units Logged', fontWeight: 'bold' }, { type: Number, value: defectiveTotal }],
    [{ value: 'Stock Value at Purchase Cost (INR)', fontWeight: 'bold' }, { type: Number, value: stockCostValue, format: '#,##0.00' }],
    [{ value: 'Stock Value at Sale Price (INR)', fontWeight: 'bold' }, { type: Number, value: stockSaleValue, format: '#,##0.00' }],
    [{ value: 'Total Recorded Orders', fontWeight: 'bold' }, { type: Number, value: orders.length }],
    [{ value: 'Total Sales Revenue (INR)', fontWeight: 'bold' }, { type: Number, value: totalOrderRevenue, format: '#,##0.00' }],
    [{ value: 'Total Cost of Goods Sold (INR)', fontWeight: 'bold' }, { type: Number, value: totalOrderCost, format: '#,##0.00' }],
    [{ value: 'Total Gross Profit (INR)', fontWeight: 'bold' }, { type: Number, value: Number((totalOrderRevenue - totalOrderCost).toFixed(2)), format: '#,##0.00' }],
  ];

  const orderHeaders: Row = [
    makeReportHeaderCell('Order Date'),
    makeReportHeaderCell('Order ID'),
    makeReportHeaderCell('Customer'),
    makeReportHeaderCell('Phone'),
    makeReportHeaderCell('Items'),
    makeReportHeaderCell('Qty'),
    makeReportHeaderCell('Sale Price (INR)'),
    makeReportHeaderCell('Purchase Price (INR)'),
    makeReportHeaderCell('Profit (INR)'),
    makeReportHeaderCell('Payment'),
    makeReportHeaderCell('Status'),
  ];

  const orderRows: Row[] = orders.map((ord) => {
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

  const fileName = `SM-Aura-Complete-Inventory-Report-${todayStamp()}.xlsx`;
  await writeXlsxFile([
    {
      sheet: 'Summary',
      data: summaryRows,
      columns: [{ width: 38 }, { width: 24 }],
    },
    {
      sheet: 'Current Stock',
      data: buildStockSheetData(products),
      columns: [
        { width: 12 },
        { width: 34 },
        { width: 16 },
        { width: 12 },
        { width: 10 },
        { width: 10 },
        { width: 14 },
        { width: 18 },
        { width: 16 },
        { width: 20 },
        { width: 20 },
        { width: 15 },
      ],
    },
    {
      sheet: 'Orders Ledger',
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
    {
      sheet: 'Returns & Defective',
      data: buildReturnsSheetData(returns),
      columns: [
        { width: 14 },
        { width: 14 },
        { width: 14 },
        { width: 12 },
        { width: 32 },
        { width: 8 },
        { width: 24 },
        { width: 38 },
        { width: 24 },
      ],
    },
  ]).toFile(fileName);

  return fileName;
}

