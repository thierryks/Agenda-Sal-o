import { createClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { changedColumns } from '@/data/supabase/diff';
import { appointmentFromRow, appointmentToRow, type AppointmentRow } from '@/data/supabase/mappers';
import { loadTenant } from '@/data/supabase/remote';
import { fillTemplate, DEFAULT_TEMPLATES } from '@/lib/messages';
import { dashboardSummary, signalState } from '@/lib/rules';

type Call = { method: string; path: string; params: URLSearchParams; body: unknown };
const server = vi.hoisted(() => ({ reply: (_c: unknown): { body: unknown; status?: number; count?: number } => ({ body: [] }) }));
let calls: Call[] = [];

vi.mock('@/data/supabase/client', async () => ({
  supabase: createClient('http://teste.local', 'chave', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input));
        const call = { method: init?.method ?? 'GET', path: url.pathname.replace('/rest/v1/', ''), params: url.searchParams, body: init?.body ? JSON.parse(String(init.body)) : null };
        calls.push(call);
        const r = server.reply(call);
        return new Response(call.method === 'HEAD' ? null : JSON.stringify(r.body), { status: r.status ?? 200, headers: { 'content-type': 'application/json', 'content-range': `0-0/${r.count ?? 0}` } });
      },
    },
  }),
}));

const row = (over: Partial<AppointmentRow> = {}): AppointmentRow => ({
  id: 'a1', tenant_id: 't', client_id: 'c', service_id: 's', professional_id: 'p2', start_at: '2026-12-20T13:00:00Z', end_at: '2026-12-20T14:00:00Z', status: 'confirmed',
  service_name: 'Corte', price_cents: 10000, signal_cents: 0, notes: null, source: 'admin', paid_cents: null, payment_method: null, paid_at: null, signal_paid_at: null,
  created_at: '2026-12-01T12:00:00Z', updated_at: '2026-12-01T12:00:00Z', appointment_status_history: [], ...over,
});
const hidden = row({ price_cents: null, signal_cents: null });
const member = (finance: string) => ({ tenant_id: 't', user_id: 'u', role: 'staff', professional_id: 'p1', agenda_access: 'view_team', finance_access: finance, clients_access: 'own', professionals: { name: 'Bia' } });

/** Servidor de mentira: `rpc` = a função já existe no banco. */
function serve({ rpc, finance = 'none' }: { rpc: boolean; finance?: string }) {
  server.reply = (c) => {
    const { path } = c as Call;
    if (path === 'rpc/visible_appointments') return rpc ? { body: [finance === 'all' ? row() : hidden], count: 1 } : { status: 404, body: { code: 'PGRST202', message: 'Could not find the function' } };
    if (path === 'appointments') return { body: [row()], count: 1 };
    if (path === 'tenants') return { body: { id: 't', name: 'Salão', active: true, plan: 'equipe', seats: 4, paid_until: null } };
    if (path === 'tenant_settings') return { body: { tenant_id: 't', store_name: 'Salão', opening_time: '08:00:00', closing_time: '19:00:00', logo_path: null, updated_at: '' } };
    if (path === 'tenant_members') return { body: [member(finance)] };
    return { body: [], count: 0 };
  };
}

beforeEach(() => {
  calls = [];
});

describe('leitura da agenda', () => {
  it('usa a leitura que esconde os valores, com o histórico junto', async () => {
    serve({ rpc: true });
    const db = await loadTenant('t', 'u', 5);
    expect(db.appointments[0]).toMatchObject({ id: 'a1', priceInCents: undefined, signalInCents: undefined });
    const call = calls.find((c) => c.path === 'rpc/visible_appointments')!;
    expect(call.body).toEqual({ t: 't' });
    expect(call.params.get('select')).toContain('appointment_status_history(');
    expect(calls.some((c) => c.path === 'appointments')).toBe(false);
  });
  it('antes da migração, lê direto da tabela', async () => {
    serve({ rpc: false });
    expect((await loadTenant('t', 'u', 5)).appointments[0]?.priceInCents).toBe(10000);
  });
  it('outro erro não vira leitura direta', async () => {
    serve({ rpc: true });
    const ok = server.reply;
    server.reply = (c) => ((c as Call).path === 'rpc/visible_appointments' ? { status: 403, body: { code: '42501', message: 'permission denied' } } : ok(c));
    await expect(loadTenant('t', 'u', 5)).rejects.toThrow('permission denied');
    expect(calls.some((c) => c.path === 'appointments')).toBe(false);
  });
  it('busca só o que mudou, e tudo de novo quando a permissão muda', async () => {
    serve({ rpc: true, finance: 'all' });
    const base = await loadTenant('t', 'u', 5);
    const bodies = () => calls.filter((c) => c.path === 'rpc/visible_appointments').map((c) => Object.keys(c.body as object));
    calls = [];
    await loadTenant('t', 'u', 5, base);
    expect(bodies()).toEqual([['t', 'since']]);
    calls = [];
    serve({ rpc: true, finance: 'none' });
    const after = await loadTenant('t', 'u', 5, base);
    expect(bodies()).toEqual([['t', 'since'], ['t']]);
    expect(after.appointments[0]?.priceInCents).toBeUndefined();
  });
});

describe('valores escondidos', () => {
  const a = { ...appointmentFromRow(hidden), clientName: 'Maria Silva', professionalName: 'Ana' };
  it('não voltam para o banco ao mudar o status ou registrar o pagamento', () => {
    const after = { ...a, status: 'completed' as const, paymentMethod: 'pix' as const };
    expect(changedColumns(appointmentToRow(a), appointmentToRow(after))).toEqual({ status: 'completed', payment_method: 'pix' });
  });
  it('não viram zero na mensagem nem na soma dos sinais', () => {
    expect(fillTemplate(DEFAULT_TEMPLATES.payment, a, { storeName: 'Salão' })).toBe('Oi, Maria! Recebi o seu pagamento. Obrigada pela confiança e até a próxima! Salão');
    expect(fillTemplate('{valor} {sinal}', a, { storeName: 'Salão' })).toBe('(valor) (valor)');
    const pending = { ...a, status: 'signal_pending' as const };
    expect(signalState(pending)).toBe('pending');
    expect(dashboardSummary([pending], [], [], '2026-12-20', 0).pendingSignalsInCents).toBeUndefined();
  });
});
