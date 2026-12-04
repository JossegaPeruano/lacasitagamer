'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Image as ImageIcon, Printer, RefreshCw, Wallet } from 'lucide-react';
import { getSupabaseBrowserClient } from '../../lib/supabase/browser';

type CatalogProduct = {
  id: string;
  title: string;
  coverImage?: string;
  variants: Array<{ id: string; platform: string }>;
};
type ReportItem = {
  variantId: string;
  gameId: string;
  name: string;
  quantity: number;
  totalUsd: number;
};
type ReportOrder = {
  orderId: string;
  createdAt: string;
  customerName: string;
  customerEmail: string;
  phone: string;
  paymentMethod: string;
  bankName: string;
  reference: string;
  totalUsd: number;
  totalBs: number | null;
  exchangeRate: number | null;
  exchangeRateSource: string | null;
  exchangeRateProvider: string | null;
  exchangeRateUpdatedAt: string | null;
  items: ReportItem[];
};
type ReportData = {
  orders: ReportOrder[];
  summary: { saleCount: number; totalUsd: number; totalBs: number | null };
};
type Props = { products: CatalogProduct[] };
type Period = 'day' | 'month';

function localDateValue(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getPeriodRange(period: Period, day: string, month: string) {
  let start: Date;
  let end: Date;
  if (period === 'day') {
    const [year, monthNumber, dayNumber] = day.split('-').map(Number);
    if (!year || !monthNumber || !dayNumber) return null;
    start = new Date(year, monthNumber - 1, dayNumber);
    end = new Date(year, monthNumber - 1, dayNumber + 1);
  } else {
    const [year, monthNumber] = month.split('-').map(Number);
    if (!year || !monthNumber) return null;
    start = new Date(year, monthNumber - 1, 1);
    end = new Date(year, monthNumber, 1);
  }
  return { start: start.toISOString(), end: end.toISOString() };
}

function paymentLabel(method: string) {
  if (method === 'pago_movil') return 'Pago Móvil';
  if (method === 'binance') return 'USDT / Binance';
  return method || 'No especificado';
}

function formatCurrency(value: number, currency: string) {
  return new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value) + ` ${currency}`;
}

function formatExchangeRateSource(source: string | null, provider: string | null) {
  if (source === 'montosve' && provider === 'binance_p2p') return 'MontosVE · Binance P2P (BUY)';
  if (source === 'fallback' && provider === 'dolarapi_paralelo') return 'DolarAPI (respaldo)';
  return 'Origen no registrado';
}

function formatTimestamp(value: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return 'Hora de actualización no registrada';
  return new Intl.DateTimeFormat('es-VE', { dateStyle: 'short', timeStyle: 'medium' }).format(new Date(value));
}

function ProductThumbnail({ item, products }: { item?: ReportItem; products: CatalogProduct[] }) {
  const product = item && products.find((candidate) => candidate.id === item.gameId
    || candidate.variants.some((variant) => variant.id === item.variantId));
  if (!product?.coverImage) {
    return <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-slate-500 print:border-slate-300 print:bg-white"><ImageIcon className="h-7 w-7" /></div>;
  }
  return <img src={product.coverImage} alt="" className="h-20 w-20 shrink-0 rounded-xl border border-slate-700 object-cover print:border-slate-300" />;
}

