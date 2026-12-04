import { NextResponse } from 'next/server';
import { getSupabaseServerClient, requireAdmin } from '../../../../lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const headers = { 'Cache-Control': 'no-store' };
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type JsonRecord = Record<string, unknown>;
type CycleConfig = {
  id: string;
  game_1_title: string;
  game_1_image_url: string | null;
  game_2_title: string;
  game_2_image_url: string | null;
  banner_subtitle: string;
  target_amount_usd: number;
  current_amount_usd: number;
  voting_active: boolean;
  voting_message: string;
  voting_url: string | null;
};
type SocialPost = { image_url: string; caption: string; tag: string; post_url: string };
type SocialConfig = {
  instagram_handle: string;
  instagram_url: string;
  followers_display: string;
  banner_message: string;
  posts: SocialPost[];
};

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isHttpsUrl(value: unknown, optional = false): boolean {
  if (optional && (value === '' || value === null)) return true;
  if (typeof value !== 'string' || value.length > 2000) return false;
  try { return new URL(value).protocol === 'https:'; } catch { return false; }
}

function isCycleConfig(value: unknown): value is CycleConfig {
  return isRecord(value)
    && typeof value.id === 'string' && uuidPattern.test(value.id)
    && typeof value.game_1_title === 'string' && !!value.game_1_title.trim() && value.game_1_title.length <= 160
    && (value.game_1_image_url === null || isHttpsUrl(value.game_1_image_url, true))
    && typeof value.game_2_title === 'string' && !!value.game_2_title.trim() && value.game_2_title.length <= 160
    && (value.game_2_image_url === null || isHttpsUrl(value.game_2_image_url, true))
    && typeof value.banner_subtitle === 'string' && !!value.banner_subtitle.trim() && value.banner_subtitle.length <= 200
    && typeof value.target_amount_usd === 'number' && Number.isFinite(value.target_amount_usd)
    && value.target_amount_usd >= 1 && value.target_amount_usd <= 1000000
    && typeof value.current_amount_usd === 'number' && Number.isFinite(value.current_amount_usd)
    && value.current_amount_usd >= 0 && value.current_amount_usd <= 1000000
    && typeof value.voting_active === 'boolean'
    && typeof value.voting_message === 'string' && !!value.voting_message.trim() && value.voting_message.length <= 200
    && (value.voting_url === null || isHttpsUrl(value.voting_url, true));
}

function isSocialPost(value: unknown): value is SocialPost {
  return isRecord(value)
    && typeof value.image_url === 'string' && isHttpsUrl(value.image_url, true)
    && typeof value.post_url === 'string' && isHttpsUrl(value.post_url, true)
    && typeof value.caption === 'string' && value.caption.length <= 180
    && typeof value.tag === 'string' && value.tag.length <= 40;
}

function isSocialConfig(value: unknown): value is SocialConfig {
  return isRecord(value)
    && typeof value.instagram_handle === 'string' && /^@?[a-zA-Z0-9._]{1,30}$/.test(value.instagram_handle)
    && isHttpsUrl(value.instagram_url)
    && typeof value.followers_display === 'string' && value.followers_display.length <= 40
    && typeof value.banner_message === 'string' && !!value.banner_message.trim() && value.banner_message.length <= 500
    && Array.isArray(value.posts) && value.posts.length <= 3 && value.posts.every(isSocialPost);
}

