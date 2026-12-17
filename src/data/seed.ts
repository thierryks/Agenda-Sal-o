// Dados fictícios de demonstração, gerados em relação ao dia de hoje.
// Copiados da etapa 1 (artifact), com histórico de status adicionado.
import { addDays, todayKey, toIso } from '@/lib/format';
import { endAtFor } from '@/lib/rules';
import type { Appointment, AppointmentStatus, BookingSource, Client, DbState, Expense, PaymentMethod, Service, Specialty, StoreSettings } from '@/lib/types';

export const TENANT_ID = 'tenant_leticia';
export const OTHER_TENANT_ID = 'tenant_outra';
export const DB_VERSION = 5;

export function defaultSettings(tenantId: string, now = new Date().toISOString()): StoreSettings {
  return {
    tenantId,
    storeName: '',
    tagline: '',
    ownerName: '',
    paletteId: 'dourado',
    themeMode: 'light',
    textScale: 1,
    teamMode: 'team',
    openingTime: '08:00',
    closingTime: '19:00',
    workingWeekdays: [1, 2, 3, 4, 5, 6],
    slotStepMinutes: 15,
    minFreeSlotMinutes: 30,
    maintenanceFromDays: 15,
    maintenanceToDays: 20,
    newClientDays: 30,
    confirmDestructive: true,
    onboardingDone: true,
    updatedAt: now,
  };
}

const DAY = 86400000;

const services: Omit<Service, 'tenantId'>[] = [
  { id: 'svc_fio_a_fio', name: 'Extensão fio a fio', category: 'extensao', durationMinutes: 120, preparationIntervalMinutes: 15, priceInCents: 18000, active: true, description: 'Um fio sintético aplicado em cada cílio natural. Efeito rímel, bem natural.' },
  { id: 'svc_volume_brasileiro', name: 'Volume brasileiro', category: 'extensao', durationMinutes: 150, preparationIntervalMinutes: 15, priceInCents: 22000, active: true, description: 'Fios em formato de Y que dão volume leve e preenchido.' },
  { id: 'svc_volume_russo', name: 'Volume russo', category: 'extensao', durationMinutes: 180, preparationIntervalMinutes: 15, priceInCents: 28000, active: true, description: 'Leques feitos à mão para um olhar marcante.' },
  { id: 'svc_volume_egipcio', name: 'Volume egípcio', category: 'extensao', durationMinutes: 150, preparationIntervalMinutes: 15, priceInCents: 24000, active: true, description: 'Fios em W com acabamento texturizado.' },
  { id: 'svc_volume_hibrido', name: 'Volume híbrido', category: 'extensao', durationMinutes: 150, preparationIntervalMinutes: 15, priceInCents: 23000, active: true, description: 'Mistura de fio a fio com volume, para um meio-termo equilibrado.' },
  { id: 'svc_mega_volume', name: 'Mega volume', category: 'extensao', durationMinutes: 180, preparationIntervalMinutes: 20, priceInCents: 32000, active: true, description: 'Máxima densidade, para quem gosta de cílios bem cheios.' },
  { id: 'svc_volume_marrom', name: 'Volume marrom', category: 'extensao', durationMinutes: 150, preparationIntervalMinutes: 15, priceInCents: 23000, active: true, description: 'Fios em tom marrom para um resultado suave.' },
  { id: 'svc_sirena', name: 'Sirena', category: 'extensao', durationMinutes: 150, preparationIntervalMinutes: 15, priceInCents: 25000, active: true, description: 'Mapeamento que alonga o canto externo do olhar.' },
  { id: 'svc_fox_eyes', name: 'Fox eyes', category: 'extensao', durationMinutes: 150, preparationIntervalMinutes: 15, priceInCents: 25000, active: true, description: 'Efeito alongado e levantado, inspirado no olhar de raposa.' },
  { id: 'svc_manutencao', name: 'Manutenção', category: 'manutencao', durationMinutes: 90, preparationIntervalMinutes: 15, priceInCents: 12000, active: true, description: 'Recomendada entre 15 e 20 dias após a aplicação.' },
  { id: 'svc_remocao', name: 'Remoção', category: 'remocao', durationMinutes: 30, preparationIntervalMinutes: 10, priceInCents: 5000, active: true, description: 'Remoção segura das extensões com produto próprio.' },
  { id: 'svc_micropigmentacao', name: 'Micropigmentação', category: 'sobrancelhas', durationMinutes: 120, preparationIntervalMinutes: 20, priceInCents: 35000, active: false, description: 'Serviço demonstrativo inativo, para testar o filtro.' },
];

