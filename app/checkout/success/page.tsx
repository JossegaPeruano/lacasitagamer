'use client';

import { Suspense, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import { getSupabaseBrowserClient } from '../../../lib/supabase/browser';

type ConfirmationItem = {
  name: string;
  variantId: string;
  quantity: number;
  priceUsd: number;
};

type ConfirmationDetails = {
  items: ConfirmationItem[];
  name?: string;
  email: string;
  submittedAt: number;
  accessEmail?: {
    sent: boolean;
    warning?: string;
    authError?: {
      operation?: string;
      message: string;
      code: string | null;
      status: number | null;
      details: string | null;
    } | null;
  };
};

type DeliveredItem = {
  variantId: string;
  name: string;
  status: string;
  deliveredKey: string | null;
};

function SuccessContent() {
  const searchParams = useSearchParams();
  const orderId = searchParams.get('orderId') ?? '';
  const [details, setDetails] = useState<ConfirmationDetails | null>(null);
  const [secondsRemaining, setSecondsRemaining] = useState(480);
  const [deliveredItems, setDeliveredItems] = useState<DeliveredItem[]>([]);
  const [deliveryError, setDeliveryError] = useState<string | null>(null);
  const [resendingAccess, setResendingAccess] = useState(false);
  const [accessMessage, setAccessMessage] = useState<string | null>(null);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [passwordSessionEmail, setPasswordSessionEmail] = useState<string | null>(null);
  const [customerPassword, setCustomerPassword] = useState('');
  const [isRequestingPasswordLink, setIsRequestingPasswordLink] = useState(false);
  const [isSavingPassword, setIsSavingPassword] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  useEffect(() => {
    if (!orderId) return;

    try {
      const saved = sessionStorage.getItem(`checkout-success-${orderId}`);
      if (!saved) return;
      const parsed = JSON.parse(saved) as Partial<ConfirmationDetails>;
      if (!Array.isArray(parsed.items) || typeof parsed.submittedAt !== 'number') return;
      setDetails(parsed as ConfirmationDetails);
      setSecondsRemaining(Math.max(0, 480 - Math.floor((Date.now() - parsed.submittedAt) / 1000)));
    } catch (error) {
      console.error('No se pudo recuperar el resumen de confirmación del pedido.', error);
    }
  }, [orderId]);

  useEffect(() => {
    if (!details?.email) return;

    let active = true;
    try {
      const supabase = getSupabaseBrowserClient();
      const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
        if (active) {
          setPasswordSessionEmail(session?.user.email?.trim().toLowerCase() ?? null);
        }
      });

      void supabase.auth.getSession().then(({ data, error }) => {
        if (error) throw error;
        if (active) {
          setPasswordSessionEmail(data.session?.user.email?.trim().toLowerCase() ?? null);
        }
      }).catch((error: unknown) => {
        if (active) {
          setPasswordError(error instanceof Error ? error.message : 'No se pudo verificar la sesión de la cuenta.');
        }
      });

      return () => {
        active = false;
        subscription.unsubscribe();
      };
    } catch (error) {
      setPasswordError(error instanceof Error ? error.message : 'No se pudo conectar con la cuenta.');
      return () => { active = false; };
    }
  }, [details?.email]);

  useEffect(() => {
    if (!orderId) return;

    let active = true;
    const loadDelivery = async () => {
      try {
        const response = await fetch(`/api/sales/${encodeURIComponent(orderId)}`, { cache: 'no-store' });
        const result: unknown = await response.json();
        if (!response.ok) {
          if (response.status === 404) throw new Error('No se encontró el pedido asociado a este enlace.');
          if (typeof result === 'object' && result !== null && 'error' in result && typeof result.error === 'string') {
            throw new Error(result.error);
          }
          throw new Error('No se pudo consultar la entrega del pedido.');
        }
        if (typeof result !== 'object' || result === null || !('items' in result) || !Array.isArray(result.items)) {
          throw new Error('La respuesta de entrega no es válida.');
        }
        const items = result.items.filter((item): item is DeliveredItem => (
          typeof item === 'object'
          && item !== null
          && 'variantId' in item && typeof item.variantId === 'string'
          && 'name' in item && typeof item.name === 'string'
          && 'status' in item && typeof item.status === 'string'
          && 'deliveredKey' in item
          && (typeof item.deliveredKey === 'string' || item.deliveredKey === null)
        ));
        if (active) {
          setDeliveredItems(items);
          setDeliveryError(null);
        }
      } catch (error) {
        if (active) setDeliveryError(error instanceof Error ? error.message : 'No se pudo consultar la entrega.');
      }
    };

    let supabase: ReturnType<typeof getSupabaseBrowserClient>;
    try {
      supabase = getSupabaseBrowserClient();
    } catch (error) {
      setDeliveryError(error instanceof Error ? error.message : 'No se pudo conectar con Supabase Realtime.');
      void loadDelivery();
      return () => { active = false; };
    }

    const channel = supabase
      .channel(`order-delivery:${orderId}`)
      .on('broadcast', { event: 'delivery-updated' }, () => {
        void loadDelivery();
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') void loadDelivery();
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          if (active) setDeliveryError('La actualización en tiempo real no está disponible. Mantén esta página abierta y vuelve a cargarla más tarde.');
        }
      });

    void loadDelivery();
    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [orderId]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSecondsRemaining((remaining) => Math.max(0, remaining - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const countdown = useMemo(() => {
    const minutes = Math.floor(secondsRemaining / 60).toString().padStart(2, '0');
    const seconds = (secondsRemaining % 60).toString().padStart(2, '0');
    return `${minutes}:${seconds}`;
  }, [secondsRemaining]);
  const deliveredByVariant = useMemo(
    () => new Map(deliveredItems.map((item) => [item.variantId, item])),
    [deliveredItems]
  );
  const deliveredCount = deliveredItems.filter((item) => item.status === 'completado' && item.deliveredKey).length;
  const allItemsDelivered = deliveredItems.length > 0 && deliveredCount === deliveredItems.length;
  const statuses = deliveredItems.map((item) => item.status);
  const orderStatus = deliveredItems.length === 0
    ? 'Consultando pedido…'
    : statuses.every((status) => status === 'completado' || status === 'entregado')
      ? 'Entregado'
      : statuses.some((status) => status === 'completado' || status === 'entregado')
        ? 'Despacho parcial'
        : statuses.every((status) => status === 'aprobado')
          ? 'Pago aprobado'
          : 'En validación';

  async function requestPasswordSetup() {
    if (!details?.email || !orderId) {
      setPasswordError('No se pudo identificar el correo de la compra. Vuelve a solicitar el acceso desde tu perfil.');
      return;
    }

    setIsRequestingPasswordLink(true);
    setPasswordMessage(null);
    setPasswordError(null);
    try {
      const redirectTo = new URL('/checkout/success', window.location.origin);
      redirectTo.searchParams.set('orderId', orderId);
      const { error } = await getSupabaseBrowserClient().auth.resetPasswordForEmail(
        details.email.trim().toLowerCase(),
        { redirectTo: redirectTo.toString() }
      );
      if (error) throw error;
      setPasswordMessage(`Enviamos un enlace seguro a ${details.email}. Ábrelo en este navegador para volver aquí y guardar tu contraseña.`);
    } catch (error) {
      setPasswordError(error instanceof Error ? error.message : 'No se pudo enviar el enlace para crear la contraseña.');
    } finally {
      setIsRequestingPasswordLink(false);
    }
  }

  async function saveCustomerPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordMessage(null);
    setPasswordError(null);
    if (customerPassword.length < 8) {
      setPasswordError('La contraseña debe tener al menos 8 caracteres.');
      return;
    }
    if (!details?.email) {
      setPasswordError('No se pudo verificar el correo asociado a esta compra.');
      return;
    }

    setIsSavingPassword(true);
    try {
      const supabase = getSupabaseBrowserClient();
      const { data, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      const signedInEmail = data.session?.user.email?.trim().toLowerCase();
      if (!signedInEmail || signedInEmail !== details.email.trim().toLowerCase()) {
        throw new Error('Confirma el enlace enviado al correo de esta compra antes de guardar la contraseña.');
      }

      const { error } = await supabase.auth.updateUser({ password: customerPassword });
      if (error) throw error;
      setCustomerPassword('');
      setPasswordMessage('Contraseña guardada correctamente. Ya puedes iniciar sesión con tu correo y contraseña.');
    } catch (error) {
      setPasswordError(error instanceof Error ? error.message : 'No se pudo guardar la contraseña.');
    } finally {
      setIsSavingPassword(false);
    }
  }

  async function resendAccessLink() {
    if (!details?.email) return;
    setResendingAccess(true);
    setAccessMessage(null);
    setAccessError(null);
    try {
      const response = await fetch('/api/auth/magic-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: details.email.trim().toLowerCase() }),
      });
      const result: unknown = await response.json();
      if (!response.ok) {
        const message = typeof result === 'object'
          && result !== null
          && 'error' in result
          && typeof result.error === 'string'
          ? result.error
          : 'No se pudo reenviar el enlace de acceso.';
        throw new Error(message);
      }
      setAccessMessage(`Enviamos otro enlace a ${details.email}. Revisa también la carpeta de spam.`);
    } catch (error) {
      setAccessError(error instanceof Error ? error.message : 'No se pudo reenviar el enlace de acceso.');
    } finally {
      setResendingAccess(false);
    }
  }

  const confetti = useMemo(
    () => Array.from({ length: 36 }, (_, index) => ({
      left: `${(index * 37 + 13) % 100}%`,
      delay: `${(index % 12) * -0.23}s`,
      color: ['#a78bfa', '#22d3ee', '#34d399', '#fbbf24', '#f472b6'][index % 5],
    })),
    []
  );

  return (
    <main className="relative min-h-screen overflow-hidden bg-slate-950 px-4 py-12 text-white">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        {confetti.map((piece, index) => (
          <span
            key={index}
            className="checkout-confetti absolute top-[-12px] h-2.5 w-1.5 rounded-sm opacity-80"
            style={{ left: piece.left, backgroundColor: piece.color, animationDelay: piece.delay }}
          />
        ))}
      </div>

      <section className="relative mx-auto max-w-xl rounded-3xl border border-slate-800 bg-slate-900/95 p-6 text-center shadow-2xl shadow-purple-950/30 sm:p-9">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/15 text-3xl text-emerald-300" aria-hidden="true">
          ✓
        </div>
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-300">{allItemsDelivered ? 'Pedido despachado' : 'Pedido recibido'}</p>
        <h1 className="mt-2 text-2xl font-black sm:text-3xl">{allItemsDelivered ? '¡Tu clave está lista!' : '¡Gracias por tu compra!'}</h1>
        <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-slate-300">
          Tu pedido quedó registrado. Puedes consultar su estado aquí mientras verificamos el pago y preparamos tu compra.
        </p>

        {orderId ? (
          <p className="mt-5 rounded-xl border border-slate-800 bg-slate-950 px-4 py-3 text-xs text-slate-400">
            Número de pedido: <strong className="font-mono text-purple-300">{`LCG-${orderId.slice(0, 8).toUpperCase()}`}</strong>
          </p>
        ) : (
          <p role="alert" className="mt-5 rounded-xl border border-amber-500/30 bg-amber-950/20 px-4 py-3 text-sm text-amber-200">
            No se encontró el identificador del pedido. Si recibiste esta página después de pagar, contacta a soporte.
          </p>
        )}

        {!allItemsDelivered && <div className="mt-6 rounded-2xl border border-purple-500/30 bg-purple-950/20 p-5">
          <div className="flex items-center justify-between gap-3 text-left">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Estado del pedido</p>
            <span className="rounded-full border border-cyan-400/30 bg-cyan-400/10 px-3 py-1 text-xs font-bold text-cyan-200">
              {orderStatus}
            </span>
          </div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Tiempo estimado de validación y despacho</p>
          <p className="mt-2 font-mono text-4xl font-black tabular-nums text-cyan-300" aria-live="polite">{countdown}</p>
          {secondsRemaining === 0 && (
            <p className="mt-2 text-xs text-slate-400">La validación puede tardar un poco más; tu pedido sigue registrado.</p>
          )}
        </div>}

        {deliveryError && (
          <p role="status" className="mt-4 rounded-xl border border-amber-500/30 bg-amber-950/20 px-4 py-3 text-left text-xs text-amber-200">
            {deliveryError}
          </p>
        )}

        {details && (
          <div className="mt-6 text-left">
            <h2 className="text-sm font-bold text-white">Resumen de tu pedido</h2>
            <ul className="mt-2 divide-y divide-slate-800 rounded-xl border border-slate-800 bg-slate-950 px-4">
              {details.items.map((item, index) => (
                <li key={`${item.variantId}-${index}`} className="py-3 text-sm">
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-slate-200">{item.name}{item.quantity > 1 ? ` × ${item.quantity}` : ''}</span>
                    <span className="shrink-0 font-mono text-cyan-300">${(item.priceUsd * item.quantity).toFixed(2)}</span>
                  </div>
                  {deliveredByVariant.get(item.variantId)?.deliveredKey && (
                    <div className="mt-3 rounded-lg border border-emerald-500/30 bg-emerald-950/20 p-3">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">Clave asignada</p>
                      <p className="mt-1 break-all font-mono text-sm text-white">{deliveredByVariant.get(item.variantId)?.deliveredKey}</p>
                    </div>
                  )}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-slate-400">
              {details.name ? `${details.name} · ` : ''}Confirmación enviada para: {details.email}
            </p>
            <div className="mt-5 rounded-2xl border border-purple-400/40 bg-purple-950/40 p-4">
              <p className="text-sm font-black text-white">Tu acceso a la cuenta</p>
              <p className="mt-2 text-xs leading-5 text-purple-100">
                {details.accessEmail?.sent
                  ? 'Enviamos tu enlace seguro de acceso (Magic Link) a:'
                  : 'El pedido está seguro. No pudimos confirmar el envío del enlace; puedes solicitar uno ahora a:'}
              </p>
              <p className="mt-1 break-all text-sm font-black text-cyan-200">{details.email}</p>
              <p className="mt-2 text-xs text-slate-300">Abre ese enlace para entrar directamente a tu perfil y consultar tu historial. Si no llega o venció, reenvíalo aquí.</p>
              {details.accessEmail?.warning && !details.accessEmail.sent && (
                <p className="mt-2 text-xs text-amber-200">{details.accessEmail.warning}</p>
              )}
              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={() => void resendAccessLink()}
                  disabled={resendingAccess}
                  className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl bg-purple-600 px-4 py-3 text-xs font-black text-white transition hover:bg-purple-500 disabled:opacity-50"
                >
                  {resendingAccess ? 'Enviando enlace…' : 'Reenviar enlace de acceso'}
                </button>
                <button
                  type="button"
                  onClick={() => void requestPasswordSetup()}
                  disabled={isRequestingPasswordLink}
                  className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl border border-slate-600 bg-slate-900 px-4 py-3 text-center text-xs font-bold text-slate-100 transition hover:bg-slate-800 disabled:cursor-wait disabled:opacity-50"
                >
                  {isRequestingPasswordLink ? 'Enviando enlace…' : 'Crear contraseña'}
                </button>
              </div>
              <div className="mt-4 rounded-xl border border-slate-700 bg-slate-950/70 p-4">
                <p className="text-xs leading-5 text-slate-300">
                  Para proteger tu cuenta, primero verificaremos que controlas el correo de esta compra. Después podrás guardar la contraseña aquí, sin salir de esta pantalla.
                </p>
                {passwordSessionEmail && details.email
                  && passwordSessionEmail !== details.email.trim().toLowerCase() && (
                    <p role="alert" className="mt-3 text-xs text-amber-200">
                      La sesión abierta pertenece a otro correo. Cierra esa sesión y confirma el enlace enviado a {details.email}.
                    </p>
                  )}
                {details.email && passwordSessionEmail === details.email.trim().toLowerCase() ? (
                  <form onSubmit={saveCustomerPassword} className="mt-3 space-y-3">
                    <label htmlFor="checkout-new-password" className="block text-xs font-bold text-slate-200">
                      Nueva contraseña
                    </label>
                    <input
                      id="checkout-new-password"
                      type="password"
                      autoComplete="new-password"
                      minLength={8}
                      required
                      value={customerPassword}
                      onChange={(event) => setCustomerPassword(event.target.value)}
                      placeholder="Mínimo 8 caracteres"
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white focus:border-purple-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={isSavingPassword}
                      className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-black text-white transition hover:bg-emerald-500 disabled:cursor-wait disabled:opacity-50"
                    >
                      {isSavingPassword ? 'Guardando…' : 'Guardar contraseña'}
                    </button>
                  </form>
                ) : (
                  <p className="mt-3 text-[11px] leading-5 text-slate-400">
                    Pulsa «Crear contraseña» para recibir el enlace seguro. Al abrirlo en este navegador, volverás aquí para establecerla.
                  </p>
                )}
                {passwordMessage && <p role="status" className="mt-3 text-xs font-semibold text-emerald-200">{passwordMessage}</p>}
                {passwordError && <p role="alert" className="mt-3 text-xs text-amber-200">{passwordError}</p>}
              </div>
              {accessMessage && <p role="status" className="mt-3 text-xs font-semibold text-emerald-200">{accessMessage}</p>}
              {accessError && <p role="alert" className="mt-3 text-xs text-amber-200">{accessError}</p>}
            </div>
          </div>
        )}

        {!details && deliveredItems.length > 0 && (
          <div className="mt-6 space-y-3 text-left">
            {deliveredItems.filter((item) => item.deliveredKey).map((item) => (
              <div key={item.variantId} className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-4">
                <p className="text-xs font-bold text-emerald-300">{item.name}</p>
                <p className="mt-2 break-all font-mono text-sm text-white">{item.deliveredKey}</p>
              </div>
            ))}
          </div>
        )}

        <a href="/" className="mt-7 inline-flex rounded-xl bg-purple-600 px-5 py-3 text-sm font-bold transition hover:bg-purple-500">
          Volver a la tienda
        </a>
      </section>

      <style jsx global>{`
        @keyframes checkout-confetti-fall {
          0% { transform: translate3d(0, -4vh, 0) rotate(0deg); }
          100% { transform: translate3d(18px, 105vh, 0) rotate(720deg); }
        }
        .checkout-confetti {
          animation: checkout-confetti-fall 5s linear infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .checkout-confetti { animation: none; }
        }
      `}</style>
    </main>
  );
}

export default function CheckoutSuccessPage() {
  return (
    <Suspense fallback={<main className="min-h-screen bg-slate-950 p-8 text-center text-slate-300">Cargando confirmación…</main>}>
      <SuccessContent />
    </Suspense>
  );
}
