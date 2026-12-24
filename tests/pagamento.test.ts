import { describe, expect, it, vi } from 'vitest';

import { activeSubscription, cyclePrice, cycleSaving, defaultCyclePrices, NO_DISCOUNTS, paymentStatusLabel, waitingOrder } from '@/lib/plans';
import type { Billing, PlanOrder as AppOrder, PlanPayment } from '@/lib/types';
import { mercadoPago, MpError, validSignature, type MpCall } from '../supabase/functions/_shared/mercadopago';
import { cancelOrder, checkOrder, handleNotice, preferenceBody, subscriptionBody, type PlanDb, type PlanOrder } from '../supabase/functions/_shared/planos';

const ID = '11111111-2222-4333-8444-555555555555';
const order = (over: Partial<PlanOrder> = {}): PlanOrder => ({ id: ID, tenant_id: 't', method: 'pix', cycle: 'month', recurring: false, plan: 'individual', seats: 1, amount_cents: 1690, status: 'pending', mp_id: 'pref', ...over });
const fakeDb = (o: PlanOrder | null = order(), known: string | null = null) => ({
  orderById: vi.fn(async () => o),
  orderByMpId: vi.fn(async (id: string) => (o?.mp_id === id ? o : null)),
  orderIdByPayment: vi.fn(async () => known),
  applyPayment: vi.fn(async () => 'credited'),
  setStatus: vi.fn(async () => {}),
}) satisfies PlanDb;
/** Mercado Pago de mentira: devolve o que está na lista, por endereço. */
const fakeMp = (routes: Record<string, unknown>) => vi.fn(async (_m: string, path: string) => {
  if (!(path in routes)) throw new MpError(404, path);
  return routes[path];
}) as unknown as MpCall;

