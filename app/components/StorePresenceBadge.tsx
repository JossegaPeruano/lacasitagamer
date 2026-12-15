'use client';

import { useEffect, useState } from 'react';
import { getSupabaseBrowserClient } from '../../lib/supabase/browser';

export default function StorePresenceBadge() {
  const [onlineCount, setOnlineCount] = useState<number | null>(null);
  const [isPresenceUnavailable, setIsPresenceUnavailable] = useState(false);

  useEffect(() => {
    let active = true;
    let cleanup = () => {};

    try {
      const supabase = getSupabaseBrowserClient();
      const channel = supabase.channel('store-presence', {
        config: { presence: { key: crypto.randomUUID() } },
      });

      channel.on('presence', { event: 'sync' }, () => {
        if (active) setOnlineCount(Object.keys(channel.presenceState()).length);
      });

      channel.subscribe((status) => {
        if (!active) return;

        if (status === 'SUBSCRIBED') {
          setIsPresenceUnavailable(false);
          void channel.track({ online_at: new Date().toISOString() }).then((result) => {
            if (!active) return;
            if (result !== 'ok') {
              setIsPresenceUnavailable(true);
              setOnlineCount(null);
              console.error(`No se pudo registrar la presencia en tienda: ${result}.`);
            }
          }).catch((error: unknown) => {
            if (!active) return;
            setIsPresenceUnavailable(true);
            setOnlineCount(null);
            console.error('No se pudo registrar la presencia en tienda:', error);
          });
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setIsPresenceUnavailable(true);
          setOnlineCount(null);
          console.error(`No se pudo conectar la presencia en tienda: ${status}.`);
        }
      });

      cleanup = () => {
        void supabase.removeChannel(channel);
      };
    } catch (error) {
      setIsPresenceUnavailable(true);
      console.error('No se pudo inicializar la presencia en tienda:', error);
    }

    return () => {
      active = false;
      cleanup();
    };
  }, []);

  return (
    <aside
      aria-label={onlineCount === null ? 'Actividad de la tienda' : `${onlineCount} sesiones activas en la tienda`}
      className="pointer-events-none fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] left-3 z-20 rounded-full border border-white/10 bg-slate-950/75 px-2.5 py-1 text-xs text-slate-300 shadow-lg backdrop-blur-md md:bottom-4 md:left-4"
    >
      <span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
      {onlineCount === null
        ? (isPresenceUnavailable ? 'En tienda: —' : 'En tienda: …')
        : `En tienda: ${onlineCount}`}
    </aside>
  );
}
