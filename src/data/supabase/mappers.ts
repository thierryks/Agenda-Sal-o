// Conversão entre os tipos do app (camelCase) e as tabelas do Supabase (snake_case).
// Ver supabase/migrations/ (20261216220000_init.sql e 20261217000000_equipe_financeiro_bloqueios.sql). Usado quando a camada de dados
// (src/data/store.tsx) passar a ler e gravar no Supabase.
import type { AgendaAccess, Appointment, AppointmentStatus, BookingSource, Client, ClientsAccess, ClientSource, Expense, ExpenseCategory, FinanceAccess, Invite, Member, PaymentMethod, Professional, RecurringBlock, Service, ServiceCategory, Specialty, StoreSettings, TeamMode, ThemeMode, TimeBlock } from '@/lib/types';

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
  specialties: Specialty[];
  color: string;
}

export interface TimeBlockRow {
  id: string;
  tenant_id: string;
  professional_id: string | null;
  start_at: string;
  end_at: string;
  reason: string;
  created_at: string;
}

export interface RecurringBlockRow {
  id: string;
  tenant_id: string;
  professional_id: string | null;
  weekdays: number[];
  start_time: string;
  end_time: string;
  reason: string;
  active: boolean;
  created_at: string;
}

export interface ExpenseRow {
  id: string;
  tenant_id: string;
  spent_on: string;
  description: string;
  amount_cents: number;
  category: ExpenseCategory;
  created_at: string;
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
  /** Dados apagados a pedido da cliente (LGPD). Só existe depois da migração 20261219000000. */
  anonymized_at?: string | null;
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
  /** Nulo em visible_appointments = valor escondido de quem está usando. */
  price_cents: number | null;
  signal_cents: number | null;
  notes: string | null;
  source: BookingSource;
  paid_cents: number | null;
  payment_method: PaymentMethod | null;
  paid_at: string | null;
  created_at: string;
  updated_at: string;
  /** Só existe depois da migração 20261223000000. Gravado pelo banco. */
  signal_paid_at?: string | null;
  appointment_status_history?: { from_status: AppointmentStatus | null; to_status: AppointmentStatus; changed_at: string }[];
}

export interface TenantSettingsRow {
  tenant_id: string;
  store_name: string;
  tagline: string;
  palette_id: string;
  custom_primary: string | null;
  logo_path: string | null;
  custom_accent: string | null;
  custom_text: string | null;
  theme_mode: ThemeMode;
  text_scale: number;
  team_mode: TeamMode;
  main_professional_id: string | null;
  /** time do Postgres vem como "08:00:00". */
  opening_time: string;
  closing_time: string;
  working_weekdays: number[];
  slot_step_minutes: number;
  min_free_slot_minutes: number;
  maintenance_from_days: number;
  maintenance_to_days: number;
  new_client_days: number;
  confirm_destructive: boolean;
  onboarding_done: boolean;
  message_templates: Record<string, string> | null;
  pix_key: string | null;
  updated_at: string;
  booking_enabled?: boolean;
  booking_slug?: string | null;
  booking_max_days?: number;
  booking_min_hours?: number;
  booking_auto_confirm?: boolean;
  booking_service_ids?: string[] | null;
  /** Só existe depois da migração 20261223000000. */
  timezone?: string;
}

export interface MemberRow {
  user_id: string;
  tenant_id: string;
  role: 'owner' | 'staff';
  professional_id: string | null;
  agenda_access: AgendaAccess;
  finance_access: FinanceAccess;
  clients_access?: ClientsAccess;
  professionals?: { name: string } | null;
}

export interface InviteRow {
  id: string;
  tenant_id: string;
  email: string;
  professional_id: string | null;
  agenda_access: AgendaAccess;
  finance_access: FinanceAccess;
  clients_access?: ClientsAccess;
  created_at: string;
}

export const memberFromRow = (r: MemberRow, fallbackName: string): Member => ({
  userId: r.user_id,
  tenantId: r.tenant_id,
  role: r.role,
  professionalId: r.professional_id ?? undefined,
  name: r.professionals?.name || fallbackName,
  agendaAccess: r.agenda_access,
  financeAccess: r.finance_access,
  clientsAccess: r.clients_access ?? 'own',
});

export const inviteFromRow = (r: InviteRow): Invite => ({
  id: r.id,
  tenantId: r.tenant_id,
  email: r.email,
  professionalId: r.professional_id ?? undefined,
  agendaAccess: r.agenda_access,
  financeAccess: r.finance_access,
  clientsAccess: r.clients_access ?? 'own',
  createdAt: r.created_at,
});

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

export const professionalFromRow = (r: ProfessionalRow): Professional => ({ id: r.id, tenantId: r.tenant_id, name: r.name, active: r.active, specialties: r.specialties, color: r.color });

export const professionalToRow = (p: Omit<Professional, 'id'> & { id?: string }): Partial<ProfessionalRow> => ({
  ...(p.id ? { id: p.id } : {}),
  tenant_id: p.tenantId,
  name: p.name,
  active: p.active,
  specialties: p.specialties,
  color: p.color,
});

export const blockFromRow = (r: TimeBlockRow): TimeBlock => ({
  id: r.id,
  tenantId: r.tenant_id,
  professionalId: r.professional_id,
  startAt: r.start_at,
  endAt: r.end_at,
  reason: r.reason,
  createdAt: r.created_at,
});

export const blockToRow = (b: Omit<TimeBlock, 'id' | 'createdAt'>): Partial<TimeBlockRow> => ({
  tenant_id: b.tenantId,
  professional_id: b.professionalId,
  start_at: b.startAt,
  end_at: b.endAt,
  reason: b.reason,
});

