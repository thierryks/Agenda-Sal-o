// Leitura e gravação no Supabase. A camada de dados (store.tsx) chama estas funções
// quando a pessoa entra com uma conta de verdade (e-mail e senha).
import type { ActivationCode, AdminTenant, AppConfig, Appointment, AppointmentStatus, PlanEvent, PublicBookingPage, PublicBookingResult, Client, DbState, Expense, Invite, Member, PlanId, Professional, RecurringBlock, Service, StoreSettings, TimeBlock } from '@/lib/types';
import type { LegalInfo } from '@/lib/legal';
import type { CaptionRequest } from '@/lib/posts';
import { supabase } from './client';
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

export class RemoteError extends Error {
  constructor(
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

function check<T>(res: { data: T | null; error: { message: string; code?: string } | null }): T {
  if (res.error) {
    if (res.error.code === OVERLAP_ERROR_CODE) throw new RemoteError('Este horário acabou de ser ocupado ou bloqueado em outro aparelho.', res.error.code);
    throw new RemoteError(res.error.message, res.error.code);
  }
  return res.data as T;
}

/** Loja da pessoa logada (a primeira, se tiver mais de uma). */
/** Loja da pessoa. Sem loja, aceita o convite pendente para o e-mail dela, se houver. */
export async function myTenantId(userId: string): Promise<string | null> {
  const rows = check(await supabase.from('tenant_members').select('tenant_id').eq('user_id', userId).order('created_at').limit(1));
  if (rows[0]?.tenant_id) return rows[0].tenant_id;
  const invited = await supabase.rpc('accept_invite');
  return invited.error ? null : ((invited.data as string | null) ?? null);
}

export async function createStore(storeName: string, ownerName: string, code: string): Promise<string> {
  return check(await supabase.rpc('create_tenant_with_code', { store_name: storeName, owner_name: ownerName, code_text: code })) as string;
}

/** Ativa um código num salão que já existe. Devolve a nova validade. */
export async function redeemCode(tenantId: string, code: string): Promise<string> {
  return check(await supabase.rpc('redeem_code', { t: tenantId, code_text: code })) as string;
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
};

/** Configurações do sistema. Antes da migração (tabela não existe) devolve null. */
export async function loadAppConfig(): Promise<AppConfig | null> {
  const r = await supabase.from('app_config').select('*').maybeSingle();
  if (r.error || !r.data) return null;
  const c = r.data as AppConfigRow;
  return {
    prices: { individual: c.price_individual, equipeBase: c.price_team_base, equipeExtraPerson: c.price_team_extra },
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

export async function createInvite(i: Omit<Invite, 'id' | 'createdAt'> & { id: string }) {
  check(
    await supabase.from('tenant_invites').insert({
      id: i.id,
      tenant_id: i.tenantId,
      email: i.email,
      professional_id: i.professionalId ?? null,
      agenda_access: i.agendaAccess,
      finance_access: i.financeAccess,
    }),
  );
}

export async function deleteInvite(id: string) {
  check(await supabase.from('tenant_invites').delete().eq('id', id));
}

export async function updateMember(m: Member) {
  check(
    await supabase
      .from('tenant_members')
      .update({ agenda_access: m.agendaAccess, finance_access: m.financeAccess, professional_id: m.professionalId ?? null })
      .eq('tenant_id', m.tenantId)
      .eq('user_id', m.userId),
  );
}

export async function deleteMember(tenantId: string, userId: string) {
  check(await supabase.from('tenant_members').delete().eq('tenant_id', tenantId).eq('user_id', userId));
}

const LOGO_BUCKET = 'logos';

function logoUrl(path: string | null, version: string): string | undefined {
  if (!path) return undefined;
  return `${supabase.storage.from(LOGO_BUCKET).getPublicUrl(path).data.publicUrl}?v=${encodeURIComponent(version)}`;
}

/** Baixa tudo da loja e monta o mesmo formato que o app usa no modo demonstração. */
export async function loadTenant(tenantId: string, userId: string, version: number): Promise<DbState> {
  const [tenant, settings, profile, professionals, services, clients, appointments, blocks, expenses, members, invites, recurring] = await Promise.all([
    // '*': funciona antes e depois da migração do teste grátis (coluna trial).
    supabase.from('tenants').select('*').eq('id', tenantId).single(),
    supabase.from('tenant_settings').select('*').eq('tenant_id', tenantId).single(),
    supabase.from('profiles').select('full_name').eq('id', userId).maybeSingle(),
    supabase.from('professionals').select('id, tenant_id, name, active, specialties, color').eq('tenant_id', tenantId).order('created_at'),
    supabase.from('services').select('*').eq('tenant_id', tenantId).order('created_at'),
    supabase.from('clients').select('*, client_sensitive_notes(sensitivities)').eq('tenant_id', tenantId),
    supabase
      .from('appointments')
      .select('*, clients(full_name), professionals(name), appointment_status_history(from_status, to_status, changed_at)')
      .eq('tenant_id', tenantId)
      .order('start_at')
      .order('changed_at', { referencedTable: 'appointment_status_history' })
      .limit(5000),
    supabase.from('time_blocks').select('*').eq('tenant_id', tenantId).order('start_at'),
    supabase.from('expenses').select('*').eq('tenant_id', tenantId).order('spent_on', { ascending: false }),
    supabase.from('tenant_members').select('user_id, tenant_id, role, professional_id, agenda_access, finance_access, professionals(name)').eq('tenant_id', tenantId),
    // Só a dona enxerga os convites (para as outras volta vazio).
    supabase.from('tenant_invites').select('*').eq('tenant_id', tenantId).is('accepted_at', null).order('created_at'),
    supabase.from('recurring_blocks').select('*').eq('tenant_id', tenantId).order('start_time'),
  ]);
  const t = check(tenant);
  const s = check(settings) as TenantSettingsRow;
  const ownerName = (check(profile) as { full_name: string } | null)?.full_name || 'Minha conta';
  return {
    version,
    tenants: [{ id: t.id, name: t.name, active: t.active, plan: t.plan, seats: t.seats, paidUntil: t.paid_until, trial: t.trial === true }],
    settings: [settingsFromRow(s, ownerName, logoUrl(s.logo_path, s.updated_at))],
    professionals: (check(professionals) as ProfessionalRow[]).map(professionalFromRow),
    services: (check(services) as ServiceRow[]).map(serviceFromRow),
    clients: (check(clients) as ClientRow[]).map(clientFromRow),
    appointments: (check(appointments) as AppointmentRow[]).map(appointmentFromRow),
    blocks: (check(blocks) as TimeBlockRow[]).map(blockFromRow),
    expenses: (check(expenses) as ExpenseRow[]).map(expenseFromRow),
    // Antes de rodar a migração dos horários fixos a tabela não existe: segue sem eles.
    recurringBlocks: recurring.error ? [] : ((recurring.data ?? []) as RecurringBlockRow[]).map(recurringFromRow),
    alerts: [],
    members: (check(members) as unknown as MemberRow[]).map((m) => memberFromRow(m, m.user_id === userId ? ownerName : 'Pessoa da equipe')),
    invites: (check(invites) as InviteRow[]).map(inviteFromRow),
  };
}

// Gravações -----------------------------------------------------------------

/** Horário novo. */
export async function saveAppointment(a: Appointment) {
  check(await supabase.from('appointments').insert(appointmentToRow(a)));
}

/**
 * Alteração de um horário que já existe (status, pagamento). Usa UPDATE e não "upsert":
 * no upsert o banco confere bloqueios e limites como se fosse um horário novo.
 */
export async function updateAppointment(a: Appointment) {
  const { id: _id, tenant_id: _t, source: _s, ...row } = appointmentToRow(a);
  check(await supabase.from('appointments').update(row).eq('id', a.id).eq('tenant_id', a.tenantId));
}

/** LGPD: apaga nome, telefone e observações da cliente. Os atendimentos ficam anônimos. */
export async function anonymizeClient(clientId: string) {
  check(await supabase.rpc('anonymize_client', { client: clientId }));
}

export async function saveClient(c: Client, sensitivitiesChanged: boolean) {
  check(await supabase.from('clients').upsert(clientToRow(c)));
  if (sensitivitiesChanged) {
    check(await supabase.from('client_sensitive_notes').upsert({ client_id: c.id, tenant_id: c.tenantId, sensitivities: c.sensitivities ?? '' }));
  }
}

export async function saveServiceRow(s: Service) {
  check(await supabase.from('services').upsert(serviceToRow(s)));
}

export async function saveProfessionalRow(p: Professional) {
  check(await supabase.from('professionals').upsert(professionalToRow(p)));
}

export async function insertBlock(b: TimeBlock) {
  check(await supabase.from('time_blocks').insert({ id: b.id, ...blockToRow(b) }));
}

export async function saveRecurringBlock(b: RecurringBlock) {
  check(await supabase.from('recurring_blocks').upsert(recurringToRow(b)));
}

export async function deleteRecurringBlock(id: string) {
  check(await supabase.from('recurring_blocks').delete().eq('id', id));
}

export async function deleteBlock(id: string) {
  check(await supabase.from('time_blocks').delete().eq('id', id));
}

export async function saveExpenseRow(e: Expense) {
  check(await supabase.from('expenses').upsert(expenseToRow(e)));
}

export async function deleteExpense(id: string) {
  check(await supabase.from('expenses').delete().eq('id', id));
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
 * Grava as configurações. A logo vai para o Storage (bucket "logos") e o nome da dona para profiles.
 * Devolve a URL nova da logo quando ela muda.
 */
export async function saveSettings(s: StoreSettings, userId: string, changed: { logo: boolean; ownerName: boolean }): Promise<string | undefined | null> {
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
  check(await supabase.from('tenant_settings').update({ ...settingsToRow(s), ...(logoPath !== undefined ? { logo_path: logoPath } : {}) }).eq('tenant_id', s.tenantId));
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
    store_name: string; tagline: string; logo_path: string | null; updated_at: string; working_weekdays: number[]; max_days: number; auto_confirm: boolean;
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

/** Horários marcados pelo link depois de `sinceIso` (para avisar a dona e atualizar a agenda). */
export async function websiteBookingsSince(tenantId: string, sinceIso: string): Promise<number> {
  const r = await supabase.from('appointments').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId).eq('source', 'website').gt('created_at', sinceIso);
  return r.error ? 0 : (r.count ?? 0);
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
