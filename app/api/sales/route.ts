import { NextResponse } from 'next/server';
import { SERVICE_FEE_USD } from '../../../lib/pricing/constants';
import { getSupabaseAuthClient, getSupabaseServerClient } from '../../../lib/supabase/server';
import { notifyNewSaleToTelegram } from '../../../lib/telegram';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const noStoreHeaders = { 'Cache-Control': 'no-store' };
const PAYMENT_PROOFS_BUCKET = 'payment-proofs';
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

type SaleItem = {
  name: string;
  variantId: string;
  gameId: string;
  priceUsd: number;
  quantity: number;
};

function isUuid(value: unknown): value is string {
  return typeof value === 'string'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function optionalIsoTimestamp(value: FormDataEntryValue | null) {
  if (typeof value !== 'string' || value.length > 50 || !value.trim()) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
}

function itemsMatch(stored: unknown, requested: SaleItem[]) {
  if (!Array.isArray(stored) || stored.length !== requested.length) return false;
  return stored.every((value, index) => {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
    const item = value as Record<string, unknown>;
    const expected = requested[index];
    return item.name === expected.name
      && item.variantId === expected.variantId
      && item.gameId === expected.gameId
      && Number(item.priceUsd) === expected.priceUsd
      && Number(item.quantity) === expected.quantity;
  });
}

function isSameOrderRequest(rows: Array<Record<string, unknown>>, input: {
  email: string;
  name: string;
  phone: string;
  bankName: string;
  method: string;
  reference: string;
  items: SaleItem[];
  total: number;
}) {
  const first = rows[0];
  if (!first || first.method !== input.method || first.reference !== input.reference) return false;
  const customerInfo = first.customer_info;
  if (typeof customerInfo !== 'object' || customerInfo === null || Array.isArray(customerInfo)) return false;
  const info = customerInfo as Record<string, unknown>;
  return info.email === input.email.toLowerCase()
    && info.name === input.name
    && info.phone === input.phone
    && info.bank_name === input.bankName
    && Number(info.order_total) === input.total
    && itemsMatch(info.items, input.items);
}

function imageSignatureIsValid(type: string, bytes: Uint8Array) {
  if (type === 'image/png') {
    return bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50
      && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d
      && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
  }
  if (type === 'image/jpeg') return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  return type === 'image/webp'
    && bytes.length >= 12
    && String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) === 'RIFF'
    && String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]) === 'WEBP';
}

function getSalesCheckoutDiagnostic(error: unknown) {
  const errorFields = typeof error === 'object' && error !== null
    ? error as Record<string, unknown>
    : {};
  const message = typeof errorFields.message === 'string'
    ? errorFields.message
    : error instanceof Error ? error.message : 'Error desconocido al procesar el pedido.';
  return {
    message,
    code: typeof errorFields.code === 'string' ? errorFields.code : null,
    status: typeof errorFields.status === 'number' ? errorFields.status : null,
    details: typeof errorFields.details === 'string' ? errorFields.details : null,
    hint: typeof errorFields.hint === 'string' ? errorFields.hint : null,
    column: typeof errorFields.column === 'string' ? errorFields.column : null,
    constraint: typeof errorFields.constraint === 'string' ? errorFields.constraint : null,
  };
}

function logSalesCheckoutError(error: unknown, operation: string) {
  console.error('[api/sales] Error técnico al procesar el checkout.', {
    operation,
    ...getSalesCheckoutDiagnostic(error),
  });
}

function isExistingAuthUserError(error: unknown) {
  const diagnostic = getSalesCheckoutDiagnostic(error);
  return diagnostic.code === 'email_exists'
    || diagnostic.code === 'user_already_exists'
    || diagnostic.status === 422
      && /already (been )?registered|already exists/i.test(diagnostic.message);
}

