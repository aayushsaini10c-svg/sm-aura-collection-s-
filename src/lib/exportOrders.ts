import writeXlsxFile, { type CellObject, type Row } from 'write-excel-file/browser';
import type { OrderRecord } from '../types';

export type OrderSortDirection = 'desc' | 'asc';

export const EXCEL_HEADERS = [
  'Order Date',
  'Order Time',
  'Order ID',
  'Customer Name',
  'Phone No.',
  'Email ID',
  'Items Ordered',
  'Total Qty',
  'Address',
  'City',
  'State',
  'Pincode',
  'Payment Method',
  'Payment Status',
  'Subtotal (INR)',
  'Savings (INR)',
  'Total (INR)',
  'Gift Note',
];

function sanitizeSpreadsheetText(value: string): string {
  const str = String(value ?? '').replace(/[\r\n]+/g, ' ').trim();
  // Prevent spreadsheet formula injection if customer input starts with =, +, -, @, or tab
  if (/^[=+\-@\t]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export function getOrderTimestamp(order: OrderRecord): number {
  if (order.createdAtIso) {
    const t = Date.parse(order.createdAtIso);
    if (!Number.isNaN(t)) return t;
  }
  const parsed = Date.parse(order.date);
  if (!Number.isNaN(parsed)) return parsed;
  return 0;
}

export function getOrderDateKey(order: OrderRecord): string {
  if (order.createdAtIso) {
    const d = new Date(order.createdAtIso);
    if (!Number.isNaN(d.getTime())) {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    }
  }
  const d = new Date(order.date);
  if (!Number.isNaN(d.getTime())) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  return order.date || 'Unknown';
}

export function formatReadableDate(dateKey: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return dateKey;
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function sortOrdersByDate(
  orders: OrderRecord[],
  direction: OrderSortDirection = 'desc',
): OrderRecord[] {
  return [...orders].sort((a, b) => {
    const diff = getOrderTimestamp(b) - getOrderTimestamp(a);
    return direction === 'desc' ? diff : -diff;
  });
}

export function filterOrdersByDateRange(
  orders: OrderRecord[],
  fromDate: string,
  toDate: string,
): OrderRecord[] {
  return orders.filter((order) => {
    const key = getOrderDateKey(order);
    if (fromDate && key < fromDate) return false;
    if (toDate && key > toDate) return false;
    return true;
  });
}

export function formatItemsOrdered(order: OrderRecord): string {
  return order.items
    .map((item) => {
      const variant = item.variantLabel ? ` (${item.variantLabel})` : '';
      return `${item.title}${variant} x ${item.quantity}`;
    })
    .join('; ');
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

function todayStamp(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export async function exportOrdersToExcel(
  orders: OrderRecord[],
  options?: {
    sortDir?: OrderSortDirection;
    fromDate?: string;
    toDate?: string;
  },
): Promise<string> {
  const sortDir = options?.sortDir ?? 'desc';
  const filtered = filterOrdersByDateRange(
    orders,
    options?.fromDate ?? '',
    options?.toDate ?? '',
  );
  const sorted = sortOrdersByDate(filtered, sortDir);

  const rangeSuffix =
    options?.fromDate || options?.toDate
      ? `${options.fromDate || 'start'}-to-${options.toDate || todayStamp()}`
      : todayStamp();
  const fileName = `SM-Aura-Customer-Orders-${rangeSuffix}.xlsx`;

  // Sheet 1: Customer Orders sorted by Date
  const ordersHeaderRow: Row = EXCEL_HEADERS.map(
    (label): CellObject => ({
      value: label,
      type: String,
      fontWeight: 'bold',
      backgroundColor: '#9C1B57',
      textColor: '#FFFFFF',
      align: 'left',
      alignVertical: 'center',
      height: 24,
    }),
  );

  const ordersDataRows: Row[] = sorted.map((order) => {
    const qty = order.items.reduce((sum, item) => sum + item.quantity, 0);
    return [
      { value: sanitizeSpreadsheetText(formatReadableDate(getOrderDateKey(order))), type: String },
      { value: sanitizeSpreadsheetText(getOrderTime(order)), type: String },
      { value: sanitizeSpreadsheetText(order.id), type: String },
      { value: sanitizeSpreadsheetText(order.customer.name), type: String },
      { value: sanitizeSpreadsheetText(order.customer.phone), type: String },
      { value: sanitizeSpreadsheetText(order.customer.email), type: String },
      { value: sanitizeSpreadsheetText(formatItemsOrdered(order)), type: String, wrap: true },
      { value: qty, type: Number, align: 'center' },
      { value: sanitizeSpreadsheetText(order.customer.address), type: String, wrap: true },
      { value: sanitizeSpreadsheetText(order.customer.city), type: String },
      { value: sanitizeSpreadsheetText(order.customer.state), type: String },
      { value: sanitizeSpreadsheetText(order.customer.pincode), type: String },
      { value: sanitizeSpreadsheetText(formatPaymentMethod(order)), type: String },
      { value: sanitizeSpreadsheetText(formatPaymentStatus(order)), type: String },
      { value: Number(order.subtotal.toFixed(2)), type: Number, format: '#,##0.00' },
      { value: Number(order.discount.toFixed(2)), type: Number, format: '#,##0.00' },
      { value: Number(order.total.toFixed(2)), type: Number, format: '#,##0.00' },
      { value: sanitizeSpreadsheetText(order.giftMessage ?? ''), type: String, wrap: true },
    ];
  });

  // Sheet 2: Daily Summary grouped by Date
  const byDate = new Map<string, { ordersCount: number; itemsQty: number; revenue: number }>();
  for (const order of sorted) {
    const key = getOrderDateKey(order);
    const current = byDate.get(key) ?? { ordersCount: 0, itemsQty: 0, revenue: 0 };
    const qty = order.items.reduce((sum, item) => sum + item.quantity, 0);
    byDate.set(key, {
      ordersCount: current.ordersCount + 1,
      itemsQty: current.itemsQty + qty,
      revenue: current.revenue + order.total,
    });
  }

  const summaryKeys = Array.from(byDate.keys()).sort((a, b) =>
    sortDir === 'desc' ? b.localeCompare(a) : a.localeCompare(b),
  );

  const summaryHeaderRow: Row = [
    'Date',
    'Orders Count',
    'Total Items Qty',
    'Total Sales (INR)',
  ].map(
    (label): CellObject => ({
      value: label,
      type: String,
      fontWeight: 'bold',
      backgroundColor: '#7A1E46',
      textColor: '#FFFFFF',
      align: 'left',
      alignVertical: 'center',
      height: 24,
    }),
  );

  let grandOrders = 0;
  let grandQty = 0;
  let grandRevenue = 0;

  const summaryRows: Row[] = summaryKeys.map((dateKey) => {
    const stats = byDate.get(dateKey)!;
    grandOrders += stats.ordersCount;
    grandQty += stats.itemsQty;
    grandRevenue += stats.revenue;
    return [
      { value: sanitizeSpreadsheetText(formatReadableDate(dateKey)), type: String },
      { value: stats.ordersCount, type: Number, align: 'center' },
      { value: stats.itemsQty, type: Number, align: 'center' },
      { value: Number(stats.revenue.toFixed(2)), type: Number, format: '#,##0.00' },
    ];
  });

  const grandTotalRow: Row = [
    { value: 'GRAND TOTAL', type: String, fontWeight: 'bold', backgroundColor: '#FFF5F8' },
    { value: grandOrders, type: Number, fontWeight: 'bold', align: 'center', backgroundColor: '#FFF5F8' },
    { value: grandQty, type: Number, fontWeight: 'bold', align: 'center', backgroundColor: '#FFF5F8' },
    {
      value: Number(grandRevenue.toFixed(2)),
      type: Number,
      fontWeight: 'bold',
      format: '#,##0.00',
      backgroundColor: '#FFF5F8',
    },
  ];

  await writeXlsxFile([
    {
      sheet: 'Customer Orders',
      data: [ordersHeaderRow, ...ordersDataRows],
      columns: [
        { width: 14 }, // Date
        { width: 11 }, // Time
        { width: 16 }, // Order ID
        { width: 22 }, // Customer Name
        { width: 16 }, // Phone No.
        { width: 28 }, // Email ID
        { width: 40 }, // Items Ordered
        { width: 10 }, // Total Qty
        { width: 30 }, // Address
        { width: 16 }, // City
        { width: 16 }, // State
        { width: 11 }, // Pincode
        { width: 18 }, // Payment Method
        { width: 14 }, // Payment Status
        { width: 14 }, // Subtotal
        { width: 13 }, // Savings
        { width: 14 }, // Total
        { width: 24 }, // Gift Note
      ],
    },
    {
      sheet: 'Daily Summary',
      data: [summaryHeaderRow, ...summaryRows, grandTotalRow],
      columns: [
        { width: 18 },
        { width: 15 },
        { width: 16 },
        { width: 18 },
      ],
    },
  ]).toFile(fileName);

  return fileName;
}

function escapeCsvCell(value: string | number): string {
  const safe = typeof value === 'number' ? String(value) : sanitizeSpreadsheetText(value);
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function exportOrdersToCsv(
  orders: OrderRecord[],
  options?: {
    sortDir?: OrderSortDirection;
    fromDate?: string;
    toDate?: string;
  },
): string {
  const sortDir = options?.sortDir ?? 'desc';
  const filtered = filterOrdersByDateRange(
    orders,
    options?.fromDate ?? '',
    options?.toDate ?? '',
  );
  const sorted = sortOrdersByDate(filtered, sortDir);

  const rangeSuffix =
    options?.fromDate || options?.toDate
      ? `${options.fromDate || 'start'}-to-${options.toDate || todayStamp()}`
      : todayStamp();
  const fileName = `SM-Aura-Customer-Orders-${rangeSuffix}.csv`;

  const lines = [
    EXCEL_HEADERS.map(escapeCsvCell).join(','),
    ...sorted.map((order) => {
      const qty = order.items.reduce((sum, item) => sum + item.quantity, 0);
      return [
        formatReadableDate(getOrderDateKey(order)),
        getOrderTime(order),
        order.id,
        order.customer.name,
        order.customer.phone,
        order.customer.email,
        formatItemsOrdered(order),
        qty,
        order.customer.address,
        order.customer.city,
        order.customer.state,
        order.customer.pincode,
        formatPaymentMethod(order),
        formatPaymentStatus(order),
        order.subtotal.toFixed(2),
        order.discount.toFixed(2),
        order.total.toFixed(2),
        order.giftMessage ?? '',
      ]
        .map(escapeCsvCell)
        .join(',');
    }),
  ];

  // Include UTF-8 BOM so Microsoft Excel detects characters cleanly
  const csvContent = `\uFEFF${lines.join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  return fileName;
}
