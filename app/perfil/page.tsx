'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import type { User } from '@supabase/supabase-js';
import { ArrowLeft, BriefcaseBusiness, CheckCircle2, Clock3, KeyRound, LogOut, Mail, Package, Ticket, UserRound } from 'lucide-react';
import { getSupabaseBrowserClient } from '../../lib/supabase/browser';
import { isAdminUser } from '../../lib/supabase/admin';

type SaleRow = {
  order_id: string;
  total: number;
  status: string;
  created_at: string;
  variant_id: string;
  delivered_key: string | null;
  customer_info: unknown;
};
type TransactionItem = {
  variantId: string;
  name: string;
  quantity: number;
  amount: number;
  status: string;
  deliveredKey: string | null;
};
type TicketEntry = {
  order_id: string;
  ticket_count: number;
  order_total_usd: number;
  cycle_number: number;
};
type Transaction = {
  orderId: string;
  amount: number;
  status: string;
  createdAt: string;
  tickets: number;
  items: TransactionItem[];
  isApproved: boolean;
  isDelivered: boolean;
};
type ProfileTab = 'transactions' | 'settings';

const approvedStatuses = new Set(['aprobado', 'completado', 'entregado']);
const validationEstimateSeconds = 8 * 60;
const inputClass = 'w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-purple-500';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getErrorMessage(error: unknown, fallback: string) {
  if (isRecord(error) && typeof error.message === 'string') return error.message;
  return error instanceof Error ? error.message : fallback;
}

function getOrderStatus(statuses: string[]) {
  if (statuses.length > 0 && statuses.every((status) => status === 'completado' || status === 'entregado')) {
    return 'entregado';
  }
  if (statuses.includes('pendiente')) return 'pendiente';
  if (statuses.some((status) => status === 'completado' || status === 'entregado')) return 'despacho parcial';
  if (statuses.length > 0 && statuses.every((status) => status === 'aprobado')) return 'aprobado';
  return statuses[0] ?? 'pendiente';
}

function getRemainingValidationSeconds(createdAt: string, now: number) {
  const createdAtMs = Date.parse(createdAt);
  if (!Number.isFinite(createdAtMs)) return null;
  const elapsed = Math.floor(Math.max(0, now - createdAtMs) / 1000);
  return Math.max(0, validationEstimateSeconds - elapsed);
}

function formatCountdown(seconds: number | null) {
  if (seconds === null) return '--:--';
  const minutes = Math.floor(seconds / 60).toString().padStart(2, '0');
  const remainder = (seconds % 60).toString().padStart(2, '0');
  return `${minutes}:${remainder}`;
}

