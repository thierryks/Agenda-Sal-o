import type { Tone } from './theme';
import type {
  Appointment,
  AppointmentStatus,
  BookingSource,
  Client,
  ClientSource,
  Expense,
  ExpenseCategory,
  PaymentMethod,
  Service,
  ServiceCategory,
  Specialty,
  RecurringBlock,
  StoreSettings,
  TimeBlock,
} from './types';
import { addDays, dateKeyOf, minutesOfDay, parseDateKey, toIso } from './format';

// Regras da agenda. Valores vêm de Configurações > Agenda (ver applySchedule).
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

export function applySchedule(s: Pick<StoreSettings, 'openingTime' | 'closingTime' | 'workingWeekdays' | 'minFreeSlotMinutes' | 'maintenanceFromDays' | 'maintenanceToDays' | 'newClientDays' | 'slotStepMinutes'>) {
  studioSettings.openingTime = s.openingTime;
  studioSettings.closingTime = s.closingTime;
  studioSettings.workingWeekdays = s.workingWeekdays;
  studioSettings.minFreeSlotMinutes = s.minFreeSlotMinutes;
  studioSettings.maintenanceWindowDays = { from: s.maintenanceFromDays, to: s.maintenanceToDays };
  studioSettings.newClientDays = s.newClientDays;
  studioSettings.slotStepMinutes = s.slotStepMinutes;
}

export const specialtyLabel: Record<Specialty, string> = {
  lash: 'Lash designer',
  sobrancelha: 'Sobrancelhas',
  nail: 'Nail designer',
  cabelo: 'Cabeleireira',
  maquiagem: 'Maquiagem',
  estetica: 'Estética',
  depilacao: 'Depilação',
  massagem: 'Massagem',
  recepcao: 'Recepção',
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
  website: 'Link de agendamento',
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
  cabelo: 'Cabelo',
  unhas: 'Unhas',
  maquiagem: 'Maquiagem',
  estetica: 'Estética',
  depilacao: 'Depilação',
  massagem: 'Massagem',
  outros: 'Outros',
};

const INACTIVE = new Set<AppointmentStatus>(['cancelled_by_client', 'cancelled_by_business', 'rescheduled', 'no_show']);

/** O horário ocupa a agenda? */
export function occupiesSchedule(status: AppointmentStatus): boolean {
  return !INACTIVE.has(status);
}

