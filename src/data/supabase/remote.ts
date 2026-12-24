// Leitura e gravação no Supabase. A camada de dados (store.tsx) chama estas funções
// quando a pessoa entra com uma conta de verdade (e-mail e senha).
import type { LongCycle, ActivationCode, AdminTenant, AppConfig, Appointment, AppointmentStatus, Billing, Client, DbState, Expense, Invite, Member, PayMethod, PlanCycle, PlanEvent, PlanId, PlanOrder, Professional, PublicBookingPage, PublicBookingResult, RecurringBlock, SecurityEvent, Service, StoreSettings, TimeBlock } from '@/lib/types';
import { OFFLINE_RE, SERVER_ERROR_CODE } from '@/lib/errors';
import type { LegalInfo } from '@/lib/legal';
import { CYCLES, defaultCyclePrices } from '@/lib/plans';
import type { CaptionRequest } from '@/lib/posts';
import { supabase } from './client';
import { changedColumns, mergeById } from './diff';
import {
  recurringFromRow,
  recurringToRow,
  type RecurringBlockRow,
  appointmentFromRow,
  appointmentToRow,
  blockFromRow,
  blockToRow,
  clientFromRow,
  clientToRow,
  expenseFromRow,
  expenseToRow,
  inviteFromRow,
  memberFromRow,
  OVERLAP_ERROR_CODE,
  professionalFromRow,
  professionalToRow,
  serviceFromRow,
  serviceToRow,
  settingsFromRow,
  settingsToRow,
  type AppointmentRow,
  type ClientRow,
  type ExpenseRow,
  type InviteRow,
  type MemberRow,
  type ProfessionalRow,
  type ServiceRow,
  type TenantSettingsRow,
  type TimeBlockRow,
} from './mappers';

/** Aparece no lugar do nome quando a pessoa não tem acesso à ficha da cliente. */
export const HIDDEN_CLIENT = 'Cliente de outra profissional';

export class RemoteError extends Error {
  /** A frase foi escrita no app ou nas nossas funções, e pode aparecer na tela como está. */
  readonly ours: boolean;
  constructor(
    message: string,
    public code?: string,
  ) {
    super(message);
    this.ours = (!code || code === NOT_SAVED_CODE || code === OVERLAP_ERROR_CODE) && !OFFLINE_RE.test(message);
  }
}

function check<T>(res: { data: T | null; error: { message: string; code?: string } | null }): T {
  if (res.error) {
    if (res.error.code === OVERLAP_ERROR_CODE) throw new RemoteError('Este horário acabou de ser ocupado ou bloqueado em outro aparelho.', res.error.code);
    throw new RemoteError(res.error.message, res.error.code || SERVER_ERROR_CODE);
  }
  return res.data as T;
}

/** A alteração não pegou nenhuma linha: mudou em outro aparelho, a pessoa perdeu a permissão ou o plano venceu. */
export const NOT_SAVED_CODE = 'nao_salvo';

/** Confere se o banco gravou de verdade: sem permissão ele não dá erro, só não altera nada. */
function saved(res: { data: unknown[] | null; error: { message: string; code?: string } | null }) {
  if (!check(res)?.length) throw new RemoteError('Isto mudou em outro aparelho ou você não tem mais permissão para alterar.', NOT_SAVED_CODE);
}

/** Apagar o que já não existe mais não é erro. Se ainda existe, é porque o banco não deixou. */
async function removed(table: string, id: string, res: { data: unknown[] | null; error: { message: string; code?: string } | null }) {
  if (check(res)?.length) return;
  const left = check(await supabase.from(table).select('id').eq('id', id).limit(1)) as unknown[];
  if (left.length) throw new RemoteError('Você não tem permissão para apagar isto.', NOT_SAVED_CODE);
}

/** Grava só as colunas que mudaram. */
async function updateRow<T extends object>(table: string, id: string, before: T, after: T) {
  const patch = changedColumns(before, after);
  if (!Object.keys(patch).length) return;
  saved(await supabase.from(table).update(patch as object).eq('id', id).select('id'));
}

export interface MyTenant {
  id: string;
  name: string;
}

/** Salões em que a pessoa tem acesso, do mais antigo para o mais novo. */
export async function myTenants(userId: string): Promise<MyTenant[]> {
  const rows = check(await supabase.from('tenant_members').select('tenant_id, tenants(name)').eq('user_id', userId).order('created_at')) as unknown as {
    tenant_id: string;
    tenants: { name: string } | null;
  }[];
  return rows.map((r) => ({ id: r.tenant_id, name: r.tenants?.name ?? 'Salão' }));
}

/** Aceita o convite pendente para o e-mail da pessoa, se houver. Devolve o salão novo. */
export async function acceptInvite(): Promise<string | null> {
  const r = await supabase.rpc('accept_invite');
  return r.error ? null : ((r.data as string | null) ?? null);
}

