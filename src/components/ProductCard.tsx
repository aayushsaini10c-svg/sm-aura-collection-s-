import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { Check, Heart, ShoppingBag, Star } from 'lucide-react';
import type { Product } from '../types';

interface ProductCardProps {
  product: Product;
  isWishlisted: boolean;
  onToggleWishlist: (id: string) => void;
  onAddToCart: (product: Product, variantLabel?: string, variantImage?: string, price?: number, compareAtPrice?: number) => void;
  onRequestVariantSelect: (product: Product, initialVariantIdx?: number) => void;
  onOpenDetail: (product: Product, initialVariantIdx?: number) => void;
}

export function ProductCard({
  product,
  isWishlisted,
  onToggleWishlist,
  onAddToCart,
  onRequestVariantSelect,
  onOpenDetail,
}: ProductCardProps) {
  const [selectedVariantIdx, setSelectedVariantIdx] = useState(0);
  const [justAdded, setJustAdded] = useState(false);

  const cardRef = useRef<HTMLElement>(null);
  const heartRef = useRef<HTMLButtonElement>(null);
  const addBtnRef = useRef<HTMLButtonElement>(null);
  const quickRotX = useRef<gsap.QuickToFunc | null>(null);
  const quickRotY = useRef<gsap.QuickToFunc | null>(null);

  const hasMultipleOptions = Boolean(product.variants && product.variants.length > 1);
  const extraOptionsCount = hasMultipleOptions ? product.variants!.length - 1 : 0;
  const activeVariant = product.variants?.[selectedVariantIdx];
  const displayImage = activeVariant ? activeVariant.image : product.image;
  const displayPrice = activeVariant?.price ?? product.price;
  const displayCompareAt = activeVariant?.compareAtPrice ?? product.compareAtPrice;

  // Setup silky 60fps GSAP quickTo tilt functions for desktop hover
  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const isFinePointer = window.matchMedia('(pointer: fine)').matches;
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!isFinePointer || prefersReduced) return;

    gsap.set(el, { transformPerspective: 900 });
    quickRotX.current = gsap.quickTo(el, 'rotationX', { duration: 0.32, ease: 'power2.out' });
    quickRotY.current = gsap.quickTo(el, 'rotationY', { duration: 0.32, ease: 'power2.out' });

    return () => {
      gsap.killTweensOf(el);
      quickRotX.current = null;
      quickRotY.current = null;
    };
  }, []);

  const handlePointerMove = (e: React.MouseEvent<HTMLElement>) => {
    const el = cardRef.current;
    if (!el || !quickRotX.current || !quickRotY.current) return;
    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const nx = x / rect.width - 0.5;
    const ny = y / rect.height - 0.5;

    quickRotX.current(-ny * 5);
    quickRotY.current(nx * 5);
    el.style.setProperty('--glint-x', `${(x / rect.width) * 100}%`);
    el.style.setProperty('--glint-y', `${(y / rect.height) * 100}%`);
  };

  const handlePointerLeave = () => {
    const el = cardRef.current;
    if (!el || !quickRotX.current || !quickRotY.current) return;
    quickRotX.current(0);
    quickRotY.current(0);
  };

  const handleWishlistClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!prefersReduced && heartRef.current) {
      const tl = gsap.timeline();
      tl.to(heartRef.current, { scale: 1.38, duration: 0.14, ease: 'power2.out' })
        .to(heartRef.current, { scale: 0.9, duration: 0.1, ease: 'power2.in' })
        .to(heartRef.current, { scale: 1, duration: 0.28, ease: 'elastic.out(1, 0.45)' });
    }
    onToggleWishlist(product.id);
  };

  const handleAdd = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!product.inStock) {
      return;
    }
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!prefersReduced && addBtnRef.current) {
      const tl = gsap.timeline();
      tl.to(addBtnRef.current, { scale: 0.92, duration: 0.08, ease: 'power2.in' })
        .to(addBtnRef.current, { scale: 1.04, duration: 0.16, ease: 'power2.out' })
        .to(addBtnRef.current, { scale: 1, duration: 0.22, ease: 'elastic.out(1, 0.5)', clearProps: 'transform' });
    }
    if (hasMultipleOptions) {
      onRequestVariantSelect(product, selectedVariantIdx);
      return;
    }
    onAddToCart(
      product,
      activeVariant?.label,
      displayImage,
      displayPrice,
      displayCompareAt,
    );
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 1800);
  };

  return (
    <article
      ref={cardRef}
      onMouseMove={handlePointerMove}
      onMouseLeave={handlePointerLeave}
      className="product-card-item card-tilt-wrap group flex flex-col bg-white rounded-xl border border-[#E4D3B3] hover:border-[#CBB284] hover:shadow-[0_10px_28px_rgba(156,27,87,0.11)] transition-[border-color,box-shadow] duration-200 overflow-hidden"
    >
      {/* Product Photo */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => onOpenDetail(product, selectedVariantIdx)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpenDetail(product, selectedVariantIdx);
          }
        }}
        className="relative aspect-square bg-[#FAF8F5] overflow-hidden cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#E91E73]/40"
      >
        <div className="card-glint" aria-hidden="true" />
        <img
          src={displayImage}
          alt={product.title}
          loading="lazy"
          referrerPolicy="no-referrer"
          className={`w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.05] ${
            !product.inStock ? 'opacity-85' : ''
          }`}
        />

        {/* Wishlist toggle button */}
        <button
          ref={heartRef}
          type="button"
          aria-label={isWishlisted ? 'Remove from wishlist' : 'Add to wishlist'}
          onClick={handleWishlistClick}
          className="absolute top-2.5 right-2.5 z-[3] w-8 h-8 rounded-full bg-white/90 hover:bg-white shadow-sm flex items-center justify-center transition-colors cursor-pointer"
        >
          <Heart
            className={`w-4 h-4 transition-colors ${
              isWishlisted ? 'fill-[#E91E73] text-[#E91E73]' : 'text-[#555]'
            }`}
            strokeWidth={1.75}
          />
        </button>
      </div>

      {/* Card Metadata & Actions */}
      <div className="flex flex-col flex-1 px-3.5 sm:px-4 pt-3 pb-4">
        {/* Discount / Sold out + Optional New Arrival / Best Seller */}
        <div className="flex flex-col gap-0.5 text-[12px] text-[#7D7D7D] min-h-[18px]">
          <span>{product.inStock ? `${product.discountPercent}% off` : 'Sold out'}</span>
          {product.badge && product.badge !== 'Sold out' && (
            <span className="text-[#8C8C8C]">{product.badge}</span>
          )}
        </div>

        {/* Rating Row */}
        {product.rating !== undefined && (
          <div className="flex items-center gap-1 mt-1 text-[12.5px] font-medium text-[#222] tabular-nums">
            <Star className="w-3.5 h-3.5 fill-[#E91E73] text-[#E91E73]" />
            <span>{product.rating.toFixed(1)}</span>
            {product.reviewCount !== undefined && (
              <>
                <span className="text-[#C8C8C8]">|</span>
                <span className="text-[#444] font-normal">{product.reviewCount}</span>
              </>
            )}
          </div>
        )}

        {/* Price Row */}
        <div className="flex items-baseline gap-2 mt-1.5 tabular-nums">
          <span className="text-[15px] font-semibold text-[#1E1E1E]">
            ₹ {displayPrice.toLocaleString('en-IN')}
          </span>
          <span className="text-[12.5px] text-[#9A9A9A] line-through">
            ₹ {displayCompareAt.toLocaleString('en-IN')}
          </span>
        </div>

        {/* Title */}
        <button
          type="button"
          onClick={() => onOpenDetail(product, selectedVariantIdx)}
          className="mt-1.5 text-left text-[13.5px] sm:text-[14px] leading-snug text-[#262626] hover:text-[#9C1B57] transition-colors line-clamp-2 cursor-pointer"
        >
          {product.title}
        </button>

        {/* Color Swatch Variants + "+N option(s)" indicator */}
        {product.variants && product.variants.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 mt-2.5">
            {product.variants.map((variant, idx) => {
              const active = idx === selectedVariantIdx;
              return (
                <button
                  key={variant.id}
                  type="button"
                  title={variant.label}
                  aria-label={`Select ${variant.label}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedVariantIdx(idx);
                  }}
                  className={`w-5 h-5 rounded-full border flex items-center justify-center transition-all hover:scale-110 cursor-pointer ${
                    active
                      ? 'border-[#2563EB] ring-2 ring-[#2563EB]/25'
                      : 'border-[#CCCCCC] hover:border-[#888]'
                  }`}
                >
                  <span
                    className="w-3 h-3 rounded-full"
                    style={{ backgroundColor: variant.swatchHex }}
                  />
                </button>
              );
            })}
            {hasMultipleOptions && (
              <span className="text-[11px] font-medium text-[#9C1B57]">
                +{extraOptionsCount} {extraOptionsCount === 1 ? 'option' : 'options'}
              </span>
            )}
          </div>
        )}

        {/* Signature Pink-Bordered Add to Cart Button */}
        <div className="mt-auto pt-3.5">
          {product.inStock ? (
            <button
              ref={addBtnRef}
              type="button"
              onClick={handleAdd}
              className={`inline-flex flex-col items-center justify-center px-5 py-2 rounded-full border transition-colors duration-150 cursor-pointer min-w-[136px] ${
                justAdded
                  ? 'border-[#E91E73] bg-[#FFF5F8] text-[#9C1B57]'
                  : 'border-[#F2BFD2] bg-white hover:bg-[#FFF5F8] hover:border-[#E91E73] text-[#222222]'
              }`}
            >
              <span className="flex items-center gap-1.5 text-[13px] font-medium whitespace-nowrap">
                {justAdded ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#E91E73]" strokeWidth={2.5} />
                    Added
                  </>
                ) : (
                  <>
                    <ShoppingBag className="w-3.5 h-3.5" strokeWidth={1.75} />
                    Add to cart
                  </>
                )}
              </span>
            </button>
          ) : (
            <button
              type="button"
              disabled
              className="inline-flex items-center justify-center px-5 py-2 rounded-full border border-[#E5D2D9] bg-[#F6F4F5] text-[#8E8E8E] text-[13px] font-medium cursor-not-allowed min-w-[116px]"
            >
              Sold Out
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
