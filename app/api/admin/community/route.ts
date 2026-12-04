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
  prize_title: string;
  prize_image_url: string | null;
  next_prize_title: string | null;
  next_prize_image_url: string | null;
  target_amount_usd: number;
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
    && typeof value.prize_title === 'string' && !!value.prize_title.trim() && value.prize_title.length <= 160
    && (value.prize_image_url === null || isHttpsUrl(value.prize_image_url, true))
    && (value.next_prize_title === null || (typeof value.next_prize_title === 'string' && value.next_prize_title.length <= 160))
    && (value.next_prize_image_url === null || isHttpsUrl(value.next_prize_image_url, true))
    && typeof value.target_amount_usd === 'number' && Number.isFinite(value.target_amount_usd)
    && value.target_amount_usd >= 1 && value.target_amount_usd <= 1000000;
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
    ? await supabase.from('community_raffle_entries').select('order_id, buyer_label, ticket_count, created_at').eq('cycle_id', cycle.id).order('created_at', { ascending: true })
    : { data: [], error: null };
  if (entriesError) throw entriesError;
  return { cycle, entries: entries ?? [], social };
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
          prize_title: cycle.prize_title.trim(),
          prize_image_url: cycle.prize_image_url || null,
          next_prize_title: cycle.next_prize_title?.trim() || null,
          next_prize_image_url: cycle.next_prize_image_url || null,
          target_amount_usd: cycle.target_amount_usd,
        }).eq('id', cycle.id).eq('status', 'active').select('*').maybeSingle();
      if (cycleError) throw cycleError;
      if (!updatedCycle) return NextResponse.json({ error: 'El ciclo ya no está activo; vuelve a cargar el panel.' }, { status: 409, headers });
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