/**
 * Resumo que muda quando qualquer dado do salão muda. null = sem acesso ao salão.
 * undefined = o banco ainda não tem a função (migração de 23/12/2026).
 */
export async function tenantVersion(tenantId: string): Promise<string | null | undefined> {
  const r = await supabase.rpc('tenant_version', { t: tenantId });
  if (r.error && /PGRST202|42883/.test(r.error.code ?? '')) return undefined;
  return check(r) as string | null;
}

/** O banco devolve o erro do código (em vez de falhar) para conseguir contar as tentativas. */
function codeResult(res: Parameters<typeof check>[0]) {
  const r = check(res) as { error?: string; until: string; tenant: string };
  if (r.error) throw new RemoteError(r.error);
  return r;
}

export async function createStore(storeName: string, ownerName: string, code: string): Promise<string> {
  return codeResult(await supabase.rpc('create_store_with_code', { store_name: storeName, owner_name: ownerName, code_text: code })).tenant;
}

/** Ativa um código num salão que já existe. Devolve a nova validade. */
export async function redeemCode(tenantId: string, code: string): Promise<string> {
  return codeResult(await supabase.rpc('activate_code', { t: tenantId, code_text: code })).until;
}

export async function isAdmin(): Promise<boolean> {
  const r = await supabase.rpc('is_app_admin');
  return !r.error && r.data === true;
}

export async function adminCreateCode(plan: PlanId, seats: number, days: number, note: string): Promise<string> {
  return check(await supabase.rpc('admin_create_code', { plan_name: plan, seat_count: seats, days_valid: days, note_text: note })) as string;
}

export async function adminCancelCode(code: string) {
  check(await supabase.rpc('admin_cancel_code', { code_text: code }));
}

export async function adminCodes(): Promise<ActivationCode[]> {
  const rows = check(await supabase.from('activation_codes').select('code, plan, seats, days, note, created_at, redeemed_at, tenant_id').order('created_at', { ascending: false }).limit(200)) as unknown as {
    code: string; plan: PlanId; seats: number; days: number; note: string; created_at: string; redeemed_at: string | null; tenant_id: string | null;
  }[];
  return rows.map((r) => ({ code: r.code, plan: r.plan, seats: r.seats, days: r.days, note: r.note, createdAt: r.created_at, redeemedAt: r.redeemed_at, tenantId: r.tenant_id }));
}

export async function adminTenants(): Promise<AdminTenant[]> {
  const rows = check(await supabase.rpc('admin_tenants')) as unknown as {
    id: string; name: string; owner_email: string | null; plan: PlanId; seats: number; used: number; paid_until: string | null; created_at: string; active: boolean | null; trial?: boolean | null;
  }[];
  return rows.map((r) => ({ id: r.id, name: r.name, ownerEmail: r.owner_email, plan: r.plan, seats: r.seats, used: r.used, paidUntil: r.paid_until, createdAt: r.created_at, active: r.active !== false, trial: r.trial === true }));
}

type AppConfigRow = {
  price_individual: number; price_team_base: number; price_team_extra: number;
  trial_enabled: boolean; trial_days: number; trial_plan: PlanId; trial_seats: number;
  seller_name: string; seller_whatsapp: string; payment_info: string;
  // Da migração de pagamentos (24/12/2026): antes dela não vêm.
  pay_enabled?: boolean; pay_pix?: boolean; pay_card?: boolean;
} & Partial<Record<`price_${'individual' | 'team_base' | 'team_extra'}_${LongCycle}` | `discount_${PlanCycle}`, number | null>>;

const LONG_CYCLES: LongCycle[] = ['quarter', 'semester', 'year'];

/** Configurações do sistema. Antes da migração (tabela não existe) devolve null. */
export async function loadAppConfig(): Promise<AppConfig | null> {
  const r = await supabase.from('app_config').select('*').maybeSingle();
  if (r.error || !r.data) return null;
  const c = r.data as AppConfigRow;
  const prices = { individual: c.price_individual, equipeBase: c.price_team_base, equipeExtraPerson: c.price_team_extra };
  const start = defaultCyclePrices(prices);
  const cyclePrices = { ...start };
  for (const k of LONG_CYCLES) {
    cyclePrices[k] = {
      individual: c[`price_individual_${k}`] ?? start[k].individual,
      equipeBase: c[`price_team_base_${k}`] ?? start[k].equipeBase,
      equipeExtraPerson: c[`price_team_extra_${k}`] ?? start[k].equipeExtraPerson,
    };
  }
  return {
    prices,
    cyclePrices,
    discounts: { month: c.discount_month ?? 0, quarter: c.discount_quarter ?? 0, semester: c.discount_semester ?? 0, year: c.discount_year ?? 0 },
    payEnabled: c.pay_enabled === true,
    payPix: c.pay_pix !== false,
    payCard: c.pay_card !== false,
    trialEnabled: c.trial_enabled,
    trialDays: c.trial_days,
    trialPlan: c.trial_plan,
    trialSeats: c.trial_seats,
    sellerName: c.seller_name,
    sellerWhatsapp: c.seller_whatsapp,
    paymentInfo: c.payment_info,
  };
}

