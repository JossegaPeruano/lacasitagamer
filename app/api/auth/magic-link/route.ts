import { NextResponse } from 'next/server';
import {
  ensureAuthUser,
  generateCustomerMagicLink,
  getAuthEmailDiagnostic,
  linkCustomerEmailToUserBestEffort,
  sendCustomerMagicLinkEmail,
} from '../../../../lib/auth-email';
import { getSupabaseServerClient } from '../../../../lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const noStoreHeaders = { 'Cache-Control': 'no-store' };

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'El cuerpo de la solicitud no es JSON válido.' }, {
      status: 400,
      headers: noStoreHeaders,
    });
  }

  const email = typeof body === 'object' && body !== null && 'email' in body
    ? (body as { email?: unknown }).email
    : null;
  if (typeof email !== 'string' || email.trim().length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    return NextResponse.json({ error: 'El correo no tiene un formato válido.' }, {
      status: 400,
      headers: noStoreHeaders,
    });
  }

  try {
    const supabaseAdmin = getSupabaseServerClient();
    const normalizedEmail = email.trim().toLowerCase();
    const user = await ensureAuthUser(supabaseAdmin, normalizedEmail);
    const customerLinkPromise = linkCustomerEmailToUserBestEffort(
      supabaseAdmin,
      normalizedEmail,
      user.userId,
    );

    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, '');
    if (!siteUrl) throw new Error('Falta NEXT_PUBLIC_SITE_URL en el entorno del servidor.');
    const actionLink = await generateCustomerMagicLink(
      supabaseAdmin,
      normalizedEmail,
      `${siteUrl}/perfil`,
    );
    await sendCustomerMagicLinkEmail(normalizedEmail, actionLink);
    await customerLinkPromise;

    return NextResponse.json({ sent: true }, { headers: noStoreHeaders });
  } catch (error) {
    console.error('[api/auth/magic-link] No se pudo enviar el Magic Link.', error);
    const diagnostic = getAuthEmailDiagnostic(error);
    return NextResponse.json({
      error: diagnostic.message,
      diagnostic,
    }, { status: 500, headers: noStoreHeaders });
  }
}
