'use client';

import { useId, useState } from 'react';

type InteractivePriceHistoryProps = {
  currentPriceUsd: number;
};

const HISTORY_MULTIPLIERS = [1.18, 1.13, 1.08, 1.04];
const CHART_WIDTH = 300;
const CHART_HEIGHT = 72;

function getPricePoints(currentPriceUsd: number) {
  let previousPrice = Number.POSITIVE_INFINITY;
  const historicalPrices = HISTORY_MULTIPLIERS.map((multiplier) => {
    const estimatedPrice = Math.round(currentPriceUsd * multiplier * 100) / 100;
    const price = Math.max(currentPriceUsd + 0.01, Math.min(estimatedPrice, previousPrice - 0.01));
    previousPrice = price;
    return price;
  });

  return [
    ...historicalPrices.map((price, index) => ({
      price,
      label: `Anterior ${HISTORY_MULTIPLIERS.length - index}`,
    })),
    { price: currentPriceUsd, label: 'Actual (más económico)' },
  ];
}

export default function InteractivePriceHistory({ currentPriceUsd }: InteractivePriceHistoryProps) {
  const points = getPricePoints(currentPriceUsd);
  const [activePointIndex, setActivePointIndex] = useState(points.length - 1);
  const gradientId = `price-history-gradient-${useId().replace(/:/g, '')}`;
  const minPrice = currentPriceUsd;
  const maxPrice = points[0].price;
  const chartPoints = points.map((point, index) => ({
    ...point,
    x: 16 + (index * (CHART_WIDTH - 32)) / (points.length - 1),
    y: 12 + ((maxPrice - point.price) / (maxPrice - minPrice || 1)) * 34,
  }));
  const linePath = chartPoints.slice(1).reduce((path, point, index) => {
    const previousPoint = chartPoints[index];
    const midpointX = (previousPoint.x + point.x) / 2;
    return `${path} Q ${midpointX} ${previousPoint.y} ${point.x} ${point.y}`;
  }, `M ${chartPoints[0].x} ${chartPoints[0].y}`);
  const activePoint = points[activePointIndex];

  return (
    <div className="rounded-xl border border-slate-800/80 bg-slate-950/80 px-2.5 py-2">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1 text-[10px] font-semibold text-slate-400">
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-purple-400" />
          Historial de precios
        </span>
        <span aria-live="polite" className="text-right text-[10px] font-bold text-emerald-300">
          {activePoint.label}: ${activePoint.price.toFixed(2)} USD
        </span>
      </div>
      <svg
        aria-label="Historial estimado de precios; selecciona un punto para ver su precio"
        className="mt-1 h-12 w-full overflow-visible"
        viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
        role="group"
      >
        <path
          d={linePath}
          fill="none"
          stroke={`url(#${gradientId})`}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="3"
        />
        <defs>
          <linearGradient id={gradientId} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0%" stopColor="#a78bfa" />
            <stop offset="100%" stopColor="#34d399" />
          </linearGradient>
        </defs>
        {chartPoints.map((point, index) => {
          const isCurrentPrice = index === chartPoints.length - 1;
          const isActive = index === activePointIndex;

          return (
            <circle
              key={`${point.label}-${index}`}
              cx={point.x}
              cy={point.y}
              r={isActive ? 6 : 4}
              fill={isCurrentPrice ? '#34d399' : '#a78bfa'}
              stroke="#020617"
              strokeWidth={isActive ? 3 : 2}
              className="cursor-pointer outline-none transition-[r] focus-visible:stroke-white"
              role="button"
              tabIndex={0}
              aria-label={`${point.label}: $${point.price.toFixed(2)} USD`}
              aria-pressed={isActive}
              onMouseEnter={() => setActivePointIndex(index)}
              onFocus={() => setActivePointIndex(index)}
              onClick={() => setActivePointIndex(index)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  setActivePointIndex(index);
                }
              }}
            />
          );
        })}
      </svg>
    </div>
  );
}
