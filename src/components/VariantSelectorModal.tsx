import { useEffect, useState } from 'react';
import { Check, ShoppingBag, X } from 'lucide-react';
import type { Product, ProductVariant } from '../types';

interface VariantSelectorModalProps {
  product: Product | null;
  initialVariantIdx?: number;
  onClose: () => void;
  onConfirm: (product: Product, variant: ProductVariant) => void;
}

export function VariantSelectorModal({
  product,
  initialVariantIdx = 0,
  onClose,
  onConfirm,
}: VariantSelectorModalProps) {
  const [selectedIdx, setSelectedIdx] = useState(initialVariantIdx);

  useEffect(() => {
    setSelectedIdx(initialVariantIdx);
  }, [product, initialVariantIdx]);

  useEffect(() => {
    if (!product) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [product, onClose]);

  if (!product || !product.variants || product.variants.length === 0) return null;

  const activeVariant = product.variants[selectedIdx] ?? product.variants[0];
  const activePrice = activeVariant.price ?? product.price;
  const activeCompare = activeVariant.compareAtPrice ?? product.compareAtPrice;
  const isAvailable = activeVariant.inStock !== false && product.inStock;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4">
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-[1px] animate-fade-in"
        onClick={onClose}
      />
      <div className="relative z-10 w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden animate-fade-up">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3 border-b border-[#EFEAE4]">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={activeVariant.image}
              alt={activeVariant.label}
              className="w-14 h-14 rounded-lg object-cover border border-[#E4D3B3] shrink-0 bg-[#FAF8F5]"
              referrerPolicy="no-referrer"
            />
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-[#9C1B57]">
                Select an option ({product.variants.length} available)
              </p>
              <h3 className="text-[14px] font-semibold text-[#222] leading-snug line-clamp-1">
                {product.title}
              </h3>
              <div className="flex items-baseline gap-2 mt-0.5 tabular-nums">
                <span className="text-sm font-bold text-[#1E1E1E]">
                  ₹{activePrice.toLocaleString('en-IN')}
                </span>
                {activeCompare > activePrice && (
                  <span className="text-xs text-[#9A9A9A] line-through">
                    ₹{activeCompare.toLocaleString('en-IN')}
                  </span>
                )}
              </div>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close option selector"
            onClick={onClose}
            className="p-1.5 text-[#555] hover:text-[#111] cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Options List with individual prices */}
        <div className="p-4 max-h-[55vh] overflow-y-auto space-y-2">
          {product.variants.map((variant, idx) => {
            const vPrice = variant.price ?? product.price;
            const vCompare = variant.compareAtPrice ?? product.compareAtPrice;
            const vInStock = variant.inStock !== false && product.inStock;
            const isSelected = idx === selectedIdx;

            return (
              <button
                key={variant.id}
                type="button"
                disabled={!vInStock}
                onClick={() => setSelectedIdx(idx)}
                className={`w-full flex items-center gap-3 p-2.5 rounded-xl border text-left transition-all ${
                  !vInStock
                    ? 'border-[#ECE7E2] bg-[#FAFAFA] opacity-60 cursor-not-allowed'
                    : isSelected
                    ? 'border-[#E91E73] bg-[#FFF5F8] shadow-xs cursor-pointer'
                    : 'border-[#E6E0D8] bg-white hover:border-[#CFAFBE] cursor-pointer'
                }`}
              >
                <img
                  src={variant.image}
                  alt={variant.label}
                  className="w-12 h-12 rounded-lg object-cover border border-[#EFEAE4] shrink-0"
                  referrerPolicy="no-referrer"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-3 h-3 rounded-full border border-black/15 shrink-0"
                      style={{ backgroundColor: variant.swatchHex }}
                    />
                    <span className="text-[13.5px] font-medium text-[#222] truncate">
                      {variant.label}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-2 mt-0.5 tabular-nums">
                    <span className="text-[13px] font-semibold text-[#1E1E1E]">
                      ₹{vPrice.toLocaleString('en-IN')}
                    </span>
                    {vCompare > vPrice && (
                      <span className="text-[11.5px] text-[#9A9A9A] line-through">
                        ₹{vCompare.toLocaleString('en-IN')}
                      </span>
                    )}
                    {!vInStock && (
                      <span className="text-[11px] font-medium text-[#9C1B57]">Sold out</span>
                    )}
                  </div>
                </div>
                <div
                  className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                    isSelected
                      ? 'bg-[#E91E73] border-[#E91E73] text-white'
                      : 'border-[#CFCFCF]'
                  }`}
                >
                  {isSelected && <Check className="w-3 h-3" strokeWidth={3} />}
                </div>
              </button>
            );
          })}
        </div>

        {/* Confirm CTA */}
        <div className="p-4 border-t border-[#EFEAE4] bg-white flex items-center gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-full border border-[#E0DAD3] text-xs font-semibold text-[#444] hover:border-[#AAA] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!isAvailable}
            onClick={() => onConfirm(product, activeVariant)}
            className={`flex-1 py-2.5 px-5 rounded-full text-sm font-semibold flex items-center justify-center gap-2 transition-colors ${
              isAvailable
                ? 'bg-[#9C1B57] hover:bg-[#7D1545] text-white cursor-pointer'
                : 'bg-[#E5E0DC] text-[#888] cursor-not-allowed'
            }`}
          >
            <ShoppingBag className="w-4 h-4" />
            {isAvailable
              ? `Add to Basket · ₹${activePrice.toLocaleString('en-IN')}`
              : 'Sold Out'}
          </button>
        </div>
      </div>
    </div>
  );
}