async function sendCustomerAccessEmail(
  supabase: ReturnType<typeof getSupabaseServerClient>,
  orderId: string,
  email: string,
  name: string,
  request: Request,
) {
  let operation = 'crear usuario mediante Supabase Auth Admin';

  try {
    console.info('[api/sales] Solicitando creación de usuario Auth para el pedido.', { orderId });
    const { data: createdUser, error: createError } = await supabase.auth.admin.createUser({
      email,
      email_confirm: false,
      user_metadata: { full_name: name },
    });
    if (createError && !isExistingAuthUserError(createError)) throw createError;

    console.info('[api/sales] Usuario Auth creado o ya existente.', {
      orderId,
      userId: createdUser?.user?.id ?? null,
      alreadyExists: Boolean(createError),
    });

    operation = 'construir URL de redirección de Auth';
    const configuredSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
    const redirectOrigin = configuredSiteUrl
      ? new URL(configuredSiteUrl).origin
      : new URL(request.url).origin;
    const redirectTo = new URL('/perfil', redirectOrigin).toString();

    operation = 'enviar Magic Link mediante Supabase Auth SMTP';
    const { error: emailError } = await getSupabaseAuthClient().auth.signInWithOtp({
      email,
      options: {
        shouldCreateUser: false,
        emailRedirectTo: redirectTo,
      },
    });
    if (emailError) throw emailError;
    console.info('[api/sales] Supabase Auth aceptó el envío del Magic Link.', { orderId });
    return { sent: true as const, authError: null };
  } catch (error) {
    const authError = {
      operation,
      ...getSalesCheckoutDiagnostic(error),
    };
    console.error('[api/sales] El pedido se registró, pero no se pudo enviar el acceso al cliente.', {
      orderId,
      ...authError,
    });
    return {
      sent: false as const,
      warning: 'El pedido quedó registrado, pero no se pudo enviar el enlace de acceso. Puedes solicitarlo desde /perfil.',
      authError,
    };
  }
}

async function respondWithCustomerAccess(
  orderId: string,
  status: number,
  supabase: ReturnType<typeof getSupabaseServerClient>,
  email: string,
  name: string,
  request: Request,
) {
  const accessEmail = await sendCustomerAccessEmail(supabase, orderId, email, name, request);
  return NextResponse.json({
    orderId,
    accessEmail,
    authError: accessEmail.authError,
  }, { status, headers: noStoreHeaders });
}

function getSalesCheckoutUserError(error: unknown, operation: string) {
  const diagnostic = getSalesCheckoutDiagnostic(error);
  if (diagnostic.message.includes('SUPABASE_SERVICE_ROLE_KEY')) return diagnostic.message;
  if (diagnostic.code === '23502') {
    return `Supabase rechazó el pedido (${diagnostic.code}): ${diagnostic.message}`;
  }
  if (diagnostic.code === '23514') {
    return `Supabase rechazó un dato del pedido (${diagnostic.code}): ${diagnostic.message}`;
  }
  if (diagnostic.code === '42501') {
    return `Supabase denegó la operación "${operation}" (${diagnostic.code}): ${diagnostic.message}. Verifica los permisos del objeto indicado y que SUPABASE_SERVICE_ROLE_KEY sea la clave service_role del mismo proyecto.`;
  }
  if (diagnostic.code === '42P01' || diagnostic.code === '42703' || diagnostic.code === 'PGRST204') {
    return `El esquema de Supabase no coincide con la versión de la tienda (${diagnostic.code}): ${diagnostic.message}`;
  }
  const reason = diagnostic.message.slice(0, 240);
  return `Supabase no pudo registrar el pedido${diagnostic.code ? ` (${diagnostic.code})` : ''}: ${reason}`;
}

