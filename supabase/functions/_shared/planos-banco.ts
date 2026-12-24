// Ligação das regras do pagamento com o banco, usando a chave de serviço (só no servidor).
import { createClient } from 'npm:@supabase/supabase-js@2';

import type { PlanDb, PlanOrder } from './planos.ts';

export const ORDER_COLUMNS = 'id, tenant_id, method, cycle, recurring, plan, seats, amount_cents, status, mp_id';

export function serviceClient() {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
}

export function planDb(admin: ReturnType<typeof serviceClient>): PlanDb {
  const check = <T>(r: { data: T; error: { message: string } | null }): T => {
    if (r.error) throw new Error(`banco: ${r.error.message}`);
    return r.data;
  };
  return {
    orderById: async (id) => check(await admin.from('plan_orders').select(ORDER_COLUMNS).eq('id', id).maybeSingle()) as PlanOrder | null,
    orderByMpId: async (mpId) => check(await admin.from('plan_orders').select(ORDER_COLUMNS).eq('mp_id', mpId).maybeSingle()) as PlanOrder | null,
    orderIdByPayment: async (id) => (check(await admin.from('plan_payments').select('order_id').eq('mp_payment_id', id).maybeSingle()) as { order_id: string } | null)?.order_id ?? null,
    applyPayment: async (orderId, p) =>
      check(
        await admin.rpc('plan_payment_apply', {
          order_ref: orderId, payment_ref: p.id, mp_status: p.status, paid_cents: p.paidCents, back_cents: p.backCents, mp_when: p.updatedAt, approved_when: p.approvedAt,
        }),
      ) as string,
    setStatus: async (orderId, status) => {
      check(await admin.rpc('plan_order_set_status', { order_ref: orderId, new_status: status }));
    },
  };
}
