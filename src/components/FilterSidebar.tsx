import { useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import {
  COLOR_OPTIONS,
  MAX_CATALOG_PRICE,
  PRODUCT_TYPES,
} from '../data/catalog';

export interface FilterState {
  productTypes: string[];
  colors: string[];
  minPrice: number;
  maxPrice: number;
  availability: ('in' | 'out')[];
}

interface FilterSidebarProps {
  filters: FilterState;
  resultCount: number;
  totalCount: number;
  onChange: (next: FilterState) => void;
  onClearAll: () => void;
  onCloseMobile?: () => void;
  isMobile?: boolean;
}

export function FilterSidebar({
  filters,
  resultCount,
  onChange,
  onClearAll,
  onCloseMobile,
  isMobile = false,
}: FilterSidebarProps) {
  const [openSections, setOpenSections] = useState({
    type: true,
    color: true,
    price: true,
    availability: true,
  });

  const toggleSection = (key: keyof typeof openSections) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleType = (type: string) => {
    const exists = filters.productTypes.includes(type);
    const productTypes = exists
      ? filters.productTypes.filter((t) => t !== type)
      : [...filters.productTypes, type];
    onChange({ ...filters, productTypes });
  };

  const toggleColor = (color: string) => {
    const exists = filters.colors.includes(color);
    const colors = exists
      ? filters.colors.filter((c) => c !== color)
      : [...filters.colors, color];
    onChange({ ...filters, colors });
  };

  const toggleAvailability = (val: 'in' | 'out') => {
    const exists = filters.availability.includes(val);
    const availability = exists
      ? filters.availability.filter((v) => v !== val)
      : [...filters.availability, val];
    onChange({ ...filters, availability });
  };

  const hasActiveFilters =
    filters.productTypes.length > 0 ||
    filters.colors.length > 0 ||
    filters.availability.length > 0 ||
    filters.minPrice > 0 ||
    filters.maxPrice < MAX_CATALOG_PRICE;

  return (
    <div className={`flex flex-col ${isMobile ? 'h-full' : ''}`}>
      {/* Header */}
      <div className="flex items-center justify-between pb-4 border-b border-[#EFEAE4]">
        <div className="flex items-baseline gap-2.5">
          <h2 className="font-serif text-[26px] font-medium text-[#222] leading-none">
            Filters
          </h2>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={onClearAll}
              className="text-xs font-medium text-[#9C1B57] hover:underline cursor-pointer"
            >
              Clear all
            </button>
          )}
        </div>
        {isMobile && onCloseMobile && (
          <button
            type="button"
            aria-label="Close filters"
            onClick={onCloseMobile}
            className="p-1.5 text-[#555] hover:text-[#111] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <div className={`divide-y divide-[#EFEAE4] ${isMobile ? 'flex-1 overflow-y-auto pr-1' : ''}`}>
        {/* Product Type */}
        <section className="py-4">
          <button
            type="button"
            onClick={() => toggleSection('type')}
            className="w-full flex items-center justify-between text-[14px] font-medium text-[#222] cursor-pointer"
          >
            <span>Product type</span>
            <ChevronDown
              className={`w-4 h-4 text-[#666] transition-transform ${
                openSections.type ? 'rotate-180' : ''
              }`}
            />
          </button>
          {openSections.type && (
            <div className="mt-3 space-y-2.5 max-h-60 overflow-y-auto pr-1">
              {PRODUCT_TYPES.map((type) => {
                const checked = filters.productTypes.includes(type);
                return (
                  <label
                    key={type}
                    className="flex items-center gap-2.5 text-[13.5px] text-[#3A3A3A] cursor-pointer hover:text-[#9C1B57]"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleType(type)}
                      className="w-4 h-4 rounded border-[#CFCFCF] text-[#E91E73] focus:ring-[#E91E73]/30 accent-[#E91E73] cursor-pointer"
                    />
                    <span className="truncate">{type}</span>
                  </label>
                );
              })}
            </div>
          )}
        </section>

        {/* Color */}
        <section className="py-4">
          <button
            type="button"
            onClick={() => toggleSection('color')}
            className="w-full flex items-center justify-between text-[14px] font-medium text-[#222] cursor-pointer"
          >
            <span>Color</span>
            <ChevronDown
              className={`w-4 h-4 text-[#666] transition-transform ${
                openSections.color ? 'rotate-180' : ''
              }`}
            />
          </button>
          {openSections.color && (
            <div className="mt-3 space-y-2.5">
              {COLOR_OPTIONS.map((col) => {
                const checked = filters.colors.includes(col.name);
                return (
                  <label
                    key={col.name}
                    className="flex items-center gap-2.5 text-[13.5px] text-[#3A3A3A] cursor-pointer hover:text-[#9C1B57]"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleColor(col.name)}
                      className="w-4 h-4 rounded border-[#CFCFCF] accent-[#E91E73] cursor-pointer"
                    />
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-black/15 shrink-0"
                      style={{ backgroundColor: col.hex }}
                    />
                    <span>{col.name}</span>
                  </label>
                );
              })}
            </div>
          )}
        </section>

        {/* Price */}
        <section className="py-4">
          <button
            type="button"
            onClick={() => toggleSection('price')}
            className="w-full flex items-center justify-between text-[14px] font-medium text-[#222] cursor-pointer"
          >
            <span>Price</span>
            <ChevronDown
              className={`w-4 h-4 text-[#666] transition-transform ${
                openSections.price ? 'rotate-180' : ''
              }`}
            />
          </button>
          {openSections.price && (
            <div className="mt-3 space-y-3">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-[#777]">
                    ₹
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={filters.maxPrice}
                    value={filters.minPrice}
                    onChange={(e) => {
                      const val = Math.max(0, Math.min(Number(e.target.value) || 0, filters.maxPrice));
                      onChange({ ...filters, minPrice: val });
                    }}
                    aria-label="Minimum price"
                    className="w-full pl-6 pr-2 py-2 text-[13px] tabular-nums border border-[#E0DAD3] rounded-md focus:outline-none focus:border-[#E91E73]"
                  />
                </div>
                <span className="text-xs text-[#777]">to</span>
                <div className="relative flex-1">
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-[#777]">
                    ₹
                  </span>
                  <input
                    type="number"
                    min={filters.minPrice}
                    max={MAX_CATALOG_PRICE}
                    value={filters.maxPrice}
                    onChange={(e) => {
                      const val = Math.max(
                        filters.minPrice,
                        Math.min(Number(e.target.value) || MAX_CATALOG_PRICE, MAX_CATALOG_PRICE),
                      );
                      onChange({ ...filters, maxPrice: val });
                    }}
                    aria-label="Maximum price"
                    className="w-full pl-6 pr-2 py-2 text-[13px] tabular-nums border border-[#E0DAD3] rounded-md focus:outline-none focus:border-[#E91E73]"
                  />
                </div>
              </div>
              <input
                type="range"
                min={0}
                max={MAX_CATALOG_PRICE}
                step={50}
                value={filters.maxPrice}
                onChange={(e) =>
                  onChange({ ...filters, maxPrice: Number(e.target.value) })
                }
                aria-label="Max price slider"
                className="w-full accent-[#E91E73] cursor-pointer"
              />
              <p className="text-xs text-[#666] tabular-nums">
                The highest price is ₹ 2,699
              </p>
            </div>
          )}
        </section>

        {/* Availability */}
        <section className="py-4">
          <button
            type="button"
            onClick={() => toggleSection('availability')}
            className="w-full flex items-center justify-between text-[14px] font-medium text-[#222] cursor-pointer"
          >
            <span>Availability</span>
            <ChevronDown
              className={`w-4 h-4 text-[#666] transition-transform ${
                openSections.availability ? 'rotate-180' : ''
              }`}
            />
          </button>
          {openSections.availability && (
            <div className="mt-3 space-y-2.5">
              <label className="flex items-center gap-2.5 text-[13.5px] text-[#3A3A3A] cursor-pointer hover:text-[#9C1B57]">
                <input
                  type="checkbox"
                  checked={filters.availability.includes('in')}
                  onChange={() => toggleAvailability('in')}
                  className="w-4 h-4 rounded border-[#CFCFCF] accent-[#E91E73] cursor-pointer"
                />
                <span>In stock</span>
              </label>
              <label className="flex items-center gap-2.5 text-[13.5px] text-[#3A3A3A] cursor-pointer hover:text-[#9C1B57]">
                <input
                  type="checkbox"
                  checked={filters.availability.includes('out')}
                  onChange={() => toggleAvailability('out')}
                  className="w-4 h-4 rounded border-[#CFCFCF] accent-[#E91E73] cursor-pointer"
                />
                <span>Out of stock</span>
              </label>
            </div>
          )}
        </section>
      </div>

      {/* Bottom CTA button (matching PDF "See 95 items" rounded pink-outline button) */}
      {isMobile && onCloseMobile && (
        <div className="pt-4 border-t border-[#EFEAE4] bg-white">
          <button
            type="button"
            onClick={onCloseMobile}
            className="w-full py-2.5 px-6 rounded-full border border-[#F2BFD2] bg-[#FFF5F8] hover:bg-[#FCE4EC] text-[#222] text-sm font-medium transition-colors cursor-pointer"
          >
            See {resultCount} items
          </button>
        </div>
      )}
    </div>
  );
}