export async function POST(request: Request) {
  const authorization = request.headers.get('authorization');
  const accessToken = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  let authenticatedEmail: string | undefined;
  if (authorization) {
    if (!accessToken) {
      return NextResponse.json({ error: 'La sesión de cliente no es válida.' }, { status: 401, headers: noStoreHeaders });
    }

    try {
      const { data, error } = await getSupabaseServerClient().auth.getUser(accessToken);
      if (error || !data.user?.email) {
        return NextResponse.json({ error: 'La sesión de cliente no es válida o expiró.' }, { status: 401, headers: noStoreHeaders });
      }
      authenticatedEmail = data.user.email.toLowerCase();
    } catch (error) {
      console.error('[api/sales] No se pudo verificar la sesión del cliente.', error);
      return NextResponse.json({ error: 'No se pudo verificar tu sesión.' }, { status: 500, headers: noStoreHeaders });
    }
  }

  const contentLength = Number(request.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > MAX_FILE_BYTES + 64 * 1024) {
    return NextResponse.json({ error: 'El comprobante supera el tamaño máximo permitido.' }, { status: 413, headers: noStoreHeaders });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: 'No se pudo leer el formulario del pedido.' }, { status: 400, headers: noStoreHeaders });
  }

  const email = form.get('email');
  const name = form.get('name');
  const phone = form.get('phone');
  const method = form.get('paymentMethod');
  const bankName = form.get('bankName');
  const reference = form.get('referenceNumber');
  const orderId = form.get('idempotencyKey');
  const itemsValue = form.get('items');
  const discountValue = form.get('discountUsd');
  const rateValue = form.get('bcvRate');
  const discount = Number(discountValue);
  const bcvRate = Number(rateValue);
  const submittedRateSource = form.get('rateSource');
  const submittedRateProvider = form.get('rateProvider');
  const rateSource = submittedRateSource === 'montosve' || submittedRateSource === 'fallback'
    ? submittedRateSource
    : null;
  const rateProvider = submittedRateProvider === 'binance_p2p' || submittedRateProvider === 'dolarapi_paralelo'
    ? submittedRateProvider
    : null;
  const rateProvenanceIsConsistent = (rateSource === 'montosve' && rateProvider === 'binance_p2p')
    || (rateSource === 'fallback' && rateProvider === 'dolarapi_paralelo');
  const exchangeRateUpdatedAt = optionalIsoTimestamp(form.get('rateUpdatedAt'));
  const exchangeRateSourceUpdatedAt = optionalIsoTimestamp(form.get('rateSourceUpdatedAt'));
  const proof = form.get('paymentProof');
  let rawItems: unknown;

  if (typeof itemsValue !== 'string') {
    return NextResponse.json({ error: 'Falta la lista de productos del pedido (campo items).' }, { status: 400, headers: noStoreHeaders });
  }
  try {
    rawItems = JSON.parse(itemsValue);
  } catch {
    return NextResponse.json({ error: 'La lista de productos (items) no contiene JSON válido.' }, { status: 400, headers: noStoreHeaders });
  }

  const validItems = Array.isArray(rawItems)
    && rawItems.length > 0
    && rawItems.length <= 20
    && rawItems.every((item): item is SaleItem => typeof item === 'object'
      && item !== null
      && typeof item.name === 'string'
      && item.name.length > 0
      && item.name.length <= 200
      && typeof item.variantId === 'string'
      && /^[a-zA-Z0-9_-]{1,100}$/.test(item.variantId)
      && typeof item.gameId === 'string'
      && /^[a-zA-Z0-9_-]{1,100}$/.test(item.gameId)
      && typeof item.priceUsd === 'number'
      && Number.isFinite(item.priceUsd)
      && item.priceUsd > 0
      && item.priceUsd <= 10000
      && typeof item.quantity === 'number'
      && Number.isInteger(item.quantity)
      && item.quantity >= 1
      && item.quantity <= 25);
  const paymentIsValid = method === 'pago_movil' || method === 'binance';
  const proofIsValid = method !== 'binance' || proof instanceof File
    && ALLOWED_IMAGE_TYPES.has(proof.type)
    && proof.size > 0
    && proof.size <= MAX_FILE_BYTES;

  if (typeof email !== 'string' || email.trim().length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    return NextResponse.json({ error: 'El correo del comprador falta o no tiene un formato válido.' }, { status: 400, headers: noStoreHeaders });
  }
  if (authenticatedEmail !== undefined && email.trim().toLowerCase() !== authenticatedEmail) {
    return NextResponse.json({ error: 'El correo del pedido debe coincidir con el correo de tu sesión.' }, { status: 400, headers: noStoreHeaders });
  }
  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 120) {
    return NextResponse.json({ error: 'El nombre del comprador debe tener entre 2 y 120 caracteres.' }, { status: 400, headers: noStoreHeaders });
  }
  if (typeof phone !== 'string' || !/^[+0-9()\-\s]{7,25}$/.test(phone.trim())) {
    return NextResponse.json({ error: 'El teléfono debe tener entre 7 y 25 caracteres y contener solo números, espacios o +()-.' }, { status: 400, headers: noStoreHeaders });
  }
  if (!paymentIsValid) {
    return NextResponse.json({ error: 'Selecciona Pago Móvil o Binance USDT.' }, { status: 400, headers: noStoreHeaders });
  }
  if (typeof bankName !== 'string' || bankName.trim().length < 2 || bankName.trim().length > 100) {
    return NextResponse.json({ error: 'Indica el banco de origen del pago (entre 2 y 100 caracteres).' }, { status: 400, headers: noStoreHeaders });
  }
  if (typeof reference !== 'string' || reference.trim().length < 3 || reference.trim().length > 80) {
    return NextResponse.json({ error: 'La referencia de pago debe tener entre 3 y 80 caracteres.' }, { status: 400, headers: noStoreHeaders });
  }
  if (!isUuid(orderId)) {
    return NextResponse.json({ error: 'Falta una clave de pedido válida. Actualiza la página e inténtalo otra vez.' }, { status: 400, headers: noStoreHeaders });
  }
  if (!validItems) {
    return NextResponse.json({ error: 'La lista de productos contiene una variante, precio o cantidad no válida.' }, { status: 400, headers: noStoreHeaders });
  }
  if (typeof discountValue !== 'string' || !discountValue.trim() || !Number.isFinite(discount) || discount < 0) {
    return NextResponse.json({ error: 'El descuento del pedido falta o no es un número válido.' }, { status: 400, headers: noStoreHeaders });
  }
  if (typeof rateValue !== 'string' || !rateValue.trim() || !Number.isFinite(bcvRate) || bcvRate <= 0) {
    return NextResponse.json({ error: 'La tasa USD/VES falta o no es válida. Actualiza la tasa e inténtalo otra vez.' }, { status: 400, headers: noStoreHeaders });
  }
  if (!proofIsValid) {
    return NextResponse.json({ error: 'Para Binance, adjunta un comprobante PNG, JPG o WebP de hasta 5 MB.' }, { status: 400, headers: noStoreHeaders });
  }
  if (proof instanceof File && (!ALLOWED_IMAGE_TYPES.has(proof.type) || proof.size <= 0 || proof.size > MAX_FILE_BYTES)) {
    return NextResponse.json({ error: 'El comprobante debe ser PNG, JPG o WebP y pesar entre 1 byte y 5 MB.' }, { status: 400, headers: noStoreHeaders });
  }

  const items = (rawItems as SaleItem[]).map((item) => ({ ...item, name: item.name.trim() }));
  const normalizedEmail = (email as string).trim().toLowerCase();
  const normalizedName = (name as string).trim();
  const normalizedPhone = (phone as string).trim();
  const normalizedBankName = (bankName as string).trim();
  const normalizedReference = (reference as string).trim();
  const subtotal = Number(items.reduce((sum, item) => sum + item.priceUsd * item.quantity, 0).toFixed(2));
  const total = Number((subtotal - discount + SERVICE_FEE_USD).toFixed(2));
  if (total <= 0 || discount > subtotal) {
    return NextResponse.json({ error: 'El total del pedido no es válido.' }, { status: 400, headers: noStoreHeaders });
  }

  let uploadedProofPath: string | null = null;
  let supabaseClient: ReturnType<typeof getSupabaseServerClient> | null = null;
  let operation = 'inicializar el cliente de Supabase';
  try {
    supabaseClient = getSupabaseServerClient();
    const supabase = supabaseClient;
    operation = 'consultar si el pedido ya existe en public.sales';
    const { data: existing, error: existingError } = await supabase
      .from('sales')
      .select('*')
      .eq('order_id', orderId)
      .limit(1);
    if (existingError) throw existingError;
    if (existing?.length) {
      if (!isSameOrderRequest(existing as Array<Record<string, unknown>>, {
        email: normalizedEmail,
        name: normalizedName,
        phone: normalizedPhone,
        bankName: normalizedBankName,
        method: String(method),
        reference: normalizedReference,
        items,
        total,
      })) {
        return NextResponse.json({ error: 'El identificador del pedido ya fue utilizado para otra solicitud.' }, { status: 409, headers: noStoreHeaders });
      }
      return respondWithCustomerAccess(orderId, 200, supabase, normalizedEmail, normalizedName, request);
    }

    const variantIds = Array.from(new Set(items.map((item) => item.variantId)));
    operation = 'consultar los precios en public.product_pricing';
    const { data: priceRows, error: priceError } = await supabase
      .from('product_pricing')
      .select('variant_id, final_price_usd')
      .in('variant_id', variantIds);
    if (priceError) throw priceError;
    const activePrices = new Map((priceRows ?? [])
      .filter((row) => row.final_price_usd !== null)
      .map((row) => [row.variant_id, Number(row.final_price_usd)]));
    if (items.some((item) => {
      const currentPrice = activePrices.get(item.variantId);
      return currentPrice !== undefined && currentPrice !== Number(item.priceUsd.toFixed(2));
    })) {
      return NextResponse.json(
        { error: 'El precio de uno de los productos cambió. Actualiza el catálogo e intenta de nuevo.' },
        { status: 409, headers: noStoreHeaders }
      );
    }

    if (proof instanceof File) {
      const bytes = new Uint8Array(await proof.arrayBuffer());
      if (!imageSignatureIsValid(proof.type, bytes)) {
        return NextResponse.json({ error: 'El archivo no es una imagen válida.' }, { status: 400, headers: noStoreHeaders });
      }
      const extension = proof.type === 'image/jpeg' ? 'jpg' : proof.type === 'image/png' ? 'png' : 'webp';
      uploadedProofPath = `${orderId}/${crypto.randomUUID()}.${extension}`;
      operation = `subir el comprobante a storage.${PAYMENT_PROOFS_BUCKET}`;
      const { error: uploadError } = await supabase.storage
        .from(PAYMENT_PROOFS_BUCKET)
        .upload(uploadedProofPath, bytes, { contentType: proof.type, cacheControl: '0', upsert: false });
      if (uploadError) throw uploadError;
    }

    const customerInfo = {
      email: normalizedEmail,
      name: normalizedName,
      phone: normalizedPhone,
      bank_name: normalizedBankName,
      items,
      subtotal,
      discount,
      service_fee_usd: SERVICE_FEE_USD,
      order_total: total,
      bcv_rate: Number(bcvRate.toFixed(4)),
      total_bs: Number((total * bcvRate).toFixed(2)),
      exchange_rate_source: rateProvenanceIsConsistent ? rateSource : null,
      exchange_rate_provider: rateProvenanceIsConsistent ? rateProvider : null,
      exchange_rate_updated_at: exchangeRateUpdatedAt,
      exchange_rate_source_updated_at: exchangeRateSourceUpdatedAt,
      payment_proof_path: uploadedProofPath,
    };
    const totalsByVariant = new Map<string, number>();
    for (const item of items) {
      totalsByVariant.set(item.variantId, (totalsByVariant.get(item.variantId) ?? 0) + item.priceUsd * item.quantity);
    }
    const salesRows = Array.from(totalsByVariant.entries()).map(([variantId, lineTotal]) => ({
      order_id: orderId,
      variant_id: variantId,
      total: Number(lineTotal.toFixed(2)),
      method,
      reference: normalizedReference,
      payment_method: method,
      payment_reference: normalizedReference,
      customer_info: customerInfo,
      status: 'pendiente',
    }));

    operation = 'insertar el pedido en public.sales';
    const { error: insertError } = await supabase.from('sales').insert(salesRows);
    if (insertError) {
      if (uploadedProofPath) {
        try {
          const { error: cleanupError } = await supabase.storage
            .from(PAYMENT_PROOFS_BUCKET)
            .remove([uploadedProofPath]);
          if (cleanupError) console.error('[api/sales] Falló la limpieza de comprobante sin venta asociada.', cleanupError);
        } catch (cleanupError) {
          console.error('[api/sales] Falló la limpieza de comprobante sin venta asociada.', cleanupError);
        }
        uploadedProofPath = null;
      }
      if (insertError.code === '23505') {
        operation = 'consultar el pedido concurrente en public.sales';
        const { data: concurrent, error: concurrentError } = await supabase
          .from('sales')
          .select('*')
          .eq('order_id', orderId)
          .limit(1);
        if (concurrentError) throw concurrentError;
        if (concurrent?.length && isSameOrderRequest(concurrent as Array<Record<string, unknown>>, {
          email: normalizedEmail,
          name: normalizedName,
          phone: normalizedPhone,
          bankName: normalizedBankName,
          method: String(method),
          reference: normalizedReference,
          items,
          total,
        })) {
          return respondWithCustomerAccess(orderId, 200, supabase, normalizedEmail, normalizedName, request);
        }
      }
      throw insertError;
    }

    void notifyNewSaleToTelegram({
      orderId,
      customer: {
        name: normalizedName,
        email: normalizedEmail,
        phone: normalizedPhone,
      },
      items: items.map(({ name, quantity }) => ({ name, quantity })),
      totalUsd: total,
      totalBs: Number((total * bcvRate).toFixed(2)),
      paymentMethod: String(method),
      bankName: normalizedBankName,
    });

    return respondWithCustomerAccess(orderId, 201, supabase, normalizedEmail, normalizedName, request);
  } catch (error) {
    if (uploadedProofPath && supabaseClient) {
      try {
        const { error: cleanupError } = await supabaseClient.storage
          .from(PAYMENT_PROOFS_BUCKET)
          .remove([uploadedProofPath]);
        if (cleanupError) console.error('[api/sales] Falló la limpieza de comprobante sin venta asociada.', cleanupError);
      } catch (cleanupError) {
        console.error('[api/sales] Falló la limpieza de comprobante sin venta asociada.', cleanupError);
      }
    }
    logSalesCheckoutError(error, operation);
    return NextResponse.json(
      {
        error: getSalesCheckoutUserError(error, operation),
      },
      { status: 500, headers: noStoreHeaders }
    );
  }
}
