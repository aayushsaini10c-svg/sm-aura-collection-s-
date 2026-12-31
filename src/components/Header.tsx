import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  ChevronDown,
  Menu,
  Search,
  ShoppingBag,
  User as UserIcon,
  X,
  Heart,
  Mail,
} from 'lucide-react';
import {
  ASSETS,
  CATEGORY_GROUPS,
  COLLECTIONS,
  DEAL_BANNERS,
  MORE_LINKS,
} from '../data/catalog';

gsap.registerPlugin(ScrollTrigger);

type MegaMenuKey = 'collection' | 'category' | 'deals' | 'more' | null;

interface HeaderProps {
  cartCount: number;
  wishlistCount: number;
  activeNav: string;
  onResetAll: () => void;
  onSelectCollection: (collection: string) => void;
  onSelectCategorySearch: (term: string) => void;
  onSelectNavQuick: (nav: 'Gifting' | 'BestSellers' | 'New Launch' | 'Gen-Z' | 'Sale') => void;
  onSelectDeal: (code: string, maxPrice?: number) => void;
  onOpenInfo: (key: string) => void;
  onOpenSearch: () => void;
  onOpenCart: () => void;
  onOpenWishlist: () => void;
  onOpenGmail: () => void;
  gmailConnected?: boolean;
  onOpenAccount: () => void;
  customerSignedIn?: boolean;
  customerInitial?: string;
  isAdmin?: boolean;
  inventoryActive?: boolean;
  onOpenInventory?: () => void;
}