export async function adminUpdateConfig(c: AppConfig) {
  check(
    await supabase.rpc('admin_update_config', {
      cfg: {
        price_individual: c.prices.individual,
        price_team_base: c.prices.equipeBase,
        price_team_extra: c.prices.equipeExtraPerson,
        trial_enabled: c.trialEnabled,
        trial_days: c.trialDays,
        trial_plan: c.trialPlan,
        trial_seats: c.trialSeats,
        seller_name: c.sellerName,
        seller_whatsapp: c.sellerWhatsapp,
        payment_info: c.paymentInfo,
        pay_enabled: c.payEnabled,
        pay_pix: c.payPix,
        pay_card: c.payCard,
        ...Object.fromEntries(
          LONG_CYCLES.flatMap((k) => [
            [`price_individual_${k}`, c.cyclePrices[k].individual],
            [`price_team_base_${k}`, c.cyclePrices[k].equipeBase],
            [`price_team_extra_${k}`, c.cyclePrices[k].equipeExtraPerson],
          ]),
        ),
        ...Object.fromEntries(CYCLES.map((k) => [`discount_${k}`, c.discounts[k]])),
      },
    }),
  );
}

/** Esta conta ainda pode abrir um salão em teste grátis? */
export async function trialAvailable(): Promise<boolean> {
  const r = await supabase.rpc('trial_available');
  return !r.error && r.data === true;
}

export async function createTrialStore(storeName: string, ownerName: string): Promise<string> {
  return check(await supabase.rpc('create_trial_tenant', { store_name: storeName, owner_name: ownerName })) as string;
}

/** Cria o salão sem plano: o app abre só a tela de pagamento até o Mercado Pago confirmar. */
export async function createUnpaidStore(storeName: string, ownerName: string): Promise<string> {
  return check(await supabase.rpc('create_unpaid_tenant', { store_name: storeName, owner_name: ownerName })) as string;
}

/** Salão que ainda não pagou nada pode trocar para o teste grátis? */
export async function trialAvailableFor(tenantId: string): Promise<boolean> {
  const r = await supabase.rpc('trial_available_for', { t: tenantId });
  return !r.error && r.data === true;
}

export async function startTrialFor(tenantId: string) {
  check(await supabase.rpc('start_trial_for', { t: tenantId }));
}

/** Pedidos e pagamentos do plano de um salão (a dona vê os dela, o administrador vê todos). */
export async function loadBilling(tenantId: string): Promise<Billing> {
  const [o, p] = await Promise.all([
    supabase.from('plan_orders').select('id, plan, seats, method, cycle, recurring, amount_cents, status, checkout_url, created_at').eq('tenant_id', tenantId).order('created_at', { ascending: false }).limit(50),
    supabase.from('plan_payments').select('mp_payment_id, order_id, amount_cents, status, credited, held, created_at').eq('tenant_id', tenantId).order('created_at', { ascending: false }).limit(50),
  ]);
  const orders = check(o) as unknown as {
    id: string; plan: PlanId; seats: number; method: PayMethod; cycle: PlanCycle; recurring: boolean; amount_cents: number; status: PlanOrder['status']; checkout_url: string | null; created_at: string;
  }[];
  const payments = check(p) as unknown as {
    mp_payment_id: string; order_id: string; amount_cents: number; status: string; credited: string | null; held: 'amount' | 'seats' | null; created_at: string;
  }[];
  return {
    orders: orders.map((r) => ({ id: r.id, plan: r.plan, seats: r.seats, method: r.method, cycle: r.cycle, recurring: r.recurring, amountInCents: r.amount_cents, status: r.status, checkoutUrl: r.checkout_url, createdAt: r.created_at })),
    payments: payments.map((r) => ({ id: r.mp_payment_id, orderId: r.order_id, amountInCents: r.amount_cents, status: r.status, credited: r.credited !== null, held: r.held, createdAt: r.created_at })),
  };
}

/** Chama a função "pagamento" do servidor, que fala com o Mercado Pago. */
async function payment<T>(body: object): Promise<T> {
  const r = await supabase.functions.invoke('pagamento', { body });
  if (!r.error) return r.data as T;
  const res = (r.error as { context?: unknown }).context;
  const data = res instanceof Response ? await res.json().catch(() => null) : null;
  throw new RemoteError(typeof data?.error === 'string' ? data.error : 'Não deu para falar com o pagamento agora. Confira a internet e tente de novo.');
}