type ClientSeed = { id: string; fullName: string; phoneSuffix: string; createdDaysAgo: number; active?: boolean; extra: Partial<Client> };

const clients: ClientSeed[] = [
  { id: 'cli_ana', fullName: 'Ana Beatriz Moura', phoneSuffix: '1001', createdDaysAgo: 240, extra: { instagram: '@anabeatriz.demo', preferredService: 'svc_volume_brasileiro', source: 'instagram', birthDate: '1994-03-12', notes: 'Prefere horários pela manhã.' } },
  { id: 'cli_camila', fullName: 'Camila Duarte Reis', phoneSuffix: '1002', createdDaysAgo: 180, extra: { preferredService: 'svc_volume_russo', source: 'indicacao', emergencyContact: 'Irmã — (21) 90000-2002', sensitivities: 'Relatou sensibilidade a cola comum. Usar cola para olhos sensíveis.' } },
  { id: 'cli_juliana', fullName: 'Juliana Prado Lima', phoneSuffix: '1003', createdDaysAgo: 150, extra: { preferredService: 'svc_fio_a_fio', source: 'whatsapp', instagram: '@ju.prado.demo' } },
  { id: 'cli_fernanda', fullName: 'Fernanda Alves Costa', phoneSuffix: '1004', createdDaysAgo: 120, extra: { preferredService: 'svc_volume_hibrido', source: 'google' } },
  { id: 'cli_larissa', fullName: 'Larissa Monteiro', phoneSuffix: '1005', createdDaysAgo: 90, extra: { source: 'passou_na_frente' } },
  { id: 'cli_patricia', fullName: 'Patrícia Nogueira', phoneSuffix: '1006', createdDaysAgo: 75, extra: { preferredService: 'svc_sirena', source: 'instagram', sensitivities: 'Olhos lacrimejam com luz direta. Preferir luz indireta.' } },
  { id: 'cli_bianca', fullName: 'Bianca Ferraz', phoneSuffix: '1007', createdDaysAgo: 60, extra: { preferredService: 'svc_volume_egipcio', source: 'instagram' } },
  { id: 'cli_renata', fullName: 'Renata Siqueira', phoneSuffix: '1008', createdDaysAgo: 45, extra: { preferredService: 'svc_mega_volume', source: 'indicacao' } },
  { id: 'cli_gabriela', fullName: 'Gabriela Antunes', phoneSuffix: '1009', createdDaysAgo: 300, active: false, extra: { source: 'outro', notes: 'Mudou de cidade.' } },
  { id: 'cli_sofia', fullName: 'Sofia Rangel', phoneSuffix: '1010', createdDaysAgo: 5, extra: { preferredService: 'svc_fio_a_fio', source: 'instagram', instagram: '@sofia.rangel.demo' } },
  { id: 'cli_debora', fullName: 'Débora Vasconcelos', phoneSuffix: '1011', createdDaysAgo: 110, extra: { preferredService: 'svc_volume_brasileiro', source: 'whatsapp' } },
  { id: 'cli_tatiane', fullName: 'Tatiane Rocha', phoneSuffix: '1012', createdDaysAgo: 200, extra: { preferredService: 'svc_fox_eyes', source: 'instagram' } },
];