/** Próximos passos possíveis para cada status (etapa 2: mudar status do atendimento). */
export const nextStatuses: Record<AppointmentStatus, AppointmentStatus[]> = {
  pending_confirmation: ['confirmed', 'signal_pending', 'no_show', 'cancelled_by_client', 'cancelled_by_business', 'rescheduled'],
  confirmed: ['in_progress', 'signal_pending', 'no_show', 'cancelled_by_client', 'cancelled_by_business', 'rescheduled'],
  // Dá para dispensar o sinal: confirma sem ele.
  signal_pending: ['signal_paid', 'confirmed', 'no_show', 'cancelled_by_client', 'cancelled_by_business', 'rescheduled'],
  signal_paid: ['in_progress', 'no_show', 'cancelled_by_client', 'cancelled_by_business', 'rescheduled'],
  in_progress: ['completed'],
  // Concluiu sem querer: volta para "em atendimento" e apaga o pagamento registrado.
  completed: ['in_progress'],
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

/** Dia em que o sinal foi recebido. Vazio = não foi pago. */
export function signalPaidOn(a: Appointment): string | undefined {
  if (!a.signalInCents || a.signalInCents <= 0) return undefined;
  return a.signalPaidAt ?? (a.history ?? []).find((h) => h.to === 'signal_paid')?.at;
}

/** Concluído conta como pago: o valor recebido no fim já inclui o sinal. */
export function signalState(a: Appointment): SignalState {
  // Valor escondido: só o status diz alguma coisa.
  if (a.signalInCents === undefined) return a.status === 'signal_pending' ? 'pending' : a.status === 'signal_paid' ? 'paid' : 'none';
  if (a.signalInCents <= 0) return 'none';
  return signalPaidOn(a) || a.status === 'signal_paid' || a.status === 'completed' ? 'paid' : 'pending';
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

/** Bloqueios que atingem a profissional (os sem profissional valem para todas). */
export function findBlockConflicts(
  candidate: { tenantId: string; professionalId: string; startAt: string; endAt: string },
  blocks: TimeBlock[],
): TimeBlock[] {
  return blocks.filter(
    (b) =>
      b.tenantId === candidate.tenantId &&
      (b.professionalId === null || b.professionalId === candidate.professionalId) &&
      overlaps(candidate.startAt, candidate.endAt, b.startAt, b.endAt),
  );
}

/** Transforma os horários fixos ligados em bloqueios de cada dia, entre duas datas (AAAA-MM-DD). */
export function expandRecurring(rules: RecurringBlock[] | undefined, fromKey: string, toKey: string): TimeBlock[] {
  const out: TimeBlock[] = [];
  if (!rules?.length) return out;
  const active = rules.filter((r) => r.active);
  if (!active.length) return out;
  for (let key = fromKey, n = 0; key <= toKey && n < 400; key = addDays(key, 1), n++) {
    const dow = parseDateKey(key).getDay();
    for (const r of active) {
      if (!r.weekdays.includes(dow)) continue;
      out.push({ id: `fixo:${r.id}:${key}`, recurringId: r.id, tenantId: r.tenantId, professionalId: r.professionalId, startAt: toIso(key, r.startTime), endAt: toIso(key, r.endTime), reason: r.reason, createdAt: r.createdAt });
    }
  }
  return out;
}

export function sortByStart<T extends { startAt: string }>(list: T[]): T[] {
  return [...list].sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime());
}

export function timeToMinutes(t: string): number {
  const [h = '0', m = '0'] = t.split(':');
  return Number(h) * 60 + Number(m);
}

/** Próximo horário da grade da agenda (abertura + intervalo configurado), em minutos do dia. */
export function nextSlotFrom(minute: number): number {
  const open = timeToMinutes(studioSettings.openingTime);
  const step = studioSettings.slotStepMinutes;
  return open + Math.max(0, Math.ceil((minute - open) / step)) * step;
}

/** Lista de horários de início possíveis (conforme o intervalo configurado). */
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

/** Minutos do dia ocupados por um período, recortado ao dia informado. */
function clipToDay(startAt: string, endAt: string, dateKey: string): { start: number; end: number } {
  const start = dateKeyOf(startAt) < dateKey ? 0 : minutesOfDay(startAt);
  const end = dateKeyOf(endAt) > dateKey ? 24 * 60 : minutesOfDay(endAt);
  return { start, end };
}

export function blocksOnDay(blocks: TimeBlock[], dateKey: string, professionalId?: string): TimeBlock[] {
  return sortByStart(
    blocks.filter(
      (b) =>
        dateKeyOf(b.startAt) <= dateKey &&
        dateKeyOf(new Date(new Date(b.endAt).getTime() - 1)) >= dateKey &&
        (!professionalId || b.professionalId === null || b.professionalId === professionalId),
    ),
  );
}

export function blockRangeOnDay(b: TimeBlock, dateKey: string) {
  return clipToDay(b.startAt, b.endAt, dateKey);
}

export function freeGaps(dayAppointments: Appointment[], professionalId: string, dayBlocks: TimeBlock[] = [], dateKey?: string): FreeGap[] {
  const open = timeToMinutes(studioSettings.openingTime);
  const close = timeToMinutes(studioSettings.closingTime);
  const blockRanges = dateKey
    ? dayBlocks.filter((b) => b.professionalId === null || b.professionalId === professionalId).map((b) => clipToDay(b.startAt, b.endAt, dateKey))
    : [];
  const busy = [
    ...dayAppointments
      .filter((a) => a.professionalId === professionalId && occupiesSchedule(a.status))
      .map((a) => ({ start: minutesOfDay(a.startAt), end: minutesOfDay(a.endAt) })),
    ...blockRanges,
  ]
    .map((b) => ({ start: Math.max(b.start, open), end: Math.min(b.end, close) }))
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
    expectedRevenueTodayInCents: todayActive.reduce((s, a) => s + (a.priceInCents ?? 0), 0),
    maintenanceDueCount: overviews.filter((o) => needsMaintenance(o.maintenance)).length,
    pendingSignals,
    /** Vazio = algum dos valores está escondido, então a soma não valeria. */
    pendingSignalsInCents: pendingSignals.some((a) => a.signalInCents === undefined) ? undefined : pendingSignals.reduce((s, a) => s + (a.signalInCents ?? 0), 0),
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

// Financeiro -------------------------------------------------------------

export const paymentMethodLabel: Record<PaymentMethod, string> = {
  pix: 'Pix',
  dinheiro: 'Dinheiro',
  debito: 'Cartão de débito',
  credito: 'Cartão de crédito',
  outro: 'Outro',
};

export const expenseCategoryLabel: Record<ExpenseCategory, string> = {
  material: 'Material e produtos',
  aluguel: 'Aluguel',
  contas: 'Contas (luz, água, internet)',
  marketing: 'Divulgação',
  equipamento: 'Equipamentos',
  comissao: 'Comissão e repasses',
  outro: 'Outro',
};

export interface Period {
  from: string;
  /** Inclusivo. */
  to: string;
}

export type PeriodPreset = 'today' | 'week' | 'month' | 'last_month' | '30d' | '90d';

export const periodLabel: Record<PeriodPreset, string> = {
  today: 'Hoje',
  week: '7 dias',
  month: 'Este mês',
  last_month: 'Mês passado',
  '30d': '30 dias',
  '90d': '90 dias',
};

export function periodFor(preset: PeriodPreset, today: string): Period {
  const [y, m] = today.split('-').map(Number);
  const pad = (n: number) => String(n).padStart(2, '0');
  const lastDay = (yy: number, mm: number) => new Date(yy, mm, 0).getDate();
  const shift = (days: number) => {
    const [yy, mm, dd] = today.split('-').map(Number);
    return dateKeyOf(new Date(yy, mm - 1, dd + days));
  };
  switch (preset) {
    case 'today':
      return { from: today, to: today };
    case 'week':
      return { from: shift(-6), to: today };
    case '30d':
      return { from: shift(-29), to: today };
    case '90d':
      return { from: shift(-89), to: today };
    case 'month':
      return { from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${pad(lastDay(y, m))}` };
    case 'last_month': {
      const ly = m === 1 ? y - 1 : y;
      const lm = m === 1 ? 12 : m - 1;
      return { from: `${ly}-${pad(lm)}-01`, to: `${ly}-${pad(lm)}-${pad(lastDay(ly, lm))}` };
    }
  }
}

export function inPeriod(dateKey: string, p: Period): boolean {
  return dateKey >= p.from && dateKey <= p.to;
}

/** Valor recebido de um atendimento concluído. Sem registro, considera o preço cheio. Use só com quem vê os valores. */
export function receivedFor(a: Appointment): number {
  return a.paidInCents ?? a.priceInCents ?? 0;
}

export interface FinanceEntry {
  id: string;
  kind: 'income' | 'signal' | 'expense';
  date: string;
  title: string;
  detail: string;
  amountInCents: number;
  appointmentId?: string;
  expenseId?: string;
}

/** O salão fica com o sinal quando a cliente falta ou cancela; devolve (ou usa no novo horário) nos outros casos. */
function keepsSignal(status: AppointmentStatus): boolean {
  return status !== 'cancelled_by_business' && status !== 'rescheduled';
}

/**
 * O sinal entra no dia em que foi pago. Ao concluir, entra só o restante, para não contar duas vezes.
 */
export function financeSummary(appointments: Appointment[], expenses: Expense[], p: Period, todayKey: string) {
  const inP = appointments.filter((a) => inPeriod(dateKeyOf(a.startAt), p));
  const completed = inP.filter((a) => a.status === 'completed');
  const paidSignal = (a: Appointment) => (signalPaidOn(a) ? Math.min(a.signalInCents ?? 0, a.status === 'completed' ? receivedFor(a) : (a.signalInCents ?? 0)) : 0);
  const rest = (a: Appointment) => receivedFor(a) - paidSignal(a);
  const signals = appointments.filter((a) => {
    const on = signalPaidOn(a);
    return !!on && keepsSignal(a.status) && paidSignal(a) > 0 && inPeriod(dateKeyOf(on), p);
  });
  const exp = expenses.filter((e) => inPeriod(e.date, p));
  const income = completed.reduce((s, a) => s + rest(a), 0);
  const signalIncome = signals.reduce((s, a) => s + paidSignal(a), 0);
  const expenseTotal = exp.reduce((s, e) => s + e.amountInCents, 0);
  const byMethod = new Map<PaymentMethod | 'nao_informado', number>();
  for (const a of completed) {
    const k = a.paymentMethod ?? 'nao_informado';
    byMethod.set(k, (byMethod.get(k) ?? 0) + rest(a));
  }
  const byCategory = new Map<ExpenseCategory, number>();
  for (const e of exp) byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + e.amountInCents);
  // A receber: atendimentos futuros (a partir de hoje) que ainda vão acontecer.
  const toReceive = inP
    .filter((a) => occupiesSchedule(a.status) && a.status !== 'completed' && dateKeyOf(a.startAt) >= todayKey)
    .reduce((s, a) => s + (a.priceInCents ?? 0) - (signalState(a) === 'paid' ? (a.signalInCents ?? 0) : 0), 0);
  const entries: FinanceEntry[] = [
    ...completed.map((a) => ({
      id: `in_${a.id}`,
      kind: 'income' as const,
      date: a.startAt,
      title: a.clientName,
      detail: `${a.serviceName} · ${a.paymentMethod ? paymentMethodLabel[a.paymentMethod] : 'forma não informada'}${paidSignal(a) ? ' · sem o sinal' : ''}`,
      amountInCents: rest(a),
      appointmentId: a.id,
    })),
    ...signals.map((a) => ({
      id: `sig_${a.id}`,
      kind: 'signal' as const,
      date: signalPaidOn(a) ?? a.startAt,
      title: `Sinal · ${a.clientName}`,
      detail: a.serviceName,
      amountInCents: paidSignal(a),
      appointmentId: a.id,
    })),
    ...exp.map((e) => ({
      id: `ex_${e.id}`,
      kind: 'expense' as const,
      date: `${e.date}T12:00:00`,
      title: e.description,
      detail: expenseCategoryLabel[e.category],
      amountInCents: e.amountInCents,
      expenseId: e.id,
    })),
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  return {
    income,
    signalIncome,
    expenseTotal,
    balance: income + signalIncome - expenseTotal,
    toReceive,
    completedCount: completed.length,
    averageTicket: completed.length ? Math.round(completed.reduce((s, a) => s + receivedFor(a), 0) / completed.length) : 0,
    byMethod: [...byMethod.entries()].sort((a, b) => b[1] - a[1]),
    byCategory: [...byCategory.entries()].sort((a, b) => b[1] - a[1]),
    entries,
  };
}

// Relatórios -------------------------------------------------------------

export function reportSummary(appointments: Appointment[], clients: Client[], p: Period) {
  const inP = appointments.filter((a) => inPeriod(dateKeyOf(a.startAt), p));
  const count = (f: (a: Appointment) => boolean) => inP.filter(f).length;
  const completed = inP.filter((a) => a.status === 'completed');
  const cancelled = count((a) => a.status === 'cancelled_by_client' || a.status === 'cancelled_by_business');
  const noShows = count((a) => a.status === 'no_show');
  const group = <K extends string>(list: Appointment[], key: (a: Appointment) => K, value: (a: Appointment) => number = () => 1) => {
    const m = new Map<K, number>();
    for (const a of list) m.set(key(a), (m.get(key(a)) ?? 0) + value(a));
    return [...m.entries()].sort((x, y) => y[1] - x[1]);
  };
  const weekdayCounts = [0, 0, 0, 0, 0, 0, 0];
  const hourCounts = new Map<number, number>();
  for (const a of inP.filter((x) => occupiesSchedule(x.status))) {
    const d = new Date(a.startAt);
    weekdayCounts[d.getDay()] += 1;
    hourCounts.set(d.getHours(), (hourCounts.get(d.getHours()) ?? 0) + 1);
  }
  // Clientes atendidas no período: novas (primeiro atendimento concluído no período) e que voltaram.
  const firstCompleted = new Map<string, string>();
  for (const a of sortByStart(appointments.filter((x) => x.status === 'completed'))) {
    if (!firstCompleted.has(a.clientId)) firstCompleted.set(a.clientId, dateKeyOf(a.startAt));
  }
  const served = new Set(completed.map((a) => a.clientId));
  let firstTime = 0;
  for (const id of served) if (inPeriod(firstCompleted.get(id) ?? '', p)) firstTime += 1;
  const newRegistrations = clients.filter((c) => inPeriod(dateKeyOf(c.createdAt), p)).length;
  return {
    total: inP.length,
    completed: completed.length,
    cancelled,
    noShows,
    lossRate: inP.length ? (cancelled + noShows) / inP.length : 0,
    revenue: completed.reduce((s, a) => s + receivedFor(a), 0),
    byService: group(completed, (a) => a.serviceName),
    revenueByService: group(completed, (a) => a.serviceName, receivedFor),
    byProfessional: group(completed, (a) => a.professionalName, receivedFor),
    countByProfessional: group(completed, (a) => a.professionalName),
    bySource: group(inP, (a) => bookingSourceLabel[a.source]),
    weekdayCounts,
    busiestHours: [...hourCounts.entries()].sort((x, y) => y[1] - x[1]).slice(0, 3),
    clientsServed: served.size,
    firstTimeClients: firstTime,
    returningClients: served.size - firstTime,
    newRegistrations,
  };
}
