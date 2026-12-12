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
  { id: 'g-nin-10', label: 'Nintendo $10' },
  { id: 'g-netflix-15', label: 'Netflix' },
];

export default function ProductStripRail({
  products,
  priceForVariant,
  priceBsForVariant,
  onSelectProduct,
}: ProductStripRailProps) {
  const strips = FEATURED_STRIPS.flatMap((featured) => {
    const product = products.find((item) => item.id === featured.id);
    const variant = product?.variants[0];
    return product && variant ? [{ ...featured, product, variant }] : [];
  });

  if (strips.length === 0) return null;

  return (
    <section aria-label="Productos destacados" className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-xs font-black uppercase tracking-[0.14em] text-slate-200 sm:text-sm">
          Tienda rápida
        </h2>
        <p className="text-[9px] text-slate-500 sm:text-[10px]">Toca para ver el producto</p>
      </div>
      <div className="scrollbar-none flex touch-pan-x snap-x snap-mandatory scroll-smooth gap-1.5 overflow-x-auto overscroll-x-contain pb-1">
        {strips.map(({ id, label, product, variant }) => {
          const priceUsd = priceForVariant(variant);
          const priceBs = priceBsForVariant(variant);
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectProduct(product.id)}
              aria-label={`${label}, $${priceUsd.toFixed(2)} USD, ${priceBs} bolívares. Ver producto.`}
              className="group relative flex h-32 w-[calc(25%_-_4.5px)] shrink-0 snap-start flex-col justify-end overflow-hidden rounded-lg border border-slate-700/80 bg-slate-900 text-left shadow-md transition hover:border-purple-400/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400 sm:h-36 sm:w-[calc(16.666667%_-_5px)] lg:h-40 lg:w-[calc(12.5%_-_5.25px)]"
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
    </section>
  );
}