export interface PaymentChoice {
  plan: PlanId;
  seats: number;
  cycle: PlanCycle;
  method: PayMethod;
  /** E-mail da conta do Mercado Pago (assinatura no cartão). */
  email?: string;
}

/** Abre a cobrança e devolve o endereço da página de pagamento. */
export async function startPayment(tenantId: string, c: PaymentChoice): Promise<{ orderId: string; url: string }> {
  return payment({ action: 'start', tenantId, ...c });
}

export async function checkPayment(orderId: string) {
  await payment({ action: 'check', orderId });
}

export async function cancelSubscription(orderId: string) {
  await payment({ action: 'cancel', orderId });
}

/** Soma dias à validade do salão. Devolve a nova validade. */
export async function adminRenew(tenantId: string, days: number): Promise<string> {
  return check(await supabase.rpc('admin_renew', { t: tenantId, days_valid: days })) as string;
}

export async function adminSetPlan(tenantId: string, plan: PlanId, seats: number) {
  check(await supabase.rpc('admin_set_plan', { t: tenantId, plan_name: plan, seat_count: seats }));
}

export async function adminSetActive(tenantId: string, active: boolean, reason: string) {
  check(await supabase.rpc('admin_set_active', { t: tenantId, is_active: active, reason }));
}

export async function adminTenantEvents(tenantId: string): Promise<PlanEvent[]> {
  const rows = check(await supabase.from('plan_events').select('id, kind, detail, created_at').eq('tenant_id', tenantId).order('created_at', { ascending: false }).limit(100)) as unknown as {
    id: string; kind: PlanEvent['kind']; detail: string; created_at: string;
  }[];
  return rows.map((r) => ({ id: r.id, kind: r.kind, detail: r.detail, createdAt: r.created_at }));
}

/** Entradas do administrador e ações do painel, as mais novas primeiro. */
export async function adminSecurityEvents(): Promise<SecurityEvent[]> {
  const rows = check(await supabase.rpc('admin_security_events')) as unknown as {
    id: string; kind: string; detail: string; device: string | null; ip: string | null; created_at: string; mine: boolean;
  }[];
  return rows.map((r) => ({ id: r.id, kind: r.kind, detail: r.detail, device: r.device, ip: r.ip, createdAt: r.created_at, mine: r.mine }));
}

export async function createInvite(i: Omit<Invite, 'id' | 'createdAt'> & { id: string }) {
  check(
    await supabase.from('tenant_invites').insert({
      id: i.id,
      tenant_id: i.tenantId,
      email: i.email,
      professional_id: i.professionalId ?? null,
      agenda_access: i.agendaAccess,
      finance_access: i.financeAccess,
      clients_access: i.clientsAccess,
    }),
  );
}

export async function deleteInvite(id: string) {
  await deleteRow('tenant_invites', id);
}

export async function updateMember(before: Member, after: Member) {
  const row = (m: Member) => ({ agenda_access: m.agendaAccess, finance_access: m.financeAccess, clients_access: m.clientsAccess, professional_id: m.professionalId ?? null });
  const patch = changedColumns(row(before), row(after));
  if (!Object.keys(patch).length) return;
  saved(await supabase.from('tenant_members').update(patch).eq('tenant_id', after.tenantId).eq('user_id', after.userId).select('user_id'));
}

export async function deleteMember(tenantId: string, userId: string) {
  check(await supabase.from('tenant_members').delete().eq('tenant_id', tenantId).eq('user_id', userId));
}

const LOGO_BUCKET = 'logos';

function logoUrl(path: string | null, version: string): string | undefined {
  if (!path) return undefined;
  return `${supabase.storage.from(LOGO_BUCKET).getPublicUrl(path).data.publicUrl}?v=${encodeURIComponent(version)}`;
}

const PAGE = 1000;
type PageResult = PromiseLike<{ data: unknown; error: { message: string; code?: string } | null; count?: number | null }>;

/**
 * Baixa todas as linhas, em páginas: o Supabase corta cada resposta em 1000 linhas sem avisar.
 * A consulta precisa pedir `count: 'exact'` e ter uma ordem fixa.
 */
async function allRows<T extends { id: string }>(query: (from: number, to: number) => PageResult): Promise<T[]> {
  const first = await query(0, PAGE - 1);
  const rows = (check(first) as T[] | null) ?? [];
  const total = first.count ?? rows.length;
  // O tamanho da página é o que o servidor realmente devolveu (o limite dele pode ser menor).
  const size = rows.length;
  if (size === 0 || size >= total) return rows;
  const starts: number[] = [];
  for (let from = size; from < total; from += size) starts.push(from);
  const rest = await Promise.all(starts.map((from) => query(from, from + size - 1)));
  // Se entrou uma linha nova no meio do caminho, a mesma linha pode vir em duas páginas.
  return mergeById(rows, rest.flatMap((r) => (check(r) as T[] | null) ?? []));
}

