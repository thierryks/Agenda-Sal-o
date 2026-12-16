import type { Tone } from './theme';
import type {
  Appointment,
  AppointmentStatus,
  BookingSource,
  Client,
  ClientSource,
  Service,
  ServiceCategory,
} from './types';
import { dateKeyOf, minutesOfDay } from './format';

export const studioSettings = {
  openingTime: '08:00',
  closingTime: '19:00',
  /** 0 = domingo. */
  workingWeekdays: [1, 2, 3, 4, 5, 6],
  minFreeSlotMinutes: 30,
  maintenanceWindowDays: { from: 15, to: 20 },
  newClientDays: 30,
  slotStepMinutes: 15,
};

export const statusMeta: Record<AppointmentStatus, { label: string; tone: Tone; description: string }> = {
  pending_confirmation: { label: 'Aguardando confirmação', tone: 'amber', description: 'A cliente ainda não confirmou o horário.' },
  confirmed: { label: 'Confirmado', tone: 'sage', description: 'Horário confirmado pela cliente.' },
  signal_pending: { label: 'Sinal pendente', tone: 'amber', description: 'Aguardando o pagamento do sinal para garantir o horário.' },
  signal_paid: { label: 'Sinal pago', tone: 'sage', description: 'Sinal recebido. Horário garantido.' },
  in_progress: { label: 'Em atendimento', tone: 'mauve', description: 'Atendimento acontecendo agora.' },
  completed: { label: 'Concluído', tone: 'slate', description: 'Atendimento finalizado.' },
  cancelled_by_client: { label: 'Cancelado pela cliente', tone: 'clay', description: 'Cancelado. O horário fica livre.' },
  cancelled_by_business: { label: 'Cancelado pelo studio', tone: 'clay', description: 'Cancelado pelo studio. O horário fica livre.' },
  no_show: { label: 'Não compareceu', tone: 'clay', description: 'A cliente faltou.' },
  rescheduled: { label: 'Remarcado', tone: 'gold', description: 'Foi remarcado para outro horário.' },
};

export const initialStatuses: AppointmentStatus[] = ['pending_confirmation', 'confirmed', 'signal_pending', 'signal_paid'];

export const bookingSourceLabel: Record<BookingSource, string> = {
  admin: 'Studio',
  website: 'Site',
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  phone: 'Telefone',
  in_person: 'Presencial',
};

export const clientSourceLabel: Record<ClientSource, string> = {
  instagram: 'Instagram',
  whatsapp: 'WhatsApp',
  indicacao: 'Indicação',
  google: 'Google',
  passou_na_frente: 'Passou na frente do studio',
  outro: 'Outro',
};

export const categoryLabel: Record<ServiceCategory, string> = {
  extensao: 'Extensão de cílios',
  manutencao: 'Manutenção',
  remocao: 'Remoção',
  sobrancelhas: 'Sobrancelhas',
};

const INACTIVE = new Set<AppointmentStatus>(['cancelled_by_client', 'cancelled_by_business', 'rescheduled', 'no_show']);

/** O horário ocupa a agenda? */
export function occupiesSchedule(status: AppointmentStatus): boolean {
  return !INACTIVE.has(status);
}

/** Próximos passos possíveis para cada status (etapa 2: mudar status do atendimento). */
export const nextStatuses: Record<AppointmentStatus, AppointmentStatus[]> = {
  pending_confirmation: ['confirmed', 'signal_pending', 'cancelled_by_client', 'cancelled_by_business', 'rescheduled'],
  confirmed: ['in_progress', 'signal_pending', 'no_show', 'cancelled_by_client', 'cancelled_by_business', 'rescheduled'],
  signal_pending: ['signal_paid', 'cancelled_by_client', 'cancelled_by_business', 'rescheduled'],
  signal_paid: ['in_progress', 'no_show', 'cancelled_by_client', 'cancelled_by_business', 'rescheduled'],
  in_progress: ['completed'],
  completed: [],
  cancelled_by_client: [],
  cancelled_by_business: [],
  no_show: [],
  rescheduled: [],
};

export const statusActionLabel: Partial<Record<AppointmentStatus, string>> = {
  confirmed: 'Confirmar horário',
  signal_pending: 'Pedir sinal',
  signal_paid: 'Sinal recebido',
  in_progress: 'Iniciar atendimento',
  completed: 'Concluir atendimento',
  no_show: 'Marcar falta',
  cancelled_by_client: 'Cliente cancelou',
  cancelled_by_business: 'Studio cancelou',
  rescheduled: 'Marcar como remarcado',
};

export type SignalState = 'none' | 'paid' | 'pending';