type AptSeed = {
  id: string;
  dayOffset: number;
  time: string;
  clientId: string;
  serviceId: string;
  status: AppointmentStatus;
  professionalId?: string;
  signalInCents?: number;
  source?: BookingSource;
  notes?: string;
};

const appointments: AptSeed[] = [
  { id: 'apt_hoje_1', dayOffset: 0, time: '08:30', clientId: 'cli_ana', serviceId: 'svc_manutencao', status: 'completed', source: 'whatsapp' },
  { id: 'apt_hoje_2', dayOffset: 0, time: '10:00', clientId: 'cli_larissa', serviceId: 'svc_remocao', professionalId: 'prof_parceira', status: 'confirmed', source: 'in_person' },
  { id: 'apt_hoje_3', dayOffset: 0, time: '11:00', clientId: 'cli_camila', serviceId: 'svc_volume_russo', status: 'in_progress', signalInCents: 7000, source: 'instagram' },
  { id: 'apt_hoje_4', dayOffset: 0, time: '14:30', clientId: 'cli_juliana', serviceId: 'svc_fio_a_fio', status: 'signal_pending', signalInCents: 5000, source: 'whatsapp', notes: 'Enviar chave Pix para o sinal.' },
  { id: 'apt_hoje_5', dayOffset: 0, time: '15:00', clientId: 'cli_patricia', serviceId: 'svc_volume_hibrido', status: 'cancelled_by_client', source: 'whatsapp', notes: 'Cancelou por imprevisto no trabalho.' },
  { id: 'apt_hoje_6', dayOffset: 0, time: '17:00', clientId: 'cli_fernanda', serviceId: 'svc_manutencao', status: 'pending_confirmation', source: 'phone' },
  { id: 'apt_d1_1', dayOffset: 1, time: '09:00', clientId: 'cli_bianca', serviceId: 'svc_volume_egipcio', status: 'signal_paid', signalInCents: 6000, source: 'instagram' },
  { id: 'apt_d1_2', dayOffset: 1, time: '13:00', clientId: 'cli_renata', serviceId: 'svc_mega_volume', status: 'signal_paid', signalInCents: 8000, source: 'whatsapp', notes: 'Remarcado a pedido da cliente.' },
  { id: 'apt_d1_3', dayOffset: 1, time: '16:30', clientId: 'cli_sofia', serviceId: 'svc_fio_a_fio', status: 'pending_confirmation', source: 'website', notes: 'Primeira visita.' },
  { id: 'apt_d2_1', dayOffset: 2, time: '09:30', clientId: 'cli_camila', serviceId: 'svc_manutencao', status: 'confirmed', source: 'admin', notes: 'Manutenção já combinada no atendimento.' },
  { id: 'apt_d3_1', dayOffset: 3, time: '14:00', clientId: 'cli_juliana', serviceId: 'svc_manutencao', status: 'signal_pending', signalInCents: 3000, source: 'whatsapp' },
  { id: 'apt_d5_1', dayOffset: 5, time: '10:00', clientId: 'cli_patricia', serviceId: 'svc_sirena', status: 'pending_confirmation', source: 'whatsapp' },
  { id: 'apt_p3_1', dayOffset: -3, time: '13:00', clientId: 'cli_renata', serviceId: 'svc_mega_volume', status: 'rescheduled', source: 'whatsapp' },
  { id: 'apt_p10_1', dayOffset: -10, time: '15:00', clientId: 'cli_fernanda', serviceId: 'svc_manutencao', status: 'no_show', source: 'phone' },
  { id: 'apt_p12_1', dayOffset: -12, time: '10:00', clientId: 'cli_renata', serviceId: 'svc_volume_brasileiro', status: 'completed', source: 'instagram' },
  { id: 'apt_p14_1', dayOffset: -14, time: '09:00', clientId: 'cli_ana', serviceId: 'svc_volume_brasileiro', status: 'completed', source: 'instagram' },
  { id: 'apt_p17_1', dayOffset: -17, time: '11:00', clientId: 'cli_debora', serviceId: 'svc_volume_brasileiro', status: 'completed', source: 'whatsapp' },
  { id: 'apt_p18_1', dayOffset: -18, time: '14:00', clientId: 'cli_patricia', serviceId: 'svc_sirena', status: 'cancelled_by_business', source: 'admin', notes: 'Studio fechado por manutenção elétrica.' },
  { id: 'apt_p20_1', dayOffset: -20, time: '10:30', clientId: 'cli_camila', serviceId: 'svc_volume_russo', status: 'completed', source: 'instagram' },
  { id: 'apt_p21_1', dayOffset: -21, time: '09:00', clientId: 'cli_bianca', serviceId: 'svc_volume_egipcio', status: 'completed', source: 'instagram' },
  { id: 'apt_p25_1', dayOffset: -25, time: '15:30', clientId: 'cli_juliana', serviceId: 'svc_fio_a_fio', status: 'completed', source: 'whatsapp' },
  { id: 'apt_p26_1', dayOffset: -26, time: '13:30', clientId: 'cli_tatiane', serviceId: 'svc_fox_eyes', status: 'completed', source: 'instagram' },
  { id: 'apt_p30_1', dayOffset: -30, time: '16:00', clientId: 'cli_fernanda', serviceId: 'svc_volume_hibrido', status: 'completed', source: 'website' },
  { id: 'apt_p35_1', dayOffset: -35, time: '10:00', clientId: 'cli_gabriela', serviceId: 'svc_fio_a_fio', status: 'completed', source: 'admin' },
  { id: 'apt_p40_1', dayOffset: -40, time: '11:00', clientId: 'cli_larissa', serviceId: 'svc_remocao', status: 'completed', source: 'in_person' },
];