export const recurringFromRow = (r: RecurringBlockRow): RecurringBlock => ({
  id: r.id,
  tenantId: r.tenant_id,
  professionalId: r.professional_id,
  weekdays: [...r.weekdays].sort(),
  startTime: r.start_time.slice(0, 5),
  endTime: r.end_time.slice(0, 5),
  reason: r.reason,
  active: r.active,
  createdAt: r.created_at,
});

export const recurringToRow = (b: RecurringBlock): Omit<RecurringBlockRow, 'created_at'> => ({
  id: b.id,
  tenant_id: b.tenantId,
  professional_id: b.professionalId,
  weekdays: b.weekdays,
  start_time: b.startTime,
  end_time: b.endTime,
  reason: b.reason,
  active: b.active,
});

export const expenseFromRow = (r: ExpenseRow): Expense => ({
  id: r.id,
  tenantId: r.tenant_id,
  date: r.spent_on,
  description: r.description,
  amountInCents: r.amount_cents,
  category: r.category,
  createdAt: r.created_at,
});

export const expenseToRow = (e: Omit<Expense, 'id' | 'createdAt'> & { id?: string }): Partial<ExpenseRow> => ({
  ...(e.id ? { id: e.id } : {}),
  tenant_id: e.tenantId,
  spent_on: e.date,
  description: e.description,
  amount_cents: e.amountInCents,
  category: e.category,
});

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
  anonymizedAt: orUndef(r.anonymized_at),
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

/** Os nomes da cliente e da profissional são preenchidos por loadTenant. */
export const appointmentFromRow = (r: AppointmentRow): Appointment => ({
  id: r.id,
  tenantId: r.tenant_id,
  clientId: r.client_id,
  clientName: '',
  serviceId: r.service_id,
  serviceName: r.service_name,
  professionalId: r.professional_id,
  professionalName: '',
  startAt: r.start_at,
  endAt: r.end_at,
  status: r.status,
  priceInCents: orUndef(r.price_cents),
  signalInCents: orUndef(r.signal_cents),
  notes: orUndef(r.notes),
  source: r.source,
  signalPaidAt: orUndef(r.signal_paid_at ?? null),
  paidInCents: orUndef(r.paid_cents),
  paymentMethod: orUndef(r.payment_method),
  paidAt: orUndef(r.paid_at),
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
  paid_cents: orNull(a.paidInCents),
  payment_method: orNull(a.paymentMethod),
  paid_at: orNull(a.paidAt),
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
  customAccent: orUndef(r.custom_accent),
  customText: orUndef(r.custom_text),
  themeMode: r.theme_mode,
  textScale: Number(r.text_scale),
  teamMode: r.team_mode,
  mainProfessionalId: orUndef(r.main_professional_id),
  openingTime: r.opening_time.slice(0, 5),
  closingTime: r.closing_time.slice(0, 5),
  workingWeekdays: r.working_weekdays,
  slotStepMinutes: r.slot_step_minutes,
  minFreeSlotMinutes: r.min_free_slot_minutes,
  maintenanceFromDays: r.maintenance_from_days,
  maintenanceToDays: r.maintenance_to_days,
  newClientDays: r.new_client_days,
  confirmDestructive: r.confirm_destructive,
  onboardingDone: r.onboarding_done ?? true,
  messageTemplates: r.message_templates ?? {},
  pixKey: r.pix_key ?? '',
  updatedAt: r.updated_at,
  bookingEnabled: r.booking_enabled,
  bookingSlug: r.booking_slug ?? undefined,
  bookingMaxDays: r.booking_max_days,
  bookingMinHours: r.booking_min_hours,
  bookingAutoConfirm: r.booking_auto_confirm,
  bookingServiceIds: r.booking_service_ids ?? [],
  timezone: r.timezone,
});

/** Logo e nome da dona são gravados à parte (Storage e profiles). */
// O endereço do link (booking_slug) fica de fora: só muda pela função set_booking_slug.
// Os campos do link só vão quando existem (antes da migração as colunas não existem).
export const settingsToRow = (s: StoreSettings): Omit<TenantSettingsRow, 'logo_path' | 'updated_at' | 'booking_slug'> => ({
  ...(s.bookingEnabled === undefined
    ? {}
    : {
        booking_enabled: s.bookingEnabled,
        booking_max_days: s.bookingMaxDays ?? 30,
        booking_min_hours: s.bookingMinHours ?? 2,
        booking_auto_confirm: s.bookingAutoConfirm ?? false,
        booking_service_ids: s.bookingServiceIds?.length ? s.bookingServiceIds : null,
      }),
  ...(s.timezone === undefined ? {} : { timezone: s.timezone }),
  tenant_id: s.tenantId,
  store_name: s.storeName,
  tagline: s.tagline,
  palette_id: s.paletteId,
  custom_primary: orNull(s.customPrimary),
  custom_accent: orNull(s.customAccent),
  custom_text: orNull(s.customText),
  theme_mode: s.themeMode,
  text_scale: s.textScale,
  team_mode: s.teamMode,
  main_professional_id: orNull(s.mainProfessionalId),
  opening_time: s.openingTime,
  closing_time: s.closingTime,
  working_weekdays: s.workingWeekdays,
  slot_step_minutes: s.slotStepMinutes,
  min_free_slot_minutes: s.minFreeSlotMinutes,
  maintenance_from_days: s.maintenanceFromDays,
  maintenance_to_days: s.maintenanceToDays,
  new_client_days: s.newClientDays,
  confirm_destructive: s.confirmDestructive,
  onboarding_done: s.onboardingDone,
  message_templates: s.messageTemplates ?? {},
  pix_key: s.pixKey ?? '',
});

/** O Postgres rejeita horário sobreposto com este código (exclusion constraint). */
export const OVERLAP_ERROR_CODE = '23P01';
