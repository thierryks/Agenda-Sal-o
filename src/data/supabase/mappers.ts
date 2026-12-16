// Conversão entre os tipos do app (camelCase) e as tabelas do Supabase (snake_case).
// Ver supabase/migrations/20261216220000_init.sql. Usado quando a camada de dados
// (src/data/store.tsx) passar a ler e gravar no Supabase.
import type { Appointment, AppointmentStatus, BookingSource, Client, ClientSource, Professional, Service, ServiceCategory, StoreSettings } from '@/lib/types';

export interface ServiceRow {
  id: string;
  tenant_id: string;
  name: string;
  category: ServiceCategory;
  duration_minutes: number;
  preparation_interval_minutes: number;
  price_cents: number;
  description: string | null;
  active: boolean;
}

export interface ProfessionalRow {
  id: string;
  tenant_id: string;
  name: string;
  active: boolean;
}

export interface ClientRow {
  id: string;
  tenant_id: string;
  full_name: string;
  phone: string;
  birth_date: string | null;
  instagram: string | null;
  preferred_service_id: string | null;
  emergency_contact: string | null;
  source: ClientSource | null;
  notes: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
  /** Vem de client_sensitive_notes (join opcional). */
  client_sensitive_notes?: { sensitivities: string } | null;
}

export interface AppointmentRow {
  id: string;
  tenant_id: string;
  client_id: string;
  service_id: string;
  professional_id: string;
  start_at: string;
  end_at: string;
  status: AppointmentStatus;
  service_name: string;
  price_cents: number;
  signal_cents: number;
  notes: string | null;
  source: BookingSource;
  created_at: string;
  updated_at: string;
  /** Joins: clients(full_name), professionals(name), appointment_status_history(...) */
  clients?: { full_name: string } | null;
  professionals?: { name: string } | null;
  appointment_status_history?: { from_status: AppointmentStatus | null; to_status: AppointmentStatus; changed_at: string }[];
}

export interface TenantSettingsRow {
  tenant_id: string;
  store_name: string;
  tagline: string;
  palette_id: string;
  custom_primary: string | null;
  logo_path: string | null;
  updated_at: string;
}

const orNull = <T,>(v: T | undefined): T | null => (v === undefined ? null : v);
const orUndef = <T,>(v: T | null): T | undefined => (v === null ? undefined : v);

export const serviceFromRow = (r: ServiceRow): Service => ({
  id: r.id,
  tenantId: r.tenant_id,
  name: r.name,
  category: r.category,
  durationMinutes: r.duration_minutes,
  preparationIntervalMinutes: r.preparation_interval_minutes,
  priceInCents: r.price_cents,
  description: orUndef(r.description),
  active: r.active,
});

export const serviceToRow = (s: Omit<Service, 'id'> & { id?: string }): Partial<ServiceRow> => ({
  ...(s.id ? { id: s.id } : {}),
  tenant_id: s.tenantId,
  name: s.name,
  category: s.category,
  duration_minutes: s.durationMinutes,
  preparation_interval_minutes: s.preparationIntervalMinutes,
  price_cents: s.priceInCents,
  description: orNull(s.description),
  active: s.active,
});

export const professionalFromRow = (r: ProfessionalRow): Professional => ({ id: r.id, tenantId: r.tenant_id, name: r.name, active: r.active });

export const clientFromRow = (r: ClientRow): Client => ({
  id: r.id,
  tenantId: r.tenant_id,
  fullName: r.full_name,
  phone: r.phone,
  birthDate: orUndef(r.birth_date),
  instagram: orUndef(r.instagram),
  preferredService: orUndef(r.preferred_service_id),
  emergencyContact: orUndef(r.emergency_contact),
  source: orUndef(r.source),
  notes: orUndef(r.notes),
  sensitivities: r.client_sensitive_notes?.sensitivities,
  active: r.active,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

/** Alergias vão para outra tabela (client_sensitive_notes); não entram aqui. */
export const clientToRow = (c: Omit<Client, 'id' | 'createdAt' | 'updatedAt' | 'sensitivities'> & { id?: string }): Partial<ClientRow> => ({
  ...(c.id ? { id: c.id } : {}),
  tenant_id: c.tenantId,
  full_name: c.fullName,
  phone: c.phone,
  birth_date: orNull(c.birthDate),
  instagram: orNull(c.instagram),
  preferred_service_id: orNull(c.preferredService),
  emergency_contact: orNull(c.emergencyContact),
  source: orNull(c.source),
  notes: orNull(c.notes),
  active: c.active,
});

export const appointmentFromRow = (r: AppointmentRow): Appointment => ({
  id: r.id,
  tenantId: r.tenant_id,
  clientId: r.client_id,
  clientName: r.clients?.full_name ?? '',
  serviceId: r.service_id,
  serviceName: r.service_name,
  professionalId: r.professional_id,
  professionalName: r.professionals?.name ?? '',
  startAt: r.start_at,
  endAt: r.end_at,
  status: r.status,
  priceInCents: r.price_cents,
  signalInCents: r.signal_cents,
  notes: orUndef(r.notes),
  source: r.source,
  history: (r.appointment_status_history ?? []).map((h) => ({ at: h.changed_at, from: h.from_status, to: h.to_status })),
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

/** O histórico é gravado pelo banco (trigger); não é enviado. */
export const appointmentToRow = (a: Omit<Appointment, 'id' | 'clientName' | 'professionalName' | 'history' | 'createdAt' | 'updatedAt'> & { id?: string }): Partial<AppointmentRow> => ({
  ...(a.id ? { id: a.id } : {}),
  tenant_id: a.tenantId,
  client_id: a.clientId,
  service_id: a.serviceId,
  professional_id: a.professionalId,
  start_at: a.startAt,
  end_at: a.endAt,
  status: a.status,
  service_name: a.serviceName,
  price_cents: a.priceInCents,
  signal_cents: a.signalInCents,
  notes: orNull(a.notes),
  source: a.source,
});

/** `logoUrl` = URL pública do arquivo no bucket "logos"; `ownerName` vem de profiles. */
export const settingsFromRow = (r: TenantSettingsRow, ownerName: string, logoUrl?: string): StoreSettings => ({
  tenantId: r.tenant_id,
  storeName: r.store_name,
  tagline: r.tagline,
  ownerName,
  paletteId: r.palette_id,
  customPrimary: orUndef(r.custom_primary),
  logoUri: logoUrl,
  updatedAt: r.updated_at,
});

/** O Postgres rejeita horário sobreposto com este código (exclusion constraint). */
export const OVERLAP_ERROR_CODE = '23P01';
