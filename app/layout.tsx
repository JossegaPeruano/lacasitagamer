import type { Metadata, Viewport } from 'next';
import StorePresenceBadge from './components/StorePresenceBadge';
import './globals.css';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  title: {
    default: 'La Casita Gamer | Recargas y Gift Cards en Venezuela',
    template: '%s | La Casita Gamer',
  },
  description:
    'Compra recargas y gift cards digitales en Venezuela: Steam, PlayStation, Xbox, Roblox, Netflix y Nintendo eShop. Paga con Pago Móvil o USDT.',
  keywords: [
    'recargas gamer Venezuela',
    'gift cards Venezuela',
    'Pago Móvil',
    'USDT',
    'Steam',
    'PlayStation',
    'Xbox',
    'Roblox',
    'Netflix',
    'Nintendo eShop',
  ],
  openGraph: {
    title: 'La Casita Gamer | Recargas y Gift Cards en Venezuela',
    description:
      'Recargas y gift cards digitales de Steam, PlayStation, Xbox, Roblox, Netflix y Nintendo eShop en Venezuela. Pago Móvil y USDT.',
    locale: 'es_VE',
    siteName: 'La Casita Gamer',
    type: 'website',
  },
  twitter: {
    card: 'summary',
    title: 'La Casita Gamer | Recargas y Gift Cards en Venezuela',
    description:
      'Recargas y gift cards digitales de Steam, PlayStation, Xbox, Roblox, Netflix y Nintendo eShop en Venezuela. Pago Móvil y USDT.',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body className="min-h-dvh overflow-x-hidden bg-[#070A10] text-slate-100">
        {children}
        <StorePresenceBadge />
      </body>
    </html>
  );
}