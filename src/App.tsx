import { useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import AOS from 'aos';
import {
  Check,
  ChevronRight,
  LayoutGrid,
  LogOut,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  ASSETS,
  MAX_CATALOG_PRICE,
  PRICE_TIERS,
  PRODUCTS,
} from './data/catalog';
import type {
  CartItem,
  CustomerProfile,
  GridCols,
  OrderRecord,
  Product,
  ProductVariant,
  SortOption,
} from './types';
import { Header } from './components/Header';
import { FilterSidebar, type FilterState } from './components/FilterSidebar';
import { ProductCard } from './components/ProductCard';
import { ProductDetailModal } from './components/ProductDetailModal';
import { VariantSelectorModal } from './components/VariantSelectorModal';
import { CartDrawer } from './components/CartDrawer';
import { FloatingWidgets } from './components/FloatingWidgets';
import { Footer } from './components/Footer';
import {
  InfoModal,
  SearchOverlay,
  WishlistDrawer,
} from './components/Overlays';
import {
  buildOrderConfirmationDraft,
  GmailDrawer,
  type ComposeDraft,
} from './components/GmailDrawer';
import type { User } from 'firebase/auth';
import {
  clearCachedGmailToken,
  gmailLogout,
  googleGmailSignIn,
  initGmailAuth,
} from './lib/gmailAuth';
import {
  appendOrderToGoogleSheet,
  loadSavedSheetConfig,
  saveSheetConfig,
  SheetsAuthError,
  type GoogleSheetConfig,
} from './lib/googleSheets';
import {
  AuthModal,
  type AuthModalMode,
} from './components/AuthModal';
import {
  ensureUserProfile,
  signOutCustomer,
  subscribeCustomerAuth,
  testStoreConnection,
} from './lib/customerFirebase';
import { syncCustomerProfileToSupabase } from './lib/supabaseClient';
import { sortOrdersByDate } from './lib/exportOrders';
import { AdminAuthModal } from './components/AdminAuthModal';
import { InventoryDashboard } from './components/InventoryDashboard';
import { fetchPublicCatalog, logoutAdmin } from './lib/inventoryApi';

gsap.registerPlugin(ScrollTrigger);

const DEFAULT_FILTERS: FilterState = {
  productTypes: [],
  colors: [],
  minPrice: 0,
  maxPrice: MAX_CATALOG_PRICE,
  availability: [],
};

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  const appRef = useRef<HTMLDivElement>(null);
  const heroImgRef = useRef<HTMLImageElement>(null);
  const catalogRef = useRef<HTMLElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const isFirstFilterRun = useRef(true);

  const [catalogProducts, setCatalogProducts] = useState<Product[]>(PRODUCTS);
  const [cart, setCart] = useState<CartItem[]>(() => readStorage('smaura_cart', []));
  const [wishlist, setWishlist] = useState<string[]>(() => readStorage('smaura_wishlist', []));
  const [orders, setOrders] = useState<OrderRecord[]>(() => readStorage('smaura_orders', []));
  const [sheetConfig, setSheetConfig] = useState<GoogleSheetConfig | null>(() =>
    loadSavedSheetConfig(),
  );

  // Admin & Inventory Management state (session token held strictly in memory)
  const [adminEmail, setAdminEmail] = useState<string | null>(null);
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [inventoryOpen, setInventoryOpen] = useState(false);

  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [sortBy, setSortBy] = useState<SortOption>('date-desc');
  const [gridCols, setGridCols] = useState<GridCols>(3);
  const [activeTier, setActiveTier] = useState<number | null>(null);
  const [activeCollection, setActiveCollection] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeNav, setActiveNav] = useState<string>('Gifting');

  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [wishlistOpen, setWishlistOpen] = useState(false);
  const [infoModalKey, setInfoModalKey] = useState<string | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<{
    product: Product;
    variantIdx: number;
  } | null>(null);
  const [variantSelectState, setVariantSelectState] = useState<{
    product: Product;
    variantIdx: number;
  } | null>(null);
  const [appliedHintCoupon, setAppliedHintCoupon] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  // Gmail integration state (access token held strictly in memory)
  const [gmailOpen, setGmailOpen] = useState(false);
  const [gmailDraft, setGmailDraft] = useState<ComposeDraft | null>(null);
  const [gmailUser, setGmailUser] = useState<User | null>(null);
  const [gmailToken, setGmailToken] = useState<string | null>(null);
  const [gmailCheckingAuth, setGmailCheckingAuth] = useState(true);
  const [gmailSigningIn, setGmailSigningIn] = useState(false);
  const [gmailAuthNotice, setGmailAuthNotice] = useState<string | null>(null);

  // Customer Firebase Auth state (project: sm-aura-collection)
  const [customerUser, setCustomerUser] = useState<User | null>(null);
  const [customerProfile, setCustomerProfile] = useState<CustomerProfile | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<AuthModalMode>('signin');
  const [accountModalOpen, setAccountModalOpen] = useState(false);

  useEffect(() => {
    void testStoreConnection();
    const unsubscribe = subscribeCustomerAuth((signedIn) => {
      setCustomerUser(signedIn);
      if (signedIn) {
        ensureUserProfile(signedIn)
          .then((profile) => setCustomerProfile(profile))
          .catch(() => {
            setCustomerProfile((prev) => prev);
          });
      } else {
        setCustomerProfile(null);
      }
    });
    return unsubscribe;
  }, []);

  // Hydrate live product catalog & stock counts from server
  useEffect(() => {
    let active = true;
    fetchPublicCatalog()
      .then((liveProducts) => {
        if (active && liveProducts.length > 0) {
          setCatalogProducts(liveProducts);
        }
      })
      .catch(() => {
        // Keep bundled catalog fallback if offline
      });
    return () => {
      active = false;
    };
  }, []);

  // Optional ?admin=1 URL parameter opens Admin sign-in modal directly
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('admin') === '1') {
      setAdminModalOpen(true);
    }
  }, []);

  const handleOpenAdmin = () => {
    if (adminEmail) {
      setInventoryOpen(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setAdminModalOpen(true);
  };

  const handleAdminAuthenticated = (email: string) => {
    setAdminEmail(email);
    setAdminModalOpen(false);
    setInventoryOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    showToast('Admin signed in — Inventory tab unlocked');
  };

  const handleAdminLogout = async () => {
    await logoutAdmin();
    setAdminEmail(null);
    setInventoryOpen(false);
    showToast('Signed out of Admin');
  };

  const handleOpenAccount = (mode: AuthModalMode = 'signin') => {
    if (!customerUser) {
      setAuthModalMode(mode);
      setAuthModalOpen(true);
      return;
    }
    setAccountModalOpen(true);
  };

  const handleCustomerSignOut = async () => {
    await signOutCustomer();
    setCustomerUser(null);
    setCustomerProfile(null);
    setAccountModalOpen(false);
    showToast('Signed out of your account');
  };

  useEffect(() => {
    const unsubscribe = initGmailAuth(
      (signedInUser, accessToken) => {
        setGmailUser(signedInUser);
        setGmailToken(accessToken);
        setGmailCheckingAuth(false);
      },
      () => {
        setGmailUser(null);
        setGmailToken(null);
        setGmailCheckingAuth(false);
      },
    );
    return unsubscribe;
  }, []);

  const handleGmailSignIn = async () => {
    setGmailSigningIn(true);
    setGmailAuthNotice(null);
    try {
      const result = await googleGmailSignIn();
      setGmailUser(result.user);
      setGmailToken(result.accessToken);
      showToast(`Connected Gmail: ${result.user.email ?? 'Google account'}`);
    } catch {
      setGmailAuthNotice('Sign-in was cancelled or blocked. Please allow pop-ups and try again.');
    } finally {
      setGmailSigningIn(false);
    }
  };

  const handleGmailSignOut = async () => {
    await gmailLogout();
    setGmailUser(null);
    setGmailToken(null);
    setGmailAuthNotice(null);
    showToast('Disconnected Google account');
  };

  const handleOpenEmailOrder = (order: OrderRecord) => {
    setCartOpen(false);
    setGmailDraft(buildOrderConfirmationDraft(order));
    setGmailOpen(true);
  };

  const handleUpdateSheetConfig = (next: GoogleSheetConfig | null) => {
    setSheetConfig(next);
    saveSheetConfig(next);
  };

  useEffect(() => {
    try {
      localStorage.setItem('smaura_cart', JSON.stringify(cart));
    } catch {
      // ignore storage quota errors
    }
  }, [cart]);

  useEffect(() => {
    try {
      localStorage.setItem('smaura_wishlist', JSON.stringify(wishlist));
    } catch {
      // ignore
    }
  }, [wishlist]);

  useEffect(() => {
    try {
      localStorage.setItem('smaura_orders', JSON.stringify(orders));
    } catch {
      // ignore
    }
  }, [orders]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2600);
  };

  const scrollToCatalog = () => {
    window.setTimeout(() => {
      catalogRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 40);
  };

  const handleCopyCode = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => undefined);
    setAppliedHintCoupon(code);
    showToast(`Coupon code ${code} copied!`);
  };

  const handleResetAll = () => {
    setInventoryOpen(false);
    setFilters(DEFAULT_FILTERS);
    setActiveTier(null);
    setActiveCollection(null);
    setSearchQuery('');
    setSortBy('date-desc');
    setActiveNav('Gifting');
  };

  const handleSelectPriceTier = (max: number) => {
    if (activeTier === max) {
      setActiveTier(null);
      setFilters((prev) => ({ ...prev, maxPrice: MAX_CATALOG_PRICE }));
    } else {
      setActiveTier(max);
      setFilters((prev) => ({
        ...prev,
        minPrice: 0,
        maxPrice: Math.min(max, MAX_CATALOG_PRICE),
      }));
      scrollToCatalog();
    }
  };

  const handleSelectCollection = (collection: string) => {
    setFilters(DEFAULT_FILTERS);
    setActiveTier(null);
    setSearchQuery('');
    setActiveCollection(collection);
    setActiveNav('Gifting');
    scrollToCatalog();
  };

  const handleSelectCategorySearch = (term: string) => {
    setFilters(DEFAULT_FILTERS);
    setActiveTier(null);
    setActiveCollection(null);
    setSearchQuery(term);
    scrollToCatalog();
  };

  const handleSelectNavQuick = (
    nav: 'Gifting' | 'BestSellers' | 'New Launch' | 'Gen-Z' | 'Sale',
  ) => {
    setFilters(DEFAULT_FILTERS);
    setActiveTier(null);
    setActiveCollection(null);
    setSearchQuery('');
    setActiveNav(nav);
    if (nav === 'BestSellers') {
      setSortBy('best-selling');
    } else if (nav === 'New Launch') {
      setSortBy('date-desc');
    } else if (nav === 'Sale') {
      setSortBy('discount-desc');
    } else if (nav === 'Gen-Z') {
      setSortBy('date-desc');
    } else {
      setSortBy('date-desc');
    }
    scrollToCatalog();
  };

  const handleAddToCart = (
    product: Product,
    variantLabel?: string,
    variantImage?: string,
    qty = 1,
    overridePrice?: number,
    overrideCompareAt?: number,
    openDrawer = true,
  ) => {
    const key = `${product.id}__${variantLabel ?? 'default'}`;
    const itemPrice = overridePrice ?? product.price;
    const itemCompare = overrideCompareAt ?? product.compareAtPrice;
    setCart((prev) => {
      const existing = prev.find((i) => i.key === key);
      if (existing) {
        return prev.map((i) =>
          i.key === key ? { ...i, quantity: i.quantity + qty } : i,
        );
      }
      return [
        ...prev,
        {
          key,
          productId: product.id,
          variantLabel,
          title: product.title,
          price: itemPrice,
          compareAtPrice: itemCompare,
          image: variantImage ?? product.image,
          quantity: qty,
        },
      ];
    });
    if (openDrawer) {
      setCartOpen(true);
    } else {
      showToast(`Added to basket — ${product.title}`);
    }
  };

  const handleConfirmVariant = (product: Product, variant: ProductVariant) => {
    setVariantSelectState(null);
    handleAddToCart(
      product,
      variant.label,
      variant.image,
      1,
      variant.price,
      variant.compareAtPrice,
      true,
    );
  };

  const handleBuyNow = (
    product: Product,
    variantLabel?: string,
    variantImage?: string,
    qty = 1,
  ) => {
    handleAddToCart(product, variantLabel, variantImage, qty, undefined, undefined, true);
  };

  const handleToggleWishlist = (id: string) => {
    setWishlist((prev) => {
      const exists = prev.includes(id);
      showToast(exists ? 'Removed from wishlist' : 'Saved to wishlist');
      return exists ? prev.filter((item) => item !== id) : [...prev, id];
    });
  };

  const handleOrderPlaced = (order: OrderRecord) => {
    const now = new Date();
    const enrichedOrder: OrderRecord = {
      ...order,
      createdAtIso: order.createdAtIso ?? now.toISOString(),
      orderTime:
        order.orderTime ??
        now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
    };

    const nextOrders = sortOrdersByDate([enrichedOrder, ...orders], 'desc');
    setOrders(nextOrders);
    setCart([]);

    // Automatically deduct ordered quantities from live inventory & record sale/purchase totals
    void fetch('/api/orders/deduct-stock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: enrichedOrder.id,
        createdAtIso: enrichedOrder.createdAtIso,
        customer: {
          name: enrichedOrder.customer.name,
          phone: enrichedOrder.customer.phone,
          email: enrichedOrder.customer.email,
          paymentMethod: enrichedOrder.customer.paymentMethod,
        },
        items: enrichedOrder.items.map((item) => ({
          productId: item.productId,
          title: item.title,
          quantity: item.quantity,
          price: item.price,
        })),
        total: enrichedOrder.total,
        paymentStatus: enrichedOrder.paymentStatus,
      }),
    })
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json().catch(() => ({}))) as { products?: Product[] };
        if (Array.isArray(data.products) && data.products.length > 0) {
          setCatalogProducts(data.products);
        }
      })
      .catch(() => {
        // non-blocking stock sync fallback
      });

    // Push new orders server-side to the store's Google Apps Script Web App
    // so EVERY customer's order goes straight to the live Google Sheet (no Excel download).
    void fetch('/api/orders/sheet-sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(enrichedOrder),
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as {
          synced?: boolean;
          error?: string;
        };
        if (!res.ok || !data.synced) {
          throw new Error(data.error || 'Webhook sync failed');
        }
        if (sheetConfig) {
          handleUpdateSheetConfig({
            ...sheetConfig,
            lastSyncedAt: new Date().toISOString(),
          });
        }
        showToast(`Order ${order.id} saved live to Google Sheet!`);
      })
      .catch((sheetErr: unknown) => {
        // Fallback: if the store owner is signed into Google Sheets OAuth, append directly
        if (sheetConfig?.spreadsheetId && sheetConfig.autoSync && gmailToken) {
          void appendOrderToGoogleSheet(gmailToken, sheetConfig, enrichedOrder)
            .then(() => {
              handleUpdateSheetConfig({
                ...sheetConfig,
                lastSyncedAt: new Date().toISOString(),
              });
              showToast(`Order ${order.id} saved live to Google Sheet!`);
            })
            .catch((err: unknown) => {
              if (err instanceof SheetsAuthError) {
                clearCachedGmailToken();
                setGmailToken(null);
                setGmailAuthNotice(err.message);
              }
              showToast(`Order ${order.id} placed — could not sync to Google Sheet.`);
            });
        } else {
          const msg =
            sheetErr instanceof Error && sheetErr.message
              ? sheetErr.message
              : 'Could not sync to Google Sheet.';
          console.warn('[Sheet Sync]', msg);
          showToast(`Order ${order.id} placed! (Google Sheet access needs updating)`);
        }
      });
  };

  // Filtered & sorted product list
  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = catalogProducts.filter((p) => {
      // Quick nav slices
      if (activeNav === 'Gen-Z' && !p.isGenZ) return false;

      // Collection filter
      if (
        activeCollection &&
        !p.collections.some((c) => c.toLowerCase() === activeCollection.toLowerCase())
      ) {
        return false;
      }

      // Free-text / category tag filter
      if (q) {
        const keywords = q
          .replace(/[,/]/g, ' ')
          .split(/\s+/)
          .filter((w) => w.length > 2 && !['for', 'and', 'with', 'gifts', 'gift', 'women', 'her'].includes(w));
        const haystack = [
          p.title,
          p.color,
          p.productType,
          p.description,
          ...p.collections,
          ...p.occasions,
          p.badge ?? '',
        ]
          .join(' ')
          .toLowerCase();
        const exactMatch = haystack.includes(q);
        const keywordMatch =
          keywords.length > 0 && keywords.some((kw) => haystack.includes(kw));
        if (!exactMatch && !keywordMatch) return false;
      }

      // Product type checkboxes
      if (filters.productTypes.length > 0) {
        const matched = filters.productTypes.some((ft) => {
          const normFt = ft.toLowerCase().replace(/\s+/g, '');
          const normP = p.productType.toLowerCase().replace(/\s+/g, '');
          return normP === normFt || normP.includes(normFt.split(',')[0]);
        });
        if (!matched) return false;
      }

      // Color checkboxes
      if (filters.colors.length > 0) {
        const colorMatched =
          filters.colors.includes(p.color) ||
          (p.variants?.some((v) => filters.colors.includes(v.color)) ?? false);
        if (!colorMatched) return false;
      }

      // Price range
      if (p.price < filters.minPrice || p.price > filters.maxPrice) return false;

      // Availability
      if (filters.availability.length === 1) {
        if (filters.availability[0] === 'in' && !p.inStock) return false;
        if (filters.availability[0] === 'out' && p.inStock) return false;
      }

      return true;
    });

    const sorted = [...list];
    switch (sortBy) {
      case 'date-asc':
        sorted.sort((a, b) => a.dateAdded - b.dateAdded);
        break;
      case 'price-asc':
        sorted.sort((a, b) => a.price - b.price);
        break;
      case 'price-desc':
        sorted.sort((a, b) => b.price - a.price);
        break;
      case 'best-selling':
        sorted.sort(
          (a, b) =>
            (b.badge === 'Best Seller' ? 1 : 0) - (a.badge === 'Best Seller' ? 1 : 0) ||
            (b.reviewCount ?? 0) - (a.reviewCount ?? 0),
        );
        break;
      case 'rating-desc':
        sorted.sort(
          (a, b) => (b.rating ?? 0) - (a.rating ?? 0) || (b.reviewCount ?? 0) - (a.reviewCount ?? 0),
        );
        break;
      case 'discount-desc':
        sorted.sort((a, b) => b.discountPercent - a.discountPercent);
        break;
      case 'date-desc':
      default:
        sorted.sort((a, b) => b.dateAdded - a.dateAdded);
    }
    return sorted;
  }, [catalogProducts, filters, sortBy, activeCollection, searchQuery, activeNav]);

  const cartCount = cart.reduce((sum, i) => sum + i.quantity, 0);

  const gridClass =
    gridCols === 2
      ? 'grid-cols-2'
      : gridCols === 4
      ? 'grid-cols-2 md:grid-cols-3 xl:grid-cols-4'
      : 'grid-cols-2 lg:grid-cols-3';

  const hasActiveFilterChips =
    Boolean(activeCollection) ||
    Boolean(searchQuery) ||
    activeNav === 'Gen-Z' ||
    filters.productTypes.length > 0 ||
    filters.colors.length > 0 ||
    filters.availability.length > 0 ||
    filters.minPrice > 0 ||
    filters.maxPrice < MAX_CATALOG_PRICE;

  // Initialize AOS + GSAP master entrance timeline + hero parallax
  useEffect(() => {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    AOS.init({
      duration: 720,
      easing: 'ease-out-cubic',
      once: true,
      offset: 50,
      disable: () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    });

    if (prefersReduced) return;

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({
        defaults: { ease: 'power3.out' },
      });

      tl.from('.gsap-header-logo', {
        opacity: 0,
        y: -12,
        duration: 0.45,
        clearProps: 'transform,opacity',
      })
        .from(
          '.gsap-nav-item',
          {
            opacity: 0,
            y: -10,
            duration: 0.38,
            stagger: 0.035,
            clearProps: 'transform,opacity',
          },
          '-=0.3',
        )
        .from(
          '.gsap-header-action',
          {
            opacity: 0,
            scale: 0.86,
            duration: 0.32,
            stagger: 0.05,
            clearProps: 'transform,opacity',
          },
          '-=0.3',
        )
        .from(
          '.gsap-breadcrumb',
          {
            opacity: 0,
            x: -10,
            duration: 0.35,
            clearProps: 'transform,opacity',
          },
          '-=0.22',
        )
        .from(
          '.gsap-hero-card',
          {
            opacity: 0,
            scale: 1.025,
            y: 16,
            duration: 0.72,
            clearProps: 'transform,opacity',
          },
          '-=0.22',
        )
        .from(
          '.gsap-hero-title',
          {
            opacity: 0,
            y: 22,
            duration: 0.55,
            clearProps: 'transform,opacity',
          },
          '-=0.45',
        )
        .from(
          '.gsap-tier-card',
          {
            opacity: 0,
            y: 20,
            scale: 0.96,
            duration: 0.48,
            stagger: 0.075,
            clearProps: 'transform,opacity',
          },
          '-=0.35',
        )
        .from(
          '.gsap-toolbar',
          {
            opacity: 0,
            y: 12,
            duration: 0.4,
            clearProps: 'transform,opacity',
          },
          '-=0.25',
        );

      // Subtle continuous parallax on hero banner while scrolling down
      if (heroImgRef.current) {
        gsap.to(heroImgRef.current, {
          yPercent: 7,
          scale: 1.06,
          ease: 'none',
          scrollTrigger: {
            trigger: '.gsap-hero-card',
            start: 'top top',
            end: 'bottom top',
            scrub: 0.35,
          },
        });
      }

      // First-view staggered reveal for the product grid using ScrollTrigger
      if (gridRef.current) {
        const cards = gridRef.current.querySelectorAll('.product-card-item');
        if (cards.length > 0) {
          gsap.from(cards, {
            opacity: 0,
            y: 24,
            duration: 0.55,
            stagger: { amount: 0.45, from: 'start' },
            ease: 'power2.out',
            clearProps: 'transform,opacity',
            scrollTrigger: {
              trigger: gridRef.current,
              start: 'top 90%',
              once: true,
            },
          });
        }
      }
    }, appRef);

    return () => {
      ctx.revert();
    };
  }, []);

  // Re-animate product cards on filter / sort / grid-column changes
  useEffect(() => {
    if (isFirstFilterRun.current) {
      isFirstFilterRun.current = false;
      return;
    }
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || !gridRef.current) {
      AOS.refresh();
      return;
    }
    const cards = gridRef.current.querySelectorAll('.product-card-item');
    if (cards.length === 0) return;

    const tween = gsap.fromTo(
      cards,
      { opacity: 0, y: 18, scale: 0.97 },
      {
        opacity: 1,
        y: 0,
        scale: 1,
        duration: 0.38,
        stagger: { amount: 0.28, from: 'start' },
        ease: 'power2.out',
        clearProps: 'transform,opacity',
      },
    );

    const refreshTimer = window.setTimeout(() => {
      AOS.refresh();
      ScrollTrigger.refresh();
    }, 420);

    return () => {
      tween.kill();
      window.clearTimeout(refreshTimer);
    };
  }, [filteredProducts, gridCols]);

  return (
    <div ref={appRef} className="min-h-screen flex flex-col bg-white text-[#222222]">
      <Header
        cartCount={cartCount}
        wishlistCount={wishlist.length}
        activeNav={activeNav}
        onResetAll={handleResetAll}
        onSelectCollection={handleSelectCollection}
        onSelectCategorySearch={handleSelectCategorySearch}
        onSelectNavQuick={handleSelectNavQuick}
        onSelectDeal={(code, maxPrice) => {
          if (code) handleCopyCode(code);
          if (maxPrice) {
            setActiveTier(maxPrice);
            setFilters({ ...DEFAULT_FILTERS, maxPrice });
            scrollToCatalog();
          }
        }}
        onOpenInfo={(key) => setInfoModalKey(key)}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenCart={() => setCartOpen(true)}
        onOpenWishlist={() => setWishlistOpen(true)}
        onOpenGmail={() => {
          setGmailDraft(null);
          setGmailOpen(true);
        }}
        gmailConnected={Boolean(gmailUser && gmailToken)}
        onOpenAccount={() => handleOpenAccount('signin')}
        customerSignedIn={Boolean(customerUser)}
        customerInitial={(
          customerProfile?.fullName ||
          customerUser?.displayName ||
          customerUser?.email ||
          'U'
        )
          .charAt(0)
          .toUpperCase()}
        isAdmin={Boolean(adminEmail)}
        inventoryActive={inventoryOpen}
        onOpenInventory={() => {
          setInventoryOpen(true);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      {inventoryOpen && adminEmail ? (
        <main className="flex-1">
          <InventoryDashboard
            adminEmail={adminEmail}
            onCloseToStore={() => setInventoryOpen(false)}
            onLogout={() => void handleAdminLogout()}
            onSessionExpired={() => {
              setAdminEmail(null);
              setInventoryOpen(false);
              setAdminModalOpen(true);
            }}
            onCatalogUpdated={(publicProducts) => setCatalogProducts(publicProducts)}
            onNotify={showToast}
          />
        </main>
      ) : (
      <main className="flex-1">
        {/* Breadcrumb */}
        <div className="gsap-breadcrumb max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-3">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[12.5px] text-[#555]">
            <button
              type="button"
              onClick={handleResetAll}
              className="hover:text-[#9C1B57] transition-colors cursor-pointer"
            >
              Home
            </button>
            <ChevronRight className="w-3.5 h-3.5 text-[#999]" />
            <span className="text-[#222] font-medium">
              {activeCollection ?? (activeNav !== 'Gifting' ? activeNav : 'Gifting Collection')}
            </span>
          </nav>
        </div>

        {/* Hero Campaign Banner */}
        <section className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={scrollToCatalog}
            className="gsap-hero-card w-full block rounded-xl overflow-hidden shadow-sm hover:shadow-md transition-shadow cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E91E73]"
            aria-label="SM AURA — Timeless Radiance. Crafted for Her. Explore the collection."
          >
            <img
              ref={heroImgRef}
              src={ASSETS.heroBanner}
              alt="SM AURA — Timeless Radiance. Crafted for Her."
              className="w-full h-auto object-cover block will-change-transform"
              referrerPolicy="no-referrer"
            />
          </button>
        </section>

        {/* Title & 4 Price-Tier Filter Cards (Exact match to Pages 6–7) */}
        <section className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 pt-8 sm:pt-10 pb-6">
          <h1 className="gsap-hero-title font-serif text-[36px] sm:text-[46px] font-medium text-[#2A2A2A] tracking-tight leading-tight">
            {activeCollection ? `${activeCollection} Collection` : 'Gifting Collection'}
          </h1>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5 sm:gap-5 mt-5 sm:mt-6">
            {PRICE_TIERS.map((tier) => {
              const isSelected = activeTier === tier.max;
              return (
                <button
                  key={tier.label}
                  type="button"
                  onClick={(e) => {
                    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
                      gsap.fromTo(
                        e.currentTarget,
                        { scale: 0.95 },
                        {
                          scale: 1,
                          duration: 0.42,
                          ease: 'elastic.out(1, 0.5)',
                          clearProps: 'transform',
                        },
                      );
                    }
                    handleSelectPriceTier(tier.max);
                  }}
                  className={`gsap-tier-card tier-card-sheen text-left px-5 py-4 sm:px-7 sm:py-6 rounded-xl border transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md cursor-pointer ${
                    isSelected
                      ? 'border-[#E91E73] bg-[#FFF5F8] shadow-sm'
                      : 'border-[#E5E2DE] bg-white hover:border-[#D9A7BA] hover:bg-[#FFFAFC]'
                  }`}
                >
                  <span className="block text-[14px] sm:text-[15px] text-[#8E8E8E]">
                    Under
                  </span>
                  <span
                    className={`block font-serif text-[34px] sm:text-[44px] leading-none mt-1.5 tabular-nums ${
                      isSelected ? 'text-[#9C1B57]' : 'text-[#8C8C8C]'
                    }`}
                  >
                    {tier.label}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Catalog Toolbar + Filter Sidebar + Product Grid */}
        <section
          ref={catalogRef}
          className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-6 scroll-mt-24"
        >
          {/* Toolbar */}
          <div className="gsap-toolbar flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#EFEAE4]">
            <div className="flex items-center gap-3">
              {/* Mobile Filter Trigger */}
              <button
                type="button"
                onClick={() => setFilterDrawerOpen(true)}
                className="lg:hidden inline-flex items-center gap-2 px-4 py-2 rounded-full border border-[#DDD] hover:border-[#E91E73] text-[13px] font-medium text-[#222] cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Filter
              </button>

              <p className="text-[14px] text-[#444] tabular-nums">
                <span className="font-semibold text-[#1E1E1E]">
                  {filteredProducts.length}
                </span>{' '}
                {filteredProducts.length === 1 ? 'item' : 'items'}
                {!hasActiveFilterChips && (
                  <span className="text-[#8C8C8C] hidden sm:inline">
                    {' '}· Featured gifting catalog
                  </span>
                )}
              </p>
            </div>

            <div className="flex items-center gap-4">
              {/* Sort Select */}
              <label className="flex items-center gap-2 text-[13px] text-[#555]">
                <span className="hidden sm:inline">Sort</span>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  aria-label="Sort products"
                  className="bg-white border border-[#E0DAD3] rounded-md px-2.5 py-1.5 text-[13px] font-medium text-[#222] focus:outline-none focus:border-[#E91E73] cursor-pointer"
                >
                  <option value="date-desc">Date, new to old</option>
                  <option value="date-asc">Date, old to new</option>
                  <option value="price-asc">Price, low to high</option>
                  <option value="price-desc">Price, high to low</option>
                  <option value="best-selling">Best selling</option>
                  <option value="rating-desc">Rating, high to low</option>
                  <option value="discount-desc">Discount, high to low</option>
                </select>
              </label>

              {/* Grid View Switcher (matching Page 7's 2/3/4 col dots) */}
              <div className="hidden md:flex items-center gap-1 border border-[#E5E0DA] rounded-md p-0.5">
                {([2, 3, 4] as GridCols[]).map((cols) => (
                  <button
                    key={cols}
                    type="button"
                    aria-label={`${cols} columns`}
                    onClick={() => setGridCols(cols)}
                    className={`px-2 py-1 rounded text-xs font-medium flex items-center gap-1 transition-colors cursor-pointer ${
                      gridCols === cols
                        ? 'bg-[#FFF5F8] text-[#9C1B57]'
                        : 'text-[#777] hover:text-[#222]'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    <span className="tabular-nums">{cols}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Active Filter Chips */}
          {hasActiveFilterChips && (
            <div className="flex flex-wrap items-center gap-2 pt-4">
              {activeCollection && (
                <button
                  type="button"
                  onClick={() => setActiveCollection(null)}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FFF5F8] border border-[#F2BFD2] text-xs font-medium text-[#9C1B57] cursor-pointer"
                >
                  Collection: {activeCollection}
                  <X className="w-3 h-3" />
                </button>
              )}
              {activeNav === 'Gen-Z' && (
                <button
                  type="button"
                  onClick={() => setActiveNav('Gifting')}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FFF5F8] border border-[#F2BFD2] text-xs font-medium text-[#9C1B57] cursor-pointer"
                >
                  Gen-Z Picks
                  <X className="w-3 h-3" />
                </button>
              )}
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FFF5F8] border border-[#F2BFD2] text-xs font-medium text-[#9C1B57] cursor-pointer"
                >
                  “{searchQuery}”
                  <X className="w-3 h-3" />
                </button>
              )}
              {filters.productTypes.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() =>
                    setFilters((prev) => ({
                      ...prev,
                      productTypes: prev.productTypes.filter((x) => x !== t),
                    }))
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FAF6F4] border border-[#E4D3B3] text-xs text-[#333] cursor-pointer"
                >
                  {t}
                  <X className="w-3 h-3" />
                </button>
              ))}
              {filters.colors.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() =>
                    setFilters((prev) => ({
                      ...prev,
                      colors: prev.colors.filter((x) => x !== c),
                    }))
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FAF6F4] border border-[#E4D3B3] text-xs text-[#333] cursor-pointer"
                >
                  {c}
                  <X className="w-3 h-3" />
                </button>
              ))}
              {(filters.minPrice > 0 || filters.maxPrice < MAX_CATALOG_PRICE) && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTier(null);
                    setFilters((prev) => ({
                      ...prev,
                      minPrice: 0,
                      maxPrice: MAX_CATALOG_PRICE,
                    }));
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FAF6F4] border border-[#E4D3B3] text-xs text-[#333] tabular-nums cursor-pointer"
                >
                  ₹{filters.minPrice} – ₹{filters.maxPrice}
                  <X className="w-3 h-3" />
                </button>
              )}
              {filters.availability.map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() =>
                    setFilters((prev) => ({
                      ...prev,
                      availability: prev.availability.filter((x) => x !== a),
                    }))
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FAF6F4] border border-[#E4D3B3] text-xs text-[#333] cursor-pointer"
                >
                  {a === 'in' ? 'In stock' : 'Out of stock'}
                  <X className="w-3 h-3" />
                </button>
              ))}
              <button
                type="button"
                onClick={handleResetAll}
                className="text-xs font-medium text-[#9C1B57] hover:underline ml-1 cursor-pointer"
              >
                Clear all
              </button>
            </div>
          )}

          {/* Sidebar + Product Grid Layout */}
          <div className="flex gap-8 pt-6 items-start">
            {/* Desktop Sticky Filter Sidebar */}
            <aside className="hidden lg:block w-[240px] xl:w-[260px] shrink-0 sticky top-28">
              <div data-aos="fade-right" data-aos-duration="650">
                <FilterSidebar
                  filters={filters}
                  resultCount={filteredProducts.length}
                  totalCount={catalogProducts.length}
                  onChange={(next) => {
                    setFilters(next);
                    setActiveTier(null);
                  }}
                  onClearAll={handleResetAll}
                />
              </div>
            </aside>

            {/* Product Grid */}
            <div className="flex-1 min-w-0">
              {filteredProducts.length === 0 ? (
                <div
                  data-aos="fade-up"
                  className="py-16 text-center rounded-2xl border border-dashed border-[#E4D3B3] bg-[#FCFBF9] px-6"
                >
                  <p className="font-serif text-3xl text-[#222]">No matching jewellery found</p>
                  <p className="text-sm text-[#666] mt-2 max-w-md mx-auto">
                    Try adjusting your price range, clearing a color or product type filter, or browsing our full gifting collection.
                  </p>
                  <button
                    type="button"
                    onClick={handleResetAll}
                    className="mt-5 px-6 py-2.5 rounded-full border border-[#F2BFD2] bg-[#FFF5F8] hover:bg-[#FCE4EC] text-[#9C1B57] text-sm font-medium cursor-pointer"
                  >
                    Reset all filters
                  </button>
                </div>
              ) : (
                <div ref={gridRef} className={`grid ${gridClass} gap-3.5 sm:gap-5`}>
                  {filteredProducts.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      isWishlisted={wishlist.includes(product.id)}
                      onToggleWishlist={handleToggleWishlist}
                      onAddToCart={(p, vLabel, vImg, vPrice, vCompare) =>
                        handleAddToCart(p, vLabel, vImg, 1, vPrice, vCompare, true)
                      }
                      onRequestVariantSelect={(p, idx = 0) =>
                        setVariantSelectState({ product: p, variantIdx: idx })
                      }
                      onOpenDetail={(p, idx = 0) =>
                        setSelectedProduct({ product: p, variantIdx: idx })
                      }
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      </main>
      )}

      {!(inventoryOpen && adminEmail) && (
      <Footer
        onFilterColor={(color) => {
          setFilters({ ...DEFAULT_FILTERS, colors: [color] });
          setActiveTier(null);
          setActiveCollection(null);
          setSearchQuery('');
          scrollToCatalog();
        }}
        onSearchTag={(tag) => {
          handleSelectCategorySearch(tag);
        }}
        onOpenInfo={(key) => setInfoModalKey(key)}
        onOpenAdmin={handleOpenAdmin}
      />
      )}

      {/* Mobile Filter Slide-Over Drawer */}
      {filterDrawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/45 animate-fade-in"
            onClick={() => setFilterDrawerOpen(false)}
          />
          <div className="relative z-10 w-[86%] max-w-sm bg-white h-full p-5 shadow-2xl animate-slide-in-left">
            <FilterSidebar
              filters={filters}
              resultCount={filteredProducts.length}
              totalCount={catalogProducts.length}
              onChange={(next) => {
                setFilters(next);
                setActiveTier(null);
              }}
              onClearAll={handleResetAll}
              onCloseMobile={() => setFilterDrawerOpen(false)}
              isMobile
            />
          </div>
        </div>
      )}

      {/* Overlays & Drawers */}
      <ProductDetailModal
        product={selectedProduct?.product ?? null}
        initialVariantIdx={selectedProduct?.variantIdx ?? 0}
        isWishlisted={
          selectedProduct ? wishlist.includes(selectedProduct.product.id) : false
        }
        onToggleWishlist={handleToggleWishlist}
        onClose={() => setSelectedProduct(null)}
        onAddToCart={handleAddToCart}
        onBuyNow={handleBuyNow}
        onCopyCode={handleCopyCode}
      />

      <VariantSelectorModal
        product={variantSelectState?.product ?? null}
        initialVariantIdx={variantSelectState?.variantIdx ?? 0}
        onClose={() => setVariantSelectState(null)}
        onConfirm={handleConfirmVariant}
      />

      <CartDrawer
        open={cartOpen}
        items={cart}
        products={catalogProducts}
        onClose={() => setCartOpen(false)}
        onUpdateQty={(key, delta) => {
          setCart((prev) =>
            prev
              .map((i) =>
                i.key === key ? { ...i, quantity: Math.max(0, i.quantity + delta) } : i,
              )
              .filter((i) => i.quantity > 0),
          );
        }}
        onRemoveItem={(key) => setCart((prev) => prev.filter((i) => i.key !== key))}
        onQuickAddProduct={(p, variant) =>
          handleAddToCart(
            p,
            variant?.label,
            variant?.image,
            1,
            variant?.price,
            variant?.compareAtPrice,
            false,
          )
        }
        onOrderPlaced={handleOrderPlaced}
        onEmailOrder={handleOpenEmailOrder}
        initialCoupon={appliedHintCoupon}
      />

      <SearchOverlay
        open={searchOpen}
        products={catalogProducts}
        onClose={() => setSearchOpen(false)}
        onSelectProduct={(p) => setSelectedProduct({ product: p, variantIdx: 0 })}
        onApplySearch={handleSelectCategorySearch}
      />

      <WishlistDrawer
        open={wishlistOpen}
        products={catalogProducts}
        productIds={wishlist}
        onClose={() => setWishlistOpen(false)}
        onRemove={handleToggleWishlist}
        onAddToCart={(p) => handleAddToCart(p)}
        onSelectProduct={(p) => setSelectedProduct({ product: p, variantIdx: 0 })}
      />

      <GmailDrawer
        open={gmailOpen}
        user={gmailUser}
        accessToken={gmailToken}
        isCheckingAuth={gmailCheckingAuth}
        isSigningIn={gmailSigningIn}
        authNotice={gmailAuthNotice}
        orders={orders}
        initialDraft={gmailDraft}
        sheetConfig={sheetConfig}
        onUpdateSheetConfig={handleUpdateSheetConfig}
        onClose={() => setGmailOpen(false)}
        onSignIn={handleGmailSignIn}
        onSignOut={handleGmailSignOut}
        onRequireReauth={(message) => {
          setGmailToken(null);
          setGmailAuthNotice(message);
        }}
      />

      <InfoModal modalKey={infoModalKey} onClose={() => setInfoModalKey(null)} />

      <AuthModal
        open={authModalOpen}
        initialMode={authModalMode}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={({ user: signedInUser, profile, warning, isNewUser }) => {
          setCustomerUser(signedInUser);
          if (profile) {
            setCustomerProfile(profile);
            void syncCustomerProfileToSupabase(profile);
          }
          setAuthModalOpen(false);
          if (warning) {
            showToast(warning);
          } else {
            showToast(
              isNewUser
                ? `Welcome, ${profile?.fullName || signedInUser.email}! Account created.`
                : `Welcome back, ${profile?.fullName || signedInUser.displayName || signedInUser.email}!`,
            );
          }
        }}
      />

      {accountModalOpen && customerUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/45 animate-fade-in"
            onClick={() => setAccountModalOpen(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="My Account"
            className="relative z-10 w-full max-w-sm bg-white rounded-2xl p-6 shadow-2xl border border-[#EFEAE4] animate-fade-up space-y-4"
          >
            <button
              type="button"
              aria-label="Close account dialog"
              onClick={() => setAccountModalOpen(false)}
              className="absolute top-4 right-4 p-1.5 text-[#666] hover:text-[#111] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-3 pr-6">
              <span className="w-11 h-11 rounded-full bg-[#9C1B57] text-white font-semibold flex items-center justify-center shrink-0">
                {(customerProfile?.fullName || customerUser.displayName || customerUser.email || 'U')
                  .charAt(0)
                  .toUpperCase()}
              </span>
              <div className="min-w-0">
                <p className="font-serif text-xl text-[#1E1E1E] truncate">
                  {customerProfile?.fullName || customerUser.displayName || 'Customer'}
                </p>
                <p className="text-xs text-[#666] truncate">{customerUser.email}</p>
                {customerProfile?.phone && (
                  <p className="text-xs text-[#777] tabular-nums">{customerProfile.phone}</p>
                )}
              </div>
            </div>
            <div className="flex gap-2.5 pt-2 border-t border-[#EFEAE4]">
              <button
                type="button"
                onClick={() => setAccountModalOpen(false)}
                className="flex-1 py-2 rounded-full border border-[#DED8D0] text-xs font-semibold text-[#444] hover:bg-[#F5F1ED] cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => void handleCustomerSignOut()}
                className="flex-1 py-2 rounded-full bg-[#9C1B57] hover:bg-[#7A1E46] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      <AdminAuthModal
        open={adminModalOpen}
        onClose={() => setAdminModalOpen(false)}
        onAuthenticated={handleAdminAuthenticated}
      />

      {!(inventoryOpen && adminEmail) && (
      <FloatingWidgets
        onSelectProduct={(p) => setSelectedProduct({ product: p, variantIdx: 0 })}
        onFilterMaxPrice={(max) => {
          setActiveTier(max);
          setFilters({ ...DEFAULT_FILTERS, maxPrice: max });
          scrollToCatalog();
        }}
        onCopyCode={handleCopyCode}
      />
      )}

      {/* Toast Feedback */}
      {toast && (
        <div
          role="status"
          className="fixed top-24 left-1/2 -translate-x-1/2 z-50 px-5 py-2.5 rounded-full bg-[#222222] text-white text-xs sm:text-sm font-medium shadow-xl flex items-center gap-2 animate-fade-up max-w-[90vw] truncate"
        >
          <Check className="w-4 h-4 text-[#F48FB1] shrink-0" />
          <span className="truncate">{toast}</span>
        </div>
      )}
    </div>
  );
}