export default function DailySalesPanel({ products }: Props) {
  const [period, setPeriod] = useState<Period>('day');
  const [day, setDay] = useState('');
  const [month, setMonth] = useState('');
  const [report, setReport] = useState<ReportData>({ orders: [], summary: { saleCount: 0, totalUsd: 0, totalBs: null } });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const range = useMemo(() => getPeriodRange(period, day, month), [period, day, month]);

  useEffect(() => {
    const now = new Date();
    setDay(localDateValue(now));
    setMonth(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);
  }, []);

  const loadReport = useCallback(async () => {
    if (!range) return;
    setLoading(true);
    setError(null);
    try {
      const { data: { session }, error: sessionError } = await getSupabaseBrowserClient().auth.getSession();
      if (sessionError) throw sessionError;
      if (!session?.access_token) throw new Error('Tu sesión de administrador expiró.');
      const params = new URLSearchParams({ start: range.start, end: range.end });
      const response = await fetch(`/api/admin/daily-sales?${params.toString()}`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
        cache: 'no-store',
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'No se pudo cargar el reporte.');
      if (!Array.isArray(result.orders) || !result.summary) throw new Error('La respuesta del reporte no es válida.');
      setReport(result as ReportData);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo cargar el reporte de ventas.');
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  useEffect(() => {
    if (!range) return;
    const supabase = getSupabaseBrowserClient();
    const channel = supabase.channel('daily-sales-report')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sales' }, () => void loadReport())
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [loadReport, range]);

  const periodDescription = period === 'day' ? `Reporte diario · ${day}` : `Reporte mensual · ${month}`;

  return (
    <section className="daily-sales-print space-y-5 rounded-2xl border border-slate-800 bg-slate-950/60 p-4 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-black text-white"><Wallet className="h-5 w-5 text-emerald-300" /> Ventas Diarias</h2>
          <p className="mt-1 text-xs text-slate-400">Historial consolidado desde ventas aprobadas en Supabase.</p>
        </div>
        <button type="button" onClick={() => window.print()} className="daily-sales-no-print inline-flex items-center gap-2 rounded-xl border border-slate-700 px-3 py-2 text-xs font-bold text-slate-200 hover:border-purple-400">
          <Printer className="h-4 w-4" /> Imprimir reporte
        </button>
      </header>

      <div className="daily-sales-no-print flex flex-wrap items-end gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-3">
        <label className="min-w-[140px] space-y-1 text-[11px] font-bold text-slate-300">Periodo
          <select value={period} onChange={(event) => setPeriod(event.target.value as Period)} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white">
            <option value="day">Día</option>
            <option value="month">Mes</option>
          </select>
        </label>
        {period === 'day'
          ? <label className="space-y-1 text-[11px] font-bold text-slate-300">Fecha
            <input type="date" value={day} onChange={(event) => setDay(event.target.value)} className="block rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white" />
          </label>
          : <label className="space-y-1 text-[11px] font-bold text-slate-300">Mes
            <input type="month" value={month} onChange={(event) => setMonth(event.target.value)} className="block rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white" />
          </label>}
        <button type="button" onClick={() => void loadReport()} disabled={loading || !range} className="inline-flex items-center gap-2 rounded-lg bg-purple-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Actualizar
        </button>
      </div>

      <div className="daily-sales-report-heading">
        <h1 className="text-xl font-black text-slate-950">La Casita Gamer — {periodDescription}</h1>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <article className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <p className="text-xs text-slate-400">Ventas aprobadas</p>
          <p className="mt-1 text-2xl font-black text-white">{report.summary.saleCount}</p>
        </article>
        <article className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <p className="text-xs text-slate-400">Total de ventas</p>
          <p className="mt-1 text-xl font-black text-emerald-300">{formatCurrency(report.summary.totalUsd, 'USD/USDT')}</p>
        </article>
        <article className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <p className="text-xs text-slate-400">Total cobrado en Bs.</p>
          <p className="mt-1 text-xl font-black text-cyan-200">{report.summary.totalBs === null ? 'No disponible' : formatCurrency(report.summary.totalBs, 'Bs.')}</p>
        </article>
      </div>

      {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-950/20 p-3 text-xs text-red-200">{error}</p>}
      {loading && report.orders.length === 0 && <p role="status" className="py-5 text-center text-sm text-slate-400">Cargando ventas aprobadas…</p>}
      {!loading && !error && report.orders.length === 0 && (
        <p className="rounded-xl border border-slate-800 bg-slate-900/40 p-8 text-center text-sm text-slate-400">No hay ventas aprobadas para {period === 'day' ? 'este día' : 'este mes'}.</p>
      )}

      <div className="space-y-3">
        {report.orders.map((order) => (
          <article key={order.orderId} className="flex gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-3 sm:gap-4 sm:p-4">
            <ProductThumbnail item={order.items[0]} products={products} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-[10px] font-bold text-purple-300">Pedido {order.orderId.slice(0, 8).toUpperCase()}</p>
                  <p className="mt-1 text-xs text-slate-400">Hora de venta: {new Date(order.createdAt).toLocaleString('es-VE', { dateStyle: 'short', timeStyle: 'medium' })}</p>
                </div>
                <span className="rounded-full border border-emerald-500/20 bg-emerald-500/5 px-2.5 py-1 text-[10px] font-black text-emerald-200">Aprobada</span>
              </div>
              <div className="mt-3 space-y-1.5 border-t border-slate-800 pt-3">
                {order.items.map((item) => {
                  const product = products.find((candidate) => candidate.id === item.gameId
                    || candidate.variants.some((variant) => variant.id === item.variantId));
                  const variant = product?.variants.find((candidate) => candidate.id === item.variantId);
                  const variantLabel = variant?.platform && !item.name.toLowerCase().includes(variant.platform.toLowerCase())
                    ? ` · ${variant.platform}`
                    : '';
                  return (
                    <p key={item.variantId} className="text-xs font-semibold text-white">
                      {item.name}{variantLabel} × {item.quantity}
                      <span className="ml-2 font-mono text-cyan-200">${item.totalUsd.toFixed(2)}</span>
                    </p>
                  );
                })}
              </div>
              <div className="mt-3 grid gap-x-4 gap-y-1 text-[11px] text-slate-400 sm:grid-cols-2">
                <p>Pago: <strong className="text-slate-200">{paymentLabel(order.paymentMethod)}{order.bankName ? ` · ${order.bankName}` : ''}</strong></p>
                <p>Referencia: <strong className="font-mono text-cyan-200">{order.reference}</strong></p>
                <p className="break-all">Comprador: <strong className="text-slate-200">{order.customerEmail}</strong></p>
                {order.customerName && <p>Nombre: <strong className="text-slate-200">{order.customerName}</strong></p>}
                <p className="font-bold text-white">Total: ${order.totalUsd.toFixed(2)} USD/USDT</p>
                {order.totalBs !== null && <p className="font-bold text-cyan-200">Cobrado: {formatCurrency(order.totalBs, 'Bs.')}</p>}
                <p>Tasa aplicada: <strong className="font-mono text-cyan-200">{order.exchangeRate !== null && order.exchangeRate > 0 ? `1 USD/USDT = ${formatCurrency(order.exchangeRate, 'Bs.')}` : 'No registrada'}</strong></p>
                <p>Origen de la tasa: <strong className="text-slate-200">{formatExchangeRateSource(order.exchangeRateSource, order.exchangeRateProvider)}</strong></p>
                <p>Hora de actualización de la tasa: <strong className="text-slate-200">{formatTimestamp(order.exchangeRateUpdatedAt)}</strong></p>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
