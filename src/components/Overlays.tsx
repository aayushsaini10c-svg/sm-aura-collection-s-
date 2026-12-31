import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Calendar,
  Download,
  FileSpreadsheet,
  Heart,
  LayoutList,
  Mail,
  Package,
  Phone,
  Search,
  ShoppingBag,
  Table2,
  User as UserIcon,
  X,
} from 'lucide-react';
import { INFO_MODALS, MOST_SEARCHES, PRODUCTS } from '../data/catalog';
import {
  exportOrdersToCsv,
  exportOrdersToExcel,
  filterOrdersByDateRange,
  formatItemsOrdered,
  formatReadableDate,
  getOrderDateKey,
  sortOrdersByDate,
  type OrderSortDirection,
} from '../lib/exportOrders';
import type { OrderRecord, Product } from '../types';

/* ---------------- Search Overlay ---------------- */
interface SearchOverlayProps {
  open: boolean;
  products?: Product[];
  onClose: () => void;
  onSelectProduct: (product: Product) => void;
  onApplySearch: (term: string) => void;
}

export function SearchOverlay({
  open,
  products = PRODUCTS,
  onClose,
  onSelectProduct,
  onApplySearch,
}: SearchOverlayProps) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const trimmed = query.trim().toLowerCase();
  const matches = trimmed
    ? products.filter(
        (p) =>
          p.title.toLowerCase().includes(trimmed) ||
          p.color.toLowerCase().includes(trimmed) ||
          p.productType.toLowerCase().includes(trimmed) ||
          p.collections.some((c) => c.toLowerCase().includes(trimmed)) ||
          p.occasions.some((o) => o.toLowerCase().includes(trimmed)),
      ).slice(0, 6)
    : products.slice(0, 4);

  return (
    <div className="fixed inset-0 z-50 flex flex-col">
      <div className="fixed inset-0 bg-black/45 animate-fade-in" onClick={onClose} />
      <div className="relative z-10 bg-white w-full border-b border-[#EAE4DD] shadow-2xl animate-fade-in">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-5 sm:py-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (query.trim()) {
                onApplySearch(query.trim());
                onClose();
              }
            }}
            className="flex items-center gap-3 border-b-2 border-[#9C1B57] pb-2.5"
          >
            <Search className="w-5 h-5 text-[#9C1B57] shrink-0" />
            <input
              autoFocus
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search necklaces, evil eye, rose gold, infinity, bracelets..."
              className="flex-1 text-base sm:text-lg text-[#222] placeholder:text-[#999] focus:outline-none bg-transparent"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="text-xs text-[#777] hover:text-[#222] cursor-pointer"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              aria-label="Close search"
              onClick={onClose}
              className="p-1 text-[#555] hover:text-[#111] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </form>

          {/* Popular searches */}
          <div className="flex flex-wrap gap-2 mt-4">
            {MOST_SEARCHES.slice(0, 8).map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => {
                  onApplySearch(term);
                  onClose();
                }}
                className="px-3 py-1 rounded-full bg-[#FAF6F4] hover:bg-[#FFF5F8] border border-[#ECE4DF] hover:border-[#F2BFD2] text-xs text-[#444] cursor-pointer transition-colors"
              >
                {term}
              </button>
            ))}
          </div>

          {/* Instant Preview Results */}
          <div className="mt-5">
            <p className="text-xs font-medium text-[#777] mb-3">
              {trimmed ? `Results for “${query}”` : 'Popular Gifts'}
            </p>
            {matches.length === 0 ? (
              <p className="text-sm text-[#666] py-4">
                No exact matches found. Try searching “Heart”, “Infinity”, “Evil Eye”, or “Silver”.
              </p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                {matches.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      onSelectProduct(p);
                      onClose();
                    }}
                    className="text-left group cursor-pointer"
                  >
                    <div className="aspect-square rounded-lg overflow-hidden border border-[#E4D3B3] bg-[#FAF8F5] mb-1.5">
                      <img
                        src={p.image}
                        alt={p.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        referrerPolicy="no-referrer"
                      />
                    </div>
                    <p className="text-xs text-[#222] line-clamp-1 group-hover:text-[#9C1B57]">
                      {p.title}
                    </p>
                    <p className="text-xs font-semibold text-[#111] tabular-nums">
                      ₹ {p.price.toLocaleString('en-IN')}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------------- Info Modal (Policies / About / Blogs / Collab) ---------------- */
interface InfoModalProps {
  modalKey: string | null;
  onClose: () => void;
}

export function InfoModal({ modalKey, onClose }: InfoModalProps) {
  useEffect(() => {
    if (!modalKey) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modalKey, onClose]);

  if (!modalKey) return null;
  const info = INFO_MODALS[modalKey] ?? INFO_MODALS['About Us'];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/45 animate-fade-in" onClick={onClose} />
      <div className="relative z-10 w-full max-w-lg bg-white rounded-2xl p-6 sm:p-7 shadow-2xl animate-fade-up">
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 text-[#666] hover:text-[#111] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
        <h3 className="font-serif text-3xl text-[#1E1E1E] pr-8">{info.title}</h3>
        {info.subtitle && (
          <p className="text-xs font-medium text-[#9C1B57] mt-1">{info.subtitle}</p>
        )}
        <div className="mt-4 space-y-3 text-sm leading-relaxed text-[#4A4A4A]">
          {info.paragraphs.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="mt-6 px-6 py-2 rounded-full border border-[#F2BFD2] bg-[#FFF5F8] hover:bg-[#FCE4EC] text-[#9C1B57] text-xs font-semibold cursor-pointer"
        >
          Close
        </button>
      </div>
    </div>
  );
}

/* ---------------- Wishlist Drawer ---------------- */
interface WishlistDrawerProps {
  open: boolean;
  products?: Product[];
  productIds: string[];
  onClose: () => void;
  onRemove: (id: string) => void;
  onAddToCart: (product: Product) => void;
  onSelectProduct: (product: Product) => void;
}

export function WishlistDrawer({
  open,
  products = PRODUCTS,
  productIds,
  onClose,
  onRemove,
  onAddToCart,
  onSelectProduct,
}: WishlistDrawerProps) {
  if (!open) return null;
  const saved = products.filter((p) => productIds.includes(p.id));

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="fixed inset-0 bg-black/45 animate-fade-in" onClick={onClose} />
      <aside className="relative z-10 w-full max-w-sm bg-white h-full flex flex-col shadow-2xl animate-slide-in-right">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#EFEAE4]">
          <div className="flex items-center gap-2">
            <Heart className="w-5 h-5 text-[#E91E73]" />
            <h2 className="font-serif text-2xl text-[#222]">Saved Wishlist</h2>
          </div>
          <button
            type="button"
            aria-label="Close wishlist"
            onClick={onClose}
            className="p-1.5 text-[#555] hover:text-[#111] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {saved.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center">
              <Heart className="w-10 h-10 text-[#F2BFD2] mb-3" strokeWidth={1.5} />
              <p className="font-serif text-xl text-[#222]">No saved items yet</p>
              <p className="text-xs text-[#666] mt-1">
                Tap the heart icon on any piece to save your favorites for later.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {saved.map((p) => (
                <div key={p.id} className="flex gap-3 pb-4 border-b border-[#EFEAE4]">
                  <img
                    src={p.image}
                    alt={p.title}
                    onClick={() => {
                      onSelectProduct(p);
                      onClose();
                    }}
                    className="w-20 h-20 rounded-lg object-cover border border-[#E4D3B3] cursor-pointer shrink-0"
                    referrerPolicy="no-referrer"
                  />
                  <div className="flex-1 min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectProduct(p);
                        onClose();
                      }}
                      className="text-left text-xs font-medium text-[#222] line-clamp-2 hover:text-[#9C1B57] cursor-pointer"
                    >
                      {p.title}
                    </button>
                    <p className="text-sm font-semibold text-[#111] mt-1 tabular-nums">
                      ₹ {p.price.toLocaleString('en-IN')}
                    </p>
                    <div className="flex items-center gap-2 mt-2">
                      {p.inStock && (
                        <button
                          type="button"
                          onClick={() => onAddToCart(p)}
                          className="inline-flex items-center gap-1 px-3 py-1 rounded-full border border-[#F2BFD2] bg-[#FFF5F8] text-[11px] font-medium text-[#9C1B57] cursor-pointer"
                        >
                          <ShoppingBag className="w-3 h-3" /> Add
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onRemove(p.id)}
                        className="text-[11px] text-[#888] hover:text-[#E91E73] cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}

/* ---------------- Orders Drawer ---------------- */
interface OrdersDrawerProps {
  open: boolean;
  orders: OrderRecord[];
  autoExcelSync?: boolean;
  lastUpdated?: string | null;
  onToggleAutoExcelSync?: (enabled: boolean) => void;
  onClose: () => void;
  onEmailOrder?: (order: OrderRecord) => void;
}

type OrdersViewMode = 'sheet' | 'cards';

function formatLastUpdated(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function OrdersDrawer({
  open,
  orders,
  autoExcelSync = true,
  lastUpdated = null,
  onToggleAutoExcelSync,
  onClose,
  onEmailOrder,
}: OrdersDrawerProps) {
  const [exporting, setExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<OrderSortDirection>('desc');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [viewMode, setViewMode] = useState<OrdersViewMode>('sheet');

  useEffect(() => {
    if (!open) setExportNotice(null);
  }, [open]);

  const visibleOrders = useMemo(() => {
    const filtered = filterOrdersByDateRange(orders, fromDate, toDate);
    return sortOrdersByDate(filtered, sortDir);
  }, [orders, fromDate, toDate, sortDir]);

  const groupedOrders = useMemo(() => {
    const groups: Array<{ dateKey: string; orders: OrderRecord[] }> = [];
    for (const order of visibleOrders) {
      const key = getOrderDateKey(order);
      const existing = groups.find((g) => g.dateKey === key);
      if (existing) {
        existing.orders.push(order);
      } else {
        groups.push({ dateKey: key, orders: [order] });
      }
    }
    return groups;
  }, [visibleOrders]);

  const totals = useMemo(() => {
    let totalQty = 0;
    let totalAmount = 0;
    for (const ord of visibleOrders) {
      totalQty += ord.items.reduce((sum, item) => sum + item.quantity, 0);
      totalAmount += ord.total;
    }
    return { totalQty, totalAmount };
  }, [visibleOrders]);

  if (!open) return null;

  const hasDateFilter = Boolean(fromDate || toDate);
  const formattedUpdated = formatLastUpdated(lastUpdated);

  const handleExportExcel = async () => {
    if (visibleOrders.length === 0) return;
    setExporting(true);
    setExportNotice(null);
    try {
      const fileName = await exportOrdersToExcel(orders, { sortDir, fromDate, toDate });
      setExportNotice(`Downloaded ${fileName}`);
    } catch {
      setExportNotice('Could not generate Excel file. Please try CSV export.');
    } finally {
      setExporting(false);
    }
  };

  const handleExportCsv = () => {
    if (visibleOrders.length === 0) return;
    const fileName = exportOrdersToCsv(orders, { sortDir, fromDate, toDate });
    setExportNotice(`Downloaded ${fileName}`);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="fixed inset-0 bg-black/45 animate-fade-in" onClick={onClose} />
      <aside className="relative z-10 w-full max-w-2xl bg-white h-full flex flex-col shadow-2xl animate-slide-in-right">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#EFEAE4]">
          <div className="flex items-center gap-2 min-w-0">
            <Package className="w-5 h-5 text-[#9C1B57] shrink-0" />
            <div className="min-w-0">
              <h2 className="font-serif text-2xl text-[#222] leading-tight">
                Customer Orders {orders.length > 0 ? `(${orders.length})` : ''}
              </h2>
              <p className="text-[11px] text-[#777] truncate">
                {autoExcelSync ? 'Auto-update ON' : 'Auto-update OFF'}
                {formattedUpdated ? ` · Updated ${formattedUpdated}` : ' · Sorted by date'}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close orders"
            onClick={onClose}
            className="p-1.5 text-[#555] hover:text-[#111] cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Auto-Update Excel & Date Filter Toolbar */}
        <div className="px-5 py-3 bg-[#FCF8F9] border-b border-[#EFEAE4] space-y-2.5">
          {/* Auto-update toggle row */}
          {onToggleAutoExcelSync && (
            <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-white border border-[#EDE3E7]">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#222]">
                  Auto-update Excel (.xlsx) on every new order
                </p>
                <p className="text-[10.5px] text-[#777]">
                  Includes Customer Orders &amp; Daily Summary sheets sorted by date.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={autoExcelSync}
                aria-label="Toggle automatic Excel download on new order"
                onClick={() => onToggleAutoExcelSync(!autoExcelSync)}
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                  autoExcelSync ? 'bg-[#15803D]' : 'bg-[#D1C7C2]'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                    autoExcelSync ? 'translate-x-5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>
          )}

          {/* Date filter & Sort row */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 text-[11px] text-[#555]">
              <Calendar className="w-3.5 h-3.5 text-[#9C1B57] shrink-0" />
              <label htmlFor="orders-from-date" className="sr-only">
                From date
              </label>
              <input
                id="orders-from-date"
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                aria-label="From date"
                className="px-2 py-1 rounded-lg border border-[#DDD1CA] bg-white text-[11px] text-[#333] focus:outline-none focus:border-[#9C1B57]"
              />
              <span className="text-[#888]">to</span>
              <label htmlFor="orders-to-date" className="sr-only">
                To date
              </label>
              <input
                id="orders-to-date"
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                aria-label="To date"
                className="px-2 py-1 rounded-lg border border-[#DDD1CA] bg-white text-[11px] text-[#333] focus:outline-none focus:border-[#9C1B57]"
              />
              {hasDateFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setFromDate('');
                    setToDate('');
                  }}
                  className="text-[11px] font-medium text-[#9C1B57] hover:underline cursor-pointer px-1"
                >
                  Clear
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 ml-auto">
              <button
                type="button"
                onClick={() => setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DDD1CA] bg-white hover:bg-[#FFF5F8] text-[11px] font-medium text-[#333] cursor-pointer transition-colors"
                title="Toggle sort by order date"
              >
                <ArrowUpDown className="w-3 h-3 text-[#9C1B57]" />
                {sortDir === 'desc' ? 'Newest' : 'Oldest'}
              </button>

              <div className="inline-flex rounded-lg border border-[#DDD1CA] bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode('sheet')}
                  aria-label="Live Sheet view"
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                    viewMode === 'sheet'
                      ? 'bg-[#9C1B57] text-white'
                      : 'text-[#555] hover:text-[#222]'
                  }`}
                >
                  <Table2 className="w-3 h-3" />
                  Sheet
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('cards')}
                  aria-label="Cards view"
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                    viewMode === 'cards'
                      ? 'bg-[#9C1B57] text-white'
                      : 'text-[#555] hover:text-[#222]'
                  }`}
                >
                  <LayoutList className="w-3 h-3" />
                  Cards
                </button>
              </div>
            </div>
          </div>

          {/* Download Buttons */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={visibleOrders.length === 0 || exporting}
              onClick={() => void handleExportExcel()}
              className="flex-1 py-2 px-3 rounded-full bg-[#15803D] hover:bg-[#166534] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              {exporting
                ? 'Preparing Excel...'
                : `Download Excel (.xlsx)${visibleOrders.length > 0 ? ` (${visibleOrders.length})` : ''}`}
            </button>
            <button
              type="button"
              disabled={visibleOrders.length === 0}
              onClick={handleExportCsv}
              className="py-2 px-3.5 rounded-full border border-[#D8C5BC] bg-white hover:bg-[#FFF5F8] disabled:opacity-45 disabled:cursor-not-allowed text-[#333] text-xs font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
          </div>
          {exportNotice ? (
            <p className="text-[11px] font-medium text-[#15803D]">{exportNotice}</p>
          ) : (
            <p className="text-[11px] text-[#777]">
              Columns: Date, Time, Order ID, Name, Phone, Email, Items, Qty, Address, Payment, Total &amp; Gift Note.
            </p>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {orders.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-10 px-4">
              <FileSpreadsheet className="w-11 h-11 text-[#E4B8C9] mb-3" strokeWidth={1.4} />
              <p className="font-serif text-2xl text-[#222]">No customer orders yet</p>
              <p className="text-xs text-[#666] mt-1.5 max-w-xs leading-relaxed">
                Every new order—with date, customer name, phone number, email ID, address, and ordered products—automatically updates this sheet and downloads your Excel workbook when auto-update is ON.
              </p>
            </div>
          ) : visibleOrders.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-10 px-4">
              <Calendar className="w-10 h-10 text-[#E4B8C9] mb-3" strokeWidth={1.4} />
              <p className="font-serif text-xl text-[#222]">No orders in this date range</p>
              <p className="text-xs text-[#666] mt-1">
                Adjust or clear the date filter to view all {orders.length} recorded order
                {orders.length === 1 ? '' : 's'}.
              </p>
              <button
                type="button"
                onClick={() => {
                  setFromDate('');
                  setToDate('');
                }}
                className="mt-4 px-4 py-1.5 rounded-full border border-[#F2BFD2] bg-[#FFF5F8] text-xs font-semibold text-[#9C1B57] cursor-pointer"
              >
                Show All Orders
              </button>
            </div>
          ) : viewMode === 'sheet' ? (
            <div className="rounded-xl border border-[#E4D3B3] overflow-hidden bg-white">
              <div className="overflow-x-auto">
                <table className="min-w-[780px] w-full text-left border-collapse text-[11.5px]">
                  <thead>
                    <tr className="bg-[#9C1B57] text-white">
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Date</th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Order ID</th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Customer Name</th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Phone</th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Email</th>
                      <th className="py-2.5 px-3 font-semibold min-w-[200px]">Items Ordered</th>
                      <th className="py-2.5 px-2.5 font-semibold text-center whitespace-nowrap">
                        Qty
                      </th>
                      <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                        Total
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFEAE4]">
                    {visibleOrders.map((ord) => {
                      const qty = ord.items.reduce((sum, item) => sum + item.quantity, 0);
                      return (
                        <tr key={ord.id} className="hover:bg-[#FFF9FB] align-top">
                          <td className="py-2.5 px-3 whitespace-nowrap text-[#444]">
                            <span className="font-medium text-[#222]">
                              {formatReadableDate(getOrderDateKey(ord))}
                            </span>
                            {ord.orderTime && (
                              <span className="block text-[10px] text-[#888]">{ord.orderTime}</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap font-semibold text-[#1E1E1E] tabular-nums">
                            {ord.id}
                          </td>
                          <td className="py-2.5 px-3 font-medium text-[#222] whitespace-nowrap">
                            {ord.customer.name}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap tabular-nums text-[#444]">
                            {ord.customer.phone}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap text-[#444]">
                            {ord.customer.email}
                          </td>
                          <td className="py-2.5 px-3 text-[#444] leading-snug">
                            {formatItemsOrdered(ord)}
                          </td>
                          <td className="py-2.5 px-2.5 text-center tabular-nums font-medium text-[#222]">
                            {qty}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap tabular-nums font-semibold text-[#9C1B57]">
                            ₹ {ord.total.toLocaleString('en-IN')}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[#FFF5F8] border-t border-[#E4D3B3] font-semibold text-[#222]">
                      <td colSpan={6} className="py-2.5 px-3 text-right text-[11px] uppercase tracking-wide text-[#7A1E46]">
                        Total ({visibleOrders.length} order{visibleOrders.length === 1 ? '' : 's'})
                      </td>
                      <td className="py-2.5 px-2.5 text-center tabular-nums">{totals.totalQty}</td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap tabular-nums text-[#9C1B57]">
                        ₹ {totals.totalAmount.toLocaleString('en-IN')}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              <p className="px-3 py-2 bg-[#FCFBF9] border-t border-[#EFEAE4] text-[10.5px] text-[#777]">
                Scroll sideways to view all columns. Full address, payment status, savings &amp; Daily Summary are included in the downloaded Excel file.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {groupedOrders.map((group) => (
                <div key={group.dateKey} className="space-y-3">
                  <div className="flex items-center justify-between border-b border-[#EFEAE4] pb-1.5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#7A1E46]">
                      {formatReadableDate(group.dateKey)}
                    </h3>
                    <span className="text-[11px] text-[#777]">
                      {group.orders.length} order{group.orders.length === 1 ? '' : 's'}
                    </span>
                  </div>
                  {group.orders.map((ord) => (
                    <div
                      key={ord.id}
                      className="p-4 rounded-xl border border-[#E4D3B3] bg-[#FCFBF9] space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-[#1E1E1E] tabular-nums">
                          {ord.id}
                        </span>
                        <span className="text-xs text-[#9C1B57] font-medium">
                          Confirmed · {ord.orderTime || ord.date}
                        </span>
                      </div>

                      {/* Customer Contact Details */}
                      <div className="p-2.5 rounded-lg bg-white border border-[#EFEAE4] space-y-1 text-[11.5px] text-[#444]">
                        <p className="flex items-center gap-1.5 font-semibold text-[#222]">
                          <UserIcon className="w-3.5 h-3.5 text-[#9C1B57] shrink-0" />
                          <span className="truncate">{ord.customer.name}</span>
                        </p>
                        <p className="flex items-center gap-1.5 tabular-nums">
                          <Phone className="w-3 h-3 text-[#777] shrink-0" />
                          <span>{ord.customer.phone}</span>
                        </p>
                        <p className="flex items-center gap-1.5">
                          <Mail className="w-3 h-3 text-[#777] shrink-0" />
                          <span className="truncate">{ord.customer.email}</span>
                        </p>
                      </div>

                      <div className="space-y-1.5">
                        {ord.items.map((item) => (
                          <div key={item.key} className="flex items-center gap-2.5 text-xs text-[#444]">
                            <img
                              src={item.image}
                              alt={item.title}
                              className="w-9 h-9 rounded object-cover border border-[#EAE4DD]"
                              referrerPolicy="no-referrer"
                            />
                            <span className="flex-1 truncate">
                              {item.title}
                              {item.variantLabel ? ` (${item.variantLabel})` : ''} × {item.quantity}
                            </span>
                            <span className="font-medium tabular-nums">
                              ₹{(item.price * item.quantity).toLocaleString('en-IN')}
                            </span>
                          </div>
                        ))}
                      </div>
                      <div className="flex items-center justify-between pt-2 border-t border-[#EAE4DD] text-xs font-semibold text-[#222] tabular-nums">
                        <span className="flex flex-col">
                          <span>
                            {ord.paymentProvider === 'razorpay'
                              ? `${ord.customer.paymentMethod} · Paid (Razorpay)`
                              : ord.paymentProvider === 'stripe'
                              ? 'Card · Paid (Stripe)'
                              : ord.customer.paymentMethod}
                          </span>
                          {ord.razorpayPaymentId && (
                            <span className="text-[10px] font-mono font-normal text-[#777]">
                              {ord.razorpayPaymentId}
                            </span>
                          )}
                          {ord.stripePaymentIntentId && (
                            <span className="text-[10px] font-mono font-normal text-[#777] truncate max-w-[190px]">
                              {ord.stripePaymentIntentId}
                            </span>
                          )}
                        </span>
                        <span>Total: ₹ {ord.total.toLocaleString('en-IN')}</span>
                      </div>
                      {onEmailOrder && (
                        <button
                          type="button"
                          onClick={() => onEmailOrder(ord)}
                          className="w-full py-1.5 rounded-full border border-[#F2BFD2] bg-[#FFF5F8] hover:bg-[#FCE4EC] text-[#9C1B57] text-[11.5px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <Mail className="w-3.5 h-3.5" />
                          Email Receipt via Gmail
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
