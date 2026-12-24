// Regras do pagamento dos planos, sem depender do Deno: dá para testar com npm test.
import type { MpCall, MpInvoice, MpPayment, MpSubscription } from './mercadopago.ts';

export interface PlanOrder {
  id: string;
  tenant_id: string | null;
  method: 'pix' | 'card';
  cycle: 'month' | 'quarter' | 'semester' | 'year';
  recurring: boolean;
  plan: 'individual' | 'equipe';
  seats: number;
  amount_cents: number;
  status: 'pending' | 'active' | 'paused' | 'paid' | 'cancelled';
  mp_id: string | null;
}

/** O que as regras precisam do banco (com a chave de serviço). */
export interface PlanDb {
  orderById(id: string): Promise<PlanOrder | null>;
  orderByMpId(mpId: string): Promise<PlanOrder | null>;
  orderIdByPayment(paymentId: string): Promise<string | null>;
  applyPayment(orderId: string, p: { id: string; status: string; paidCents: number; backCents: number; updatedAt: string | null; approvedAt: string | null }): Promise<string>;
  setStatus(orderId: string, status: 'pending' | 'active' | 'paused' | 'cancelled'): Promise<void>;
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const cents = (v: number | null | undefined) => Math.round((v ?? 0) * 100);

const PERIOD = { month: '30 dias', quarter: '3 meses', semester: '6 meses', year: '1 ano' };
/** Parcelas no cartão: até uma por mês do período. */
const INSTALLMENTS = { month: 1, quarter: 3, semester: 6, year: 12 };

export function orderTitle(o: PlanOrder): string {
  const plan = o.plan === 'individual' ? 'Individual' : `Equipe ${o.seats} pessoas`;
  return `Agenda Mágica: ${plan}, ${o.recurring ? 'mensal' : PERIOD[o.cycle]}`;
}

/** Pagamento único: Pix em qualquer período, ou cartão em 3 meses, 6 meses e 1 ano. */
export function preferenceBody(o: PlanOrder, email: string, backUrl: string, now = Date.now()) {
  const excluded = o.method === 'pix' ? ['credit_card', 'debit_card', 'prepaid_card', 'ticket', 'atm'] : ['bank_transfer', 'ticket', 'atm'];
  return {
    items: [{ id: `${o.plan}-${o.cycle}`, title: orderTitle(o), quantity: 1, unit_price: o.amount_cents / 100, currency_id: 'BRL' }],
    payer: { email },
    external_reference: o.id,
    back_urls: { success: backUrl, pending: backUrl, failure: backUrl },
    auto_return: 'approved',
    payment_methods: { excluded_payment_types: excluded.map((id) => ({ id })), ...(o.method === 'card' ? { installments: INSTALLMENTS[o.cycle] } : {}) },
    // O link vale 1 dia: depois disso o preço pode ter mudado.
    expires: true,
    expiration_date_from: new Date(now - 60_000).toISOString(),
    expiration_date_to: new Date(now + 86_400_000).toISOString(),
  };
}

/** Cartão mensal: o Mercado Pago cobra todo mês até cancelar. */
export function subscriptionBody(o: PlanOrder, email: string, backUrl: string) {
  return {
    reason: orderTitle(o).slice(0, 60),
    external_reference: o.id,
    payer_email: email,
    auto_recurring: { frequency: 1, frequency_type: 'months', transaction_amount: o.amount_cents / 100, currency_id: 'BRL' },
    back_url: backUrl,
    status: 'pending',
  };
}

export async function applyPayment(db: PlanDb, orderId: string, p: MpPayment): Promise<string> {
  if (p.currency_id && p.currency_id !== 'BRL') return 'currency';
  return db.applyPayment(orderId, {
    id: String(p.id),
    status: p.status,
    paidCents: cents(p.transaction_amount),
    backCents: cents(p.transaction_amount_refunded),
    updatedAt: p.date_last_updated ?? null,
    approvedAt: p.date_approved ?? null,
  });
}

async function applyPaymentId(mp: MpCall, db: PlanDb, orderId: string, paymentId: string) {
  return applyPayment(db, orderId, await mp<MpPayment>('GET', `/v1/payments/${encodeURIComponent(paymentId)}`));
}

export async function applySubscription(db: PlanDb, order: PlanOrder, s: MpSubscription): Promise<string> {
  const status = ({ authorized: 'active', paused: 'paused', cancelled: 'cancelled', pending: 'pending' } as const)[s.status];
  if (!status) return 'ignored';
  // Autorizada no Mercado Pago, mas a primeira cobrança pode levar até 1 hora.
  await db.setStatus(order.id, status);
  return status;
}

/** Cancela a assinatura. Se ela já estava encerrada no Mercado Pago, só acerta a situação aqui. */
export async function cancelOrder(mp: MpCall, db: PlanDb, order: PlanOrder): Promise<void> {
  const path = `/preapproval/${encodeURIComponent(order.mp_id ?? '')}`;
  let s: MpSubscription;
  try {
    s = await mp<MpSubscription>('PUT', path, { status: 'cancelled' });
  } catch (err) {
    s = await mp<MpSubscription>('GET', path);
    if (s.status !== 'cancelled') throw err;
  }
  if ((await applySubscription(db, order, s)) !== 'cancelled') throw new Error(`assinatura não cancelada: ${s.status}`);
}

/** Trata um aviso. Nada do que vem no aviso é usado, só o número para consultar no Mercado Pago. */
export async function handleNotice(mp: MpCall, db: PlanDb, type: string, id: string): Promise<string> {
  // O número entra no endereço da consulta.
  if (!/^[A-Za-z0-9-]{1,64}$/.test(id)) return 'ignored';
  if (type === 'payment') {
    const p = await mp<MpPayment>('GET', `/v1/payments/${id}`);
    const ref = p.external_reference ?? '';
    const orderId = (await db.orderIdByPayment(String(p.id))) ?? (UUID.test(ref) ? ref : null);
    // Venda que não é deste app, ou cobrança de assinatura (que chega também no outro aviso).
    if (!orderId) return 'ignored';
    return applyPayment(db, orderId, p);
  }
  if (type === 'subscription_authorized_payment') {
    const inv = await mp<MpInvoice>('GET', `/authorized_payments/${id}`);
    const order = inv.preapproval_id ? await db.orderByMpId(inv.preapproval_id) : null;
    if (!order || !inv.payment?.id) return 'ignored';
    return applyPaymentId(mp, db, order.id, String(inv.payment.id));
  }
  if (type === 'subscription_preapproval') {
    const s = await mp<MpSubscription>('GET', `/preapproval/${id}`);
    const order = await db.orderByMpId(s.id);
    return order ? applySubscription(db, order, s) : 'ignored';
  }
  return 'ignored';
}

/** Consulta um pedido no Mercado Pago sem esperar o aviso (a dona voltou para o app). */
export async function checkOrder(mp: MpCall, db: PlanDb, order: PlanOrder): Promise<void> {
  if (!order.mp_id) return;
  if (!order.recurring) {
    const found = await mp<{ results?: MpPayment[] }>('GET', `/v1/payments/search?external_reference=${encodeURIComponent(order.id)}&sort=date_created&criteria=desc&limit=10`);
    for (const p of found.results ?? []) if (p.external_reference === order.id) await applyPayment(db, order.id, p);
    return;
  }
  const id = encodeURIComponent(order.mp_id);
  await applySubscription(db, order, await mp<MpSubscription>('GET', `/preapproval/${id}`));
  const found = await mp<{ results?: MpInvoice[] }>('GET', `/authorized_payments/search?preapproval_id=${id}`);
  for (const inv of (found.results ?? []).slice(-12)) if (inv.preapproval_id === order.mp_id && inv.payment?.id) await applyPaymentId(mp, db, order.id, String(inv.payment.id));
}