export function Header({
  cartCount,
  wishlistCount,
  activeNav,
  onResetAll,
  onSelectCollection,
  onSelectCategorySearch,
  onSelectNavQuick,
  onSelectDeal,
  onOpenInfo,
  onOpenSearch,
  onOpenCart,
  onOpenWishlist,
  onOpenGmail,
  gmailConnected = false,
  onOpenAccount,
  customerSignedIn = false,
  customerInitial,
  isAdmin = false,
  inventoryActive = false,
  onOpenInventory,
}: HeaderProps) {
  const [openMenu, setOpenMenu] = useState<MegaMenuKey>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileExpanded, setMobileExpanded] = useState<string | null>('collection');
  const headerRef = useRef<HTMLElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const bagBtnRef = useRef<HTMLButtonElement>(null);
  const wishlistBtnRef = useRef<HTMLButtonElement>(null);
  const megaMenuRef = useRef<HTMLDivElement>(null);
  const prevCartCount = useRef(cartCount);
  const prevWishlistCount = useRef(wishlistCount);

  // Scroll progress bar & subtle sticky header shadow via ScrollTrigger
  useEffect(() => {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || !progressRef.current) return;

    const ctx = gsap.context(() => {
      gsap.to(progressRef.current, {
        scaleX: 1,
        ease: 'none',
        scrollTrigger: {
          trigger: document.documentElement,
          start: 'top top',
          end: 'bottom bottom',
          scrub: 0.2,
        },
      });
    }, headerRef);

    return () => ctx.revert();
  }, []);

  // GSAP Shopping Bag bounce timeline whenever item count increases
  useEffect(() => {
    if (cartCount > prevCartCount.current && bagBtnRef.current) {
      const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (!prefersReduced) {
        const tl = gsap.timeline();
        tl.to(bagBtnRef.current, { scale: 1.24, rotate: -10, duration: 0.14, ease: 'power2.out' })
          .to(bagBtnRef.current, { scale: 1.15, rotate: 9, duration: 0.14, ease: 'power2.inOut' })
          .to(bagBtnRef.current, { scale: 1, rotate: 0, duration: 0.3, ease: 'elastic.out(1, 0.45)' });
      }
    }
    prevCartCount.current = cartCount;
  }, [cartCount]);

  // GSAP Wishlist heart pop timeline whenever wishlist count increases
  useEffect(() => {
    if (wishlistCount > prevWishlistCount.current && wishlistBtnRef.current) {
      const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (!prefersReduced) {
        gsap.fromTo(
          wishlistBtnRef.current,
          { scale: 1 },
          { scale: 1.25, duration: 0.16, yoyo: true, repeat: 1, ease: 'power2.out', clearProps: 'transform' },
        );
      }
    }
    prevWishlistCount.current = wishlistCount;
  }, [wishlistCount]);

  // GSAP Mega Menu staggered dropdown timeline
  useEffect(() => {
    if (!openMenu || !megaMenuRef.current) return;
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const ctx = gsap.context(() => {
      const items = megaMenuRef.current?.querySelectorAll('.mega-stagger');
      const tl = gsap.timeline();
      tl.fromTo(
        megaMenuRef.current,
        { opacity: 0, y: -8 },
        { opacity: 1, y: 0, duration: 0.24, ease: 'power2.out', clearProps: 'transform,opacity' },
      );
      if (items && items.length > 0) {
        tl.fromTo(
          items,
          { opacity: 0, y: 12 },
          {
            opacity: 1,
            y: 0,
            duration: 0.28,
            stagger: 0.03,
            ease: 'power2.out',
            clearProps: 'transform,opacity',
          },
          '-=0.14',
        );
      }
    }, megaMenuRef);

    return () => ctx.revert();
  }, [openMenu]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenu(null);
        setMobileOpen(false);
      }
    };
    const onClickOutside = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClickOutside);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClickOutside);
    };
  }, []);

  const toggleMenu = (key: MegaMenuKey) => {
    setOpenMenu((prev) => (prev === key ? null : key));
  };

  return (
    <header
      ref={headerRef}
      className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-[#EFEAE4]"
    >
      {/* Main Single-Row Header */}
      <div className="max-w-[1400px] mx-auto px-3 sm:px-5 lg:px-6 h-16 lg:h-[68px] flex items-center justify-between gap-2 lg:gap-4">
        {/* Left: Mobile Menu + Brand Logo */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            aria-label="Open menu"
            onClick={() => setMobileOpen(true)}
            className="lg:hidden p-2 -ml-1 text-[#222222] hover:text-[#E91E73] transition-colors cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => {
              onResetAll();
              setOpenMenu(null);
            }}
            className="gsap-header-logo flex items-center cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E91E73]/40 rounded"
            aria-label="SM Aura Collection's Home"
          >
            <img
              src={ASSETS.logo}
              alt="SM Aura Collection's"
              className="h-10 sm:h-12 lg:h-[52px] w-auto object-contain mix-blend-multiply"
              referrerPolicy="no-referrer"
            />
          </button>
        </div>

        {/* Center: Desktop Navigation */}
        <nav
          aria-label="Primary Navigation"
          className="hidden lg:flex items-center gap-2.5 xl:gap-4 2xl:gap-6 text-[11.5px] xl:text-[13px] font-medium text-[#2A2A2A] min-w-0"
        >
          <button
            type="button"
            onClick={() => toggleMenu('collection')}
            onMouseEnter={() => setOpenMenu('collection')}
            className={`gsap-nav-item flex items-center gap-1 whitespace-nowrap shrink-0 py-2 transition-colors cursor-pointer ${
              openMenu === 'collection' ? 'text-[#9C1B57]' : 'hover:text-[#9C1B57]'
            }`}
          >
            Shop By Collection
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${openMenu === 'collection' ? 'rotate-180' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => toggleMenu('category')}
            onMouseEnter={() => setOpenMenu('category')}
            className={`gsap-nav-item flex items-center gap-1 whitespace-nowrap shrink-0 py-2 transition-colors cursor-pointer ${
              openMenu === 'category' ? 'text-[#9C1B57]' : 'hover:text-[#9C1B57]'
            }`}
          >
            Shop By Category
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${openMenu === 'category' ? 'rotate-180' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectNavQuick('Gifting');
              setOpenMenu(null);
            }}
            onMouseEnter={() => setOpenMenu(null)}
            className={`gsap-nav-item whitespace-nowrap shrink-0 py-2 transition-colors cursor-pointer ${
              activeNav === 'Gifting'
                ? 'text-[#9C1B57] font-semibold underline decoration-[#9C1B57] underline-offset-[6px]'
                : 'hover:text-[#9C1B57]'
            }`}
          >
            Gifting
          </button>

          <button
            type="button"
            onClick={() => toggleMenu('deals')}
            onMouseEnter={() => setOpenMenu('deals')}
            className={`gsap-nav-item flex items-center gap-1 whitespace-nowrap shrink-0 py-2 transition-colors cursor-pointer ${
              openMenu === 'deals' ? 'text-[#9C1B57]' : 'hover:text-[#9C1B57]'
            }`}
          >
            Combo Deals
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${openMenu === 'deals' ? 'rotate-180' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectNavQuick('BestSellers');
              setOpenMenu(null);
            }}
            onMouseEnter={() => setOpenMenu(null)}
            className={`gsap-nav-item whitespace-nowrap shrink-0 py-2 transition-colors cursor-pointer ${
              activeNav === 'BestSellers'
                ? 'text-[#9C1B57] font-semibold underline decoration-[#9C1B57] underline-offset-[6px]'
                : 'hover:text-[#9C1B57]'
            }`}
          >
            BestSellers
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectNavQuick('New Launch');
              setOpenMenu(null);
            }}
            onMouseEnter={() => setOpenMenu(null)}
            className={`gsap-nav-item whitespace-nowrap shrink-0 py-2 transition-colors cursor-pointer ${
              activeNav === 'New Launch'
                ? 'text-[#9C1B57] font-semibold underline decoration-[#9C1B57] underline-offset-[6px]'
                : 'hover:text-[#9C1B57]'
            }`}
          >
            New Launch
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectNavQuick('Gen-Z');
              setOpenMenu(null);
            }}
            onMouseEnter={() => setOpenMenu(null)}
            className={`gsap-nav-item whitespace-nowrap shrink-0 py-2 transition-colors cursor-pointer ${
              activeNav === 'Gen-Z'
                ? 'text-[#9C1B57] font-semibold underline decoration-[#9C1B57] underline-offset-[6px]'
                : 'hover:text-[#9C1B57]'
            }`}
          >
            Gen-Z
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectNavQuick('Sale');
              setOpenMenu(null);
            }}
            onMouseEnter={() => setOpenMenu(null)}
            className={`gsap-nav-item whitespace-nowrap shrink-0 py-2 transition-colors cursor-pointer ${
              activeNav === 'Sale'
                ? 'text-[#E91E73] font-semibold underline decoration-[#E91E73] underline-offset-[6px]'
                : 'text-[#C2185B] hover:text-[#E91E73]'
            }`}
          >
            Sale
          </button>

          <button
            type="button"
            onClick={() => toggleMenu('more')}
            onMouseEnter={() => setOpenMenu('more')}
            className={`gsap-nav-item flex items-center gap-1 whitespace-nowrap shrink-0 py-2 transition-colors cursor-pointer ${
              openMenu === 'more' ? 'text-[#9C1B57]' : 'hover:text-[#9C1B57]'
            }`}
          >
            More
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${openMenu === 'more' ? 'rotate-180' : ''}`} />
          </button>

          {isAdmin && onOpenInventory && (
            <button
              type="button"
              onClick={() => {
                setOpenMenu(null);
                onOpenInventory();
              }}
              onMouseEnter={() => setOpenMenu(null)}
              className={`gsap-nav-item whitespace-nowrap shrink-0 py-1.5 px-3 rounded-full border text-[11.5px] xl:text-[12.5px] font-semibold transition-colors cursor-pointer ${
                inventoryActive
                  ? 'bg-[#9C1B57] border-[#9C1B57] text-white'
                  : 'bg-[#FFF5F8] border-[#F2BFD2] text-[#9C1B57] hover:bg-[#FCE4EC]'
              }`}
            >
              Inventory
            </button>
          )}
        </nav>

        {/* Right: Search, Wishlist, Account, Gmail & Sheet, Bag */}
        <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="Search jewelry"
            className="gsap-header-action p-1.5 sm:p-2 text-[#222222] hover:text-[#E91E73] transition-colors cursor-pointer"
          >
            <Search className="w-[18px] h-[18px] sm:w-[19px] sm:h-[19px]" strokeWidth={1.75} />
          </button>

          <button
            ref={wishlistBtnRef}
            type="button"
            onClick={onOpenWishlist}
            aria-label="Saved wishlist"
            className="gsap-header-action relative p-1.5 sm:p-2 text-[#222222] hover:text-[#E91E73] transition-colors cursor-pointer"
          >
            <Heart className="w-[18px] h-[18px] sm:w-[19px] sm:h-[19px]" strokeWidth={1.75} />
            {wishlistCount > 0 && (
              <span className="absolute top-0.5 right-0 min-w-[16px] h-4 px-1 rounded-full bg-[#9C1B57] text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                {wishlistCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenAccount}
            aria-label={customerSignedIn ? 'My account' : 'Sign in or Sign up'}
            title={customerSignedIn ? 'My account' : 'Sign in / Sign up'}
            className="gsap-header-action relative p-2 text-[#222222] hover:text-[#E91E73] transition-colors cursor-pointer"
          >
            {customerSignedIn && customerInitial ? (
              <span className="w-6 h-6 rounded-full bg-[#9C1B57] text-white text-[11px] font-semibold flex items-center justify-center">
                {customerInitial}
              </span>
            ) : (
              <UserIcon className="w-[19px] h-[19px]" strokeWidth={1.75} />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenGmail}
            aria-label={
              gmailConnected
                ? 'Gmail & Google Sheet connected — open workspace'
                : 'Connect Gmail & Google Sheet'
            }
            title={
              gmailConnected
                ? 'Gmail & Google Sheet Sync (Connected)'
                : 'Gmail & Google Sheet Sync'
            }
            className="gsap-header-action hidden sm:flex relative p-2 text-[#222222] hover:text-[#E91E73] transition-colors cursor-pointer"
          >
            <Mail className="w-[19px] h-[19px]" strokeWidth={1.75} />
            {gmailConnected && (
              <span
                aria-hidden="true"
                className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#16A34A] ring-2 ring-white"
              />
            )}
          </button>

          <button
            ref={bagBtnRef}
            type="button"
            onClick={onOpenCart}
            aria-label={`Shopping bag, ${cartCount} items`}
            className="gsap-header-action relative flex items-center gap-1.5 p-2 text-[#222222] hover:text-[#E91E73] transition-colors cursor-pointer"
          >
            <ShoppingBag className="w-[19px] h-[19px]" strokeWidth={1.75} />
            {cartCount > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#E91E73] text-white text-[10.5px] font-semibold flex items-center justify-center tabular-nums">
                {cartCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* GSAP Scroll Progress Bar */}
      <div
        ref={progressRef}
        aria-hidden="true"
        className="scroll-progress-bar h-[2.5px] w-full bg-gradient-to-r from-[#E91E73] via-[#9C1B57] to-[#E4D3B3]"
      />

      {/* Desktop Mega Menu Panels */}
      {openMenu && (
        <div
          ref={megaMenuRef}
          onMouseLeave={() => setOpenMenu(null)}
          className="hidden lg:block absolute left-0 right-0 top-full bg-white border-b border-[#EAE3DB] shadow-xl z-50"
        >
          <div className="max-w-[1320px] mx-auto px-8 py-8">
            {openMenu === 'collection' && (
              <div>
                <div className="flex items-center justify-between mb-5">
                  <p className="font-serif text-2xl text-[#222]">Shop By Collection</p>
                  <button
                    type="button"
                    onClick={() => {
                      onResetAll();
                      setOpenMenu(null);
                    }}
                    className="text-xs font-medium text-[#9C1B57] hover:underline cursor-pointer"
                  >
                    View all gifting sets
                  </button>
                </div>
                <div className="grid grid-cols-7 gap-4">
                  {COLLECTIONS.map((col) => (
                    <button
                      key={col.name}
                      type="button"
                      onClick={() => {
                        onSelectCollection(col.filterKey);
                        setOpenMenu(null);
                      }}
                      className="mega-stagger group text-left cursor-pointer focus-visible:outline-none"
                    >
                      <div className="aspect-square rounded-lg overflow-hidden bg-[#FAF6F2] border border-[#EFEAE4] mb-2.5">
                        <img
                          src={col.image}
                          alt={col.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          referrerPolicy="no-referrer"
                        />
                      </div>
                      <p className="text-[13px] font-medium text-[#222] group-hover:text-[#9C1B57] transition-colors">
                        {col.name}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {openMenu === 'category' && (
              <div className="grid grid-cols-12 gap-8">
                <div className="col-span-8 grid grid-cols-4 gap-6">
                  {CATEGORY_GROUPS.map((group) => (
                    <div key={group.title} className="mega-stagger">
                      <p className="text-[13px] font-semibold text-[#9C1B57] mb-3 border-b border-[#F2E6EA] pb-1.5">
                        {group.title}
                      </p>
                      <ul className="space-y-2">
                        {group.items.map((item) => (
                          <li key={item}>
                            <button
                              type="button"
                              onClick={() => {
                                onSelectCategorySearch(item);
                                setOpenMenu(null);
                              }}
                              className="text-[13px] text-[#444] hover:text-[#E91E73] text-left transition-colors cursor-pointer"
                            >
                              {item}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
                <div className="col-span-4 grid grid-cols-2 gap-3">
                  {COLLECTIONS.slice(0, 2).map((col) => (
                    <button
                      key={col.name}
                      type="button"
                      onClick={() => {
                        onSelectCollection(col.filterKey);
                        setOpenMenu(null);
                      }}
                      className="group text-left cursor-pointer"
                    >
                      <div className="aspect-square rounded-lg overflow-hidden border border-[#EFEAE4] mb-2">
                        <img
                          src={col.image}
                          alt={col.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          referrerPolicy="no-referrer"
                        />
                      </div>
                      <p className="text-xs font-medium text-[#222] group-hover:text-[#9C1B57]">
                        {col.name}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {openMenu === 'deals' && (
              <div>
                <p className="font-serif text-2xl text-[#222] mb-5">Curated Offers & Combo Deals</p>
                <div className="grid grid-cols-4 gap-5">
                  {DEAL_BANNERS.map((deal) => (
                    <button
                      key={deal.title}
                      type="button"
                      onClick={() => {
                        onSelectDeal(deal.code, deal.maxPrice);
                        setOpenMenu(null);
                      }}
                      className="mega-stagger group text-left cursor-pointer"
                    >
                      <div className="aspect-[16/9] rounded-lg overflow-hidden border border-[#EFEAE4] mb-2.5 bg-[#FAF6F2]">
                        <img
                          src={deal.image}
                          alt={deal.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          referrerPolicy="no-referrer"
                        />
                      </div>
                      <p className="text-[14px] font-semibold text-[#222] group-hover:text-[#E91E73]">
                        {deal.title}
                      </p>
                      <p className="text-xs text-[#666] mt-0.5">{deal.caption}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {openMenu === 'more' && (
              <div className="flex items-center justify-between gap-12">
                <div className="flex items-center gap-10">
                  {MORE_LINKS.map((label) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => {
                        onOpenInfo(label);
                        setOpenMenu(null);
                      }}
                      className="mega-stagger text-[15px] font-medium text-[#333] hover:text-[#9C1B57] transition-colors cursor-pointer"
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-[#666]">
                  Kalkaji, New Delhi ·{' '}
                  <a
                    href="mailto:satinder0277@gmail.com"
                    className="hover:text-[#9C1B57] underline-offset-2 hover:underline transition-colors"
                  >
                    satinder0277@gmail.com
                  </a>
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/40 animate-fade-in"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative w-[86%] max-w-sm bg-white h-full overflow-y-auto flex flex-col shadow-2xl animate-slide-in-left">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#EFEAE4]">
              <img
                src={ASSETS.logo}
                alt="SM Aura Collection's"
                className="h-10 w-auto object-contain"
                referrerPolicy="no-referrer"
              />
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setMobileOpen(false)}
                className="p-2 text-[#444] hover:text-[#222] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 flex-1">
              {/* Shop By Collection Accordion */}
              <div className="border-b border-[#EFEAE4] pb-3">
                <button
                  type="button"
                  onClick={() =>
                    setMobileExpanded((prev) => (prev === 'collection' ? null : 'collection'))
                  }
                  className="w-full flex items-center justify-between text-[15px] font-medium text-[#222] py-1"
                >
                  Shop By Collection
                  <ChevronDown
                    className={`w-4 h-4 transition-transform ${
                      mobileExpanded === 'collection' ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {mobileExpanded === 'collection' && (
                  <div className="grid grid-cols-2 gap-3 mt-3">
                    {COLLECTIONS.map((col) => (
                      <button
                        key={col.name}
                        type="button"
                        onClick={() => {
                          onSelectCollection(col.filterKey);
                          setMobileOpen(false);
                        }}
                        className="text-left"
                      >
                        <div className="aspect-square rounded-lg overflow-hidden border border-[#EFEAE4] mb-1.5">
                          <img
                            src={col.image}
                            alt={col.name}
                            className="w-full h-full object-cover"
                            referrerPolicy="no-referrer"
                          />
                        </div>
                        <span className="text-xs font-medium text-[#333]">{col.name}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Shop By Category Accordion */}
              <div className="border-b border-[#EFEAE4] pb-3">
                <button
                  type="button"
                  onClick={() =>
                    setMobileExpanded((prev) => (prev === 'category' ? null : 'category'))
                  }
                  className="w-full flex items-center justify-between text-[15px] font-medium text-[#222] py-1"
                >
                  Shop By Category
                  <ChevronDown
                    className={`w-4 h-4 transition-transform ${
                      mobileExpanded === 'category' ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {mobileExpanded === 'category' && (
                  <div className="mt-3 space-y-4">
                    {CATEGORY_GROUPS.map((g) => (
                      <div key={g.title}>
                        <p className="text-xs font-semibold text-[#9C1B57] mb-1.5">{g.title}</p>
                        <div className="flex flex-col space-y-1.5 pl-1">
                          {g.items.map((item) => (
                            <button
                              key={item}
                              type="button"
                              onClick={() => {
                                onSelectCategorySearch(item);
                                setMobileOpen(false);
                              }}
                              className="text-left text-sm text-[#444] py-0.5"
                            >
                              {item}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Direct Links */}
              <div className="flex flex-col space-y-2.5 border-b border-[#EFEAE4] pb-4">
                {(['Gifting', 'BestSellers', 'New Launch', 'Gen-Z', 'Sale'] as const).map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => {
                      onSelectNavQuick(item);
                      setMobileOpen(false);
                    }}
                    className={`text-left text-[15px] font-medium py-0.5 ${
                      item === 'Gifting' || item === 'Sale' ? 'text-[#9C1B57]' : 'text-[#222]'
                    }`}
                  >
                    {item}
                  </button>
                ))}
              </div>

              {/* Deal Banners */}
              <div className="space-y-3 border-b border-[#EFEAE4] pb-4">
                <p className="text-xs font-semibold text-[#666]">Combo Deals</p>
                {DEAL_BANNERS.slice(0, 2).map((deal) => (
                  <button
                    key={deal.title}
                    type="button"
                    onClick={() => {
                      onSelectDeal(deal.code, deal.maxPrice);
                      setMobileOpen(false);
                    }}
                    className="w-full text-left"
                  >
                    <img
                      src={deal.image}
                      alt={deal.title}
                      className="w-full rounded-lg border border-[#EFEAE4] mb-1"
                      referrerPolicy="no-referrer"
                    />
                    <span className="text-xs font-medium text-[#333]">{deal.title}</span>
                  </button>
                ))}
              </div>

              {/* More Links */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#666]">More</p>
                {MORE_LINKS.map((label) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => {
                      onOpenInfo(label);
                      setMobileOpen(false);
                    }}
                    className="block text-sm text-[#444] py-0.5"
                  >
                    {label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    onOpenAccount();
                    setMobileOpen(false);
                  }}
                  className="block text-sm font-medium text-[#333] pt-2"
                >
                  {customerSignedIn ? 'My Account' : 'Sign In / Sign Up'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onOpenGmail();
                    setMobileOpen(false);
                  }}
                  className="block text-sm font-medium text-[#9C1B57] pt-1"
                >
                  Gmail &amp; Google Sheet Sync
                </button>
                {isAdmin && onOpenInventory && (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenInventory();
                      setMobileOpen(false);
                    }}
                    className="block text-sm font-semibold text-[#9C1B57] pt-1"
                  >
                    Inventory Management
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
