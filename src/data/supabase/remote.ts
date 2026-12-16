// Leitura e gravação no Supabase. A camada de dados (store.tsx) chama estas funções
// quando a pessoa entra com uma conta de verdade (e-mail e senha).
import type { Appointment, Client, DbState, Expense, Professional, Service, StoreSettings, TimeBlock } from '@/lib/types';
import { supabase } from './client';
import {
  appointmentFromRow,
  appointmentToRow,
  blockFromRow,
  blockToRow,
  clientFromRow,
  clientToRow,
  expenseFromRow,
  expenseToRow,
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
export async function myTenantId(userId: string): Promise<string | null> {
  const rows = check(await supabase.from('tenant_members').select('tenant_id').eq('user_id', userId).order('created_at').limit(1));
  return rows[0]?.tenant_id ?? null;
}

export async function createStore(storeName: string, ownerName: string): Promise<string> {
  return check(await supabase.rpc('create_tenant', { store_name: storeName, owner_name: ownerName })) as string;
}

const LOGO_BUCKET = 'logos';

function logoUrl(path: string | null, version: string): string | undefined {
  if (!path) return undefined;
  return `${supabase.storage.from(LOGO_BUCKET).getPublicUrl(path).data.publicUrl}?v=${encodeURIComponent(version)}`;
}

/** Baixa tudo da loja e monta o mesmo formato que o app usa no modo demonstração. */
export async function loadTenant(tenantId: string, userId: string, version: number): Promise<DbState> {
  const [tenant, settings, profile, professionals, services, clients, appointments, blocks, expenses] = await Promise.all([
    supabase.from('tenants').select('id, name, active').eq('id', tenantId).single(),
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
  ]);
  const t = check(tenant);
  const s = check(settings) as TenantSettingsRow;
  const ownerName = (check(profile) as { full_name: string } | null)?.full_name || 'Minha conta';
  return {
    version,
    tenants: [{ id: t.id, name: t.name, active: t.active }],
    settings: [settingsFromRow(s, ownerName, logoUrl(s.logo_path, s.updated_at))],
    professionals: (check(professionals) as ProfessionalRow[]).map(professionalFromRow),
    services: (check(services) as ServiceRow[]).map(serviceFromRow),
    clients: (check(clients) as ClientRow[]).map(clientFromRow),
    appointments: (check(appointments) as AppointmentRow[]).map(appointmentFromRow),
    blocks: (check(blocks) as TimeBlockRow[]).map(blockFromRow),
    expenses: (check(expenses) as ExpenseRow[]).map(expenseFromRow),
    alerts: [],
  };
}

// Gravações -----------------------------------------------------------------

export async function saveAppointment(a: Appointment) {
  check(await supabase.from('appointments').upsert(appointmentToRow(a)));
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