const CLIENT_COLUMNS = '*, client_sensitive_notes(sensitivities)';
const APPOINTMENT_COLUMNS = '*, appointment_status_history(from_status, to_status, changed_at)';

/**
 * Horários com os valores que a pessoa pode ver (os outros vêm vazios).
 * Antes da migração 20261223010000 a função não existe: lê direto da tabela, como antes.
 */
async function appointmentRows(tenantId: string, since: string | null): Promise<AppointmentRow[]> {
  try {
    return await allRows<AppointmentRow>((from, to) =>
      supabase
        .rpc('visible_appointments', since ? { t: tenantId, since } : { t: tenantId }, { count: 'exact' })
        .select(APPOINTMENT_COLUMNS)
        .order('created_at')
        .order('id')
        .order('changed_at', { referencedTable: 'appointment_status_history' })
        .range(from, to),
    );
  } catch (err) {
    if (!(err instanceof RemoteError) || !/PGRST202|42883/.test(err.code ?? '')) throw err;
  }
  return allRows<AppointmentRow>((from, to) => {
    const q = supabase.from('appointments').select(APPOINTMENT_COLUMNS, { count: 'exact' }).eq('tenant_id', tenantId);
    return (since ? q.gte('updated_at', since) : q)
      .order('created_at')
      .order('id')
      .order('changed_at', { referencedTable: 'appointment_status_history' })
      .range(from, to);
  });
}

/** Folga ao buscar só o que mudou: gravações que estavam no meio do caminho na última vez. */
const OVERLAP_MS = 5 * 60_000;

/** O que decide quais valores a pessoa vê. */
const accessOf = (m: Member) => [m.role, m.agendaAccess, m.financeAccess, m.professionalId ?? null];

function newest(list: { updatedAt: string }[]): number {
  return list.reduce((max, x) => Math.max(max, new Date(x.updatedAt).getTime() || 0), 0);
}

/**
 * Baixa os dados do salão, no mesmo formato que o app usa no modo demonstração.
 * Com `base` (o que o aparelho já tinha do servidor), clientes e atendimentos vêm só os que mudaram.
 * Se a contagem não bater no fim (algo foi apagado, ou a permissão mudou), baixa tudo.
 */