export function signalState(a: Appointment): SignalState {
  if (a.signalInCents <= 0) return 'none';
  return a.status === 'signal_paid' || a.status === 'completed' || a.status === 'in_progress' ? 'paid' : 'pending';
}

export function endAtFor(startAt: string, service: Pick<Service, 'durationMinutes' | 'preparationIntervalMinutes'>): string {
  const start = new Date(startAt).getTime();
  return new Date(start + (service.durationMinutes + service.preparationIntervalMinutes) * 60000).toISOString();
}

export function overlaps(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return new Date(aStart).getTime() < new Date(bEnd).getTime() && new Date(bStart).getTime() < new Date(aEnd).getTime();
}

export function findConflicts(
  candidate: { id?: string; tenantId: string; professionalId: string; startAt: string; endAt: string },
  appointments: Appointment[],
): Appointment[] {
  return appointments.filter(
    (a) =>
      a.tenantId === candidate.tenantId &&
      a.professionalId === candidate.professionalId &&
      a.id !== candidate.id &&
      occupiesSchedule(a.status) &&
      overlaps(candidate.startAt, candidate.endAt, a.startAt, a.endAt),
  );
}

export function sortByStart<T extends { startAt: string }>(list: T[]): T[] {
  return [...list].sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime());
}

export function timeToMinutes(t: string): number {
  const [h = '0', m = '0'] = t.split(':');
  return Number(h) * 60 + Number(m);
}

/** Lista de horários de início possíveis (de 15 em 15 min). */
export function slotTimes(): string[] {
  const out: string[] = [];
  const open = timeToMinutes(studioSettings.openingTime);
  const close = timeToMinutes(studioSettings.closingTime);
  for (let m = open; m < close; m += studioSettings.slotStepMinutes) {
    out.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
  }
  return out;
}

export function isWorkingDay(dateKey: string): boolean {
  const [y, m, d] = dateKey.split('-').map(Number);
  return studioSettings.workingWeekdays.includes(new Date(y, m - 1, d).getDay());
}

export interface FreeGap {
  start: number;
  end: number;
}

export function freeGaps(dayAppointments: Appointment[], professionalId: string): FreeGap[] {
  const open = timeToMinutes(studioSettings.openingTime);
  const close = timeToMinutes(studioSettings.closingTime);
  const busy = dayAppointments
    .filter((a) => a.professionalId === professionalId && occupiesSchedule(a.status))
    .map((a) => ({ start: Math.max(minutesOfDay(a.startAt), open), end: Math.min(minutesOfDay(a.endAt), close) }))
    .filter((b) => b.end > b.start)
    .sort((a, b) => a.start - b.start);
  const gaps: FreeGap[] = [];
  let cursor = open;
  for (const b of busy) {
    if (b.start - cursor >= studioSettings.minFreeSlotMinutes) gaps.push({ start: cursor, end: b.start });
    cursor = Math.max(cursor, b.end);
  }
  if (close - cursor >= studioSettings.minFreeSlotMinutes) gaps.push({ start: cursor, end: close });
  return gaps;
}

// Clientes ---------------------------------------------------------------

const DAY = 86400000;
const MAINTAINABLE = new Set<ServiceCategory>(['extensao', 'manutencao']);

export interface ClientTimeline {
  lastCompleted?: Appointment;
  lastMaintainable?: Appointment;
  nextActive?: Appointment;
  cancellations: number;
  noShows: number;
}

export type Maintenance =
  | { kind: 'scheduled'; appointment: Appointment }
  | { kind: 'none' }
  | { kind: 'upcoming'; dueFrom: number; dueTo: number }
  | { kind: 'due'; dueFrom: number; dueTo: number }
  | { kind: 'overdue'; dueTo: number; daysLate: number };

export interface ClientOverview {
  client: Client;
  timeline: ClientTimeline;
  maintenance: Maintenance;
  isNew: boolean;
}

export function clientTimeline(clientId: string, appointments: Appointment[], maintainable: Set<string>, now = Date.now()): ClientTimeline {
  const mine = appointments.filter((a) => a.clientId === clientId);
  const completed = mine
    .filter((a) => a.status === 'completed')
    .sort((a, b) => new Date(b.startAt).getTime() - new Date(a.startAt).getTime());
  const upcoming = sortByStart(
    mine.filter((a) => occupiesSchedule(a.status) && a.status !== 'completed' && new Date(a.endAt).getTime() >= now),
  );
  return {
    lastCompleted: completed[0],
    lastMaintainable: completed.find((a) => maintainable.has(a.serviceId)),
    nextActive: upcoming[0],
    cancellations: mine.filter((a) => a.status === 'cancelled_by_client' || a.status === 'cancelled_by_business').length,
    noShows: mine.filter((a) => a.status === 'no_show').length,
  };
}