describe('aviso do Mercado Pago', () => {
  const secret = 'segredo';
  // HMAC-SHA256 de "id:abc123;request-id:req-1;ts:1704908010;" com o segredo acima, calculado fora do app.
  const good = 'ts=1704908010,v1=7b24280182412fd6e8c036676b0841114a42cecad023c87525107bb1b9fa07ff';

  it('aceita só o aviso assinado com o segredo', async () => {
    expect(await validSignature({ secret, signature: good, requestId: 'req-1', dataId: 'ABC123' })).toBe(true);
    expect(await validSignature({ secret, signature: good, requestId: 'req-1', dataId: 'abc124' })).toBe(false);
    expect(await validSignature({ secret, signature: good, requestId: 'req-2', dataId: 'abc123' })).toBe(false);
    expect(await validSignature({ secret: 'outro', signature: good, requestId: 'req-1', dataId: 'abc123' })).toBe(false);
    for (const signature of [null, '', 'ts=1', 'v1=aa', 'ts=1,v1=']) expect(await validSignature({ secret, signature, requestId: 'req-1', dataId: 'abc123' })).toBe(false);
    expect(await validSignature({ secret: '', signature: good, requestId: 'req-1', dataId: 'abc123' })).toBe(false);
  });

  it('usa os dados consultados e converte para centavos', async () => {
    const db = fakeDb();
    const mp = fakeMp({ '/v1/payments/77': { id: 77, status: 'approved', transaction_amount: 16.9, currency_id: 'BRL', external_reference: ID } });
    expect(await handleNotice(mp, db, 'payment', '77')).toBe('credited');
    expect(db.applyPayment).toHaveBeenCalledWith(ID, { id: '77', status: 'approved', paidCents: 1690, backCents: 0, updatedAt: null, approvedAt: null });
  });

  it('ignora venda de fora do app, outra moeda e número estranho', async () => {
    const db = fakeDb();
    const mp = fakeMp({
      '/v1/payments/1': { id: 1, status: 'approved', transaction_amount: 10, external_reference: 'pedido-de-outra-loja' },
      '/v1/payments/2': { id: 2, status: 'approved', transaction_amount: 16.9, currency_id: 'ARS', external_reference: ID },
    });
    expect(await handleNotice(mp, db, 'payment', '1')).toBe('ignored');
    expect(await handleNotice(mp, db, 'payment', '2')).toBe('currency');
    expect(await handleNotice(mp, db, 'payment', '../users/me')).toBe('ignored');
    expect(await handleNotice(mp, db, 'topic_merchant_order_wh', '1')).toBe('ignored');
    expect(db.applyPayment).not.toHaveBeenCalled();
  });

  it('cobrança e devolução da assinatura encontram o pedido', async () => {
    const sub = order({ recurring: true, method: 'card', mp_id: 'sub1' });
    const refunded = { id: 88, status: 'refunded', transaction_amount: 16.9, transaction_amount_refunded: 16.9 };
    const mp = fakeMp({ '/authorized_payments/5': { preapproval_id: 'sub1', payment: { id: 88 } }, '/v1/payments/88': refunded });
    const db = fakeDb(sub);
    expect(await handleNotice(mp, db, 'subscription_authorized_payment', '5')).toBe('credited');
    const later = fakeDb(sub, ID);
    await handleNotice(mp, later, 'payment', '88');
    expect(later.applyPayment).toHaveBeenCalledWith(ID, expect.objectContaining({ status: 'refunded', backCents: 1690 }));
  });

  it('assinatura autorizada ou cancelada muda só a situação, sem liberar dias', async () => {
    const db = fakeDb(order({ recurring: true, method: 'card', mp_id: 'sub1' }));
    expect(await handleNotice(fakeMp({ '/preapproval/sub1': { id: 'sub1', status: 'authorized' } }), db, 'subscription_preapproval', 'sub1')).toBe('active');
    expect(await handleNotice(fakeMp({ '/preapproval/sub1': { id: 'sub1', status: 'cancelled' } }), db, 'subscription_preapproval', 'sub1')).toBe('cancelled');
    expect(db.applyPayment).not.toHaveBeenCalled();
  });

  it('cancelar: já encerrada só acerta a situação; se ainda cobra, dá erro', async () => {
    const sub = order({ recurring: true, method: 'card', mp_id: 'sub1' });
    const refusing = (status: string) => vi.fn(async (m: string) => {
      if (m === 'PUT') throw new MpError(400, 'recusado');
      return { id: 'sub1', status };
    }) as unknown as MpCall;
    const db = fakeDb(sub);
    await cancelOrder(refusing('cancelled'), db, sub);
    expect(db.setStatus).toHaveBeenCalledWith(ID, 'cancelled');
    const other = fakeDb(sub);
    await expect(cancelOrder(refusing('authorized'), other, sub)).rejects.toMatchObject({ status: 400 });
    expect(other.setStatus).not.toHaveBeenCalled();
  });

  it('falha do Mercado Pago sobe como erro, para ele tentar de novo', async () => {
    const mp = mercadoPago('x', (async () => new Response('fora do ar', { status: 500 })) as typeof fetch);
    await expect(handleNotice(mp, fakeDb(), 'payment', '1')).rejects.toMatchObject({ status: 500 });
  });
});

describe('cobrança', () => {
  it('Pix não deixa pagar com cartão, e o contrário', () => {
    const types = (o: PlanOrder) => preferenceBody(o, 'a@x.com', 'https://app').payment_methods.excluded_payment_types.map((x) => x.id);
    expect(types(order())).toContain('credit_card');
    expect(types(order())).not.toContain('bank_transfer');
    expect(types(order({ method: 'card', cycle: 'year' }))).toContain('bank_transfer');
    expect(types(order({ method: 'card', cycle: 'year' }))).not.toContain('credit_card');
  });
  it('parcela no máximo um mês por parcela', () => {
    const body = (cycle: PlanOrder['cycle']) => preferenceBody(order({ method: 'card', cycle }), 'a@x.com', 'https://app');
    expect([body('quarter'), body('semester'), body('year')].map((b) => b.payment_methods.installments)).toEqual([3, 6, 12]);
    expect(body('quarter').items[0].title).toBe('Agenda Mágica: Individual, 3 meses');
  });
  it('manda o valor do pedido e o número do pedido', () => {
    const o = order({ amount_cents: 55410, plan: 'equipe', seats: 50 });
    expect(preferenceBody(o, 'a@x.com', 'https://app')).toMatchObject({ external_reference: ID, items: [{ unit_price: 554.1, quantity: 1, currency_id: 'BRL' }] });
    const s = subscriptionBody({ ...o, recurring: true, method: 'card' }, 'a@x.com', 'https://app');
    expect(s).toMatchObject({ external_reference: ID, status: 'pending', auto_recurring: { frequency: 1, frequency_type: 'months', transaction_amount: 554.1 } });
    expect(s.reason.length).toBeLessThanOrEqual(60);
  });
  it('conferir só aplica pagamentos do próprio pedido', async () => {
    const db = fakeDb();
    const path = `/v1/payments/search?external_reference=${ID}&sort=date_created&criteria=desc&limit=10`;
    await checkOrder(fakeMp({ [path]: { results: [{ id: 1, status: 'approved', transaction_amount: 16.9, external_reference: ID }, { id: 2, status: 'approved', transaction_amount: 16.9, external_reference: 'x' }] } }), db, order());
    expect(db.applyPayment).toHaveBeenCalledTimes(1);
  });
});

