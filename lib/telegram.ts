import 'server-only';

type NewSaleNotification = {
  orderId: string;
  customer: {
    name: string;
    email: string;
    phone: string;
  };
  items: Array<{
    name: string;
    quantity: number;
  }>;
  totalUsd: number;
  totalBs: number;
  paymentMethod: string;
  bankName: string;
};

export async function notifyNewSaleToTelegram(sale: NewSaleNotification) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;

  if (!token || !chatId) {
    console.warn('[telegram] Faltan TELEGRAM_BOT_TOKEN o TELEGRAM_CHAT_ID; se omitió la alerta.');
    return;
  }

  const itemLines = sale.items
    .map((item) => `- ${item.name} x${item.quantity}`)
    .join('\n');
  const paymentLabel = sale.paymentMethod === 'binance' ? 'Binance (USDT)' : 'Pago Móvil';
  const text = [
    'Nuevo pedido recibido',
    `Pedido: LCG-${sale.orderId.slice(0, 8).toUpperCase()}`,
    `Cliente: ${sale.customer.name}`,
    `Correo: ${sale.customer.email}`,
    `Teléfono: ${sale.customer.phone}`,
    'Productos:',
    itemLines,
    `Total: $${sale.totalUsd.toFixed(2)} USD / ${sale.totalBs.toFixed(2)} Bs.`,
    `Método de pago: ${paymentLabel}`,
    `Banco: ${sale.bankName}`,
  ].join('\n');

  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text }),
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) {
      console.error(`[telegram] Telegram rechazó la alerta (HTTP ${response.status}).`);
    }
  } catch (error) {
    console.error('[telegram] No se pudo enviar la alerta del nuevo pedido.', error);
  }
}