export async function loadTenant(tenantId: string, userId: string, version: number, base?: DbState | null): Promise<DbState> {
  const since = (list: { updatedAt: string }[]) => {
    const t = base ? newest(list) : 0;
    return t ? new Date(t - OVERLAP_MS).toISOString() : null;
  };
  const clientsSince = since(base?.clients ?? []);
  const appointmentsSince = since(base?.appointments ?? []);
  const countOf = async (table: string) => {
    const r = await supabase.from(table).select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId);
    if (r.error) throw new RemoteError(r.error.message, r.error.code || SERVER_ERROR_CODE);
    return r.count ?? 0;
  };
  const [tenant, settings, profile, professionals, services, clientRows, changedRows, blocks, expenseRows, members, invites, recurring, clientCount, appointmentCount] = await Promise.all([
    // '*': funciona antes e depois da migração do teste grátis (coluna trial).
    supabase.from('tenants').select('*').eq('id', tenantId).single(),
    supabase.from('tenant_settings').select('*').eq('tenant_id', tenantId).single(),
    supabase.from('profiles').select('full_name').eq('id', userId).maybeSingle(),
    supabase.from('professionals').select('id, tenant_id, name, active, specialties, color').eq('tenant_id', tenantId).order('created_at'),
    supabase.from('services').select('*').eq('tenant_id', tenantId).order('created_at'),
    allRows<ClientRow>((from, to) => {
      const q = supabase.from('clients').select(CLIENT_COLUMNS, { count: 'exact' }).eq('tenant_id', tenantId);
      return (clientsSince ? q.gte('updated_at', clientsSince) : q).order('created_at').order('id').range(from, to);
    }),
    appointmentRows(tenantId, appointmentsSince),
    allRows<TimeBlockRow>((from, to) => supabase.from('time_blocks').select('*', { count: 'exact' }).eq('tenant_id', tenantId).order('start_at').order('id').range(from, to)),
    allRows<ExpenseRow>((from, to) => supabase.from('expenses').select('*', { count: 'exact' }).eq('tenant_id', tenantId).order('created_at').order('id').range(from, to)),
    supabase.from('tenant_members').select('*, professionals(name)').eq('tenant_id', tenantId),
    // Só a dona enxerga os convites (para as outras volta vazio).
    supabase.from('tenant_invites').select('*').eq('tenant_id', tenantId).is('accepted_at', null).order('created_at'),
    supabase.from('recurring_blocks').select('*').eq('tenant_id', tenantId).order('start_time'),
    clientsSince ? countOf('clients') : null,
    appointmentsSince ? countOf('appointments') : null,
  ]);
  const t = check(tenant);
  const s = check(settings) as TenantSettingsRow;
  const ownerName = (check(profile) as { full_name: string } | null)?.full_name || 'Minha conta';
  const pros = (check(professionals) as ProfessionalRow[]).map(professionalFromRow);
  const clients = mergeById(clientsSince ? (base?.clients ?? []) : [], clientRows.map(clientFromRow));
  const changed = changedRows.map((r) => appointmentFromRow(r));
  const merged = mergeById(appointmentsSince ? (base?.appointments ?? []) : [], changed);
  const memberRows = check(members) as unknown as MemberRow[];
  // A dona mudou a permissão desta pessoa: os valores que já estavam no aparelho podem ter que sumir ou aparecer.
  const now = memberRows.find((m) => m.user_id === userId);
  const was = base?.members?.find((m) => m.userId === userId);
  const accessChanged = !!base && (!now || !was || JSON.stringify(accessOf(memberFromRow(now, ''))) !== JSON.stringify(accessOf(was)));
  if (accessChanged || (clientCount !== null && clientCount !== clients.length) || (appointmentCount !== null && appointmentCount !== merged.length)) {
    return loadTenant(tenantId, userId, version);
  }
  // Os nomes vêm das listas: se a cliente ou a profissional mudou de nome, muda em todos os horários.
  const clientName = new Map(clients.map((c) => [c.id, c.fullName]));
  const proName = new Map(pros.map((p) => [p.id, p.name]));
  const appointments = merged.map((a) => ({ ...a, clientName: clientName.get(a.clientId) ?? HIDDEN_CLIENT, professionalName: proName.get(a.professionalId) ?? a.professionalName }));
  return {
    version,
    tenants: [{ id: t.id, name: t.name, active: t.active, plan: t.plan, seats: t.seats, paidUntil: t.paid_until, trial: t.trial === true }],
    settings: [settingsFromRow(s, ownerName, logoUrl(s.logo_path, s.updated_at))],
    professionals: pros,
    services: (check(services) as ServiceRow[]).map(serviceFromRow),
    clients,
    appointments,
    blocks: blocks.map(blockFromRow),
    expenses: expenseRows.map(expenseFromRow),
    // Antes de rodar a migração dos horários fixos a tabela não existe: segue sem eles.
    recurringBlocks: recurring.error ? [] : ((recurring.data ?? []) as RecurringBlockRow[]).map(recurringFromRow),
    alerts: [],
    members: memberRows.map((m) => memberFromRow(m, m.user_id === userId ? ownerName : 'Pessoa da equipe')),
    invites: (check(invites) as InviteRow[]).map(inviteFromRow),
  };
}

// Gravações -----------------------------------------------------------------

/** Horário novo. */
export async function saveAppointment(a: Appointment) {
  check(await supabase.from('appointments').insert(appointmentToRow(a)));
}

/**
 * Alteração de um horário que já existe. Manda só o que mudou e só grava se o status no servidor
 * ainda for o que a pessoa estava vendo: um aparelho desatualizado não desfaz o que outro já fez.
 */
export async function updateAppointment(before: Appointment, after: Appointment) {
  const { source: _s, ...patch } = changedColumns(appointmentToRow(before), appointmentToRow(after));
  if (!Object.keys(patch).length) return;
  const res = await supabase.from('appointments').update(patch).eq('id', after.id).eq('tenant_id', after.tenantId).eq('status', before.status).select('id');
  if (!res.error && !res.data.length) throw new RemoteError('Este horário foi alterado em outro aparelho, ou você não tem mais permissão para mudar. Confira como ele está agora.', NOT_SAVED_CODE);
  check(res);
}

/** LGPD: apaga nome, telefone e observações da cliente. Os atendimentos ficam anônimos. */
export async function anonymizeClient(clientId: string) {
  check(await supabase.rpc('anonymize_client', { client: clientId }));
}

async function saveSensitivities(c: Client) {
  check(await supabase.from('client_sensitive_notes').upsert({ client_id: c.id, tenant_id: c.tenantId, sensitivities: c.sensitivities ?? '' }));
}

/** `before` vazio = cliente nova. */
export async function saveClient(before: Client | null, after: Client) {
  if (!before) check(await supabase.from('clients').insert(clientToRow(after)));
  else await updateRow('clients', after.id, clientToRow(before), clientToRow(after));
  if ((before?.sensitivities ?? '') !== (after.sensitivities ?? '')) await saveSensitivities(after);
}

