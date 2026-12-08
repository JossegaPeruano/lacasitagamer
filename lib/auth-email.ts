import 'server-only';
import nodemailer from 'nodemailer';
import type { SupabaseClient } from '@supabase/supabase-js';

function isExistingAuthUserError(error: unknown) {
  const fields = typeof error === 'object' && error !== null
    ? error as Record<string, unknown>
    : {};
  const message = typeof fields.message === 'string' ? fields.message : '';
  return fields.code === 'email_exists'
    || fields.code === 'user_already_exists'
    || fields.status === 422 && /already (been )?registered|already exists/i.test(message);
}

export async function ensureAuthUser(
  supabaseAdmin: SupabaseClient,
  email: string,
  fullName?: string,
) {
  const { data, error } = await supabaseAdmin.auth.admin.createUser({
    email,
    email_confirm: false,
    ...(fullName ? { user_metadata: { full_name: fullName } } : {}),
  });
  if (error && !isExistingAuthUserError(error)) throw error;
  return { userId: data.user?.id ?? null, alreadyExists: Boolean(error) };
}

export async function generateCustomerMagicLink(
  supabaseAdmin: SupabaseClient,
  email: string,
  redirectTo: string,
) {
  const { data, error } = await supabaseAdmin.auth.admin.generateLink({
    type: 'magiclink',
    email,
    options: { redirectTo },
  });
  if (error) throw error;
  const actionLink = data.properties?.action_link;
  if (!actionLink) throw new Error('Supabase Auth no devolvió el enlace de acción del Magic Link.');
  return actionLink;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] ?? character);
}

export async function sendCustomerMagicLinkEmail(email: string, actionLink: string) {
  const user = process.env.GMAIL_USER?.trim();
  const pass = process.env.GMAIL_APP_PASSWORD?.trim();
  if (!user || !pass) {
    throw new Error('Faltan GMAIL_USER o GMAIL_APP_PASSWORD en el entorno del servidor.');
  }

  const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user, pass },
  });

  try {
    await transporter.sendMail({
      from: user,
      to: email,
      subject: 'Tu enlace seguro para La Casita Gamer',
      html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#172033"><h2>Accede a tu perfil</h2><p>Usa el siguiente enlace para entrar de forma segura a La Casita Gamer:</p><p><a href="${escapeHtml(actionLink)}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#7c3aed;color:#fff;text-decoration:none">Entrar a mi perfil</a></p><p>Si el botón no funciona, copia y pega este enlace en tu navegador:</p><p><a href="${escapeHtml(actionLink)}">${escapeHtml(actionLink)}</a></p><p>Si no solicitaste este correo, puedes ignorarlo.</p></div>`,
    });
  } catch (error) {
    console.error('[auth-email] Falló el envío del Magic Link mediante Gmail SMTP.', error);
    throw error;
  }
}

export function getAuthEmailDiagnostic(error: unknown) {
  const fields = typeof error === 'object' && error !== null
    ? error as Record<string, unknown>
    : {};
  const stringField = (field: string) => typeof fields[field] === 'string' ? fields[field] : null;
  return {
    message: stringField('message') ?? (error instanceof Error ? error.message : 'Error desconocido al enviar el Magic Link.'),
    code: stringField('code'),
    status: typeof fields.status === 'number' ? fields.status : null,
    response: stringField('response'),
    responseCode: typeof fields.responseCode === 'number' ? fields.responseCode : null,
    command: stringField('command'),
    errno: typeof fields.errno === 'number' || typeof fields.errno === 'string' ? fields.errno : null,
    syscall: stringField('syscall'),
    address: stringField('address'),
    port: typeof fields.port === 'number' ? fields.port : null,
    stack: error instanceof Error ? error.stack ?? null : null,
  };
}
