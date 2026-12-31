import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Check,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  ImagePlus,
  Loader2,
  LogOut,
  Minus,
  Package,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  adjustInventoryStock,
  createInventoryProduct,
  deleteInventoryProduct,
  exportFullInventoryToExcel,
  exportInventoryReportToCsv,
  exportInventoryReportToExcel,
  exportReturnsReportToCsv,
  exportReturnsReportToExcel,
  exportStockReportToCsv,
  exportStockReportToExcel,
  fetchInventory,
  fetchInventoryReport,
  InventoryAuthError,
  submitReturnRecord,
  updateInventoryProduct,
  uploadProductImage,
  type InventoryPayload,
  type ProductFormInput,
} from '../lib/inventoryApi';
import type {
  InventoryProduct,
  InventoryReport,
  Product,
  ReportPeriod,
} from '../types';

type DashboardTab = 'stock' | 'returns' | 'reports' | 'downloads';
type StockFilter = 'all' | 'low' | 'out';

interface InventoryDashboardProps {
  adminEmail: string;
  onCloseToStore: () => void;
  onLogout: () => void;
  onSessionExpired: () => void;
  onCatalogUpdated: (publicProducts: Product[]) => void;
  onNotify: (message: string) => void;
}

const EMPTY_FORM: ProductFormInput = {
  title: '',
  sku: '',
  productType: 'Necklace Set',
  color: 'Rose gold',
  description: '',
  image: '',
  price: 499,
  compareAtPrice: 999,
  purchasePrice: 220,
  stockQty: 10,
  lowStockThreshold: 5,
  collections: ['Daily Wear'],
};

const PRODUCT_TYPES = [
  'Necklace Set',
  'Jewellery Set',
  'Pendant Set',
  'Earrings',
  'Bracelet',
  'Ring',
  'Mangalsutra',
  'Gift Combo',
  'Anklet',
];

const COLORS = [
  'Rose gold',
  'Silver',
  'Gold',
  'Oxidised',
  'Pearl',
  'Multi-color',
];

const COLLECTION_OPTIONS = [
  'Daily Wear',
  'Gifting',
  'Party Wear',
  'Minimal',
  'Bridal',
  'Office Wear',
  'Gen-Z',
];