export async function saveServiceRow(before: Service | null, after: Service) {
  if (!before) check(await supabase.from('services').insert(serviceToRow(after)));
  else await updateRow('services', after.id, serviceToRow(before), serviceToRow(after));
}

export async function saveProfessionalRow(before: Professional | null, after: Professional) {
  if (!before) check(await supabase.from('professionals').insert(professionalToRow(after)));
  else await updateRow('professionals', after.id, professionalToRow(before), professionalToRow(after));
}

export async function insertBlock(b: TimeBlock) {
  check(await supabase.from('time_blocks').insert({ id: b.id, ...blockToRow(b) }));
}

export async function saveRecurringBlock(before: RecurringBlock | null, after: RecurringBlock) {
  if (!before) check(await supabase.from('recurring_blocks').insert(recurringToRow(after)));
  else await updateRow('recurring_blocks', after.id, recurringToRow(before), recurringToRow(after));
}

async function deleteRow(table: string, id: string) {
  await removed(table, id, await supabase.from(table).delete().eq('id', id).select('id'));
}
export const deleteRecurringBlock = (id: string) => deleteRow('recurring_blocks', id);
export const deleteBlock = (id: string) => deleteRow('time_blocks', id);
export const deleteExpense = (id: string) => deleteRow('expenses', id);

export async function saveExpenseRow(before: Expense | null, after: Expense) {
  if (!before) check(await supabase.from('expenses').insert(expenseToRow(after)));
  else await updateRow('expenses', after.id, expenseToRow(before), expenseToRow(after));
}

function base64ToBytes(b64: string): Uint8Array {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const clean = b64.replace(/[^A-Za-z0-9+/]/g, '');
  const bytes = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let p = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const n = (chars.indexOf(clean[i]) << 18) | (chars.indexOf(clean[i + 1]) << 12) | ((chars.indexOf(clean[i + 2]) & 63) << 6) | (chars.indexOf(clean[i + 3]) & 63);
    bytes[p++] = (n >> 16) & 255;
    if (clean[i + 2] !== undefined) bytes[p++] = (n >> 8) & 255;
    if (clean[i + 3] !== undefined) bytes[p++] = n & 255;
  }
  return bytes.slice(0, p);
}

/**
 * Grava as configurações que mudaram. A logo vai para o Storage (bucket "logos") e o nome da dona para profiles.
 * Devolve a URL nova da logo quando ela muda.
 */
export async function saveSettings(before: StoreSettings, s: StoreSettings, userId: string, changed: { logo: boolean; ownerName: boolean }): Promise<string | undefined | null> {
  let logoPath: string | null | undefined;
  let newLogoUrl: string | undefined | null = null;
  if (changed.logo) {
    const path = `${s.tenantId}/logo.jpg`;
    if (s.logoUri?.startsWith('data:')) {
      const [meta, data] = s.logoUri.split(',');
      const contentType = /data:([^;]+)/.exec(meta)?.[1] ?? 'image/jpeg';
      check(await supabase.storage.from(LOGO_BUCKET).upload(path, base64ToBytes(data ?? ''), { contentType, upsert: true }));
      logoPath = path;
      newLogoUrl = logoUrl(path, new Date().toISOString());
    } else if (!s.logoUri) {
      await supabase.storage.from(LOGO_BUCKET).remove([path]);
      logoPath = null;
      newLogoUrl = undefined;
    }
  }
  const patch = { ...changedColumns(settingsToRow(before), settingsToRow(s)), ...(logoPath !== undefined ? { logo_path: logoPath, updated_at: new Date().toISOString() } : {}) };
  if (Object.keys(patch).length) saved(await supabase.from('tenant_settings').update(patch).eq('tenant_id', s.tenantId).select('tenant_id'));
  if (changed.ownerName) check(await supabase.from('profiles').upsert({ id: userId, full_name: s.ownerName }));
  return newLogoUrl;
}

// Agendamento pela cliente com link ------------------------------------------------

/** Grava o final do link (se já existir em outro salão, a função põe -2, -3...). Devolve o que ficou. */
export async function setBookingSlug(tenantId: string, wanted: string): Promise<string> {
  return check(await supabase.rpc('set_booking_slug', { t: tenantId, wanted })) as string;
}

/** Página do link. null = link desligado, inexistente ou salão com plano parado. */
export async function publicBookingPage(slug: string): Promise<PublicBookingPage | null> {
  const r = check(await supabase.rpc('public_booking_page', { slug })) as null | {
    store_name: string; tagline: string; logo_path: string | null; updated_at: string; working_weekdays: number[]; max_days: number; timezone?: string; auto_confirm: boolean;
    services: { id: string; name: string; duration_minutes: number; price_cents: number; description: string | null }[];
    professionals: { id: string; name: string }[];
  };
  if (!r) return null;
  return {
    storeName: r.store_name,
    tagline: r.tagline,
    logoUrl: logoUrl(r.logo_path, r.updated_at),
    workingWeekdays: r.working_weekdays,
    maxDays: r.max_days,
    timezone: r.timezone ?? 'America/Sao_Paulo',
    autoConfirm: r.auto_confirm,
    services: r.services.map((v) => ({ id: v.id, name: v.name, durationMinutes: v.duration_minutes, priceInCents: v.price_cents, description: v.description ?? undefined })),
    professionals: r.professionals,
  };
}

