import { NextResponse } from 'next/server';
import { getSupabaseServerClient, requireAdmin } from '../../../../lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const headers = { 'Cache-Control': 'no-store' };
const approvedStatuses = ['aprobado', 'completado', 'entregado'];

type JsonRecord = Record<string, unknown>;
type SaleRow = {
  id: string;
  order_id: string;
  variant_id: string;
  total: number;
  method: string;
  reference: string;
  payment_method: string | null;
  payment_reference: string | null;
  customer_info: unknown;
  status: string;
  created_at: string;
};

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validDate(value: string | null): value is string {
  if (!value || value.length > 40) return false;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString() === value;
}

function numberValue(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

async function readAllSales(supabase: ReturnType<typeof getSupabaseServerClient>, start: string, end: string) {
  const result: SaleRow[] = [];
  const pageSize = 1000;
  for (let offset = 0; offset < 20000; offset += pageSize) {
    const { data, error } = await supabase.from('sales')
      .select('id,order_id,variant_id,total,method,reference,payment_method,payment_reference,customer_info,status,created_at')
      .in('status', approvedStatuses)
      .gte('created_at', start)
      .lt('created_at', end)
      .order('created_at', { ascending: false })
      .range(offset, offset + pageSize - 1);
    if (error) throw error;
    const page = (data ?? []) as SaleRow[];
    result.push(...page);
    if (page.length < pageSize) return result;
  }
  throw new Error('El reporte supera el máximo de ventas permitido por consulta.');
}

export async function GET(request: Request) {
  const { user, error: authError } = await requireAdmin(request);
  if (!user) return NextResponse.json({ error: authError }, { status: 401, headers });

  const params = new URL(request.url).searchParams;
  const start = params.get('start');
  const end = params.get('end');
  if (!validDate(start) || !validDate(end) || new Date(end) <= new Date(start)
    || new Date(end).getTime() - new Date(start).getTime() > 32 * 24 * 60 * 60 * 1000) {
    return NextResponse.json({ error: 'El periodo seleccionado no es válido.' }, { status: 400, headers });
  }

  try {
    const rows = await readAllSales(getSupabaseServerClient(), start, end);
    const orders = new Map<string, {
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
      items: Array<{ variantId: string; gameId: string; name: string; quantity: number; totalUsd: number }>;
    }>();

    for (const row of rows) {
      const info = isRecord(row.customer_info) ? row.customer_info : {};
      const orderId = String(row.order_id);
      const order = orders.get(orderId) ?? {
        orderId,
        createdAt: row.created_at,
        customerName: String(info.name ?? ''),
        customerEmail: String(info.email ?? ''),
        phone: String(info.phone ?? ''),
        paymentMethod: String(row.payment_method ?? row.method ?? ''),
        bankName: String(info.bank_name ?? ''),
        reference: String(row.payment_reference ?? row.reference ?? ''),
        totalUsd: numberValue(info.order_total) ?? 0,
        totalBs: numberValue(info.total_bs)
          ?? ((numberValue(info.order_total) ?? 0) * (numberValue(info.bcv_rate) ?? 0) || null),
        exchangeRate: numberValue(info.bcv_rate),
        exchangeRateSource: typeof info.exchange_rate_source === 'string' ? info.exchange_rate_source : null,
        exchangeRateProvider: typeof info.exchange_rate_provider === 'string' ? info.exchange_rate_provider : null,
        exchangeRateUpdatedAt: typeof info.exchange_rate_source_updated_at === 'string'
          ? info.exchange_rate_source_updated_at
          : typeof info.exchange_rate_updated_at === 'string' ? info.exchange_rate_updated_at : null,
        items: [],
      };

      const metadataItems = Array.isArray(info.items) ? info.items.filter(isRecord) : [];
      const metadataItem = metadataItems.find((item) => item.variantId === row.variant_id);
      const quantity = Math.max(1, Math.floor(numberValue(metadataItem?.quantity) ?? 1));
      const existingItem = order.items.find((item) => item.variantId === row.variant_id);
      if (existingItem) {
        existingItem.quantity += quantity;
        existingItem.totalUsd += Number(row.total) || 0;
      } else {
        order.items.push({
          variantId: row.variant_id,
          gameId: String(metadataItem?.gameId ?? ''),
          name: String(metadataItem?.name ?? row.variant_id),
          quantity,
          totalUsd: Number(row.total) || 0,
        });
      }
      if (row.created_at < order.createdAt) order.createdAt = row.created_at;
      orders.set(orderId, order);
    }

    const reportOrders = Array.from(orders.values())
      .map((order) => ({
        ...order,
        totalUsd: Number(order.totalUsd.toFixed(2)),
        totalBs: order.totalBs === null ? null : Number(order.totalBs.toFixed(2)),
        items: order.items.map((item) => ({ ...item, totalUsd: Number(item.totalUsd.toFixed(2)) })),
      }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return NextResponse.json({
      orders: reportOrders,
      summary: {
        saleCount: reportOrders.length,
        totalUsd: Number(reportOrders.reduce((sum, order) => sum + order.totalUsd, 0).toFixed(2)),
        totalBs: reportOrders.every((order) => order.totalBs !== null)
          ? Number(reportOrders.reduce((sum, order) => sum + (order.totalBs ?? 0), 0).toFixed(2))
          : null,
      },
    }, { headers });
  } catch (error) {
    console.error('[api/admin/daily-sales] No se pudo generar el reporte de ventas.', error);
    return NextResponse.json({ error: 'No se pudo generar el reporte de ventas.' }, { status: 500, headers });
  }
}