async function dashboard(supabase: ReturnType<typeof getSupabaseServerClient>) {
  const [{ data: activeCycle, error: cycleError }, { data: latestCycle, error: latestError }, { data: social, error: socialError }] = await Promise.all([
    supabase.from('community_raffle_cycles').select('*').eq('status', 'active').order('cycle_number', { ascending: false }).limit(1).maybeSingle(),
    supabase.from('community_raffle_cycles').select('*').order('cycle_number', { ascending: false }).limit(1).maybeSingle(),
    supabase.from('social_widget_config').select('*').eq('id', true).maybeSingle(),
  ]);
  if (cycleError) throw cycleError;
  if (latestError) throw latestError;
  if (socialError) throw socialError;
  const cycle = activeCycle ?? latestCycle;
  const { data: entries, error: entriesError } = cycle
    ? await supabase.from('community_raffle_entries')
      .select('customer_key, customer_name, customer_email, customer_phone, order_total_usd, ticket_count')
      .eq('cycle_id', cycle.id)
    : { data: [], error: null };
  if (entriesError) throw entriesError;

  const grouped = new Map<string, {
    customer_key: string;
    customer_name: string;
    customer_email: string | null;
    customer_phone: string | null;
    total_purchased_usd: number;
    ticket_count: number;
  }>();
  for (const entry of entries ?? []) {
    const key = String(entry.customer_key);
    const participant = grouped.get(key) ?? {
      customer_key: key,
      customer_name: entry.customer_name || 'Cliente',
      customer_email: entry.customer_email,
      customer_phone: entry.customer_phone,
      total_purchased_usd: 0,
      ticket_count: 0,
    };
    participant.total_purchased_usd += Number(entry.order_total_usd || 0);
    participant.ticket_count += Number(entry.ticket_count || 0);
    grouped.set(key, participant);
  }
  const totalTickets = Array.from(grouped.values()).reduce((sum, participant) => sum + participant.ticket_count, 0);
  const purchaseCount = entries?.length ?? 0;
  const totalTicketsPerPurchase = (entries ?? []).reduce((sum, entry) => sum + Number(entry.ticket_count || 0), 0);
  const maxTicketsPerPurchase = (entries ?? []).reduce((max, entry) => Math.max(max, Number(entry.ticket_count || 0)), 0);
  const participants = Array.from(grouped.values())
    .map((participant) => ({
      ...participant,
      total_purchased_usd: Number(participant.total_purchased_usd.toFixed(2)),
      probability_percent: totalTickets > 0
        ? Number(((participant.ticket_count / totalTickets) * 100).toFixed(2))
        : 0,
    }))
    .sort((a, b) => b.ticket_count - a.ticket_count || b.total_purchased_usd - a.total_purchased_usd);
  return {
    cycle,
    participants,
    totalTickets,
    purchaseCount,
    averageTicketsPerPurchase: purchaseCount > 0 ? Number((totalTicketsPerPurchase / purchaseCount).toFixed(2)) : 0,
    maxTicketsPerPurchase,
    social,
  };
}

export async function GET(request: Request) {
  const { user, error: authError } = await requireAdmin(request);
  if (!user) return NextResponse.json({ error: authError }, { status: 401, headers });
  try {
    return NextResponse.json(await dashboard(getSupabaseServerClient()), { headers });
  } catch (error) {
    console.error('[api/admin/community] No se pudo cargar el panel comunitario.', error);
    return NextResponse.json({ error: 'No se pudo cargar la configuración comunitaria.' }, { status: 500, headers });
  }
}