export async function publicBookingSlots(slug: string, serviceId: string, professionalId: string | null, day: string): Promise<{ startAt: string; professionalId: string }[]> {
  const rows = check(await supabase.rpc('public_booking_slots', { slug, service: serviceId, professional: professionalId, day })) as { start_at: string; professional_id: string }[];
  return rows.map((r) => ({ startAt: new Date(r.start_at).toISOString(), professionalId: r.professional_id }));
}

export async function publicBook(input: { slug: string; serviceId: string; professionalId: string | null; startAt: string; fullName: string; phone: string; notes: string }): Promise<PublicBookingResult> {
  const r = check(
    await supabase.rpc('public_book', {
      slug: input.slug,
      service: input.serviceId,
      professional: input.professionalId,
      start_at: input.startAt,
      full_name: input.fullName,
      phone: input.phone,
      notes: input.notes,
    }),
  ) as { id: string; start_at: string; service_name: string; professional_name: string; price_cents: number; status: AppointmentStatus; store_name: string };
  return { id: r.id, startAt: r.start_at, serviceName: r.service_name, professionalName: r.professional_name, priceInCents: r.price_cents, status: r.status, storeName: r.store_name };
}

// Termos e privacidade (LGPD) ------------------------------------------------------

export interface LegalAcceptance {
  termsVersion: string;
  privacyVersion: string;
  acceptedAt: string;
}

/** Último aceite da pessoa logada. null = nunca aceitou. undefined = não deu para saber (ex.: migração ainda não rodou). */
export async function myLegalAcceptance(): Promise<LegalAcceptance | null | undefined> {
  const r = await supabase.rpc('my_legal_acceptance');
  if (r.error) return undefined;
  const row = (r.data as { terms_version: string; privacy_version: string; accepted_at: string }[] | null)?.[0];
  return row ? { termsVersion: row.terms_version, privacyVersion: row.privacy_version, acceptedAt: row.accepted_at } : null;
}

export async function acceptLegal(termsVersion: string, privacyVersion: string, platform: string, userAgent: string): Promise<string> {
  return check(await supabase.rpc('accept_legal', { terms_v: termsVersion, privacy_v: privacyVersion, platform_text: platform, agent_text: userAgent })) as string;
}

/** Quem responde pela privacidade. Abre sem login (páginas públicas). */
export async function publicLegalInfo(): Promise<LegalInfo | null> {
  const r = await supabase.rpc('public_legal_info');
  const row = (r.data as { legal_name: string; legal_document: string; privacy_email: string; seller_whatsapp: string }[] | null)?.[0];
  if (r.error || !row) return null;
  return { legalName: row.legal_name, legalDocument: row.legal_document, privacyEmail: row.privacy_email, sellerWhatsapp: row.seller_whatsapp };
}

export async function adminUpdateLegal(info: Pick<LegalInfo, 'legalName' | 'legalDocument' | 'privacyEmail'>) {
  check(await supabase.rpc('admin_update_legal', { cfg: { legal_name: info.legalName, legal_document: info.legalDocument, privacy_email: info.privacyEmail } }));
}

// Legenda dos posts (IA) -------------------------------------------------------------

export interface AiUsage {
  used: number;
  limit: number;
}

/** Quantas legendas o salão já gerou hoje. null = não deu para saber (ex.: migração ainda não rodou). */
export async function captionUsage(tenantId: string): Promise<AiUsage | null> {
  const r = await supabase.rpc('ai_usage_today', { tenant: tenantId, kind: 'legenda' });
  return r.error ? null : (r.data as AiUsage);
}

/** Pede a legenda para a função gerar-legenda (Groq). */
export async function generateCaption(tenantId: string, input: CaptionRequest): Promise<AiUsage & { caption: string }> {
  const r = await supabase.functions.invoke('gerar-legenda', { body: { tenantId, ...input } });
  if (!r.error) return r.data as AiUsage & { caption: string };
  // Nos erros da função, a frase para mostrar vem no corpo da resposta.
  const res = (r.error as { context?: unknown }).context;
  const body = res instanceof Response ? await res.json().catch(() => null) : null;
  throw new RemoteError(typeof body?.error === 'string' ? body.error : 'Não deu para gerar a legenda agora. Você pode usar o texto abaixo ou tentar de novo.');
}
