'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

type ProductStripVariant = {
  id: string;
  priceUsd: number;
};

type ProductStripProduct = {
  id: string;
  coverImage: string;
  variants: ProductStripVariant[];
};

type ProductStripRailProps = {
  products: ProductStripProduct[];
  priceForVariant: (variant: ProductStripVariant) => number;
  priceBsForVariant: (variant: ProductStripVariant) => string;
  onSelectProduct: (productId: string) => void;
};

const FEATURED_STRIPS = [
  { id: 'g-steam-10', label: 'Steam $10' },
  { id: 'g-psn-10', label: 'PSN $10' },
  { id: 'g-roblox-10', label: 'Roblox $10' },
  { id: 'm-fortnite-psn-10', label: 'Fortnite PaVos' },
  { id: 'm-freefire-310', label: 'Free Fire' },
  { id: 'g-xbox-10', label: 'Xbox $10' },
  { id: 's-gamepass-essential-1m', label: 'Game Pass Essential' },
  { id: 'g-nin-10', label: 'Nintendo $10' },
  { id: 'g-netflix-15', label: 'Netflix' },
];

export default function ProductStripRail({
  products,
  priceForVariant,
  priceBsForVariant,
  onSelectProduct,
}: ProductStripRailProps) {
  const railRef = useRef<HTMLDivElement>(null);
  const autoNudgeTimeoutRef = useRef<number | null>(null);
  const userInteractedRef = useRef(false);
  const [canScrollBackward, setCanScrollBackward] = useState(false);
  const [canScrollForward, setCanScrollForward] = useState(false);

  const strips = FEATURED_STRIPS.flatMap((featured) => {
    const product = products.find((item) => item.id === featured.id);
    const variant = product?.variants[0];
    return product && variant ? [{ ...featured, product, variant }] : [];
  });

  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updateScrollEdges = () => {
      setCanScrollBackward(rail.scrollLeft > 1);
      setCanScrollForward(rail.scrollLeft + rail.clientWidth < rail.scrollWidth - 1);
    };
    const stopAutoNudge = () => {
      if (autoNudgeTimeoutRef.current !== null) {
        window.clearTimeout(autoNudgeTimeoutRef.current);
        autoNudgeTimeoutRef.current = null;
      }
    };
    const handleMotionPreferenceChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        stopAutoNudge();
        rail.scrollTo({ left: rail.scrollLeft, behavior: 'instant' });
      }
    };

    updateScrollEdges();
    rail.addEventListener('scroll', updateScrollEdges, { passive: true });
    window.addEventListener('resize', updateScrollEdges);
    reducedMotion.addEventListener('change', handleMotionPreferenceChange);

    const resizeObserver = typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(updateScrollEdges);
    resizeObserver?.observe(rail);

    if (!reducedMotion.matches && rail.scrollWidth > rail.clientWidth) {
      autoNudgeTimeoutRef.current = window.setTimeout(() => {
        autoNudgeTimeoutRef.current = null;
        if (userInteractedRef.current || reducedMotion.matches) return;
        rail.scrollBy({
          left: Math.min(36, rail.clientWidth * 0.08),
          behavior: 'smooth',
        });
      }, 1100);
    }

    return () => {
      stopAutoNudge();
      rail.removeEventListener('scroll', updateScrollEdges);
      window.removeEventListener('resize', updateScrollEdges);
      reducedMotion.removeEventListener('change', handleMotionPreferenceChange);
      resizeObserver?.disconnect();
    };
  }, [strips.length]);

  const stopAutoNudge = () => {
    userInteractedRef.current = true;
    if (autoNudgeTimeoutRef.current !== null) {
      window.clearTimeout(autoNudgeTimeoutRef.current);
      autoNudgeTimeoutRef.current = null;
    }
    const rail = railRef.current;
    if (rail) rail.scrollTo({ left: rail.scrollLeft, behavior: 'instant' });
  };

  const scrollRail = (direction: -1 | 1) => {
    stopAutoNudge();
    const rail = railRef.current;
    if (!rail) return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    rail.scrollBy({
      left: direction * Math.max(180, rail.clientWidth * 0.72),
      behavior: reducedMotion ? 'auto' : 'smooth',
    });
  };

  if (strips.length === 0) return null;

  return (
    <section
      aria-label="Productos destacados"
      className="min-w-0 space-y-2"
      onMouseEnter={stopAutoNudge}
      onTouchStart={stopAutoNudge}
      onWheel={stopAutoNudge}
      onFocusCapture={stopAutoNudge}
      onPointerDownCapture={stopAutoNudge}
      onClickCapture={stopAutoNudge}
    >
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-xs font-black uppercase tracking-[0.14em] text-slate-200 sm:text-sm">
          Tienda rápida
        </h2>
        <p className="text-[9px] text-slate-500 sm:text-[10px]">Desliza o selecciona un producto</p>
      </div>
      <div className="relative min-w-0">
        <div
          ref={railRef}
          id="quick-store-products"
          className="scrollbar-none flex touch-pan-x scroll-smooth motion-reduce:scroll-auto gap-1.5 overflow-x-auto overscroll-x-contain px-1 py-1"
        >
        {strips.map(({ id, label, product, variant }) => {
          const priceUsd = priceForVariant(variant);
          const priceBs = priceBsForVariant(variant);
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectProduct(product.id)}
              aria-label={`${label}, $${priceUsd.toFixed(2)} USD, ${priceBs} bolívares. Ver producto.`}
              className="group relative flex h-32 w-[calc(25%_-_4.5px)] shrink-0 flex-col justify-end overflow-hidden rounded-lg border border-slate-700/80 bg-slate-900 text-left shadow-md transition duration-300 hover:-translate-y-1 hover:scale-[1.02] hover:border-purple-400/90 hover:shadow-lg hover:shadow-purple-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400 motion-reduce:transition-none motion-reduce:hover:translate-y-0 motion-reduce:hover:scale-100 sm:h-36 sm:w-36 lg:h-40 lg:w-40"
            >
              <img
                src={product.coverImage}
                alt=""
                aria-hidden="true"
                onError={(event) => {
                  event.currentTarget.onerror = null;
                  event.currentTarget.src = '/images/product-image-fallback.svg';
                }}
                className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
              <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/55 to-slate-900/10" />
              <span className="relative min-w-0 p-1.5 sm:p-2">
                <span className="line-clamp-2 block min-h-[2rem] text-[9px] font-black leading-tight text-white sm:text-xs">
                  {label}
                </span>
                <span className="mt-1 block truncate font-mono text-[10px] font-black text-cyan-200 sm:text-sm">
                  ${priceUsd.toFixed(2)}
                </span>
                <span title={`${priceBs} Bs.`} className="block truncate text-[8px] font-semibold text-slate-300 sm:text-[10px]">
                  {priceBs} Bs.
                </span>
              </span>
            </button>
          );
        })}
        </div>
        {canScrollBackward && (
          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 z-10 w-8 bg-gradient-to-r from-[#070A10] to-transparent" />
        )}
        {canScrollForward && (
          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 z-10 w-8 bg-gradient-to-l from-[#070A10] to-transparent" />
        )}
        {canScrollBackward && (
          <button
            type="button"
            aria-label="Desplazar productos hacia atrás"
            aria-controls="quick-store-products"
            onClick={() => scrollRail(-1)}
            className="absolute left-1 top-1/2 z-20 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-slate-600/80 bg-slate-950/90 text-slate-100 shadow-lg backdrop-blur transition hover:border-purple-400 hover:bg-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400 lg:flex motion-reduce:transition-none"
          >
            <ChevronLeft aria-hidden="true" className="h-5 w-5" />
          </button>
        )}
        {canScrollForward && (
          <button
            type="button"
            aria-label="Desplazar productos hacia adelante"
            aria-controls="quick-store-products"
            onClick={() => scrollRail(1)}
            className="absolute right-1 top-1/2 z-20 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-slate-600/80 bg-slate-950/90 text-slate-100 shadow-lg backdrop-blur transition hover:border-purple-400 hover:bg-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400 lg:flex motion-reduce:transition-none"
          >
            <ChevronRight aria-hidden="true" className="h-5 w-5" />
          </button>
        )}
      </div>
    </section>
  );
}
