'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Gift, Save, Ticket, Trophy, Users } from 'lucide-react';
import { getSupabaseBrowserClient } from '../../lib/supabase/browser';

type Post = { image_url: string; caption: string; tag: string; post_url: string };
type Cycle = {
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
type Participant = {
  customer_key: string;
  customer_name: string;
  customer_email: string | null;
  customer_phone: string | null;
  total_purchased_usd: number;
  ticket_count: number;
  probability_percent: number;
};
type Social = { instagram_handle: string; instagram_url: string; followers_display: string; banner_message: string; posts: Post[] };
type Dashboard = {
  cycle: Cycle | null;
  participants: Participant[];
  totalTickets: number;
  purchaseCount: number;
  averageTicketsPerPurchase: number;
  maxTicketsPerPurchase: number;
  social: Social;
};

const emptySocial: Social = {
  instagram_handle: '@lacasitagamer',
  instagram_url: 'https://www.instagram.com/lacasitagamer/',
  followers_display: '',
  banner_message: 'Es nuestro portal de información de últimas noticias, precios y sorteos. ¡Síguenos ahí!',
  posts: [],
};
const emptyPost = (): Post => ({ image_url: '', caption: '', tag: '', post_url: '' });
const inputClass = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-purple-500 focus:outline-none';

function withThreePosts(posts: Post[] = []) {
  return [...posts.slice(0, 3), ...Array.from({ length: Math.max(0, 3 - posts.length) }, emptyPost)];
}

export default function CommunityAdminPanel() {
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [cycleForm, setCycleForm] = useState<Cycle | null>(null);
  const [socialForm, setSocialForm] = useState<Social>(emptySocial);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const request = useCallback(async (method: 'GET' | 'PATCH' | 'POST', payload?: Record<string, unknown>) => {
    const { data: { session } } = await getSupabaseBrowserClient().auth.getSession();
    if (!session?.access_token) throw new Error('Tu sesión de administrador expiró. Inicia sesión nuevamente.');
    const response = await fetch('/api/admin/community', {
      method,
      headers: { Authorization: `Bearer ${session.access_token}`, ...(payload ? { 'Content-Type': 'application/json' } : {}) },
      ...(payload ? { body: JSON.stringify(payload) } : {}),
      cache: 'no-store',
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'No se pudo completar la operación.');
    return result;
  }, []);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const result = await request('GET') as Dashboard;
      setDashboard(result);
      setCycleForm(result.cycle);
      setSocialForm({ ...emptySocial, ...result.social, posts: withThreePosts(result.social?.posts) });
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo cargar la configuración.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [request]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    const channel = supabase.channel('admin-community-raffle')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'community_raffle_cycles' }, () => void load(true))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'community_raffle_entries' }, () => void load(true))
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [load]);

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true); setError(null); setMessage(null);
    try {
      const posts = socialForm.posts.filter((post) => post.image_url || post.caption || post.tag || post.post_url);
      const result = await request('PATCH', {
        ...(cycleForm ? {
          cycle: {
            id: cycleForm.id,
            game_1_title: cycleForm.game_1_title,
            game_1_image_url: cycleForm.game_1_image_url,
            game_2_title: cycleForm.game_2_title,
            game_2_image_url: cycleForm.game_2_image_url,
            banner_subtitle: cycleForm.banner_subtitle,
            target_amount_usd: Number(cycleForm.target_amount_usd),
            current_amount_usd: Number(cycleForm.current_amount_usd),
            voting_active: cycleForm.voting_active,
            voting_message: cycleForm.voting_message,
            voting_url: cycleForm.voting_url,
          },
        } : {}),
        social: { ...socialForm, posts },
      }) as Dashboard;
      setDashboard(result);
      setCycleForm(result.cycle);
      setSocialForm({ ...emptySocial, ...result.social, posts: withThreePosts(result.social?.posts) });
      setMessage('Configuración guardada.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo guardar.');
    } finally {
      setSaving(false);
    }
  }

  async function performAction(action: 'draw' | 'start') {
    setSaving(true); setError(null); setMessage(null);
    try {
      await request('POST', { action, cycleId: dashboard?.cycle?.id });
      await load(true);
      setMessage(action === 'draw' ? 'Ganador sorteado y ciclo completado.' : 'Nueva bolsa quincenal iniciada.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo completar la acción.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p role="status" className="text-sm text-slate-400">Cargando modificador de sorteos…</p>;
  if (!dashboard) return <div className="space-y-3">{error && <p role="alert" className="text-xs text-red-300">{error}</p>}</div>;

  const cycle = dashboard.cycle;
  const isActive = cycle?.status === 'active';
  const progressValue = cycleForm && Number.isFinite(Number(cycleForm.target_amount_usd)) && Number(cycleForm.target_amount_usd) > 0
    ? Math.max(0, Math.min(100, Math.floor((Number(cycleForm.current_amount_usd) / Number(cycleForm.target_amount_usd)) * 100)))
    : 0;

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-black uppercase tracking-wide text-white"><Gift className="h-5 w-5 text-purple-400" /> MODIFICACIÓN DE SORTEOS</h2>
          <p className="mt-1 text-xs text-slate-400">
            Bolsa quincenal · Ciclo #{cycle?.cycle_number ?? '—'} · Recaudado: ${Number(cycle?.current_amount_usd ?? 0).toFixed(2)} / ${Number(cycle?.target_amount_usd ?? 0).toFixed(2)} USD
          </p>
        </div>
        {cycle?.status === 'completed' && <span className="rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-300">Ganador: {cycle.winner_label || '—'}</span>}
      </header>

      <form onSubmit={save} className="space-y-4">
        {cycleForm ? (
          <div className="space-y-3 rounded-xl border border-purple-500/20 bg-slate-950 p-4">
            <h3 className="text-sm font-bold text-white">Premios, cofre y decisión de la comunidad</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs text-slate-300">Premio o producto 1 — título<input required maxLength={160} className={inputClass} value={cycleForm.game_1_title} onChange={(e) => setCycleForm({ ...cycleForm, game_1_title: e.target.value })} /></label>
              <label className="space-y-1 text-xs text-slate-300">Premio o producto 1 — URL de imagen<input className={inputClass} value={cycleForm.game_1_image_url ?? ''} onChange={(e) => setCycleForm({ ...cycleForm, game_1_image_url: e.target.value || null })} placeholder="https://…" /></label>
              <label className="space-y-1 text-xs text-slate-300">Premio o producto 2 — título<input required maxLength={160} className={inputClass} value={cycleForm.game_2_title} onChange={(e) => setCycleForm({ ...cycleForm, game_2_title: e.target.value })} /></label>
              <label className="space-y-1 text-xs text-slate-300">Premio o producto 2 — URL de imagen<input className={inputClass} value={cycleForm.game_2_image_url ?? ''} onChange={(e) => setCycleForm({ ...cycleForm, game_2_image_url: e.target.value || null })} placeholder="https://…" /></label>
              <label className="space-y-1 text-xs text-slate-300 sm:col-span-2">Mensaje o subtítulo<input required maxLength={200} className={inputClass} value={cycleForm.banner_subtitle} onChange={(e) => setCycleForm({ ...cycleForm, banner_subtitle: e.target.value })} /></label>
              <label className="space-y-1 text-xs text-slate-300">Meta de la bolsa (USD/USDT)<input required min="1" max="1000000" step="0.01" type="number" className={inputClass} value={cycleForm.target_amount_usd} onChange={(e) => setCycleForm({ ...cycleForm, target_amount_usd: Number(e.target.value) })} /></label>
              <label className="space-y-1 text-xs text-slate-300">Acumulado del cofre (USD/USDT)<input required min="0" max="1000000" step="0.01" type="number" className={inputClass} value={cycleForm.current_amount_usd} onChange={(e) => setCycleForm({ ...cycleForm, current_amount_usd: Number(e.target.value) })} /></label>
              <label className="space-y-1 text-xs text-slate-300 sm:col-span-2">Mensaje de votación<input required maxLength={200} className={inputClass} value={cycleForm.voting_message} onChange={(e) => setCycleForm({ ...cycleForm, voting_message: e.target.value })} /></label>
              <label className="space-y-1 text-xs text-slate-300 sm:col-span-2">Enlace para votar (Instagram)<input type="url" className={inputClass} value={cycleForm.voting_url ?? ''} onChange={(e) => setCycleForm({ ...cycleForm, voting_url: e.target.value || null })} placeholder={socialForm.instagram_url} /></label>
              <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
                <button type="button" onClick={() => setCycleForm({ ...cycleForm, voting_active: !cycleForm.voting_active })} className={`rounded-lg px-3 py-2 text-xs font-black transition ${cycleForm.voting_active ? 'bg-pink-600 text-white' : 'border border-pink-500/30 text-pink-200 hover:bg-pink-500/10'}`}>
                  {cycleForm.voting_active ? 'Votación en Instagram: ACTIVADA' : 'Activar votación en Instagram'}
                </button>
                <span className="text-[10px] text-slate-500">El aviso y enlace se reflejan en la bolsa pública al actualizar.</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-slate-800 bg-slate-950 p-4 text-sm text-slate-300">No hay una bolsa configurada. Aplica la migración de sorteos para crear el ciclo inicial.</div>
        )}

        <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950 p-4">
          <h3 className="text-sm font-bold text-white">Widget de Instagram</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs text-slate-300">Usuario<input required maxLength={100} className={inputClass} value={socialForm.instagram_handle} onChange={(e) => setSocialForm({ ...socialForm, instagram_handle: e.target.value })} /></label>
            <label className="space-y-1 text-xs text-slate-300">Enlace al perfil<input required className={inputClass} value={socialForm.instagram_url} onChange={(e) => setSocialForm({ ...socialForm, instagram_url: e.target.value })} /></label>
            <label className="space-y-1 text-xs text-slate-300 sm:col-span-2">Seguidores (texto visible)<input className={inputClass} value={socialForm.followers_display} onChange={(e) => setSocialForm({ ...socialForm, followers_display: e.target.value })} placeholder="12.4K" /></label>
            <label className="space-y-1 text-xs text-slate-300 sm:col-span-2">Mensaje destacado<textarea className={inputClass} rows={2} value={socialForm.banner_message} onChange={(e) => setSocialForm({ ...socialForm, banner_message: e.target.value })} /></label>
          </div>
          <div className="space-y-3">
            {socialForm.posts.map((post, index) => (
              <div key={index} className="grid gap-2 rounded-lg border border-slate-800 p-3 sm:grid-cols-2">
                <p className="text-[10px] font-bold uppercase text-purple-300 sm:col-span-2">Publicación {index + 1}</p>
                <input aria-label={`Imagen publicación ${index + 1}`} className={inputClass} placeholder="URL de imagen" value={post.image_url} onChange={(e) => setSocialForm({ ...socialForm, posts: socialForm.posts.map((item, i) => i === index ? { ...item, image_url: e.target.value } : item) })} />
                <input aria-label={`Enlace publicación ${index + 1}`} className={inputClass} placeholder="URL del post" value={post.post_url} onChange={(e) => setSocialForm({ ...socialForm, posts: socialForm.posts.map((item, i) => i === index ? { ...item, post_url: e.target.value } : item) })} />
                <input aria-label={`Etiqueta publicación ${index + 1}`} className={inputClass} placeholder="Etiqueta (Sorteo, Noticia…)" value={post.tag} onChange={(e) => setSocialForm({ ...socialForm, posts: socialForm.posts.map((item, i) => i === index ? { ...item, tag: e.target.value } : item) })} />
                <input aria-label={`Texto publicación ${index + 1}`} className={inputClass} placeholder="Descripción" value={post.caption} onChange={(e) => setSocialForm({ ...socialForm, posts: socialForm.posts.map((item, i) => i === index ? { ...item, caption: e.target.value } : item) })} />
              </div>
            ))}
          </div>
        </div>
        <button type="submit" disabled={saving || !cycleForm} className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-purple-600 to-fuchsia-600 px-5 py-2.5 text-sm font-black text-white hover:brightness-110 disabled:opacity-50"><Save className="h-4 w-4" /> Actualizar</button>
      </form>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <article className="rounded-xl border border-purple-500/20 bg-slate-950 p-3">
          <p className="text-[10px] font-bold uppercase text-slate-500">Cofre / progreso</p>
          <p className="mt-1 text-sm font-black text-white">{progressValue}% · ${Number(cycle?.current_amount_usd ?? 0).toFixed(2)} / ${Number(cycle?.target_amount_usd ?? 0).toFixed(2)}</p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-800"><div className="h-full bg-gradient-to-r from-amber-400 to-fuchsia-500" style={{ width: `${progressValue}%` }} /></div>
        </article>
        <article className="rounded-xl border border-cyan-500/20 bg-slate-950 p-3"><p className="text-[10px] font-bold uppercase text-slate-500">Tickets emitidos</p><p className="mt-1 text-xl font-black text-cyan-200">{dashboard.totalTickets}</p></article>
        <article className="rounded-xl border border-emerald-500/20 bg-slate-950 p-3"><p className="text-[10px] font-bold uppercase text-slate-500">Compras aprobadas aportantes</p><p className="mt-1 text-xl font-black text-emerald-200">{dashboard.purchaseCount}</p></article>
        <article className="rounded-xl border border-amber-500/20 bg-slate-950 p-3"><p className="text-[10px] font-bold uppercase text-slate-500">Tickets promedio / máximo por compra</p><p className="mt-1 text-xl font-black text-amber-200">{dashboard.averageTicketsPerPurchase} / {dashboard.maxTicketsPerPurchase}</p></article>
      </div>

      <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-bold text-white"><Ticket className="h-4 w-4 text-cyan-300" /> Participantes y probabilidad</h3>
          <span className="inline-flex items-center gap-1 text-xs text-slate-400"><Users className="h-3.5 w-3.5" /> {dashboard.totalTickets} tickets</span>
        </div>
        <div className="max-h-72 overflow-auto rounded-lg border border-slate-800">
          <table className="w-full min-w-[700px] text-left text-xs">
            <thead className="sticky top-0 bg-slate-900 text-[10px] uppercase text-slate-400">
              <tr><th className="px-3 py-2">#</th><th className="px-3 py-2">Cliente</th><th className="px-3 py-2 text-right">Compras USD</th><th className="px-3 py-2 text-right">Tickets</th><th className="px-3 py-2 text-right">Probabilidad</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {dashboard.participants.map((participant, index) => (
                <tr key={participant.customer_key} className="text-slate-300">
                  <td className="px-3 py-2 font-bold text-purple-300">#{index + 1}</td>
                  <td className="px-3 py-2"><p className="font-semibold text-white">{participant.customer_name || 'Cliente'}</p><p className="text-[10px] text-slate-500">{participant.customer_email || participant.customer_phone || 'Contacto no disponible'}</p></td>
                  <td className="px-3 py-2 text-right">${Number(participant.total_purchased_usd).toFixed(2)}</td>
                  <td className="px-3 py-2 text-right font-bold text-cyan-300">{participant.ticket_count}</td>
                  <td className="px-3 py-2 text-right font-bold text-emerald-300">{participant.probability_percent.toFixed(2)}%</td>
                </tr>
              ))}
              {!dashboard.participants.length && <tr><td colSpan={5} className="px-3 py-5 text-center text-slate-500">Aún no hay tickets para esta bolsa.</td></tr>}
            </tbody>
          </table>
        </div>
        {isActive && cycle && (
          <button type="button" disabled={saving || cycle.current_amount_usd < cycle.target_amount_usd || dashboard.totalTickets === 0} onClick={() => void performAction('draw')} className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-2 text-xs font-black text-white disabled:cursor-not-allowed disabled:opacity-40">
            <Trophy className="h-4 w-4" /> Sortear Ganador Ponderado (según tickets)
          </button>
        )}
        {cycle?.status === 'completed' && (
          <button type="button" disabled={saving} onClick={() => void performAction('start')} className="rounded-xl bg-purple-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">Iniciar Nueva Bolsa Quincenal</button>
        )}
      </div>

      {message && <p role="status" className="text-xs text-emerald-300">{message}</p>}
      {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
    </section>
  );
}
