'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Gift, Save, Ticket, Trophy } from 'lucide-react';
import { getSupabaseBrowserClient } from '../../lib/supabase/browser';

type Post = { image_url: string; caption: string; tag: string; post_url: string };
type Cycle = {
  id: string; cycle_number: number; prize_title: string; prize_image_url: string | null;
  next_prize_title: string | null; next_prize_image_url: string | null;
  target_amount_usd: number; current_amount_usd: number; status: 'active' | 'completed';
  winner_label: string | null;
};
type Entry = { order_id: string; buyer_label: string; ticket_count: number; created_at: string };
type Social = { instagram_handle: string; instagram_url: string; followers_display: string; banner_message: string; posts: Post[] };
type Dashboard = { cycle: Cycle | null; entries: Entry[]; social: Social };

const emptySocial: Social = { instagram_handle: '@lacasitagamer', instagram_url: 'https://www.instagram.com/lacasitagamer/', followers_display: '', banner_message: 'Es nuestro portal de información de últimas noticias, precios y sorteos. ¡Síguenos ahí!', posts: [] };
const inputClass = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-purple-500 focus:outline-none';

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

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await request('GET') as Dashboard;
      setDashboard(result);
      setCycleForm(result.cycle);
      setSocialForm({ ...emptySocial, ...result.social, posts: [...(result.social?.posts ?? []), ...Array.from({ length: Math.max(0, 3 - (result.social?.posts?.length ?? 0)) }, () => ({ image_url: '', caption: '', tag: '', post_url: '' }))].slice(0, 3) });
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo cargar la configuración.');
    } finally {
      setLoading(false);
    }
  }, [request]);

  useEffect(() => { void load(); }, [load]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!cycleForm) return;
    setSaving(true); setError(null); setMessage(null);
    try {
      const posts = socialForm.posts.filter((post) => post.image_url || post.caption || post.tag || post.post_url);
      const result = await request('PATCH', {
        ...(dashboard?.cycle?.status === 'active' ? { cycle: {
          id: cycleForm.id,
          prize_title: cycleForm.prize_title,
          prize_image_url: cycleForm.prize_image_url,
          next_prize_title: cycleForm.next_prize_title,
          next_prize_image_url: cycleForm.next_prize_image_url,
          target_amount_usd: Number(cycleForm.target_amount_usd),
        } } : {}),
        social: { ...socialForm, posts },
      });
      setDashboard(result);
      setCycleForm(result.cycle);
      setSocialForm({ ...emptySocial, ...result.social, posts: [...result.social.posts, ...Array.from({ length: Math.max(0, 3 - result.social.posts.length) }, () => ({ image_url: '', caption: '', tag: '', post_url: '' }))].slice(0, 3) });
      setMessage('Configuración guardada.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo guardar.');
    } finally { setSaving(false); }
  }

  async function performAction(action: 'draw' | 'start') {
    setSaving(true); setError(null); setMessage(null);
    try {
      await request('POST', { action, cycleId: dashboard?.cycle?.id });
      await load();
      setMessage(action === 'draw' ? 'Ganador sorteado y ciclo completado.' : 'Nuevo ciclo iniciado.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo completar la acción.');
    } finally { setSaving(false); }
  }

  if (loading) return <p role="status" className="text-sm text-slate-400">Cargando configuración comunitaria…</p>;
  if (!dashboard || !cycleForm) return <div className="space-y-3"><p className="text-sm text-slate-400">No hay una bolsa configurada.</p>{error && <p role="alert" className="text-xs text-red-300">{error}</p>}</div>;

  return (
    <section className="space-y-5">
      <header>
        <h2 className="flex items-center gap-2 text-lg font-bold text-white"><Gift className="h-5 w-5 text-purple-400" /> Sorteo comunitario e Instagram</h2>
        <p className="mt-1 text-xs text-slate-400">Ciclo #{dashboard.cycle?.cycle_number ?? '—'} · Recaudado: ${Number(dashboard.cycle?.current_amount_usd ?? 0).toFixed(2)} / ${Number(dashboard.cycle?.target_amount_usd ?? 0).toFixed(2)}</p>
      </header>

      <form onSubmit={save} className="space-y-5">
          {dashboard.cycle?.status === 'active' ? (
          <div className="grid gap-3 rounded-xl border border-slate-800 bg-slate-950 p-4 sm:grid-cols-2">
            <label className="space-y-1 text-xs text-slate-300">Premio actual<input required maxLength={160} className={inputClass} value={cycleForm.prize_title} onChange={(e) => setCycleForm({ ...cycleForm, prize_title: e.target.value })} /></label>
            <label className="space-y-1 text-xs text-slate-300">Imagen del premio actual<input className={inputClass} value={cycleForm.prize_image_url ?? ''} onChange={(e) => setCycleForm({ ...cycleForm, prize_image_url: e.target.value })} placeholder="https://…" /></label>
            <label className="space-y-1 text-xs text-slate-300">Meta USD<input required min="1" step="0.01" type="number" className={inputClass} value={cycleForm.target_amount_usd} onChange={(e) => setCycleForm({ ...cycleForm, target_amount_usd: Number(e.target.value) })} /></label>
            <label className="space-y-1 text-xs text-slate-300">Próximo premio<input maxLength={160} className={inputClass} value={cycleForm.next_prize_title ?? ''} onChange={(e) => setCycleForm({ ...cycleForm, next_prize_title: e.target.value })} /></label>
            <label className="space-y-1 text-xs text-slate-300 sm:col-span-2">Imagen del próximo premio<input className={inputClass} value={cycleForm.next_prize_image_url ?? ''} onChange={(e) => setCycleForm({ ...cycleForm, next_prize_image_url: e.target.value })} placeholder="https://…" /></label>
          </div>
          ) : (
            <div className="rounded-xl border border-slate-800 bg-slate-950 p-4 text-sm text-slate-300">Ciclo finalizado. Inicia el siguiente ciclo para editar sus premios y meta.</div>
          )}

          <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950 p-4">
            <h3 className="text-sm font-bold text-white">Widget de Instagram</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs text-slate-300">Usuario<input required className={inputClass} value={socialForm.instagram_handle} onChange={(e) => setSocialForm({ ...socialForm, instagram_handle: e.target.value })} /></label>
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
          <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-purple-600 px-4 py-2 text-xs font-bold text-white hover:bg-purple-500 disabled:opacity-50"><Save className="h-4 w-4" /> Guardar configuración</button>
      </form>

      <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950 p-4">
        <h3 className="flex items-center gap-2 text-sm font-bold text-white"><Ticket className="h-4 w-4 text-cyan-300" /> Tickets participantes ({dashboard.entries.reduce((total, entry) => total + entry.ticket_count, 0)})</h3>
        <ul className="max-h-48 space-y-2 overflow-auto text-xs">
          {dashboard.entries.map((entry) => <li key={entry.order_id} className="flex justify-between gap-3 rounded-lg bg-slate-900 px-3 py-2"><span className="text-slate-300">{entry.buyer_label} · pedido {entry.order_id.slice(0, 8).toUpperCase()}</span><strong className="text-cyan-300">{entry.ticket_count} ticket</strong></li>)}
          {!dashboard.entries.length && <li className="text-slate-500">Aún no hay tickets para este ciclo.</li>}
        </ul>
        {dashboard.cycle?.status === 'active' ? (
          <button type="button" disabled={saving || dashboard.cycle.current_amount_usd < dashboard.cycle.target_amount_usd || !dashboard.entries.length} onClick={() => void performAction('draw')} className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-2 text-xs font-black text-white disabled:cursor-not-allowed disabled:opacity-40"><Trophy className="h-4 w-4" /> Sortear Ganador Aleatorio</button>
        ) : dashboard.cycle && (
          <div className="space-y-2"><p className="text-sm font-bold text-emerald-300">Ganador: {dashboard.cycle.winner_label ?? '—'}</p><button type="button" disabled={saving} onClick={() => void performAction('start')} className="rounded-xl bg-purple-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">Iniciar siguiente ciclo</button></div>
        )}
      </div>

      {message && <p role="status" className="text-xs text-emerald-300">{message}</p>}
      {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
    </section>
  );
}
