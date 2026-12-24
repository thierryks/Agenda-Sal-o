// Pagamento do plano pela dona do salão: abre a cobrança no Mercado Pago, confere e cancela a assinatura.
// Segredos: MERCADOPAGO_ACCESS_TOKEN e APP_URL (endereço do app web, para onde a pessoa volta).
import { createClient } from 'npm:@supabase/supabase-js@2';

import { mercadoPago, MpError } from '../_shared/mercadopago.ts';
import { cancelOrder, checkOrder, preferenceBody, subscriptionBody, type PlanOrder } from '../_shared/planos.ts';
import { ORDER_COLUMNS, planDb, serviceClient } from '../_shared/planos-banco.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Pedido inválido.' }, 405);
  const token = Deno.env.get('MERCADOPAGO_ACCESS_TOKEN');
  const appUrl = (Deno.env.get('APP_URL') ?? '').replace(/\/+$/, '');
  if (!token || !appUrl.startsWith('https://')) return json({ error: 'O pagamento pelo app ainda não foi ligado. Fale com o suporte.' }, 503);

  const authorization = req.headers.get('Authorization') ?? '';
  const user = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  });
  const { data: auth } = await user.auth.getUser(authorization.replace(/^Bearer\s+/i, ''));
  if (!auth?.user?.email) return json({ error: 'Seu login venceu. Saia e entre de novo.' }, 401);

  const body = await req.json().catch(() => null);
  const mp = mercadoPago(token);
  const admin = serviceClient();
  const db = planDb(admin);

  try {
    if (body?.action === 'start') {
      // O banco confere se é a dona, as vagas e o preço. O app só manda a escolha.
      const started = await user.rpc('plan_order_start', { t: body.tenantId, plan_name: body.plan, seat_count: body.seats, cycle_name: body.cycle, method_name: body.method });
      if (started.error) {
        // P0001: frase escrita para a dona. O resto é erro interno e não aparece.
        const known = started.error.code === 'P0001' || started.error.code === '42501';
        if (!known) console.error('plan_order_start', started.error.code, started.error.message);
        return json({ error: known ? started.error.message : 'Não deu para abrir o pagamento agora. Tente de novo.' }, 400);
      }
      const order = started.data as PlanOrder;
      const email = typeof body.email === 'string' && EMAIL.test(body.email.trim()) && body.email.length <= 120 ? body.email.trim().toLowerCase() : auth.user.email;
      if (order.recurring) {
        // Assinatura aberta antes e nunca autorizada: cancela, para não acabar com duas cobranças.
        const old = await admin.from('plan_orders').select(ORDER_COLUMNS).eq('tenant_id', order.tenant_id).eq('recurring', true).eq('status', 'pending').not('mp_id', 'is', null).neq('id', order.id);
        if (old.error) throw new Error(old.error.message);
        for (const o of old.data as PlanOrder[]) await cancelOrder(mp, db, o);
      }
      const back = `${appUrl}/configuracoes/plano?pedido=${order.id}`;
      const created = order.recurring
        ? await mp<{ id: string; init_point: string }>('POST', '/preapproval', subscriptionBody(order, email, back), order.id)
        : await mp<{ id: string; init_point: string }>('POST', '/checkout/preferences', preferenceBody(order, email, back), order.id);
      const url = new URL(created.init_point);
      if (url.protocol !== 'https:' || !/(^|\.)mercadopago\.com(\.br)?$/.test(url.hostname)) throw new Error(`endereço inesperado: ${url.hostname}`);
      const saved = await admin.from('plan_orders').update({ mp_id: created.id, checkout_url: url.href, updated_at: new Date().toISOString() }).eq('id', order.id);
      if (saved.error) throw new Error(saved.error.message);
      return json({ orderId: order.id, url: url.href });
    }

    if (body?.action === 'check' || body?.action === 'cancel') {
      // Lê com o login de quem chamou: as regras do banco só mostram os pedidos do próprio salão.
      const found = await user.from('plan_orders').select(ORDER_COLUMNS).eq('id', body.orderId).maybeSingle();
      const order = found.data as PlanOrder | null;
      if (!order?.tenant_id) return json({ error: 'Pagamento não encontrado.' }, 404);
      if (body.action === 'check') {
        await checkOrder(mp, db, order);
        return json({ ok: true });
      }
      if (!order.recurring || !order.mp_id) return json({ error: 'Este pagamento não tem renovação automática.' }, 400);
      if (order.status !== 'cancelled') await cancelOrder(mp, db, order);
      return json({ ok: true });
    }
    return json({ error: 'Pedido inválido.' }, 400);
  } catch (err) {
    console.error('pagamento', body?.action, err instanceof MpError ? err.status : '', String(err));
    if (body?.action === 'cancel') return json({ error: 'Não deu para cancelar agora. A assinatura continua ativa: tente de novo em alguns minutos.' }, 502);
    return json({ error: 'O Mercado Pago não respondeu agora. Tente de novo em alguns minutos.' }, 502);
  }
});
