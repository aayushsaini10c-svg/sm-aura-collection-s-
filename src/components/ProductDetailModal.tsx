import { useEffect, useState } from 'react';
import {
  Check,
  Gift,
  Heart,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Star,
  Truck,
  X,
} from 'lucide-react';
import type { Product } from '../types';

interface ProductDetailModalProps {
  product: Product | null;
  initialVariantIdx?: number;
  isWishlisted: boolean;
  onToggleWishlist: (id: string) => void;
  onClose: () => void;
  onAddToCart: (product: Product, variantLabel?: string, variantImage?: string, qty?: number) => void;
  onBuyNow: (product: Product, variantLabel?: string, variantImage?: string, qty?: number) => void;
  onCopyCode: (code: string) => void;
}

export function ProductDetailModal({
  product,
  initialVariantIdx = 0,
  isWishlisted,
  onToggleWishlist,
  onClose,
  onAddToCart,
  onBuyNow,
  onCopyCode,
}: ProductDetailModalProps) {
  const [variantIdx, setVariantIdx] = useState(initialVariantIdx);
  const [qty, setQty] = useState(1);
  const [notifyEmail, setNotifyEmail] = useState('');
  const [notified, setNotified] = useState(false);

  useEffect(() => {
    setVariantIdx(initialVariantIdx);
    setQty(1);
    setNotifyEmail('');
    setNotified(false);
  }, [product, initialVariantIdx]);

  useEffect(() => {
    if (!product) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [product, onClose]);

  if (!product) return null;

  const activeVariant = product.variants?.[variantIdx];
  const displayImage = activeVariant ? activeVariant.image : product.image;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-[2px] animate-fade-in"
        onClick={onClose}
      />
      <div className="relative z-10 w-full max-w-4xl max-h-[92vh] bg-white rounded-2xl overflow-hidden shadow-2xl flex flex-col md:flex-row animate-fade-up">
        <button
          type="button"
          aria-label="Close product details"
          onClick={onClose}
          className="absolute top-3.5 right-3.5 z-20 w-9 h-9 rounded-full bg-white/90 hover:bg-white shadow-sm flex items-center justify-center text-[#333] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Left: Image Gallery */}
        <div className="md:w-1/2 bg-[#FAF8F5] flex flex-col">
          <div className="aspect-square w-full overflow-hidden">
            <img
              src={displayImage}
              alt={product.title}
              className="w-full h-full object-cover"
              referrerPolicy="no-referrer"
            />
          </div>
          {product.variants && product.variants.length > 1 && (
            <div className="flex items-center gap-2.5 p-3.5 border-t border-[#EFEAE4] bg-white overflow-x-auto">
              {product.variants.map((v, idx) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setVariantIdx(idx)}
                  className={`w-14 h-14 rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer transition-all ${
                    idx === variantIdx ? 'border-[#E91E73]' : 'border-[#E5E0D8] hover:border-[#999]'
                  }`}
                >
                  <img
                    src={v.image}
                    alt={v.label}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right: Contiguous Purchase Module */}
        <div className="md:w-1/2 p-5 sm:p-7 overflow-y-auto flex flex-col">
          <div className="text-xs text-[#7D7D7D] flex items-center gap-2">
            <span>{product.productType}</span>
            <span aria-hidden="true">·</span>
            <span>{product.inStock ? `${product.discountPercent}% off` : 'Sold out'}</span>
            {product.badge && product.badge !== 'Sold out' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#9C1B57] font-medium">{product.badge}</span>
              </>
            )}
          </div>

          <h2 className="font-serif text-[26px] sm:text-[30px] leading-tight text-[#1E1E1E] mt-2 pr-6">
            {product.title}
          </h2>

          {product.rating !== undefined && (
            <div className="flex items-center gap-1.5 mt-2 text-sm tabular-nums">
              <Star className="w-4 h-4 fill-[#E91E73] text-[#E91E73]" />
              <span className="font-semibold text-[#222]">{product.rating.toFixed(1)}</span>
              {product.reviewCount !== undefined && (
                <span className="text-[#777]">({product.reviewCount} reviews)</span>
              )}
            </div>
          )}

          <div className="flex items-baseline gap-3 mt-4 tabular-nums">
            <span className="text-2xl font-bold text-[#1E1E1E]">
              ₹ {product.price.toLocaleString('en-IN')}
            </span>
            <span className="text-base text-[#9A9A9A] line-through">
              ₹ {product.compareAtPrice.toLocaleString('en-IN')}
            </span>
            <span className="text-xs font-semibold text-[#9C1B57]">
              Save ₹{(product.compareAtPrice - product.price).toLocaleString('en-IN')}
            </span>
          </div>
          <p className="text-[11.5px] text-[#777] mt-0.5">Inclusive of all taxes</p>

          {/* Variant selector */}
          {product.variants && product.variants.length > 0 && (
            <div className="mt-5">
              <p className="text-xs font-medium text-[#444] mb-2">
                Finish / Color: <span className="text-[#111] font-semibold">{activeVariant?.label}</span>
              </p>
              <div className="flex flex-wrap gap-2">
                {product.variants.map((v, idx) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setVariantIdx(idx)}
                    className={`flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-medium transition-colors cursor-pointer ${
                      idx === variantIdx
                        ? 'border-[#9C1B57] bg-[#FFF5F8] text-[#9C1B57]'
                        : 'border-[#E0DAD3] text-[#444] hover:border-[#999]'
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full border border-black/15"
                      style={{ backgroundColor: v.swatchHex }}
                    />
                    {v.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Description */}
          <p className="text-[13.5px] leading-relaxed text-[#4A4A4A] mt-5">
            {product.description}
          </p>

          {/* Actions */}
          {product.inStock ? (
            <div className="mt-5 space-y-3">
              <div className="flex items-center gap-3">
                <div className="flex items-center border border-[#DDD] rounded-full overflow-hidden">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    onClick={() => setQty((q) => Math.max(1, q - 1))}
                    className="w-9 h-10 flex items-center justify-center text-[#333] hover:bg-[#F7F7F7] cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-8 text-center text-sm font-medium tabular-nums">
                    {qty}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    onClick={() => setQty((q) => Math.min(10, q + 1))}
                    className="w-9 h-10 flex items-center justify-center text-[#333] hover:bg-[#F7F7F7] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onAddToCart(product, activeVariant?.label, displayImage, qty);
                    onClose();
                  }}
                  className="flex-1 h-10 rounded-full border border-[#E91E73] bg-[#FFF5F8] hover:bg-[#FCE4EC] text-[#9C1B57] text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <ShoppingBag className="w-4 h-4" />
                  Add to cart
                </button>

                <button
                  type="button"
                  aria-label="Toggle wishlist"
                  onClick={() => onToggleWishlist(product.id)}
                  className="w-10 h-10 rounded-full border border-[#E0DAD3] hover:border-[#E91E73] flex items-center justify-center cursor-pointer"
                >
                  <Heart
                    className={`w-4 h-4 ${
                      isWishlisted ? 'fill-[#E91E73] text-[#E91E73]' : 'text-[#555]'
                    }`}
                  />
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  onBuyNow(product, activeVariant?.label, displayImage, qty);
                  onClose();
                }}
                className="w-full h-11 rounded-full bg-[#9C1B57] hover:bg-[#7D1545] text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                Buy Now · ₹ {(product.price * qty).toLocaleString('en-IN')}
              </button>
            </div>
          ) : (
            <div className="mt-5 p-4 rounded-xl bg-[#FAF8F6] border border-[#E8E2DC]">
              <p className="text-sm font-medium text-[#333] mb-2">
                Currently Sold Out — Get restock alerts
              </p>
              {notified ? (
                <p className="text-xs text-[#9C1B57] flex items-center gap-1.5 font-medium">
                  <Check className="w-4 h-4" /> We’ll email {notifyEmail} as soon as this returns.
                </p>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (notifyEmail.trim()) setNotified(true);
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="email"
                    required
                    value={notifyEmail}
                    onChange={(e) => setNotifyEmail(e.target.value)}
                    placeholder="Enter your email"
                    className="flex-1 px-3 py-2 text-sm border border-[#DDD] rounded-full bg-white focus:outline-none focus:border-[#E91E73]"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-full bg-[#222] hover:bg-[#444] text-white text-xs font-medium cursor-pointer whitespace-nowrap"
                  >
                    Notify me
                  </button>
                </form>
              )}
            </div>
          )}

          {/* Product Details */}
          <div className="mt-6 pt-5 border-t border-[#EFEAE4]">
            <p className="text-xs font-semibold text-[#222] mb-2.5">Highlights</p>
            <ul className="space-y-1.5 text-[13px] text-[#555]">
              {product.details.map((d) => (
                <li key={d} className="flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-[#E91E73] mt-0.5 shrink-0" />
                  <span>{d}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Trust notes */}
          <div className="grid grid-cols-3 gap-2 mt-6 pt-4 border-t border-[#EFEAE4] text-[11px] text-[#555]">
            <div className="flex items-center gap-1.5">
              <Gift className="w-4 h-4 text-[#9C1B57] shrink-0" />
              <span>Signature Gift Box</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Truck className="w-4 h-4 text-[#9C1B57] shrink-0" />
              <span>Free ship ₹499+</span>
            </div>
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#9C1B57] shrink-0" />
              <span>COD & 7-day return</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