describe('telas do plano', () => {
  const prices = { individual: 1690, equipeBase: 3090, equipeExtraPerson: 1090 };
  const config = { prices, cyclePrices: defaultCyclePrices(prices), discounts: NO_DISCOUNTS };
  const now = new Date('2026-12-24T12:00:00Z').getTime();
  const o = (over: Partial<AppOrder> = {}): AppOrder => ({ id: 'o', plan: 'individual', seats: 1, method: 'pix', cycle: 'month', recurring: false, amountInCents: 1690, status: 'pending', checkoutUrl: 'https://mp', createdAt: '2026-12-24T11:00:00Z', ...over });
  const p = (over: Partial<PlanPayment> = {}): PlanPayment => ({ id: 'p', orderId: 'o', amountInCents: 1690, status: 'approved', credited: true, held: null, createdAt: '2026-12-24T11:30:00Z', ...over });
  const b = (orders: AppOrder[], payments: PlanPayment[] = []): Billing => ({ orders, payments });

  it('preço do ano: 12 meses pelo preço de 10', () => {
    expect(cyclePrice('individual', 1, 'year', config)).toBe(16900);
    expect(cyclePrice('equipe', 4, 'month', config)).toBe(5270);
    expect(cycleSaving('equipe', 2, 'year', config)).toBe(6180);
  });
  it('3 e 6 meses, com o desconto do painel (mesmas contas do banco)', () => {
    expect(cyclePrice('individual', 1, 'quarter', config)).toBe(5070);
    expect(cyclePrice('equipe', 4, 'semester', config)).toBe(31620);
    expect(cycleSaving('individual', 1, 'quarter', config)).toBe(0);
    const promo = { ...config, cyclePrices: { ...config.cyclePrices, semester: { ...config.cyclePrices.semester, individual: 9990 } }, discounts: { ...NO_DISCOUNTS, semester: 15 } };
    expect(cyclePrice('individual', 1, 'semester', promo)).toBe(8492);
    expect(cycleSaving('individual', 1, 'semester', promo)).toBe(1690 * 6 - 8492);
    expect(cyclePrice('individual', 1, 'month', promo)).toBe(1690);
  });
  it('espera só o último pagamento aberto no dia', () => {
    expect(waitingOrder(b([o()]), now)?.id).toBe('o');
    expect(waitingOrder(b([o()], [p()]), now)).toBeUndefined();
    expect(waitingOrder(b([o({ createdAt: '2026-12-22T11:00:00Z' })]), now)).toBeUndefined();
    expect(waitingOrder(b([o({ checkoutUrl: null })]), now)).toBeUndefined();
    expect(waitingOrder(b([o({ status: 'cancelled' })]), now)).toBeUndefined();
  });
  it('mostra a assinatura que ainda cobra e a situação do pagamento', () => {
    expect(activeSubscription(b([o({ recurring: true, status: 'cancelled' }), o({ id: 's', recurring: true, status: 'active' })]))?.id).toBe('s');
    expect(paymentStatusLabel(p())).toBe('Pago');
    expect(paymentStatusLabel(p({ credited: false, held: 'seats' }))).toBe('Pago, em análise');
    expect(paymentStatusLabel(p({ status: 'refunded', credited: false }))).toBe('Devolvido');
  });
});
