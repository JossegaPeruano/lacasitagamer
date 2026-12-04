import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'La Casita Gamer',
  description: 'Tienda de juegos y tarjetas digitales.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body className="min-h-screen bg-[#070A10] text-slate-100">{children}</body>
    </html>
  );
}