export async function PATCH(request: Request) {
  const { user, error: authError } = await requireAdmin(request);
  if (!user) return NextResponse.json({ error: authError }, { status: 401, headers });
  let body: unknown;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: 'El cuerpo debe ser JSON válido.' }, { status: 400, headers });
  }

  const bodyRecord = isRecord(body) ? body : null;
  const hasManualProgress = bodyRecord?.manualProgress !== undefined;
  if (hasManualProgress) {
    const progress = isRecord(bodyRecord.manualProgress) ? bodyRecord.manualProgress : null;
    if (!progress || typeof progress.id !== 'string' || !uuidPattern.test(progress.id)
      || typeof progress.current_amount_usd !== 'number'
      || !Number.isFinite(progress.current_amount_usd)
      || progress.current_amount_usd < 0
      || progress.current_amount_usd > 1000000) {
      return NextResponse.json({ error: 'El ajuste de progreso no es válido.' }, { status: 400, headers });
    }

    try {
      const supabase = getSupabaseServerClient();
      const { error } = await supabase.rpc('set_community_raffle_progress', {
        p_cycle_id: progress.id,
        p_current_amount_usd: progress.current_amount_usd,
      });
      if (error) throw error;
      return NextResponse.json(await dashboard(supabase), { headers });
    } catch (error) {
      console.error('[api/admin/community] No se pudo ajustar el progreso del sorteo.', error);
      return NextResponse.json({ error: 'No se pudo ajustar el progreso del sorteo.' }, { status: 500, headers });
    }
  }

  const hasCycleConfig = bodyRecord?.cycle !== undefined;
  const cycle = bodyRecord && bodyRecord.cycle !== undefined && isCycleConfig(bodyRecord.cycle) ? bodyRecord.cycle : null;
  const social = bodyRecord && isSocialConfig(bodyRecord.social) ? bodyRecord.social : null;
  if (!social || (hasCycleConfig && !cycle)) {
    return NextResponse.json({ error: 'La configuración contiene campos no válidos. Las imágenes y enlaces deben usar HTTPS.' }, { status: 400, headers });
  }

  try {
    const supabase = getSupabaseServerClient();
    if (cycle) {
      const { data: updatedCycle, error: cycleError } = await supabase.from('community_raffle_cycles')
        .update({
          game_1_title: cycle.game_1_title.trim(),
          game_1_image_url: cycle.game_1_image_url || null,
          game_2_title: cycle.game_2_title.trim(),
          game_2_image_url: cycle.game_2_image_url || null,
          banner_subtitle: cycle.banner_subtitle.trim(),
          target_amount_usd: cycle.target_amount_usd,
          voting_active: cycle.voting_active,
          voting_message: cycle.voting_message.trim(),
          voting_url: cycle.voting_url || null,
        }).eq('id', cycle.id).select('*').maybeSingle();
      if (cycleError) throw cycleError;
      if (!updatedCycle) return NextResponse.json({ error: 'El ciclo ya no existe; vuelve a cargar el panel.' }, { status: 409, headers });
      const { error: progressError } = await supabase.rpc('set_community_raffle_progress', {
        p_cycle_id: cycle.id,
        p_current_amount_usd: cycle.current_amount_usd,
      });
      if (progressError) throw progressError;
    }

    const normalizedHandle = social.instagram_handle.startsWith('@') ? social.instagram_handle : `@${social.instagram_handle}`;
    const { error: socialError } = await supabase.from('social_widget_config').upsert({
      id: true,
      instagram_handle: normalizedHandle,
      instagram_url: social.instagram_url,
      followers_display: social.followers_display.trim(),
      banner_message: social.banner_message.trim(),
      posts: social.posts,
      updated_at: new Date().toISOString(),
    });
    if (socialError) throw socialError;
    return NextResponse.json(await dashboard(supabase), { headers });
  } catch (error) {
    console.error('[api/admin/community] No se pudo guardar la configuración comunitaria.', error);
    return NextResponse.json({ error: 'No se pudo guardar la configuración comunitaria.' }, { status: 500, headers });
  }
}

export async function POST(request: Request) {
  const { user, error: authError } = await requireAdmin(request);
  if (!user) return NextResponse.json({ error: authError }, { status: 401, headers });
  let body: unknown;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: 'El cuerpo debe ser JSON válido.' }, { status: 400, headers });
  }
  if (!isRecord(body) || (body.action !== 'draw' && body.action !== 'start')
    || (body.action === 'draw' && (typeof body.cycleId !== 'string' || !uuidPattern.test(body.cycleId)))) {
    return NextResponse.json({ error: 'La acción solicitada no es válida.' }, { status: 400, headers });
  }

  try {
    const supabase = getSupabaseServerClient();
    if (body.action === 'draw') {
      const { data, error } = await supabase.rpc('draw_community_raffle_winner', { p_cycle_id: body.cycleId });
      if (error) throw error;
      if (!data) return NextResponse.json({ error: 'No hay participantes elegibles o el objetivo del ciclo no se ha completado.' }, { status: 409, headers });
    } else {
      const { data, error } = await supabase.rpc('start_community_raffle_cycle');
      if (error) throw error;
      if (!data) return NextResponse.json({ error: 'No se pudo iniciar el siguiente ciclo.' }, { status: 409, headers });
    }
    return NextResponse.json(await dashboard(supabase), { headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message.includes('not eligible') || message.includes('already active') || message.includes('must be completed')) {
      return NextResponse.json({ error: 'La acción no está disponible para el estado actual del ciclo.' }, { status: 409, headers });
    }
    console.error('[api/admin/community] No se pudo completar la acción del sorteo.', error);
    return NextResponse.json({ error: 'No se pudo completar la acción del sorteo.' }, { status: 500, headers });
  }
}
