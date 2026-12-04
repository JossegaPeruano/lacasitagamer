'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Gift, Instagram, Ticket, Users } from 'lucide-react';
import Link from 'next/link';
import { getSupabaseBrowserClient } from '../../lib/supabase/browser';

type GamePrize = { title: string; image_url: string | null };
type RaffleCycle = {
  id: string;
  cycle_number: number;
  game_1_title: string;
  game_1_image_url: string | null;
  game_2_title: string;
  game_2_image_url: string | null;
  banner_subtitle: string;
  target_amount_usd: number;
  current_amount_usd: number;
  status: 'active' | 'completed';
  winner_label: string | null;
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

const defaultSocial: SocialConfig = {
  instagram_handle: '@lacasitagamer',
  instagram_url: 'https://www.instagram.com/lacasitagamer/',
  followers_display: '',
  banner_message: 'Es nuestro portal de información de últimas noticias, precios y sorteos. ¡Síguenos ahí!',
  posts: [],
};
const defaultGames: GamePrize[] = [
  { title: 'Steam Gift Card $20 USD', image_url: null },
  { title: 'PlayStation Gift Card $10 USD', image_url: null },
];

function LootChest() {
  const coinCount = 4;
  return (
    <div className="relative flex h-[68px] w-[76px] shrink-0 items-center justify-center">
      <div className="loot-chest-glow absolute inset-1 rounded-full bg-amber-400/15 blur-xl" />
      <svg viewBox="0 0 96 84" role="img" aria-label="Cofre de recompensas" className="relative z-10 h-[66px] w-[76px] drop-shadow-[0_0_12px_rgba(250,204,21,0.5)]">
        <defs>
          <linearGradient id="loot-lid" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="#fcd34d" />
            <stop offset="1" stopColor="#a855f7" />
          </linearGradient>
          <linearGradient id="loot-body" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#7e22ce" />
            <stop offset="1" stopColor="#3b0764" />
          </linearGradient>
        </defs>
        <path d="M17 37c0-15 13-27 31-27s31 12 31 27H17Z" fill="url(#loot-lid)" stroke="#d8b4fe" strokeOpacity=".55" strokeWidth="1.5" />
        <path d="M12 37h72v11H12z" fill="#c084fc" fillOpacity=".85" stroke="#e9d5ff" strokeOpacity=".55" strokeWidth="1" />
        <path d="M17 48h62l-5 27H22l-5-27Z" fill="url(#loot-body)" stroke="#c084fc" strokeOpacity=".65" strokeWidth="1.5" />
        <path d="M42 47h12v17H42z" rx="3" fill="#facc15" fillOpacity=".8" stroke="#fef3c7" strokeOpacity=".5" strokeWidth="1" />
        <circle cx="48" cy="56" r="2" fill="#7c2d12" />
        <path d="M23 51h8v20h-8zm42 0h8v20h-8z" fill="#fbbf24" opacity=".9" />
      </svg>
      {Array.from({ length: coinCount }, (_, index) => (
        <span
          key={index}
          aria-hidden="true"
          className={`loot-coin loot-coin-${index + 1}`}
          style={{ animationDelay: `${index * 0.32}s` }}
        />
      ))}
    </div>
  );
}

function GameTile({ game }: { game: GamePrize }) {
  return (
    <div className="flex min-w-0 items-center gap-2 rounded-lg border border-white/5 bg-slate-950/45 p-1.5">
      <div className="h-10 w-9 shrink-0 overflow-hidden rounded-md border border-purple-400/20 bg-gradient-to-br from-purple-900 to-slate-950">
        {game.image_url
          ? <img src={game.image_url} alt="" className="h-full w-full object-cover" />
          : <Gift className="mx-auto mt-2 h-5 w-5 text-amber-300" />}
      </div>
      <p className="line-clamp-2 text-[10px] font-bold leading-tight text-slate-100">{game.title}</p>
    </div>
  );
}

export default function CommunitySection() {
  const [cycle, setCycle] = useState<RaffleCycle | null>(null);
  const [social, setSocial] = useState<SocialConfig>(defaultSocial);
  const [ticketCount, setTicketCount] = useState(0);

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
      const cycleData = latestCycle as RaffleCycle | null;
      const { data: count, error: countError } = cycleData
        ? await supabase.rpc('get_public_raffle_ticket_count', { p_cycle_id: cycleData.id })
        : { data: 0, error: null };
      if (countError) throw countError;

      setCycle(cycleData);
      setSocial(socialData
        ? { ...defaultSocial, ...socialData, posts: Array.isArray(socialData.posts) ? socialData.posts.slice(0, 3) : [] }
        : defaultSocial);
      setTicketCount(Number(count ?? 0));
    } catch (error) {
      console.warn('[community] Usando los valores predeterminados del widget.', error);
    }
  }, []);

  useEffect(() => {
    void refresh();
    try {
      const supabase = getSupabaseBrowserClient();
      const channel = supabase.channel('community-widget')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'community_raffle_cycles' }, () => void refresh())
        .on('postgres_changes', { event: '*', schema: 'public', table: 'community_raffle_entries' }, () => void refresh())
        .on('postgres_changes', { event: '*', schema: 'public', table: 'social_widget_config' }, () => void refresh())
        .subscribe();
      return () => { void supabase.removeChannel(channel); };
    } catch (error) {
      console.warn('[community] No se pudo iniciar Realtime; se conservan los datos de respaldo.', error);
      return () => {};
    }
  }, [refresh]);

  const progress = useMemo(() => {
    const target = Number(cycle?.target_amount_usd);
    const current = Number(cycle?.current_amount_usd);
    if (!Number.isFinite(target) || target <= 0 || !Number.isFinite(current) || current <= 0) return 0;
    return Math.max(0, Math.min(100, Math.floor((current / target) * 100)));
  }, [cycle]);
  const games: GamePrize[] = cycle ? [
    { title: cycle.game_1_title, image_url: cycle.game_1_image_url },
    { title: cycle.game_2_title, image_url: cycle.game_2_image_url },
  ] : defaultGames;
  const recentPosts = social.posts.filter((post) => post.image_url).slice(0, 3);

  return (
    <section aria-label="Bolsa quincenal e Instagram de La Casita Gamer" className="grid grid-cols-1 items-stretch gap-2.5 lg:grid-cols-12">
      <article className="relative flex min-h-[154px] flex-col justify-between overflow-hidden rounded-2xl border border-amber-400/20 bg-gradient-to-r from-[#161326] via-[#111123] to-slate-950 p-3 shadow-lg shadow-purple-950/20 sm:p-3.5 lg:col-span-8">
        <div className="pointer-events-none absolute -right-10 -top-14 h-36 w-36 rounded-full bg-purple-500/10 blur-3xl" />
        <header className="relative flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.14em] text-amber-200 sm:text-[11px]">
            <Gift className="h-3.5 w-3.5 text-amber-300" /> Bolsa de recompensas quincenal
          </h2>
          <span className="rounded-full border border-purple-400/20 bg-purple-500/10 px-2 py-0.5 text-[9px] font-bold text-purple-200">
            {cycle ? `CICLO #${cycle.cycle_number}` : 'PRÓXIMO CICLO'}
          </span>
        </header>

        <div className="relative mt-1 flex min-w-0 items-center gap-2 sm:gap-3">
          <LootChest />
          <div className="min-w-0 flex-1">
            <p className="mb-1 text-[9px] leading-tight text-slate-400 sm:text-[10px]">
              {cycle?.banner_subtitle || 'Estos dos juegos están en la bolsa de recompensas quincenal'}
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {games.map((game, index) => <GameTile key={`${game.title}-${index}`} game={game} />)}
            </div>
            {cycle?.voting_active && (
              <a href={cycle.voting_url || social.instagram_url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex max-w-full items-center gap-1 truncate text-[9px] font-bold text-pink-200 hover:text-white">
                {cycle.voting_message || '¿Cuál será el próximo sorteo? Tú decides, vota en Instagram.'} <ArrowUpRight className="h-3 w-3 shrink-0" />
              </a>
            )}
          </div>
        </div>

        <div className="relative mt-2 grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1">
          <div className="flex items-center justify-between gap-2 text-[9px]">
            <span className="font-mono font-black text-white">{Number.isFinite(progress) ? progress : 0}%</span>
            <span className="inline-flex items-center gap-1 text-slate-400"><Ticket className="h-3 w-3 text-cyan-300" /> {Number.isFinite(ticketCount) ? ticketCount : 0} tickets</span>
          </div>
          <span className="row-span-2 rounded-md border border-emerald-400/15 bg-emerald-400/5 px-2 py-1 text-center text-[8px] font-bold leading-tight text-emerald-200 sm:text-[9px]">
            1 compra aprobada<br />= +tickets en la bolsa
          </span>
          <div role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Progreso de la bolsa quincenal" className="h-2 overflow-hidden rounded-full bg-slate-800">
            <div className="community-energy-fill h-full rounded-full bg-gradient-to-r from-amber-400 via-fuchsia-500 to-purple-500 shadow-[0_0_12px_rgba(192,38,211,0.55)] transition-[width] duration-700" style={{ width: `${progress}%` }} />
          </div>
          <div className="col-span-2 flex items-center gap-3 text-[9px] font-bold">
            <Link href="/perfil?tab=tickets" className="text-cyan-200 transition hover:text-white">Tus tickets</Link>
            <Link href="/perfil?tab=transactions" className="text-purple-200 transition hover:text-white">Compras aprobadas</Link>
          </div>
        </div>
      </article>

      <article className="flex min-h-[154px] flex-col justify-between overflow-hidden rounded-2xl border border-pink-500/20 bg-gradient-to-br from-slate-900 via-[#17101e] to-slate-950 p-3 shadow-lg shadow-pink-950/10 sm:p-3.5 lg:col-span-4">
        <header className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-purple-500 via-pink-500 to-orange-400 p-[2px]">
              <div className="flex h-full w-full items-center justify-center rounded-full bg-slate-950"><Instagram className="h-4 w-4 text-pink-300" /></div>
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-xs font-black text-white">{social.instagram_handle}</h2>
              <p className="flex items-center gap-1 text-[9px] text-slate-400"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Comunidad oficial</p>
            </div>
          </div>
          <p className="inline-flex shrink-0 items-center gap-1 text-[9px] font-bold text-slate-300"><Users className="h-3 w-3 text-pink-300" /> {social.followers_display || 'Followers'}</p>
        </header>

        {recentPosts.length > 0 && (
          <div className="flex gap-1.5">
            {recentPosts.map((post, index) => (
              <a key={`${post.post_url}-${index}`} href={post.post_url || social.instagram_url} target="_blank" rel="noopener noreferrer" aria-label={post.caption || post.tag || 'Ver publicación en Instagram'} className="h-10 w-10 overflow-hidden rounded-lg border border-slate-700">
                <img src={post.image_url} alt="" className="h-full w-full object-cover" />
              </a>
            ))}
          </div>
        )}

        <p className="line-clamp-2 text-[10px] leading-snug text-slate-300">{social.banner_message}</p>
        <a href={social.instagram_url} target="_blank" rel="noopener noreferrer" className="inline-flex w-fit items-center gap-1.5 rounded-lg bg-gradient-to-r from-purple-600 via-pink-600 to-orange-500 px-3 py-1.5 text-[10px] font-black text-white transition hover:brightness-110">
          <Instagram className="h-3.5 w-3.5" /> Síguenos en Instagram <ArrowUpRight className="h-3 w-3" />
        </a>
      </article>
    </section>
  );
}
