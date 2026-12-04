'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, ArrowUpRight, Gift, Instagram, Ticket, Users, Zap } from 'lucide-react';
import { getSupabaseBrowserClient } from '../../lib/supabase/browser';

type RaffleCycle = {
  id: string;
  cycle_number: number;
  prize_title: string;
  prize_image_url: string | null;
  next_prize_title: string | null;
  next_prize_image_url: string | null;
  target_amount_usd: number;
  current_amount_usd: number;
  status: 'active' | 'completed';
  winner_label: string | null;
};

type SocialPost = { image_url: string; caption: string; tag: string; post_url: string };
type SocialConfig = {
  instagram_handle: string;
  instagram_url: string;
  followers_display: string;
  banner_message: string;
  posts: SocialPost[];
};

const defaultSocial: SocialConfig = {
  instagram_handle: '@lacasitagamer',
  instagram_url: 'https://www.instagram.com/lacasitagamer/',
  followers_display: '',
  banner_message: 'Es nuestro portal de información de últimas noticias, precios y sorteos. ¡Síguenos ahí!',
  posts: [],
};

export default function CommunitySection() {
  const [cycle, setCycle] = useState<RaffleCycle | null>(null);
  const [social, setSocial] = useState<SocialConfig>(defaultSocial);
  const [ticketCount, setTicketCount] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const supabase = getSupabaseBrowserClient();
      const [{ data: activeCycle, error: cycleError }, { data: socialData, error: socialError }] = await Promise.all([
        supabase.from('community_raffle_cycles').select('*').eq('status', 'active').order('cycle_number', { ascending: false }).limit(1).maybeSingle(),
        supabase.from('social_widget_config').select('*').eq('id', true).maybeSingle(),
      ]);
      if (cycleError) throw cycleError;
      if (socialError) throw socialError;
      const { data: latestCycle, error: latestError } = activeCycle
        ? { data: activeCycle, error: null }
        : await supabase.from('community_raffle_cycles').select('*').order('cycle_number', { ascending: false }).limit(1).maybeSingle();
      if (latestError) throw latestError;
      const cycleData = latestCycle;
      const { data: count, error: ticketError } = cycleData
        ? await supabase.rpc('get_public_raffle_ticket_count', { p_cycle_id: cycleData.id })
        : { data: 0, error: null };
      if (ticketError) throw ticketError;
      setCycle(cycleData as RaffleCycle | null);
      setSocial(socialData ? { ...defaultSocial, ...socialData, posts: Array.isArray(socialData.posts) ? socialData.posts.slice(0, 3) : [] } : defaultSocial);
      setTicketCount(Number(count ?? 0));
      setLoadError(null);
    } catch (error) {
      console.error('[community] No se pudo cargar el widget comunitario.', error);
      setLoadError('La información comunitaria no está disponible en este momento.');
    }
  }, []);

  useEffect(() => {
    void refresh();
    const supabase = getSupabaseBrowserClient();
    const channel = supabase.channel('community-widget')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'community_raffle_cycles' }, () => void refresh())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'community_raffle_entries' }, () => void refresh())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'social_widget_config' }, () => void refresh())
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [refresh]);

  const progress = useMemo(() => {
    if (!cycle || cycle.target_amount_usd <= 0) return 0;
    return Math.min(100, Math.floor((cycle.current_amount_usd / cycle.target_amount_usd) * 100));
  }, [cycle]);

  return (
    <section aria-label="Comunidad La Casita Gamer" className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <article className="relative overflow-hidden rounded-2xl border border-purple-500/25 bg-gradient-to-br from-slate-900 via-[#101126] to-slate-950 p-5 shadow-xl shadow-purple-950/20 lg:col-span-7">
        <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-purple-600/10 blur-3xl" />
        <header className="relative flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.16em] text-purple-200">
            <Gift className="h-4 w-4 text-purple-400" /> Bolsa Comunitaria
            {cycle && <span className="rounded-full border border-purple-400/30 bg-purple-500/10 px-2 py-1">{cycle.status === 'active' ? 'Sorteo activo' : 'Ciclo completado'} · #{cycle.cycle_number}</span>}
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-1 text-[9px] font-bold tracking-wider text-emerald-300">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" /> EN VIVO
          </span>
        </header>

        {cycle ? (
          <>
            <div className="relative mt-5 grid grid-cols-[88px_1fr] items-center gap-4 sm:grid-cols-[112px_1fr]">
              <div className="flex h-[88px] items-center justify-center overflow-hidden rounded-2xl border border-purple-400/20 bg-slate-950/80 sm:h-28">
                {cycle.prize_image_url
                  ? <img src={cycle.prize_image_url} alt={cycle.prize_title} className="h-full w-full object-cover" />
                  : <Gift className="h-10 w-10 text-purple-400" />}
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Premio actual</p>
                <h2 className="mt-1 text-lg font-black leading-tight text-white sm:text-xl">{cycle.prize_title}</h2>
                <p className="mt-2 text-[10px] text-purple-200">El sorteo se habilita al completar el objetivo de la bolsa.</p>
              </div>
            </div>

            <div className="relative mt-5 rounded-xl border border-white/5 bg-slate-950/60 p-4">
              <div className="mb-2 flex items-end justify-between gap-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Energía de la bolsa</p>
                  <p className="mt-1 font-mono text-2xl font-black text-white">{progress}<span className="text-base text-purple-300">%</span></p>
                </div>
                <p className="text-right font-mono text-xs text-slate-300">${Number(cycle.current_amount_usd).toFixed(2)} <span className="text-slate-500">/ ${Number(cycle.target_amount_usd).toFixed(2)}</span></p>
              </div>
              <div role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Progreso del sorteo" className="h-3 overflow-hidden rounded-full bg-slate-800">
                <div className="community-energy-fill h-full rounded-full bg-gradient-to-r from-purple-600 via-fuchsia-500 to-emerald-400 shadow-[0_0_16px_rgba(192,38,211,0.65)] transition-[width] duration-1000" style={{ width: `${progress}%` }} />
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
                <span className="inline-flex items-center gap-1"><Ticket className="h-3.5 w-3.5 text-cyan-300" /> {ticketCount} tickets activos</span>
                <span className="inline-flex items-center gap-1"><Zap className="h-3.5 w-3.5 text-emerald-300" /> Solo cuentan pedidos aprobados</span>
              </div>
            </div>

            {cycle.next_prize_title && (
              <div className="relative mt-3 flex items-center gap-3 rounded-xl border border-slate-700/70 bg-slate-950/40 p-3">
                {cycle.next_prize_image_url
                  ? <img src={cycle.next_prize_image_url} alt="" className="h-10 w-10 rounded-lg object-cover" />
                  : <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-900"><Gift className="h-4 w-4 text-cyan-300" /></div>}
                <div><p className="text-[9px] font-bold uppercase tracking-wider text-slate-500">Próximo premio en cola</p><p className="text-xs font-bold text-slate-200">{cycle.next_prize_title}</p></div>
              </div>
            )}
            {cycle.winner_label && <p className="relative mt-3 text-[10px] text-slate-400">Último ganador: <strong className="text-emerald-300">{cycle.winner_label}</strong></p>}
          </>
        ) : (
          <div className="mt-5 rounded-xl border border-slate-800 bg-slate-950/50 p-5 text-sm text-slate-400">
            El próximo sorteo comunitario se anunciará pronto.
          </div>
        )}
        {loadError && <p role="status" className="relative mt-3 text-xs text-amber-300">{loadError}</p>}
      </article>

      <article className="overflow-hidden rounded-2xl border border-pink-500/20 bg-gradient-to-br from-slate-900 via-[#11101b] to-slate-950 p-5 shadow-xl shadow-pink-950/10 lg:col-span-5">
        <header className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-purple-500 via-pink-500 to-orange-400 p-[2px]">
              <div className="flex h-full w-full items-center justify-center rounded-full bg-slate-950"><Instagram className="h-5 w-5 text-pink-300" /></div>
            </div>
            <div className="min-w-0"><h2 className="truncate text-sm font-black text-white">{social.instagram_handle}</h2><p className="flex items-center gap-1 text-[10px] text-slate-400"><Activity className="h-3 w-3 text-emerald-400" /> Comunidad oficial</p></div>
          </div>
          <div className="shrink-0 text-right">
            <p className="inline-flex items-center gap-1 text-xs font-bold text-slate-200"><Users className="h-3.5 w-3.5 text-purple-300" /> {social.followers_display || 'Síguenos'}</p>
          </div>
        </header>
        <div className="mt-5 grid grid-cols-3 gap-2">
          {social.posts.length ? social.posts.slice(0, 3).map((post, index) => (
            <a key={`${post.post_url}-${index}`} href={post.post_url || social.instagram_url} target="_blank" rel="noopener noreferrer" className="group relative aspect-square overflow-hidden rounded-xl border border-slate-700 bg-slate-950">
              {post.image_url && <img src={post.image_url} alt={post.caption || post.tag || 'Publicación de Instagram'} className="h-full w-full object-cover transition duration-300 group-hover:scale-105 group-hover:opacity-70" />}
              {!post.image_url && <div className="flex h-full items-center justify-center"><Instagram className="h-7 w-7 text-slate-600" /></div>}
              <span className="absolute bottom-1 left-1 max-w-[calc(100%-0.5rem)] truncate rounded bg-black/75 px-1.5 py-1 text-[8px] font-bold text-white">{post.tag || post.caption || 'Instagram'}</span>
            </a>
          )) : [0, 1, 2].map((item) => (
            <a key={item} href={social.instagram_url} target="_blank" rel="noopener noreferrer" aria-label="Ver publicaciones en Instagram" className="flex aspect-square items-center justify-center rounded-xl border border-slate-700 bg-slate-950/70">
              <Instagram className="h-7 w-7 text-slate-700" />
            </a>
          ))}
        </div>
        <p className="mt-4 rounded-xl border border-purple-500/15 bg-purple-500/5 p-3 text-xs leading-relaxed text-slate-300">{social.banner_message}</p>
        <a href={social.instagram_url} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-purple-600 via-pink-600 to-orange-500 px-4 py-2.5 text-xs font-black text-white shadow-lg shadow-pink-950/30 transition hover:brightness-110">
          <Instagram className="h-4 w-4" /> Síguenos en Instagram <ArrowUpRight className="h-4 w-4" />
        </a>
      </article>
    </section>
  );
}