function getStatusLabel(status: string) {
  if (status === 'aprobado') return 'Aprobado';
  if (status === 'completado' || status === 'entregado') return 'Entregado';
  if (status === 'despacho parcial') return 'Despacho parcial';
  if (status === 'pendiente') return 'Pendiente';
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function getStatusClass(status: string) {
  return approvedStatuses.has(status) || status === 'despacho parcial'
    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
    : 'border-amber-500/30 bg-amber-500/10 text-amber-200';
}

export default function ProfilePage() {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [profileName, setProfileName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [ticketsTotal, setTicketsTotal] = useState(0);
  const [clockNow, setClockNow] = useState(() => Date.now());
  const [transactionsError, setTransactionsError] = useState<string | null>(null);
  const [profileDataWarning, setProfileDataWarning] = useState<string | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [tab, setTab] = useState<ProfileTab>('transactions');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      setAuthLoading(false);
    });
    void supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (sessionError) throw sessionError;
      setUser(data.session?.user ?? null);
      setAuthLoading(false);
    }).catch((cause) => {
      setError(cause instanceof Error ? cause.message : 'No se pudo verificar la sesión.');
      setAuthLoading(false);
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('tab') === 'settings') {
      setTab('settings');
    }
  }, []);

  const loadTransactions = useCallback(async (currentUser: User, showLoading = false, linkEmail = false) => {
    if (showLoading) setLoadingData(true);
    setTransactionsError(null);
    setProfileDataWarning(null);
    try {
      const supabase = getSupabaseBrowserClient();
      const warnings: string[] = [];
      if (linkEmail) {
        try {
          const { error: linkError } = await supabase.rpc('link_my_sales_email');
          if (linkError) throw linkError;
        } catch (linkError) {
          console.error('[perfil] No se pudo vincular el correo verificado a la cuenta Auth.', {
            userId: currentUser.id,
            email: currentUser.email?.trim().toLowerCase() ?? null,
            error: linkError,
          });
          warnings.push('No se pudo sincronizar el vínculo de correo de la cuenta. Las compras del correo actual se consultarán igualmente.');
        }
      }

      const [salesResult, entriesResult] = await Promise.allSettled([
        supabase.from('sales')
          .select('order_id,total,status,created_at,variant_id,delivered_key,customer_info')
          .order('created_at', { ascending: false }),
        supabase.rpc('get_my_community_raffle_entries'),
      ]);
      if (salesResult.status === 'rejected') throw salesResult.reason;
      if (salesResult.value.error) throw salesResult.value.error;
      const sales = salesResult.value.data;

      let entries: TicketEntry[] = [];
      if (entriesResult.status === 'rejected' || entriesResult.value.error) {
        const entriesError = entriesResult.status === 'rejected'
          ? entriesResult.reason
          : entriesResult.value.error;
        console.error('[perfil] No se pudieron cargar los tickets del usuario.', {
          userId: currentUser.id,
          email: currentUser.email?.trim().toLowerCase() ?? null,
          error: entriesError,
        });
        warnings.push('No se pudieron cargar los tickets; el historial y las compras aprobadas siguen disponibles.');
      } else {
        entries = (entriesResult.value.data ?? []) as TicketEntry[];
      }

      const ticketsByOrder = new Map<string, number>();
      for (const entry of entries) {
        ticketsByOrder.set(entry.order_id, Number(entry.ticket_count) || 0);
      }

      const grouped = new Map<string, {
        amount: number;
        createdAt: string;
        statuses: string[];
        items: TransactionItem[];
      }>();
      for (const row of (sales ?? []) as SaleRow[]) {
        const info = isRecord(row.customer_info) ? row.customer_info : {};
        const metadataItems = Array.isArray(info.items) ? info.items.filter(isRecord) : [];
        const matchingItems = metadataItems.filter((item) => item.variantId === row.variant_id);
        const metadataItem = matchingItems[0];
        const quantity = matchingItems.reduce((sum, item) => {
          const itemQuantity = Number(item.quantity);
          return sum + (Number.isInteger(itemQuantity) && itemQuantity > 0 ? itemQuantity : 0);
        }, 0) || 1;
        const transaction = grouped.get(row.order_id) ?? {
          amount: 0,
          createdAt: row.created_at,
          statuses: [],
          items: [],
        };
        transaction.amount += Number(row.total) || 0;
        transaction.statuses.push(row.status);
        if (row.created_at < transaction.createdAt) transaction.createdAt = row.created_at;
        const orderTotal = Number(info.order_total);
        if (Number.isFinite(orderTotal)) transaction.amount = orderTotal;
        transaction.items.push({
          variantId: row.variant_id,
          name: typeof metadataItem?.name === 'string' ? metadataItem.name : row.variant_id,
          quantity,
          amount: Number(row.total) || 0,
          status: row.status,
          deliveredKey: typeof row.delivered_key === 'string' && row.delivered_key ? row.delivered_key : null,
        });
        grouped.set(row.order_id, transaction);
      }

      const rows = Array.from(grouped.entries()).map(([orderId, transaction]) => ({
        orderId,
        amount: Number(transaction.amount.toFixed(2)),
        status: getOrderStatus(transaction.statuses),
        createdAt: transaction.createdAt,
        tickets: ticketsByOrder.get(orderId) ?? 0,
        items: transaction.items,
        isApproved: transaction.statuses.length > 0
          && transaction.statuses.every((status) => approvedStatuses.has(status)),
        isDelivered: transaction.statuses.length > 0
          && transaction.statuses.every((status) => status === 'completado' || status === 'entregado'),
      })).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      setTransactions(rows);
      setTicketsTotal(Array.from(ticketsByOrder.values()).reduce((sum, count) => sum + count, 0));
      setProfileName(String(currentUser.user_metadata?.full_name ?? currentUser.user_metadata?.name ?? ''));
      setNewEmail(currentUser.email ?? '');
      setProfileDataWarning(warnings.length > 0 ? warnings.join(' ') : null);
    } catch (cause) {
      const message = getErrorMessage(cause, 'No se pudieron cargar las compras del usuario.');
      console.error('[perfil] No se pudieron cargar las compras del usuario.', {
        userId: currentUser.id,
        email: currentUser.email?.trim().toLowerCase() ?? null,
        error: cause,
      });
      setTransactionsError(message);
    } finally {
      if (showLoading) setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (!user) {
      setTransactions([]);
      setTicketsTotal(0);
      setTransactionsError(null);
      setProfileDataWarning(null);
      return;
    }

    setTransactions([]);
    setTicketsTotal(0);
    let active = true;
    let requestPending = false;
    let refreshAfterRequest = false;
    let refreshTimeout: ReturnType<typeof setTimeout> | undefined;
    let supabase: ReturnType<typeof getSupabaseBrowserClient>;
    try {
      supabase = getSupabaseBrowserClient();
    } catch (cause) {
      const message = getErrorMessage(cause, 'No se pudo conectar con Supabase.');
      console.error('[perfil] No se pudo iniciar la carga de transacciones.', cause);
      setTransactionsError(message);
      void loadTransactions(user, true, true);
      return () => { active = false; };
    }

    const reload = async (showLoading = false, linkEmail = false) => {
      if (requestPending) {
        refreshAfterRequest = true;
        return;
      }
      requestPending = true;
      try {
        await loadTransactions(user, showLoading, linkEmail);
      } finally {
        requestPending = false;
        if (refreshAfterRequest && active) {
          refreshAfterRequest = false;
          scheduleRefresh();
        }
      }
    };
    const scheduleRefresh = () => {
      if (refreshTimeout) clearTimeout(refreshTimeout);
      refreshTimeout = setTimeout(() => {
        refreshTimeout = undefined;
        void reload();
      }, 200);
    };

    const channel = supabase
      .channel(`profile-sales:${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sales' }, scheduleRefresh)
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') scheduleRefresh();
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.error(`Supabase Realtime no pudo actualizar las compras del perfil: ${status}`);
        }
      });

    const pollingInterval = window.setInterval(scheduleRefresh, 15000);
    const refreshOnFocus = () => {
      if (document.visibilityState === 'visible') scheduleRefresh();
    };
    window.addEventListener('focus', refreshOnFocus);
    void reload(true, true);

    return () => {
      active = false;
      if (refreshTimeout) clearTimeout(refreshTimeout);
      window.clearInterval(pollingInterval);
      window.removeEventListener('focus', refreshOnFocus);
      void supabase.removeChannel(channel);
    };
  }, [loadTransactions, user]);

  useEffect(() => {
    const timer = window.setInterval(() => setClockNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const approvedTransactions = useMemo(
    () => transactions.filter((transaction) => transaction.isApproved),
    [transactions],
  );
  const approvedPurchaseCount = approvedTransactions.length;
  const deliveredPurchaseCount = transactions.filter((transaction) => transaction.isDelivered).length;
  const totalSpent = approvedTransactions.reduce((sum, transaction) => sum + transaction.amount, 0);

  async function sendMagicLink(event: FormEvent) {
    event.preventDefault();
    setBusyAction('magic-link'); setError(null); setNotice(null);
    try {
      const response = await fetch('/api/auth/magic-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? 'No se pudo enviar el enlace mágico.');
      setNotice('Te enviamos un enlace seguro. Revisa tu correo para entrar a tu perfil.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo enviar el enlace mágico.');
    } finally {
      setBusyAction(null);
    }
  }

  async function signInWithPassword(event: FormEvent) {
    event.preventDefault();
    setBusyAction('password-login'); setError(null); setNotice(null);
    try {
      const { error: loginError } = await getSupabaseBrowserClient().auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (loginError) throw loginError;
      setPassword('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo iniciar sesión.');
    } finally {
      setBusyAction(null);
    }
  }

  async function updateName(event: FormEvent) {
    event.preventDefault();
    if (!user) return;
    setBusyAction('name'); setError(null); setNotice(null);
    try {
      const { data, error: updateError } = await getSupabaseBrowserClient().auth.updateUser({
        data: { ...user.user_metadata, full_name: profileName.trim() },
      });
      if (updateError) throw updateError;
      if (data.user) setUser(data.user);
      setNotice('Nombre guardado en tu perfil.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo actualizar el nombre.');
    } finally {
      setBusyAction(null);
    }
  }

  async function updateEmail(event: FormEvent) {
    event.preventDefault();
    setBusyAction('email'); setError(null); setNotice(null);
    try {
      const { error: updateError } = await getSupabaseBrowserClient().auth.updateUser({ email: newEmail.trim() });
      if (updateError) throw updateError;
      setNotice('Te enviamos un correo para confirmar el cambio de dirección. Tus compras se conservarán al verificarla.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo actualizar el correo.');
    } finally {
      setBusyAction(null);
    }
  }

  async function updatePassword(event: FormEvent) {
    event.preventDefault();
    if (newPassword.length < 8) {
      setError('La contraseña debe tener al menos 8 caracteres.');
      return;
    }
    setBusyAction('new-password'); setError(null); setNotice(null);
    try {
      const { error: updateError } = await getSupabaseBrowserClient().auth.updateUser({ password: newPassword });
      if (updateError) throw updateError;
      setNewPassword('');
      setNotice('Contraseña actualizada correctamente.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo actualizar la contraseña.');
    } finally {
      setBusyAction(null);
    }
  }

  async function signOut() {
    setBusyAction('sign-out'); setError(null);
    try {
      const { error: signOutError } = await getSupabaseBrowserClient().auth.signOut();
      if (signOutError) throw signOutError;
      setNotice('Sesión cerrada.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo cerrar la sesión.');
    } finally {
      setBusyAction(null);
    }
  }

  if (authLoading) {
    return <main className="flex min-h-screen items-center justify-center bg-[#070A10] px-4 py-16 text-center text-sm text-slate-400">Verificando tu sesión segura…</main>;
  }

  return (
    <main className="relative isolate min-h-screen overflow-hidden bg-[#070A10] px-4 py-8 text-slate-100 sm:py-12">
      <div className="pointer-events-none absolute -left-24 top-0 h-96 w-96 rounded-full bg-purple-600/10 blur-[140px]" />
      <div className="pointer-events-none absolute -right-24 top-1/3 h-96 w-96 rounded-full bg-cyan-500/10 blur-[140px]" />
      <div className="relative z-10 mx-auto max-w-4xl">
        <Link href="/" className="mb-6 inline-flex items-center gap-2 text-sm font-semibold text-purple-300 transition hover:text-white">
          <ArrowLeft className="h-4 w-4" /> Volver a La Casita Gamer
        </Link>

      <section className="overflow-hidden rounded-3xl border border-purple-500/20 bg-gradient-to-br from-slate-900 via-[#101322] to-slate-950 shadow-2xl shadow-purple-950/20">
        <header className="border-b border-slate-800 px-5 py-6 sm:px-8">
          <p className="text-xs font-black uppercase tracking-[.2em] text-purple-300">La Casita Gamer</p>
          <h1 className="mt-2 text-2xl font-black text-white sm:text-3xl">Perfil de compras y tickets</h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-400">Tu cuenta es opcional: puedes comprar como invitado y usar este perfil cuando quieras consultar tus compras.</p>
        </header>

        {!user ? (
          <div className="grid gap-8 px-5 py-7 sm:px-8 md:grid-cols-2">
            <form onSubmit={sendMagicLink} className="space-y-4">
              <div>
                <h2 className="flex items-center gap-2 text-base font-bold text-white"><Mail className="h-4 w-4 text-cyan-300" /> Entra con un enlace mágico</h2>
                <p className="mt-2 text-sm text-slate-400">Ingresa el correo con el que realizaste tus compras para ver tus tickets y transacciones.</p>
              </div>
              <input required type="email" autoComplete="email" className={inputClass} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="tu@correo.com" />
              <button type="submit" disabled={busyAction !== null} className="w-full rounded-xl bg-gradient-to-r from-purple-600 to-fuchsia-600 px-4 py-3 text-sm font-black text-white transition hover:brightness-110 disabled:opacity-50">
                {busyAction === 'magic-link' ? 'Enviando enlace…' : 'Enviar enlace mágico (Magic Link)'}
              </button>
            </form>

            <form onSubmit={signInWithPassword} className="space-y-4 border-t border-slate-800 pt-6 md:border-l md:border-t-0 md:pl-8 md:pt-0">
              <div>
                <h2 className="flex items-center gap-2 text-base font-bold text-white"><KeyRound className="h-4 w-4 text-purple-300" /> O usa tu contraseña</h2>
                <p className="mt-2 text-sm text-slate-400">Disponible si ya configuraste una en tu perfil.</p>
              </div>
              <input required type="email" autoComplete="email" className={inputClass} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="tu@correo.com" />
              <input required type="password" autoComplete="current-password" className={inputClass} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Contraseña" />
              <button type="submit" disabled={busyAction !== null} className="w-full rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-sm font-bold text-white transition hover:bg-slate-700 disabled:opacity-50">
                {busyAction === 'password-login' ? 'Ingresando…' : 'Iniciar sesión'}
              </button>
            </form>
          </div>
        ) : (
          <>
            <div className="grid gap-3 px-5 py-5 sm:grid-cols-3 sm:px-8">
              <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-4 sm:col-span-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Correo verificado</p>
                <p className="mt-1 break-all text-sm font-bold text-white">{user.email}</p>
              </div>
              <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-4">
                <p className="text-xs text-slate-400">Compras aprobadas</p>
                <p className="mt-1 text-2xl font-black text-emerald-300">{approvedPurchaseCount}</p>
              </div>
              <div className="rounded-2xl border border-purple-500/20 bg-purple-500/5 p-4">
                <p className="text-xs text-slate-400">Total gastado en compras aprobadas</p>
                <p className="mt-1 text-2xl font-black text-purple-200">${totalSpent.toFixed(2)}</p>
              </div>
              <div className="rounded-2xl border border-cyan-500/20 bg-cyan-500/5 p-4">
                <p className="text-xs text-slate-400">Pedidos entregados</p>
                <p className="mt-1 text-2xl font-black text-cyan-200">{deliveredPurchaseCount}</p>
              </div>
              <div className="rounded-2xl border border-cyan-500/20 bg-cyan-500/5 p-4">
                <p className="text-xs text-slate-400">Tickets en el ciclo activo</p>
                <p className="mt-1 text-2xl font-black text-cyan-200">{ticketsTotal}</p>
              </div>
              <div className="rounded-2xl border border-purple-500/20 bg-purple-500/5 p-4">
                <p className="text-xs text-slate-400">Compras en historial</p>
                <p className="mt-1 text-2xl font-black text-purple-200">{transactions.length}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-y border-slate-800 px-5 py-3 sm:px-8">
              <div className="flex gap-2" role="tablist" aria-label="Secciones del perfil">
                <button type="button" role="tab" aria-selected={tab === 'transactions'} onClick={() => setTab('transactions')} className={`rounded-lg px-3 py-2 text-xs font-bold ${tab === 'transactions' ? 'bg-purple-600 text-white' : 'text-slate-400 hover:bg-slate-800'}`}>Transacciones</button>
                <button type="button" role="tab" aria-selected={tab === 'settings'} onClick={() => setTab('settings')} className={`rounded-lg px-3 py-2 text-xs font-bold ${tab === 'settings' ? 'bg-purple-600 text-white' : 'text-slate-400 hover:bg-slate-800'}`}>Configuración</button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {isAdminUser(user) && (
                  <Link href="/?tab=admin" className="inline-flex items-center gap-2 rounded-lg border border-purple-500/30 bg-purple-500/10 px-3 py-2 text-xs font-bold text-purple-200 transition hover:bg-purple-500/20">
                    <BriefcaseBusiness className="h-3.5 w-3.5" /> Zona de trabajo
                  </Link>
                )}
                <button type="button" onClick={() => void signOut()} disabled={busyAction !== null} className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-50"><LogOut className="h-3.5 w-3.5" /> Cerrar sesión</button>
              </div>
            </div>

            <div className="px-5 py-6 sm:px-8">
              {tab === 'transactions' ? (
                <section aria-labelledby="transactions-title">
                  <h2 id="transactions-title" className="flex items-center gap-2 text-base font-bold text-white"><Package className="h-4 w-4 text-purple-300" /> Historial de compras</h2>
                  {profileDataWarning && (
                    <p role="status" className="mt-3 rounded-xl border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-xs text-amber-200">
                      {profileDataWarning}
                    </p>
                  )}
                  {transactionsError && transactions.length > 0 && (
                    <p role="alert" className="mt-3 rounded-xl border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-xs text-amber-200">
                      No se pudo actualizar el historial: {transactionsError}
                    </p>
                  )}
                  {loadingData ? (
                    <p role="status" className="py-8 text-center text-sm text-slate-400">Cargando tus transacciones…</p>
                  ) : transactionsError && transactions.length === 0 ? (
                    <p role="alert" className="mt-4 rounded-xl border border-red-500/20 bg-red-500/5 px-4 py-3 text-sm text-red-200">
                      No se pudieron cargar tus compras: {transactionsError}
                    </p>
                  ) : transactions.length === 0 ? (
                    <p className="py-10 text-center text-sm text-slate-400">No encontramos compras asociadas a este correo.</p>
                  ) : (
                    <div className="mt-4 space-y-3">
                      {transactions.map((transaction) => {
                        const remainingSeconds = transaction.status === 'pendiente'
                          ? getRemainingValidationSeconds(transaction.createdAt, clockNow)
                          : null;
                        return (
                          <article key={transaction.orderId} className="rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <p className="font-mono text-xs font-bold text-purple-200">Pedido {transaction.orderId.slice(0, 8).toUpperCase()}</p>
                              <p className="mt-1 text-[11px] text-slate-500">{new Date(transaction.createdAt).toLocaleString('es-PE')}</p>
                            </div>
                            <span className={`rounded-full border px-2.5 py-1 text-[10px] font-bold ${getStatusClass(transaction.status)}`}>{getStatusLabel(transaction.status)}</span>
                          </div>
                          {transaction.status === 'pendiente' && (
                            <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-amber-500/20 bg-amber-500/5 px-3 py-2">
                              <div>
                                <p className="text-xs font-bold text-amber-200">Validación del pago pendiente</p>
                                <p className="mt-0.5 text-[10px] text-slate-400">
                                  {remainingSeconds === 0
                                    ? 'Tu pedido sigue registrado y puede tardar un poco más.'
                                    : 'Tiempo estimado desde la creación del pedido.'}
                                </p>
                              </div>
                              <span className="inline-flex shrink-0 items-center gap-1.5 font-mono text-sm font-bold tabular-nums text-amber-200">
                                <Clock3 className="h-4 w-4" aria-hidden="true" />
                                {formatCountdown(remainingSeconds)}
                              </span>
                            </div>
                          )}
                          <ul className="mt-3 divide-y divide-slate-800 rounded-xl border border-slate-800 bg-slate-950/50 px-3">
                            {transaction.items.map((item) => (
                              <li key={item.variantId} className="py-3">
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                  <div>
                                    <p className="text-sm font-semibold text-slate-200">
                                      {item.name}{item.quantity > 1 ? ` × ${item.quantity}` : ''}
                                    </p>
                                    <p className="mt-1 text-[10px] text-slate-500">
                                      Estado del producto: <span className={approvedStatuses.has(item.status) ? 'text-emerald-300' : 'text-amber-200'}>{getStatusLabel(item.status)}</span>
                                    </p>
                                  </div>
                                  <strong className="shrink-0 font-mono text-xs text-white">${item.amount.toFixed(2)} USD</strong>
                                </div>
                                {item.deliveredKey && (
                                  <div className="mt-2 rounded-lg border border-cyan-500/20 bg-cyan-500/5 p-3">
                                    <p className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">Clave de despacho</p>
                                    <p className="mt-1 break-all font-mono text-sm text-white">{item.deliveredKey}</p>
                                  </div>
                                )}
                              </li>
                            ))}
                          </ul>
                          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3">
                            <span className="text-xs text-slate-400">Total del pedido</span>
                            <strong className="font-mono text-sm text-white">${transaction.amount.toFixed(2)} USD</strong>
                          </div>
                          {transaction.isApproved && transaction.tickets > 0 && (
                            <p className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/20 bg-cyan-500/5 px-2.5 py-1.5 text-[11px] font-bold text-cyan-200">
                              <Ticket className="h-3.5 w-3.5" /> Suma +{transaction.tickets} tickets por compra aprobada
                            </p>
                          )}
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>
              ) : (
                <section aria-labelledby="settings-title" className="space-y-5">
                  <h2 id="settings-title" className="flex items-center gap-2 text-base font-bold text-white"><UserRound className="h-4 w-4 text-purple-300" /> Configuración de la cuenta</h2>
                  <form onSubmit={updateName} className="space-y-3 rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
                    <label className="block space-y-2 text-xs font-bold text-slate-300">Nombre
                      <input className={inputClass} value={profileName} onChange={(event) => setProfileName(event.target.value)} maxLength={120} placeholder="Tu nombre" />
                    </label>
                    <button type="submit" disabled={busyAction !== null} className="rounded-xl bg-purple-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-purple-500 disabled:opacity-50">{busyAction === 'name' ? 'Guardando…' : 'Guardar nombre'}</button>
                  </form>
                  <form onSubmit={updateEmail} className="space-y-3 rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
                    <label className="block space-y-2 text-xs font-bold text-slate-300">Correo electrónico
                      <input required type="email" autoComplete="email" className={inputClass} value={newEmail} onChange={(event) => setNewEmail(event.target.value)} />
                    </label>
                    <p className="text-[11px] text-slate-500">Supabase pedirá confirmar la nueva dirección. Tu historial queda vinculado a esta cuenta verificada.</p>
                    <button type="submit" disabled={busyAction !== null || newEmail.trim().toLowerCase() === user.email?.toLowerCase()} className="rounded-xl border border-slate-700 px-4 py-2.5 text-xs font-bold text-slate-200 hover:bg-slate-800 disabled:opacity-50">{busyAction === 'email' ? 'Enviando confirmación…' : 'Actualizar correo'}</button>
                  </form>
                  <form onSubmit={updatePassword} className="space-y-3 rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
                    <div>
                      <p className="text-sm font-bold text-white">Crear una contraseña</p>
                      <p className="mt-1 text-[11px] leading-5 text-slate-400">Después de confirmar tu Magic Link o iniciar sesión, podrás entrar con este correo y contraseña.</p>
                    </div>
                    <label className="block space-y-2 text-xs font-bold text-slate-300">Contraseña nueva
                      <input required type="password" autoComplete="new-password" minLength={8} className={inputClass} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} placeholder="Al menos 8 caracteres" />
                    </label>
                    <button type="submit" disabled={busyAction !== null} className="rounded-xl border border-slate-700 px-4 py-2.5 text-xs font-bold text-slate-200 hover:bg-slate-800 disabled:opacity-50">{busyAction === 'new-password' ? 'Guardando…' : 'Crear contraseña para iniciar sesión'}</button>
                  </form>
                </section>
              )}
            </div>
          </>
        )}

        {(notice || error) && (
          <div className="px-5 pb-6 sm:px-8">
            {notice && <p role="status" className="flex items-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-4 py-3 text-xs text-emerald-200"><CheckCircle2 className="h-4 w-4 shrink-0" /> {notice}</p>}
            {error && <p role="alert" className="mt-2 rounded-xl border border-red-500/20 bg-red-500/5 px-4 py-3 text-xs text-red-200">{error}</p>}
          </div>
        )}
      </section>
      </div>
    </main>
  );
}