export function maintenanceFor(t: ClientTimeline, now = Date.now()): Maintenance {
  if (t.nextActive) return { kind: 'scheduled', appointment: t.nextActive };
  if (!t.lastMaintainable) return { kind: 'none' };
  const last = new Date(t.lastMaintainable.startAt).getTime();
  const from = last + studioSettings.maintenanceWindowDays.from * DAY;
  const to = last + studioSettings.maintenanceWindowDays.to * DAY;
  if (now < from) return { kind: 'upcoming', dueFrom: from, dueTo: to };
  if (now <= to) return { kind: 'due', dueFrom: from, dueTo: to };
  return { kind: 'overdue', dueTo: to, daysLate: Math.floor((now - to) / DAY) };
}

export function needsMaintenance(m: Maintenance): boolean {
  return m.kind === 'due' || m.kind === 'overdue';
}

export function isNewClient(c: Client, now = Date.now()): boolean {
  return now - new Date(c.createdAt).getTime() <= studioSettings.newClientDays * DAY;
}

export function clientOverviews(clients: Client[], appointments: Appointment[], services: Service[], now = Date.now()): ClientOverview[] {
  const maintainable = new Set(services.filter((s) => MAINTAINABLE.has(s.category)).map((s) => s.id));
  return clients.map((client) => {
    const timeline = clientTimeline(client.id, appointments, maintainable, now);
    return { client, timeline, maintenance: maintenanceFor(timeline, now), isNew: isNewClient(client, now) };
  });
}

export type ClientFilter = 'all' | 'active' | 'inactive' | 'new' | 'maintenance_due';

export function matchesClientFilter(o: ClientOverview, filter: ClientFilter): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'active':
      return o.client.active;
    case 'inactive':
      return !o.client.active;
    case 'new':
      return o.client.active && o.isNew;
    case 'maintenance_due':
      return o.client.active && needsMaintenance(o.maintenance);
  }
}

// Dashboard --------------------------------------------------------------

export function dashboardSummary(appointments: Appointment[], clients: Client[], services: Service[], todayKey: string, now = Date.now()) {
  const today = sortByStart(appointments.filter((a) => dateKeyOf(a.startAt) === todayKey));
  const todayActive = today.filter((a) => occupiesSchedule(a.status));
  const relevant = appointments.filter((a) => new Date(a.endAt).getTime() >= now || dateKeyOf(a.startAt) === todayKey);
  const awaitingConfirmation = sortByStart(relevant.filter((a) => a.status === 'pending_confirmation'));
  const pendingSignals = sortByStart(relevant.filter((a) => occupiesSchedule(a.status) && signalState(a) === 'pending'));
  const overviews = clientOverviews(clients.filter((c) => c.active), appointments, services, now);
  return {
    today,
    todayActiveCount: todayActive.length,
    awaitingConfirmation,
    expectedRevenueTodayInCents: todayActive.reduce((s, a) => s + a.priceInCents, 0),
    maintenanceDueCount: overviews.filter((o) => needsMaintenance(o.maintenance)).length,
    pendingSignals,
    pendingSignalsInCents: pendingSignals.reduce((s, a) => s + a.signalInCents, 0),
  };
}

export type AgendaStatusFilter = 'all' | 'active' | 'awaiting' | 'signal_pending' | 'confirmed' | 'inactive';

export const agendaStatusFilters: { value: AgendaStatusFilter; label: string }[] = [
  { value: 'all', label: 'Todos' },
  { value: 'active', label: 'Ativos' },
  { value: 'awaiting', label: 'Aguardando' },
  { value: 'signal_pending', label: 'Sinal pendente' },
  { value: 'confirmed', label: 'Confirmados' },
  { value: 'inactive', label: 'Cancelados e faltas' },
];

const CONFIRMED_LIKE: AppointmentStatus[] = ['confirmed', 'signal_paid', 'in_progress', 'completed'];

export function matchesAgendaFilter(status: AppointmentStatus, f: AgendaStatusFilter): boolean {
  switch (f) {
    case 'all':
      return true;
    case 'active':
      return occupiesSchedule(status);
    case 'awaiting':
      return status === 'pending_confirmation';
    case 'signal_pending':
      return status === 'signal_pending';
    case 'confirmed':
      return CONFIRMED_LIKE.includes(status);
    case 'inactive':
      return !occupiesSchedule(status);
  }
}