function todayDateInput(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString('en-IN', {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatTimestamp(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function InventoryDashboard({
  adminEmail,
  onCloseToStore,
  onLogout,
  onSessionExpired,
  onCatalogUpdated,
  onNotify,
}: InventoryDashboardProps) {
  const [activeTab, setActiveTab] = useState<DashboardTab>('stock');
  const [inventory, setInventory] = useState<InventoryPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Stock tab state
  const [search, setSearch] = useState('');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [busyStockId, setBusyStockId] = useState<string | null>(null);
  const [qtyDrafts, setQtyDrafts] = useState<Record<string, string>>({});

  // Product modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<InventoryProduct | null>(null);
  const [form, setForm] = useState<ProductFormInput>(EMPTY_FORM);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [savingProduct, setSavingProduct] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Delete confirmation modal state
  const [deleteTarget, setDeleteTarget] = useState<InventoryProduct | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Returns tab state
  const [returnProductId, setReturnProductId] = useState('');
  const [returnOrderId, setReturnOrderId] = useState('');
  const [returnQty, setReturnQty] = useState(1);
  const [returnCondition, setReturnCondition] = useState<'restocked' | 'defective'>('restocked');
  const [returnRemarks, setReturnRemarks] = useState('');
  const [submittingReturn, setSubmittingReturn] = useState(false);
  const [returnError, setReturnError] = useState<string | null>(null);

  // Reports tab state
  const [reportPeriod, setReportPeriod] = useState<ReportPeriod>('daily');
  const [reportDate, setReportDate] = useState<string>(todayDateInput);
  const [report, setReport] = useState<InventoryReport | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [busyDownload, setBusyDownload] = useState<string | null>(null);

  const handleAuthOrError = useCallback(
    (err: unknown, setter: (msg: string) => void, fallback: string) => {
      if (err instanceof InventoryAuthError) {
        onNotify(err.message);
        onSessionExpired();
        return;
      }
      setter(err instanceof Error ? err.message : fallback);
    },
    [onNotify, onSessionExpired],
  );

  const loadInventoryData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchInventory();
      setInventory(data);
      const nextDrafts: Record<string, string> = {};
      for (const p of data.products) {
        nextDrafts[p.id] = String(p.stockQty);
      }
      setQtyDrafts(nextDrafts);
      setReturnProductId((prev) => prev || data.products[0]?.id || '');
    } catch (err) {
      handleAuthOrError(err, setError, 'Could not load inventory data.');
    } finally {
      setLoading(false);
    }
  }, [handleAuthOrError]);

  const loadReportData = useCallback(
    async (period: ReportPeriod, date: string) => {
      setLoadingReport(true);
      setReportError(null);
      try {
        const data = await fetchInventoryReport(period, date);
        setReport(data);
      } catch (err) {
        handleAuthOrError(err, setReportError, 'Could not generate report.');
      } finally {
        setLoadingReport(false);
      }
    },
    [handleAuthOrError],
  );

  useEffect(() => {
    void loadInventoryData();
  }, [loadInventoryData]);

  useEffect(() => {
    if (activeTab === 'reports' || activeTab === 'downloads') {
      void loadReportData(reportPeriod, reportDate);
    }
  }, [activeTab, reportPeriod, reportDate, loadReportData]);

  const products = inventory?.products ?? [];
  const orders = inventory?.orders ?? [];
  const returns = inventory?.returns ?? [];

  const summary = useMemo(() => {
    const totalSkus = products.length;
    const totalUnits = products.reduce((sum, p) => sum + p.stockQty, 0);
    const lowStockCount = products.filter(
      (p) => p.stockQty > 0 && p.stockQty <= p.lowStockThreshold,
    ).length;
    const outOfStockCount = products.filter((p) => p.stockQty === 0).length;
    const totalDefective = products.reduce((sum, p) => sum + (p.defectiveCount || 0), 0);
    return { totalSkus, totalUnits, lowStockCount, outOfStockCount, totalDefective };
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (stockFilter === 'low' && !(p.stockQty > 0 && p.stockQty <= p.lowStockThreshold)) {
        return false;
      }
      if (stockFilter === 'out' && p.stockQty !== 0) {
        return false;
      }
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.color.toLowerCase().includes(q) ||
        p.productType.toLowerCase().includes(q)
      );
    });
  }, [products, search, stockFilter]);

  const applyProductUpdate = (
    updated: InventoryProduct,
    publicProducts: Product[],
  ) => {
    setInventory((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        products: prev.products.map((p) => (p.id === updated.id ? updated : p)),
      };
    });
    setQtyDrafts((prev) => ({ ...prev, [updated.id]: String(updated.stockQty) }));
    onCatalogUpdated(publicProducts);
  };

  const handleDeltaStock = async (product: InventoryProduct, delta: number) => {
    if (busyStockId === product.id) return;
    if (delta < 0 && product.stockQty === 0) return;
    setBusyStockId(product.id);
    try {
      const res = await adjustInventoryStock(product.id, { delta });
      applyProductUpdate(res.product, res.publicProducts);
    } catch (err) {
      handleAuthOrError(err, (msg) => onNotify(msg), 'Stock adjustment failed.');
    } finally {
      setBusyStockId(null);
    }
  };

  const handleCommitStockQty = async (product: InventoryProduct, rawValue: string) => {
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed) || parsed < 0) {
      setQtyDrafts((prev) => ({ ...prev, [product.id]: String(product.stockQty) }));
      return;
    }
    const nextQty = Math.max(0, Math.min(99999, Math.floor(parsed)));
    if (nextQty === product.stockQty) {
      setQtyDrafts((prev) => ({ ...prev, [product.id]: String(product.stockQty) }));
      return;
    }
    setBusyStockId(product.id);
    try {
      const res = await adjustInventoryStock(product.id, { stockQty: nextQty });
      applyProductUpdate(res.product, res.publicProducts);
      onNotify(`Stock updated: ${res.product.sku} → ${res.product.stockQty} units`);
    } catch (err) {
      setQtyDrafts((prev) => ({ ...prev, [product.id]: String(product.stockQty) }));
      handleAuthOrError(err, (msg) => onNotify(msg), 'Stock update failed.');
    } finally {
      setBusyStockId(null);
    }
  };

  const openCreateModal = () => {
    const suggestedNum = products.length + 1;
    setEditingProduct(null);
    setForm({
      ...EMPTY_FORM,
      sku: `SMA-${String(suggestedNum).padStart(3, '0')}`,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (product: InventoryProduct) => {
    setEditingProduct(product);
    setForm({
      title: product.title,
      sku: product.sku,
      productType: product.productType,
      color: product.color,
      description: product.description,
      image: product.image,
      price: product.price,
      compareAtPrice: product.compareAtPrice,
      purchasePrice: product.purchasePrice,
      stockQty: product.stockQty,
      lowStockThreshold: product.lowStockThreshold,
      collections: product.collections.length > 0 ? product.collections : ['Daily Wear'],
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingImage(true);
    setFormError(null);
    try {
      const url = await uploadProductImage(file);
      setForm((prev) => ({ ...prev, image: url }));
      onNotify('Product image uploaded');
    } catch (err) {
      handleAuthOrError(err, setFormError, 'Image upload failed.');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!form.image.trim()) {
      setFormError('Please upload a product image or enter an image URL.');
      return;
    }
    setSavingProduct(true);
    try {
      if (editingProduct) {
        const res = await updateInventoryProduct(editingProduct.id, form);
        applyProductUpdate(res.product, res.publicProducts);
        onNotify(`Updated ${res.product.title}`);
      } else {
        const res = await createInventoryProduct(form);
        setInventory((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            products: [res.product, ...prev.products],
          };
        });
        setQtyDrafts((prev) => ({
          ...prev,
          [res.product.id]: String(res.product.stockQty),
        }));
        onCatalogUpdated(res.publicProducts);
        onNotify(`Added ${res.product.title} (${res.product.sku})`);
      }
      setModalOpen(false);
    } catch (err) {
      handleAuthOrError(err, setFormError, 'Could not save product.');
    } finally {
      setSavingProduct(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await deleteInventoryProduct(deleteTarget.id);
      setInventory((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          products: prev.products.filter((p) => p.id !== deleteTarget.id),
        };
      });
      onCatalogUpdated(res.publicProducts);
      onNotify(`Deleted ${deleteTarget.title}`);
      setDeleteTarget(null);
    } catch (err) {
      handleAuthOrError(err, (msg) => onNotify(msg), 'Could not delete product.');
    } finally {
      setDeleting(false);
    }
  };

  const handleSubmitReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    setReturnError(null);
    if (!returnProductId) {
      setReturnError('Please select a jewelry item.');
      return;
    }
    if (returnCondition === 'defective' && !returnRemarks.trim()) {
      setReturnError('Remarks / Return Condition is required for defective or damaged items.');
      return;
    }
    setSubmittingReturn(true);
    try {
      const res = await submitReturnRecord({
        productId: returnProductId,
        orderId: returnOrderId.trim() || undefined,
        quantity: Math.max(1, Math.floor(Number(returnQty) || 1)),
        condition: returnCondition,
        remarks: returnRemarks.trim(),
      });
      setInventory((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          products: prev.products.map((p) => (p.id === res.product.id ? res.product : p)),
          returns: [res.returnRecord, ...prev.returns],
        };
      });
      setQtyDrafts((prev) => ({
        ...prev,
        [res.product.id]: String(res.product.stockQty),
      }));
      onCatalogUpdated(res.publicProducts);
      setReturnOrderId('');
      setReturnQty(1);
      setReturnRemarks('');
      onNotify(
        returnCondition === 'restocked'
          ? `Restocked ${res.returnRecord.quantity} × ${res.product.sku} into active inventory`
          : `Logged ${res.returnRecord.quantity} defective unit(s) for ${res.product.sku} (NOT restocked)`,
      );
    } catch (err) {
      handleAuthOrError(err, setReturnError, 'Could not record return.');
    } finally {
      setSubmittingReturn(false);
    }
  };

  const handleExportExcel = async () => {
    if (!report) return;
    setExportingExcel(true);
    try {
      const fileName = await exportInventoryReportToExcel(report);
      onNotify(`Downloaded ${fileName}`);
    } catch {
      onNotify('Excel export failed. Please try CSV export.');
    } finally {
      setExportingExcel(false);
    }
  };

  const handleExportCsv = () => {
    if (!report) return;
    const fileName = exportInventoryReportToCsv(report);
    onNotify(`Downloaded ${fileName}`);
  };

  const runDownloadAction = async (key: string, fn: () => Promise<string> | string) => {
    setBusyDownload(key);
    try {
      const fileName = await fn();
      onNotify(`Downloaded ${fileName}`);
    } catch {
      onNotify('Download failed. Please try CSV export.');
    } finally {
      setBusyDownload(null);
    }
  };

  const toggleCollectionOption = (col: string) => {
    setForm((prev) => {
      const exists = prev.collections.includes(col);
      if (exists && prev.collections.length === 1) return prev;
      return {
        ...prev,
        collections: exists
          ? prev.collections.filter((c) => c !== col)
          : [...prev.collections, col],
      };
    });
  };

  return (
    <div className="min-h-screen bg-[#FCFBF9] text-[#222] print:bg-white">
      {/* Workspace Header */}
      <div className="bg-white border-b border-[#EFEAE4] print:hidden">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onCloseToStore}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#DED8D0] text-xs font-medium text-[#444] hover:border-[#9C1B57] hover:text-[#9C1B57] transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Store
            </button>
            <div className="min-w-0">
              <h1 className="font-serif text-2xl sm:text-3xl text-[#1E1E1E] leading-none truncate">
                Inventory Management
              </h1>
              <p className="text-[11.5px] text-[#777] mt-1 truncate">
                Signed in as <span className="font-medium text-[#444]">{adminEmail}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                void loadInventoryData();
                if (activeTab === 'reports') {
                  void loadReportData(reportPeriod, reportDate);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[#DED8D0] bg-white hover:bg-[#FAF6F2] text-xs font-medium text-[#333] cursor-pointer transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[#F2BFD2] bg-[#FFF5F8] hover:bg-[#FCE4EC] text-xs font-semibold text-[#9C1B57] cursor-pointer transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* Top KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4 print:hidden">
          <div className="bg-white rounded-xl border border-[#EFEAE4] p-4 sm:p-5">
            <p className="text-xs text-[#777] font-medium">Total SKUs</p>
            <p className="font-serif text-3xl text-[#1E1E1E] mt-1 tabular-nums">
              {summary.totalSkus}
            </p>
            <p className="text-[11px] text-[#888] mt-0.5">Active jewelry entries</p>
          </div>
          <div className="bg-white rounded-xl border border-[#EFEAE4] p-4 sm:p-5">
            <p className="text-xs text-[#777] font-medium">Total Units in Stock</p>
            <p className="font-serif text-3xl text-[#15803D] mt-1 tabular-nums">
              {summary.totalUnits}
            </p>
            <p className="text-[11px] text-[#888] mt-0.5">Sellable inventory count</p>
          </div>
          <div className="bg-white rounded-xl border border-[#EFEAE4] p-4 sm:p-5">
            <p className="text-xs text-[#777] font-medium">Low / Out of Stock</p>
            <p className="font-serif text-3xl text-[#B45309] mt-1 tabular-nums">
              {summary.lowStockCount + summary.outOfStockCount}
            </p>
            <p className="text-[11px] text-[#888] mt-0.5 tabular-nums">
              {summary.lowStockCount} low · {summary.outOfStockCount} out
            </p>
          </div>
          <div className="bg-white rounded-xl border border-[#EFEAE4] p-4 sm:p-5">
            <p className="text-xs text-[#777] font-medium">Defective Items Logged</p>
            <p className="font-serif text-3xl text-[#9C1B57] mt-1 tabular-nums">
              {summary.totalDefective}
            </p>
            <p className="text-[11px] text-[#888] mt-0.5">Excluded from sellable stock</p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[#EFEAE4] pb-3 print:hidden">
          {([
            { id: 'stock', label: 'Stock & Products', icon: Package },
            { id: 'returns', label: 'Returns & Defective', icon: RotateCcw },
            { id: 'reports', label: 'Sales & Reports', icon: BarChart3 },
            { id: 'downloads', label: 'Download Report', icon: Download },
          ] as const).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#9C1B57] text-white shadow-sm'
                    : 'bg-white border border-[#E5DDD5] text-[#444] hover:border-[#9C1B57] hover:text-[#9C1B57]'
                }`}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {loading && !inventory ? (
          <div className="py-20 flex flex-col items-center justify-center gap-3 text-sm text-[#666]">
            <Loader2 className="w-6 h-6 animate-spin text-[#9C1B57]" />
            Loading inventory workspace...
          </div>
        ) : error ? (
          <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-5 text-sm text-[#B91C1C]">
            {error}
          </div>
        ) : activeTab === 'stock' ? (
          /* ================= TAB 1: STOCK & PRODUCTS ================= */
          <div className="space-y-4">
            {(summary.lowStockCount > 0 || summary.outOfStockCount > 0) && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#FCD34D] bg-[#FFFBEB] px-4 py-3 text-xs text-[#92400E]">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-[#D97706]" />
                  <span>
                    <strong>Stock Alert:</strong> {summary.outOfStockCount} item
                    {summary.outOfStockCount === 1 ? '' : 's'} out of stock and{' '}
                    {summary.lowStockCount} item{summary.lowStockCount === 1 ? '' : 's'} running below threshold.
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setStockFilter(stockFilter === 'low' ? 'all' : 'low')}
                    className="underline font-semibold cursor-pointer hover:text-[#78350F]"
                  >
                    {stockFilter === 'low' ? 'Show All' : 'View Low Stock'}
                  </button>
                  {summary.outOfStockCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setStockFilter(stockFilter === 'out' ? 'all' : 'out')}
                      className="underline font-semibold cursor-pointer hover:text-[#78350F]"
                    >
                      {stockFilter === 'out' ? 'Show All' : 'View Out of Stock'}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Search, Filter & Add Product Bar */}
            <div className="bg-white rounded-xl border border-[#EFEAE4] p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
                <div className="relative flex-1 min-w-[200px] max-w-md">
                  <Search className="w-4 h-4 text-[#888] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search by product name, SKU, color or type..."
                    className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#DED8D0] text-sm focus:outline-none focus:border-[#9C1B57]"
                  />
                </div>
                <div className="inline-flex rounded-lg border border-[#DED8D0] p-0.5 bg-[#FCFBF9]">
                  {([
                    { id: 'all', label: 'All' },
                    { id: 'low', label: 'Low Stock' },
                    { id: 'out', label: 'Out of Stock' },
                  ] as const).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setStockFilter(opt.id)}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                        stockFilter === opt.id
                          ? 'bg-[#9C1B57] text-white'
                          : 'text-[#555] hover:text-[#222]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#9C1B57] hover:bg-[#7A1E46] text-white text-xs sm:text-sm font-semibold cursor-pointer transition-colors shrink-0"
              >
                <Plus className="w-4 h-4" />
                Add Product
              </button>
            </div>

            <p className="text-[11.5px] text-[#777]">
              Tip: Click a stock quantity box to type directly with your number pad/keyboard, or press <kbd className="px-1.5 py-0.5 rounded bg-white border border-[#DDD] text-[10px] font-mono">+</kbd> / <kbd className="px-1.5 py-0.5 rounded bg-white border border-[#DDD] text-[10px] font-mono">−</kbd> to adjust quantities fast.
            </p>

            {/* Product Table */}
            <div className="bg-white rounded-xl border border-[#E4D3B3] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-[#FAF6F2] border-b border-[#E4D3B3] text-[11.5px] uppercase tracking-wider text-[#665C54]">
                      <th className="py-3 px-4 font-semibold">Jewelry Item</th>
                      <th className="py-3 px-3 font-semibold">SKU</th>
                      <th className="py-3 px-3 font-semibold text-right">Purchase Price</th>
                      <th className="py-3 px-3 font-semibold text-right">Sale Price</th>
                      <th className="py-3 px-3 font-semibold text-center">Status</th>
                      <th className="py-3 px-3 font-semibold text-center">Stock Qty (+ / − / Edit)</th>
                      <th className="py-3 px-4 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFEAE4]">
                    {filteredProducts.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-12 text-center text-sm text-[#777]">
                          No jewelry items match your search or stock filter.
                        </td>
                      </tr>
                    ) : (
                      filteredProducts.map((p) => {
                        const isOut = p.stockQty === 0;
                        const isLow = p.stockQty > 0 && p.stockQty <= p.lowStockThreshold;
                        const busy = busyStockId === p.id;
                        const draft = qtyDrafts[p.id] ?? String(p.stockQty);

                        return (
                          <tr
                            key={p.id}
                            tabIndex={0}
                            onKeyDown={(e) => {
                              // Allow keyboard +/- shortcuts when focused on row or stock controls
                              if ((e.target as HTMLElement)?.tagName === 'INPUT') {
                                if (e.key === '+' || e.key === '=') {
                                  e.preventDefault();
                                  void handleDeltaStock(p, 1);
                                } else if (e.key === '-') {
                                  e.preventDefault();
                                  void handleDeltaStock(p, -1);
                                }
                                return;
                              }
                              if (e.key === '+' || e.key === '=') {
                                e.preventDefault();
                                void handleDeltaStock(p, 1);
                              } else if (e.key === '-') {
                                e.preventDefault();
                                void handleDeltaStock(p, -1);
                              }
                            }}
                            className="hover:bg-[#FFF9FB] focus-visible:outline-none focus-visible:bg-[#FFF5F8] transition-colors"
                          >
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-3 min-w-[240px]">
                                <img
                                  src={p.image}
                                  alt={p.title}
                                  className="w-12 h-12 rounded-lg object-cover border border-[#E4D3B3] shrink-0 bg-[#FAF8F5]"
                                  referrerPolicy="no-referrer"
                                />
                                <div className="min-w-0">
                                  <p className="font-medium text-[#1E1E1E] line-clamp-1">
                                    {p.title}
                                  </p>
                                  <p className="text-[11.5px] text-[#777]">
                                    {p.productType} · {p.color}
                                    {p.defectiveCount > 0 && (
                                      <span className="ml-2 text-[#9C1B57] font-medium">
                                        ({p.defectiveCount} defective logged)
                                      </span>
                                    )}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-3 font-mono text-xs text-[#444] whitespace-nowrap">
                              {p.sku}
                            </td>
                            <td className="py-3 px-3 text-right tabular-nums text-[#555] whitespace-nowrap">
                              {formatInr(p.purchasePrice)}
                            </td>
                            <td className="py-3 px-3 text-right tabular-nums font-semibold text-[#1E1E1E] whitespace-nowrap">
                              {formatInr(p.price)}
                            </td>
                            <td className="py-3 px-3 text-center whitespace-nowrap">
                              {isOut ? (
                                <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]">
                                  Out of Stock
                                </span>
                              ) : isLow ? (
                                <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#FFFBEB] text-[#B45309] border border-[#FCD34D]">
                                  Low Stock
                                </span>
                              ) : (
                                <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0]">
                                  In Stock
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-3">
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={busy || p.stockQty === 0}
                                  aria-label={`Decrease stock for ${p.title}`}
                                  onClick={() => void handleDeltaStock(p, -1)}
                                  className="w-8 h-8 rounded-lg border border-[#DED8D0] bg-white hover:border-[#9C1B57] hover:text-[#9C1B57] disabled:opacity-40 flex items-center justify-center cursor-pointer transition-colors"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <input
                                  type="number"
                                  min={0}
                                  max={99999}
                                  inputMode="numeric"
                                  disabled={busy}
                                  aria-label={`Stock quantity for ${p.title}`}
                                  value={draft}
                                  onChange={(e) =>
                                    setQtyDrafts((prev) => ({
                                      ...prev,
                                      [p.id]: e.target.value,
                                    }))
                                  }
                                  onBlur={() => void handleCommitStockQty(p, draft)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.currentTarget.blur();
                                    } else if (e.key === 'Escape') {
                                      setQtyDrafts((prev) => ({
                                        ...prev,
                                        [p.id]: String(p.stockQty),
                                      }));
                                      e.currentTarget.blur();
                                    }
                                  }}
                                  className="w-16 h-8 text-center rounded-lg border border-[#DED8D0] bg-white text-sm font-semibold tabular-nums focus:outline-none focus:border-[#9C1B57]"
                                />
                                <button
                                  type="button"
                                  disabled={busy}
                                  aria-label={`Increase stock for ${p.title}`}
                                  onClick={() => void handleDeltaStock(p, 1)}
                                  className="w-8 h-8 rounded-lg border border-[#DED8D0] bg-white hover:border-[#15803D] hover:text-[#15803D] disabled:opacity-40 flex items-center justify-center cursor-pointer transition-colors"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditModal(p)}
                                  aria-label={`Edit ${p.title}`}
                                  className="p-2 rounded-lg border border-[#E5DDD5] text-[#444] hover:border-[#9C1B57] hover:text-[#9C1B57] cursor-pointer transition-colors"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(p)}
                                  aria-label={`Delete ${p.title}`}
                                  className="p-2 rounded-lg border border-[#E5DDD5] text-[#666] hover:border-[#DC2626] hover:text-[#DC2626] cursor-pointer transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : activeTab === 'returns' ? (
          /* ================= TAB 2: RETURNS & DEFECTIVE ================= */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={handleSubmitReturn}
              className="lg:col-span-5 bg-white rounded-2xl border border-[#E4D3B3] p-5 sm:p-6 space-y-4"
            >
              <div>
                <h2 className="font-serif text-2xl text-[#1E1E1E]">Process Return / Inspection</h2>
                <p className="text-xs text-[#666] mt-1">
                  Manually inspect returned jewelry. Sellable pieces can be restocked; defective or damaged pieces are logged separately and excluded from active stock.
                </p>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="return-product" className="block text-xs font-medium text-[#444]">
                  Jewelry Item *
                </label>
                <select
                  id="return-product"
                  required
                  value={returnProductId}
                  onChange={(e) => setReturnProductId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg border border-[#DED8D0] text-sm bg-white focus:outline-none focus:border-[#9C1B57]"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      [{p.sku}] {p.title} (Stock: {p.stockQty})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="return-order-id" className="block text-xs font-medium text-[#444]">
                    Order ID (optional)
                  </label>
                  <input
                    id="return-order-id"
                    type="text"
                    list="recent-order-ids"
                    value={returnOrderId}
                    onChange={(e) => setReturnOrderId(e.target.value)}
                    placeholder="e.g. SMA-12345"
                    className="w-full px-3 py-2 rounded-lg border border-[#DED8D0] text-sm focus:outline-none focus:border-[#9C1B57]"
                  />
                  <datalist id="recent-order-ids">
                    {orders.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.customerName}
                      </option>
                    ))}
                  </datalist>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="return-qty" className="block text-xs font-medium text-[#444]">
                    Quantity *
                  </label>
                  <input
                    id="return-qty"
                    type="number"
                    required
                    min={1}
                    max={999}
                    value={returnQty}
                    onChange={(e) => setReturnQty(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full px-3 py-2 rounded-lg border border-[#DED8D0] text-sm tabular-nums focus:outline-none focus:border-[#9C1B57]"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-[#444]">Inspection Decision *</p>
                <div className="space-y-2">
                  <label
                    className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                      returnCondition === 'restocked'
                        ? 'border-[#15803D] bg-[#F0FDF4]'
                        : 'border-[#E5DDD5] hover:border-[#BBF7D0]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="return-condition"
                      value="restocked"
                      checked={returnCondition === 'restocked'}
                      onChange={() => setReturnCondition('restocked')}
                      className="mt-0.5 accent-[#15803D]"
                    />
                    <div className="text-xs">
                      <p className="font-semibold text-[#166534]">
                        Restock to Sellable Inventory
                      </p>
                      <p className="text-[#555] mt-0.5">
                        Adds quantity back into active stock immediately.
                      </p>
                    </div>
                  </label>

                  <label
                    className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                      returnCondition === 'defective'
                        ? 'border-[#DC2626] bg-[#FEF2F2]'
                        : 'border-[#E5DDD5] hover:border-[#FECACA]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="return-condition"
                      value="defective"
                      checked={returnCondition === 'defective'}
                      onChange={() => setReturnCondition('defective')}
                      className="mt-0.5 accent-[#DC2626]"
                    />
                    <div className="text-xs">
                      <p className="font-semibold text-[#991B1B]">
                        Defective / Damaged — Do NOT Restock
                      </p>
                      <p className="text-[#555] mt-0.5">
                        Logs defect remarks and keeps sellable stock unchanged.
                      </p>
                    </div>
                  </label>
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="return-remarks" className="block text-xs font-medium text-[#444]">
                  Remarks / Return Condition{' '}
                  {returnCondition === 'defective' ? (
                    <span className="text-[#DC2626]">* (required)</span>
                  ) : (
                    '(optional)'
                  )}
                </label>
                <textarea
                  id="return-remarks"
                  rows={3}
                  required={returnCondition === 'defective'}
                  value={returnRemarks}
                  onChange={(e) => setReturnRemarks(e.target.value)}
                  placeholder={
                    returnCondition === 'defective'
                      ? 'Describe damage (e.g., broken clasp, missing AD stone, tarnish mark)...'
                      : 'Inspection notes (e.g., unopened gift box, intact finish)...'
                  }
                  className="w-full px-3 py-2 rounded-lg border border-[#DED8D0] text-sm focus:outline-none focus:border-[#9C1B57] resize-none"
                />
              </div>

              {returnError && (
                <div role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
                  {returnError}
                </div>
              )}

              <button
                type="submit"
                disabled={submittingReturn}
                className="w-full py-2.5 rounded-full bg-[#9C1B57] hover:bg-[#7A1E46] disabled:opacity-55 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                {submittingReturn ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Saving Return...
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    {returnCondition === 'restocked'
                      ? 'Confirm & Restock Item'
                      : 'Log Defective Return'}
                  </>
                )}
              </button>
            </form>

            {/* Return History Log */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-[#EFEAE4] overflow-hidden">
              <div className="px-5 py-4 border-b border-[#EFEAE4] flex items-center justify-between">
                <h2 className="font-serif text-2xl text-[#1E1E1E]">Return History Log</h2>
                <span className="text-xs text-[#777] tabular-nums">
                  {returns.length} record{returns.length === 1 ? '' : 's'}
                </span>
              </div>

              {returns.length === 0 ? (
                <div className="py-16 text-center px-6">
                  <RotateCcw className="w-9 h-9 text-[#E4B8C9] mx-auto mb-2.5" strokeWidth={1.5} />
                  <p className="text-sm font-medium text-[#333]">No returns recorded yet</p>
                  <p className="text-xs text-[#777] mt-1">
                    Returned and defective jewelry entries will appear here with inspection remarks.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[600px] text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#FAF6F2] border-b border-[#EFEAE4] text-[11px] uppercase tracking-wider text-[#665C54]">
                        <th className="py-2.5 px-4 font-semibold">Date / Ref</th>
                        <th className="py-2.5 px-3 font-semibold">Product</th>
                        <th className="py-2.5 px-3 font-semibold text-center">Qty</th>
                        <th className="py-2.5 px-3 font-semibold">Condition</th>
                        <th className="py-2.5 px-4 font-semibold">Remarks</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFEAE4]">
                      {returns.map((r) => (
                        <tr key={r.id} className="align-top hover:bg-[#FFF9FB]">
                          <td className="py-3 px-4 whitespace-nowrap text-[#555]">
                            <p className="font-semibold text-[#222] tabular-nums">{r.id}</p>
                            {r.orderId && (
                              <p className="text-[10.5px] text-[#777]">Order: {r.orderId}</p>
                            )}
                            <p className="text-[10.5px] text-[#888]">{formatTimestamp(r.recordedAt)}</p>
                          </td>
                          <td className="py-3 px-3">
                            <p className="font-medium text-[#222]">{r.productTitle}</p>
                            <p className="font-mono text-[10.5px] text-[#777]">{r.sku}</p>
                          </td>
                          <td className="py-3 px-3 text-center font-semibold tabular-nums text-[#222]">
                            {r.quantity}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            {r.condition === 'restocked' ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0] text-[10.5px] font-semibold">
                                <CheckCircle2 className="w-3 h-3" /> Restocked
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA] text-[10.5px] font-semibold">
                                <AlertTriangle className="w-3 h-3" /> Defective
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-[#444] leading-snug max-w-[240px]">
                            {r.remarks}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        ) : activeTab === 'reports' ? (
          /* ================= TAB 3: SALES & REPORTS ================= */
          <div className="space-y-5">
            <div className="bg-white rounded-xl border border-[#EFEAE4] p-4 flex flex-wrap items-center justify-between gap-4 print:hidden">
              <div className="flex flex-wrap items-center gap-3">
                <div className="inline-flex rounded-lg border border-[#DED8D0] p-0.5 bg-[#FCFBF9]">
                  {(['daily', 'weekly', 'monthly'] as ReportPeriod[]).map((period) => (
                    <button
                      key={period}
                      type="button"
                      onClick={() => setReportPeriod(period)}
                      className={`px-4 py-1.5 rounded-md text-xs font-semibold capitalize cursor-pointer transition-colors ${
                        reportPeriod === period
                          ? 'bg-[#9C1B57] text-white'
                          : 'text-[#555] hover:text-[#222]'
                      }`}
                    >
                      {period}
                    </button>
                  ))}
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-[#555]">
                  <span>Reference date:</span>
                  <input
                    type="date"
                    value={reportDate}
                    onChange={(e) => setReportDate(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-[#DED8D0] text-xs text-[#222] bg-white focus:outline-none focus:border-[#9C1B57]"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!report || exportingExcel}
                  onClick={() => void handleExportExcel()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#15803D] hover:bg-[#166534] disabled:opacity-45 text-white text-xs font-semibold cursor-pointer transition-colors"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  {exportingExcel ? 'Preparing...' : 'Export Excel (.xlsx)'}
                </button>
                <button
                  type="button"
                  disabled={!report}
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[#DED8D0] bg-white hover:bg-[#FAF6F2] disabled:opacity-45 text-[#333] text-xs font-semibold cursor-pointer transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  CSV
                </button>
                <button
                  type="button"
                  disabled={!report}
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[#DED8D0] bg-white hover:bg-[#FAF6F2] disabled:opacity-45 text-[#333] text-xs font-semibold cursor-pointer transition-colors"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print / PDF
                </button>
              </div>
            </div>

            {loadingReport ? (
              <div className="py-16 flex flex-col items-center justify-center gap-2 text-sm text-[#666]">
                <Loader2 className="w-5 h-5 animate-spin text-[#9C1B57]" />
                Generating {reportPeriod} report...
              </div>
            ) : reportError ? (
              <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-4 text-sm text-[#B91C1C]">
                {reportError}
              </div>
            ) : report ? (
              <>
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="font-serif text-2xl sm:text-3xl text-[#1E1E1E] capitalize">
                      {report.period} Sales &amp; Purchase Report
                    </h2>
                    <p className="text-xs text-[#666] mt-0.5">Period: {report.rangeLabel}</p>
                  </div>
                  <p className="text-xs text-[#666] tabular-nums">
                    Returns: <strong className="text-[#15803D]">{report.restockedReturns} restocked</strong> ·{' '}
                    <strong className="text-[#B91C1C]">{report.defectiveReturns} defective</strong>
                  </p>
                </div>

                {/* Report KPI Cards */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
                  <div className="bg-white rounded-xl border border-[#E4D3B3] p-5">
                    <p className="text-xs text-[#777] font-medium">Total Orders</p>
                    <p className="font-serif text-3xl text-[#1E1E1E] mt-1 tabular-nums">
                      {report.totalOrders}
                    </p>
                    <p className="text-[11px] text-[#888] mt-0.5 tabular-nums">
                      {report.totalUnitsSold} unit{report.totalUnitsSold === 1 ? '' : 's'} sold
                    </p>
                  </div>

                  <div className="bg-white rounded-xl border border-[#E4D3B3] p-5">
                    <p className="text-xs text-[#777] font-medium">Total Sale Price (Revenue)</p>
                    <p className="font-serif text-3xl text-[#9C1B57] mt-1 tabular-nums">
                      {formatInr(report.totalSalePrice)}
                    </p>
                    <p className="text-[11px] text-[#888] mt-0.5">Customer order totals</p>
                  </div>

                  <div className="bg-white rounded-xl border border-[#E4D3B3] p-5">
                    <p className="text-xs text-[#777] font-medium">Total Purchase Price (Cost)</p>
                    <p className="font-serif text-3xl text-[#444] mt-1 tabular-nums">
                      {formatInr(report.totalPurchasePrice)}
                    </p>
                    <p className="text-[11px] text-[#888] mt-0.5">Cost of goods sold</p>
                  </div>

                  <div className="bg-white rounded-xl border border-[#E4D3B3] p-5">
                    <p className="text-xs text-[#777] font-medium">Gross Profit</p>
                    <p
                      className={`font-serif text-3xl mt-1 tabular-nums ${
                        report.grossProfit >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                      }`}
                    >
                      {formatInr(report.grossProfit)}
                    </p>
                    <p className="text-[11px] text-[#888] mt-0.5 tabular-nums">
                      Margin: {report.profitMarginPercent}%
                    </p>
                  </div>
                </div>

                {/* Orders Breakdown Table */}
                <div className="bg-white rounded-xl border border-[#EFEAE4] overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-[#EFEAE4] flex items-center justify-between">
                    <h3 className="font-serif text-xl text-[#1E1E1E]">Orders in This Period</h3>
                    <span className="text-xs text-[#777] tabular-nums">
                      {report.orders.length} order{report.orders.length === 1 ? '' : 's'}
                    </span>
                  </div>
                  {report.orders.length === 0 ? (
                    <div className="py-12 text-center text-sm text-[#777] px-6">
                      No confirmed orders recorded for {report.rangeLabel}. Orders placed through the storefront checkout will automatically deduct stock and populate this report.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[780px] text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-[#FAF6F2] border-b border-[#EFEAE4] text-[11px] uppercase tracking-wider text-[#665C54]">
                            <th className="py-2.5 px-4 font-semibold">Date / Order ID</th>
                            <th className="py-2.5 px-3 font-semibold">Customer</th>
                            <th className="py-2.5 px-3 font-semibold">Items</th>
                            <th className="py-2.5 px-3 font-semibold text-center">Qty</th>
                            <th className="py-2.5 px-3 font-semibold text-right">Sale Price</th>
                            <th className="py-2.5 px-3 font-semibold text-right">Purchase Price</th>
                            <th className="py-2.5 px-4 font-semibold text-right">Profit</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EFEAE4]">
                          {report.orders.map((ord) => {
                            const profit = Number((ord.totalSalePrice - ord.totalPurchasePrice).toFixed(2));
                            return (
                              <tr key={ord.id} className="align-top hover:bg-[#FFF9FB]">
                                <td className="py-3 px-4 whitespace-nowrap">
                                  <p className="font-semibold text-[#1E1E1E] tabular-nums">{ord.id}</p>
                                  <p className="text-[10.5px] text-[#777]">{ord.dateKey}</p>
                                </td>
                                <td className="py-3 px-3 whitespace-nowrap">
                                  <p className="font-medium text-[#222]">{ord.customerName}</p>
                                  <p className="text-[10.5px] text-[#777]">{ord.paymentMethod} · {ord.paymentStatus}</p>
                                </td>
                                <td className="py-3 px-3 text-[#444] leading-snug max-w-[260px]">
                                  {ord.items.map((i) => `${i.title} (${i.sku}) × ${i.quantity}`).join(', ')}
                                </td>
                                <td className="py-3 px-3 text-center tabular-nums font-semibold text-[#222]">
                                  {ord.totalQty}
                                </td>
                                <td className="py-3 px-3 text-right tabular-nums font-semibold text-[#9C1B57]">
                                  {formatInr(ord.totalSalePrice)}
                                </td>
                                <td className="py-3 px-3 text-right tabular-nums text-[#555]">
                                  {formatInr(ord.totalPurchasePrice)}
                                </td>
                                <td
                                  className={`py-3 px-4 text-right tabular-nums font-semibold ${
                                    profit >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                                  }`}
                                >
                                  {formatInr(profit)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            ) : null}
          </div>
        ) : (
          /* ================= TAB 4: DOWNLOAD REPORT ================= */
          <div className="space-y-5">
            <div className="bg-white rounded-2xl border border-[#E4D3B3] p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-serif text-2xl sm:text-3xl text-[#1E1E1E]">
                  Download Inventory Reports
                </h2>
                <p className="text-xs text-[#666] mt-1">
                  Export your complete SM Aura Collection&apos;s inventory system—stock levels, sales &amp; profit, and returns/defective logs—in Excel (.xlsx) or CSV format.
                </p>
              </div>
              <button
                type="button"
                disabled={busyDownload === 'full-xlsx'}
                onClick={() =>
                  void runDownloadAction('full-xlsx', () =>
                    exportFullInventoryToExcel(products, orders, returns),
                  )
                }
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#15803D] hover:bg-[#166534] disabled:opacity-50 text-white text-xs sm:text-sm font-semibold cursor-pointer transition-colors shrink-0"
              >
                {busyDownload === 'full-xlsx' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileSpreadsheet className="w-4 h-4" />
                )}
                Download Complete Workbook (.xlsx)
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Card 1: Complete All-in-One Workbook */}
              <div className="bg-white rounded-2xl border border-[#EFEAE4] p-5 sm:p-6 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-serif text-xl text-[#1E1E1E]">Complete Inventory Workbook</h3>
                    <span className="text-[11px] font-semibold text-[#9C1B57] tabular-nums">
                      4 sheets
                    </span>
                  </div>
                  <p className="text-xs text-[#666] leading-relaxed">
                    All-in-one Excel file containing <strong>Summary</strong>, <strong>Current Stock</strong>, <strong>Orders Ledger</strong>, and <strong>Returns &amp; Defective</strong> sheets with live valuation totals.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#F4EFEA]">
                  <button
                    type="button"
                    disabled={busyDownload === 'full-card'}
                    onClick={() =>
                      void runDownloadAction('full-card', () =>
                        exportFullInventoryToExcel(products, orders, returns),
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#9C1B57] hover:bg-[#7A1E46] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer transition-colors"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    Excel (.xlsx)
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[#DED8D0] bg-white hover:bg-[#FAF6F2] text-[#333] text-xs font-semibold cursor-pointer transition-colors"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Print / PDF
                  </button>
                </div>
              </div>

              {/* Card 2: Current Stock Report */}
              <div className="bg-white rounded-2xl border border-[#EFEAE4] p-5 sm:p-6 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-serif text-xl text-[#1E1E1E]">Current Stock &amp; Valuation</h3>
                    <span className="text-[11px] font-semibold text-[#15803D] tabular-nums">
                      {summary.totalSkus} SKUs · {summary.totalUnits} units
                    </span>
                  </div>
                  <p className="text-xs text-[#666] leading-relaxed">
                    Every jewelry item with SKU, stock quantity, low-stock status, purchase cost, sale price, total stock value, and defective counts.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#F4EFEA]">
                  <button
                    type="button"
                    disabled={busyDownload === 'stock-xlsx'}
                    onClick={() =>
                      void runDownloadAction('stock-xlsx', () =>
                        exportStockReportToExcel(products),
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#15803D] hover:bg-[#166534] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer transition-colors"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    Excel (.xlsx)
                  </button>
                  <button
                    type="button"
                    disabled={busyDownload === 'stock-csv'}
                    onClick={() =>
                      void runDownloadAction('stock-csv', () => exportStockReportToCsv(products))
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[#DED8D0] bg-white hover:bg-[#FAF6F2] text-[#333] text-xs font-semibold cursor-pointer transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    CSV
                  </button>
                </div>
              </div>

              {/* Card 3: Sales & Purchase Report */}
              <div className="bg-white rounded-2xl border border-[#EFEAE4] p-5 sm:p-6 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-serif text-xl text-[#1E1E1E]">Sales &amp; Profit Report</h3>
                    <span className="text-[11px] font-semibold text-[#9C1B57] tabular-nums">
                      {report ? `${report.totalOrders} orders` : 'Loading...'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex rounded-lg border border-[#DED8D0] p-0.5 bg-[#FCFBF9]">
                      {(['daily', 'weekly', 'monthly'] as ReportPeriod[]).map((period) => (
                        <button
                          key={period}
                          type="button"
                          onClick={() => setReportPeriod(period)}
                          className={`px-3 py-1 rounded-md text-[11px] font-semibold capitalize cursor-pointer transition-colors ${
                            reportPeriod === period
                              ? 'bg-[#9C1B57] text-white'
                              : 'text-[#555] hover:text-[#222]'
                          }`}
                        >
                          {period}
                        </button>
                      ))}
                    </div>
                    <input
                      type="date"
                      value={reportDate}
                      aria-label="Report reference date"
                      onChange={(e) => setReportDate(e.target.value)}
                      className="px-2 py-1 rounded-lg border border-[#DED8D0] text-[11px] text-[#222] bg-white focus:outline-none focus:border-[#9C1B57]"
                    />
                  </div>
                  <p className="text-xs text-[#666] leading-relaxed">
                    {report
                      ? `${report.rangeLabel} · Revenue ${formatInr(report.totalSalePrice)} · Cost ${formatInr(report.totalPurchasePrice)}`
                      : 'Choose Daily, Weekly, or Monthly and download total sale price, purchase price, and profit.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#F4EFEA]">
                  <button
                    type="button"
                    disabled={!report || loadingReport || exportingExcel}
                    onClick={() => void handleExportExcel()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#15803D] hover:bg-[#166534] disabled:opacity-45 text-white text-xs font-semibold cursor-pointer transition-colors"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    Excel (.xlsx)
                  </button>
                  <button
                    type="button"
                    disabled={!report || loadingReport}
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[#DED8D0] bg-white hover:bg-[#FAF6F2] disabled:opacity-45 text-[#333] text-xs font-semibold cursor-pointer transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    CSV
                  </button>
                </div>
              </div>

              {/* Card 4: Returns & Defective Log */}
              <div className="bg-white rounded-2xl border border-[#EFEAE4] p-5 sm:p-6 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-serif text-xl text-[#1E1E1E]">Returns &amp; Defective Log</h3>
                    <span className="text-[11px] font-semibold text-[#B45309] tabular-nums">
                      {returns.length} record{returns.length === 1 ? '' : 's'}
                    </span>
                  </div>
                  <p className="text-xs text-[#666] leading-relaxed">
                    Full audit log of manually restocked items and damaged/defective returns with inspection remarks, order references, and admin email.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#F4EFEA]">
                  <button
                    type="button"
                    disabled={busyDownload === 'returns-xlsx'}
                    onClick={() =>
                      void runDownloadAction('returns-xlsx', () =>
                        exportReturnsReportToExcel(returns),
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#15803D] hover:bg-[#166534] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer transition-colors"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    Excel (.xlsx)
                  </button>
                  <button
                    type="button"
                    disabled={busyDownload === 'returns-csv'}
                    onClick={() =>
                      void runDownloadAction('returns-csv', () =>
                        exportReturnsReportToCsv(returns),
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[#DED8D0] bg-white hover:bg-[#FAF6F2] text-[#333] text-xs font-semibold cursor-pointer transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    CSV
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Product Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/50 animate-fade-in"
            onClick={() => !savingProduct && setModalOpen(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={editingProduct ? 'Edit Product' : 'Add Product'}
            className="relative z-10 w-full max-w-2xl max-h-[92vh] overflow-y-auto bg-white rounded-2xl p-6 shadow-2xl border border-[#EFEAE4] animate-fade-up"
          >
            <button
              type="button"
              aria-label="Close product modal"
              onClick={() => setModalOpen(false)}
              className="absolute top-4 right-4 p-1.5 text-[#666] hover:text-[#111] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <h2 className="font-serif text-2xl sm:text-3xl text-[#1E1E1E] pr-8 mb-4">
              {editingProduct ? 'Edit Jewelry Product' : 'Add New Jewelry Product'}
            </h2>

            <form onSubmit={handleSaveProduct} className="space-y-4">
              {/* Image Upload + Preview */}
              <div className="flex flex-col sm:flex-row gap-4 p-4 rounded-xl bg-[#FAF6F2] border border-[#E4D3B3]">
                <div className="w-24 h-24 rounded-lg overflow-hidden border border-[#DED8D0] bg-white flex items-center justify-center shrink-0">
                  {form.image ? (
                    <img
                      src={form.image}
                      alt="Product preview"
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <ImagePlus className="w-7 h-7 text-[#BBB]" />
                  )}
                </div>
                <div className="flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => void handleImageFileChange(e)}
                    />
                    <button
                      type="button"
                      disabled={uploadingImage}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white border border-[#9C1B57] text-[#9C1B57] hover:bg-[#FFF5F8] text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {uploadingImage ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ImagePlus className="w-3.5 h-3.5" />
                      )}
                      {uploadingImage ? 'Uploading...' : 'Upload Image'}
                    </button>
                    <span className="text-[11px] text-[#777]">JPEG, PNG or WEBP · max 2 MB</span>
                  </div>
                  <input
                    type="text"
                    value={form.image}
                    onChange={(e) => setForm((prev) => ({ ...prev, image: e.target.value }))}
                    placeholder="Or paste an image URL (/assets/... or https://...)"
                    className="w-full px-3 py-1.5 rounded-lg border border-[#DED8D0] bg-white text-xs focus:outline-none focus:border-[#9C1B57]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2 space-y-1">
                  <label className="text-xs font-medium text-[#444]">Product Name *</label>
                  <input
                    type="text"
                    required
                    value={form.title}
                    onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
                    placeholder="Rose Gold AD Heart Pendant Set"
                    className="w-full px-3 py-2 rounded-lg border border-[#DED8D0] text-sm focus:outline-none focus:border-[#9C1B57]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#444]">Unique SKU *</label>
                  <input
                    type="text"
                    required
                    value={form.sku}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, sku: e.target.value.toUpperCase() }))
                    }
                    placeholder="SMA-025"
                    className="w-full px-3 py-2 rounded-lg border border-[#DED8D0] text-sm font-mono uppercase focus:outline-none focus:border-[#9C1B57]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#444]">Purchase Price (₹) *</label>
                  <input
                    type="number"
                    required
                    min={0}
                    step="0.01"
                    value={form.purchasePrice}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, purchasePrice: Number(e.target.value) }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-[#DED8D0] text-sm tabular-nums focus:outline-none focus:border-[#9C1B57]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#444]">Sale Price (₹) *</label>
                  <input
                    type="number"
                    required
                    min={1}
                    step="0.01"
                    value={form.price}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, price: Number(e.target.value) }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-[#DED8D0] text-sm tabular-nums focus:outline-none focus:border-[#9C1B57]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#444]">MRP / Compare At (₹)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.compareAtPrice}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, compareAtPrice: Number(e.target.value) }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-[#DED8D0] text-sm tabular-nums focus:outline-none focus:border-[#9C1B57]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#444]">Stock Qty *</label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={form.stockQty}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        stockQty: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-[#DED8D0] text-sm tabular-nums focus:outline-none focus:border-[#9C1B57]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#444]">Low-Stock Alert</label>
                  <input
                    type="number"
                    min={0}
                    value={form.lowStockThreshold}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        lowStockThreshold: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-[#DED8D0] text-sm tabular-nums focus:outline-none focus:border-[#9C1B57]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#444]">Product Type</label>
                  <select
                    value={form.productType}
                    onChange={(e) => setForm((prev) => ({ ...prev, productType: e.target.value }))}
                    className="w-full px-2.5 py-2 rounded-lg border border-[#DED8D0] text-sm bg-white focus:outline-none focus:border-[#9C1B57]"
                  >
                    {PRODUCT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#444]">Finish / Color</label>
                  <select
                    value={form.color}
                    onChange={(e) => setForm((prev) => ({ ...prev, color: e.target.value }))}
                    className="w-full px-2.5 py-2 rounded-lg border border-[#DED8D0] text-sm bg-white focus:outline-none focus:border-[#9C1B57]"
                  >
                    {COLORS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#444]">Collections</label>
                <div className="flex flex-wrap gap-2">
                  {COLLECTION_OPTIONS.map((col) => {
                    const selected = form.collections.includes(col);
                    return (
                      <button
                        key={col}
                        type="button"
                        onClick={() => toggleCollectionOption(col)}
                        className={`px-3 py-1 rounded-full text-xs font-medium border cursor-pointer transition-colors ${
                          selected
                            ? 'bg-[#9C1B57] border-[#9C1B57] text-white'
                            : 'bg-white border-[#DED8D0] text-[#555] hover:border-[#9C1B57]'
                        }`}
                      >
                        {col}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-[#444]">Description</label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
                  placeholder="Short description of finish, stones, and gifting occasion..."
                  className="w-full px-3 py-2 rounded-lg border border-[#DED8D0] text-sm focus:outline-none focus:border-[#9C1B57] resize-none"
                />
              </div>

              {formError && (
                <div role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
                  {formError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#EFEAE4]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-5 py-2 rounded-full border border-[#DED8D0] text-xs font-semibold text-[#444] hover:bg-[#F5F1ED] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingProduct || uploadingImage}
                  className="px-6 py-2 rounded-full bg-[#9C1B57] hover:bg-[#7A1E46] disabled:opacity-55 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  {savingProduct && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {editingProduct ? 'Save Changes' : 'Add to Inventory'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/50 animate-fade-in"
            onClick={() => !deleting && setDeleteTarget(null)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Delete Product"
            className="relative z-10 w-full max-w-sm bg-white rounded-2xl p-6 shadow-2xl border border-[#EFEAE4] animate-fade-up space-y-4"
          >
            <h3 className="font-serif text-2xl text-[#1E1E1E]">Delete Jewelry Item?</h3>
            <p className="text-xs text-[#555] leading-relaxed">
              This will permanently remove <strong>{deleteTarget.title}</strong> ({deleteTarget.sku}) from both your inventory and the live storefront catalog.
            </p>
            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="flex-1 py-2 rounded-full border border-[#DED8D0] text-xs font-semibold text-[#444] hover:bg-[#F5F1ED] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="flex-1 py-2 rounded-full bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-55 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {deleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