const METHODS: PaymentMethod[] = ['pix', 'credito', 'pix', 'dinheiro', 'debito'];

type ExpenseSeed = Omit<Expense, 'tenantId' | 'date' | 'createdAt'> & { dayOffset: number };
const expenses: ExpenseSeed[] = [
  { id: 'exp_cola', dayOffset: -2, description: 'Cola para olhos sensíveis (3 frascos)', amountInCents: 21000, category: 'material' },
  { id: 'exp_fios', dayOffset: -6, description: 'Fios 0,07 mix C e D', amountInCents: 18500, category: 'material' },
  { id: 'exp_luz', dayOffset: -9, description: 'Conta de luz', amountInCents: 26000, category: 'contas' },
  { id: 'exp_insta', dayOffset: -15, description: 'Impulsionamento no Instagram', amountInCents: 8000, category: 'marketing' },
  { id: 'exp_aluguel', dayOffset: -28, description: 'Aluguel da sala', amountInCents: 120000, category: 'aluguel' },
];

/** Sem loja carregada (antes de entrar). */
export function emptyDb(): DbState {
  return { version: DB_VERSION, settings: [], tenants: [], professionals: [], services: [], clients: [], appointments: [], blocks: [], expenses: [], alerts: [] };
}

/** Dados fictícios (a demonstração saiu do login; fica para testes). */
export function createSeed(now = Date.now()): DbState {
  const professionals = [
    { id: 'prof_leticia', tenantId: TENANT_ID, name: 'Letícia Mariana', active: true, specialties: ['lash', 'sobrancelha'] as Specialty[], color: '#b8860b' },
    { id: 'prof_parceira', tenantId: TENANT_ID, name: 'Bruna Teixeira (demo)', active: true, specialties: ['lash'] as Specialty[], color: '#7a5c8e' },
    { id: 'prof_outra', tenantId: OTHER_TENANT_ID, name: 'Profissional de outra empresa', active: true, specialties: ['nail'] as Specialty[], color: '#4f6e4b' },
  ];
  const svc: Service[] = [
    ...services.map((s) => ({ ...s, tenantId: TENANT_ID })),
    { id: 'svc_outra_empresa', tenantId: OTHER_TENANT_ID, name: 'Serviço de outra empresa', category: 'extensao', durationMinutes: 60, preparationIntervalMinutes: 0, priceInCents: 1000, active: true },
  ];
  const cli: Client[] = clients.map((c) => {
    const created = new Date(now - c.createdDaysAgo * DAY).toISOString();
    return {
      id: c.id,
      tenantId: TENANT_ID,
      fullName: c.fullName,
      phone: `552190000${c.phoneSuffix}`,
      createdAt: created,
      updatedAt: created,
      active: c.active ?? true,
      ...c.extra,
    };
  });
  const today = todayKey();
  const apts: Appointment[] = appointments.map((a, i) => {
    const client = cli.find((c) => c.id === a.clientId)!;
    const service = svc.find((s) => s.id === a.serviceId)!;
    const prof = professionals.find((p) => p.id === (a.professionalId ?? 'prof_leticia'))!;
    const startAt = toIso(addDays(today, a.dayOffset), a.time);
    const created = new Date(new Date(startAt).getTime() - 7 * DAY).toISOString();
    return {
      id: a.id,
      tenantId: TENANT_ID,
      clientId: client.id,
      clientName: client.fullName,
      serviceId: service.id,
      serviceName: service.name,
      professionalId: prof.id,
      professionalName: prof.name,
      startAt,
      endAt: endAtFor(startAt, service),
      status: a.status,
      priceInCents: service.priceInCents,
      signalInCents: a.signalInCents ?? 0,
      notes: a.notes,
      source: a.source ?? 'admin',
      history: [{ at: created, from: null, to: a.status }],
      createdAt: created,
      updatedAt: created,
      ...(a.status === 'completed' ? { paidInCents: service.priceInCents, paymentMethod: METHODS[i % METHODS.length], paidAt: endAtFor(startAt, service) } : {}),
    };
  });
  return {
    version: DB_VERSION,
    settings: [{ ...defaultSettings(TENANT_ID), storeName: 'Letícia Mariana', tagline: 'Beauty', ownerName: 'Letícia Mariana' }, { ...defaultSettings(OTHER_TENANT_ID), storeName: 'Outra empresa', ownerName: 'Outra pessoa' }],
    tenants: [
      { id: TENANT_ID, name: 'Letícia Mariana Beauty · Studio Centro', active: true, plan: 'equipe', seats: 2 },
      { id: OTHER_TENANT_ID, name: 'Outra empresa (teste de isolamento)', active: true },
    ],
    professionals,
    services: svc,
    clients: cli,
    appointments: apts,
    blocks: [
      {
        id: 'blk_curso',
        tenantId: TENANT_ID,
        professionalId: 'prof_leticia',
        startAt: toIso(addDays(today, 4), '13:00'),
        endAt: toIso(addDays(today, 4), '17:00'),
        reason: 'Curso de atualização (exemplo)',
        createdAt: new Date(now).toISOString(),
      },
    ],
    expenses: expenses.map(({ dayOffset, ...e }) => ({ ...e, tenantId: TENANT_ID, date: addDays(today, dayOffset), createdAt: new Date(now).toISOString() })),
    alerts: [
      { id: 'alert_estoque', tenantId: TENANT_ID, kind: 'stock_low', title: 'Estoque baixo: cola para olhos sensíveis', description: 'Restam 2 frascos. O mínimo configurado é 3.', isExample: true },
      { id: 'alert_lembrete', tenantId: TENANT_ID, kind: 'reminder_failed', title: 'Lembrete não entregue', description: 'A mensagem de lembrete de amanhã para Bianca Ferraz não chegou. Envie manualmente.', isExample: true },
    ],
  };
}
