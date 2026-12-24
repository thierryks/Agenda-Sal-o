export type AppointmentStatus =
  | 'pending_confirmation'
  | 'confirmed'
  | 'signal_pending'
  | 'signal_paid'
  | 'in_progress'
  | 'completed'
  | 'cancelled_by_client'
  | 'cancelled_by_business'
  | 'no_show'
  | 'rescheduled';

export type BookingSource = 'admin' | 'website' | 'whatsapp' | 'instagram' | 'phone' | 'in_person';

export type ClientSource =
  | 'instagram'
  | 'whatsapp'
  | 'indicacao'
  | 'google'
  | 'passou_na_frente'
  | 'outro';

export type ServiceCategory = 
  | 'extensao'
  | 'manutencao'
  | 'remocao'
  | 'sobrancelhas'
  | 'cabelo'
  | 'unhas'
  | 'maquiagem'
  | 'estetica'
  | 'depilacao'
  | 'massagem'
  | 'outros';

export type PlanId = 'individual' | 'equipe';

export interface Tenant {
  id: string;
  name: string;
  active: boolean;
  /** Plano contratado. Na demonstração fica como equipe. */
  plan?: PlanId;
  /** Quantas pessoas podem ter acesso (login) à loja. */
  seats?: number;
  /** Até quando o plano está pago (código de ativação). Vazio = sem plano ativo. */
  paidUntil?: string | null;
  /** Salão no teste grátis (ainda sem código pago). */
  trial?: boolean;
}

/** Configurações do sistema, editadas no painel do administrador. Preços em centavos. */
export interface AppConfig {
  prices: { individual: number; equipeBase: number; equipeExtraPerson: number };
  trialEnabled: boolean;
  trialDays: number;
  trialPlan: PlanId;
  trialSeats: number;
  sellerName: string;
  /** Só números, com DDI e DDD (ex.: 5521999998888). */
  sellerWhatsapp: string;
  paymentInfo: string;
  /** Pagamento pelo app (Mercado Pago) ligado no painel. */
  payEnabled: boolean;
  payPix: boolean;
  payCard: boolean;
  /** Preço do período inteiro (o do mês fica em `prices`). */
  cyclePrices: Record<LongCycle, { individual: number; equipeBase: number; equipeExtraPerson: number }>;
  /** Desconto em % sobre o preço de cada período. */
  discounts: Record<PlanCycle, number>;
}

export type LongCycle = 'quarter' | 'semester' | 'year';
export type PlanCycle = 'month' | LongCycle;
export type PayMethod = 'pix' | 'card';

/** Escolha de plano levada para o Mercado Pago. */
export interface PlanOrder {
  id: string;
  plan: PlanId;
  seats: number;
  method: PayMethod;
  cycle: PlanCycle;
  /** Cartão mensal: cobra sozinho até cancelar. */
  recurring: boolean;
  amountInCents: number;
  status: 'pending' | 'active' | 'paused' | 'paid' | 'cancelled';
  checkoutUrl: string | null;
  createdAt: string;
}

/** Pagamento que o Mercado Pago informou. */
export interface PlanPayment {
  id: string;
  orderId: string;
  amountInCents: number;
  status: string;
  /** Já somou tempo ao plano. */
  credited: boolean;
  /** Aprovado, mas não liberou: valor menor, ou mais gente que o plano pago. */
  held: 'amount' | 'seats' | null;
  createdAt: string;
}

export interface Billing {
  orders: PlanOrder[];
  payments: PlanPayment[];
}

/** Código de ativação gerado no painel do administrador. */
export interface ActivationCode {
  code: string;
  plan: PlanId;
  seats: number;
  days: number;
  note: string;
  createdAt: string;
  redeemedAt?: string | null;
  /** Salão que usou o código. */
  tenantId?: string | null;
}

/** Salão visto pelo administrador. */
export interface AdminTenant {
  id: string;
  name: string;
  ownerEmail: string | null;
  plan: PlanId;
  seats: number;
  used: number;
  paidUntil: string | null;
  createdAt: string;
  /** false: suspenso pelo administrador. */
  active: boolean;
  trial: boolean;
}

/** Registro do histórico do plano de um salão. */
/** Linha do registro de segurança do painel. */
export interface SecurityEvent {
  id: string;
  kind: string;
  detail: string;
  device: string | null;
  ip: string | null;
  createdAt: string;
  /** A entrada é a deste aparelho. */
  mine: boolean;
}

export interface PlanEvent {
  id: string;
  kind: 'code' | 'renew' | 'plan' | 'suspend' | 'reactivate' | 'payment' | 'refund';
  detail: string;
  createdAt: string;
}

/** own: só a própria agenda · view_team: vê a da equipe · edit_team: vê e marca para a equipe. */
export type AgendaAccess = 'own' | 'view_team' | 'edit_team';
/** none: não vê · own: só o que ela atendeu · all: financeiro do salão. */
export type FinanceAccess = 'none' | 'own' | 'all';
/** own: só as clientes que atende ou cadastrou · all: todas as clientes do salão. */
export type ClientsAccess = 'own' | 'all';

/** Pessoa com login na loja. */
export interface Member {
  userId: string;
  tenantId: string;
  role: 'owner' | 'staff';
  professionalId?: string;
  name: string;
  agendaAccess: AgendaAccess;
  financeAccess: FinanceAccess;
  clientsAccess: ClientsAccess;
}

/** Convite para alguém da equipe criar o próprio login. */
export interface Invite {
  id: string;
  tenantId: string;
  email: string;
  professionalId?: string;
  agendaAccess: AgendaAccess;
  financeAccess: FinanceAccess;
  clientsAccess: ClientsAccess;
  createdAt: string;
}

export type Specialty = 'lash' | 'sobrancelha' | 'nail' | 'cabelo' | 'maquiagem' | 'estetica' | 'depilacao' | 'massagem' | 'recepcao';

export interface Professional {
  id: string;
  tenantId: string;
  name: string;
  active: boolean;
  /** O que a pessoa faz (pode ter mais de uma). */
  specialties: Specialty[];
  /** Cor que identifica a profissional na agenda (#rrggbb). */
  color: string;
}

export type ThemeMode = 'light' | 'dark' | 'system';
export type TeamMode = 'solo' | 'team';

export interface Service {
  id: string;
  tenantId: string;
  name: string;
  category: ServiceCategory;
  durationMinutes: number;
  preparationIntervalMinutes: number;
  priceInCents: number;
  description?: string;
  active: boolean;
}

export interface Client {
  id: string;
  tenantId: string;
  fullName: string;
  /** Só dígitos, com 55 + DDD. Ex.: 5521900001001 */
  phone: string;
  birthDate?: string;
  instagram?: string;
  preferredService?: string;
  emergencyContact?: string;
  source?: ClientSource;
  notes?: string;
  sensitivities?: string;
  active: boolean;
  /** Dados pessoais apagados a pedido da cliente (LGPD). */
  anonymizedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StatusChange {
  at: string;
  from: AppointmentStatus | null;
  to: AppointmentStatus;
}

export interface Appointment {
  id: string;
  tenantId: string;
  clientId: string;
  clientName: string;
  serviceId: string;
  serviceName: string;
  professionalId: string;
  professionalName: string;
  startAt: string;
  /** Inclui o tempo de preparo. */
  endAt: string;
  status: AppointmentStatus;
  /** Vazio = escondido: quem está usando não pode ver este valor. Nunca trate como zero na tela. */
  priceInCents?: number;
  /** Vazio = escondido. Zero = sem sinal. */
  signalInCents?: number;
  notes?: string;
  source: BookingSource;
  history: StatusChange[];
  /** Quando o sinal foi recebido (gravado pelo banco). */
  signalPaidAt?: string;
  /** Quanto foi recebido no total (inclui o sinal). Registrado ao concluir. */
  paidInCents?: number;
  paymentMethod?: PaymentMethod;
  paidAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type PaymentMethod = 'pix' | 'dinheiro' | 'debito' | 'credito' | 'outro';

/** Período fechado na agenda (folga, curso, almoço). professionalId vazio = todas. */
export interface TimeBlock {
  id: string;
  tenantId: string;
  professionalId: string | null;
  startAt: string;
  endAt: string;
  reason: string;
  createdAt: string;
  /** Preenchido quando o bloqueio vem de um horário fixo (não é apagado sozinho). */
  recurringId?: string;
}

/** Horário fixo que se repete (ex.: almoço), enquanto estiver ligado. professionalId vazio = studio todo. */
export interface RecurringBlock {
  id: string;
  tenantId: string;
  professionalId: string | null;
  /** 0 = domingo ... 6 = sábado. */
  weekdays: number[];
  /** HH:MM */
  startTime: string;
  endTime: string;
  reason: string;
  active: boolean;
  createdAt: string;
}

export type ExpenseCategory = 'material' | 'aluguel' | 'contas' | 'marketing' | 'equipamento' | 'comissao' | 'outro';

export interface Expense {
  id: string;
  tenantId: string;
  /** Dia da despesa (aaaa-mm-dd). */
  date: string;
  description: string;
  amountInCents: number;
  category: ExpenseCategory;
  createdAt: string;
}

export interface Alert {
  id: string;
  tenantId: string;
  kind: 'stock_low' | 'reminder_failed';
  title: string;
  description: string;
  isExample?: boolean;
}

export interface StoreSettings {
  tenantId: string;
  /** Nome da loja, mostrado no topo e no login. */
  storeName: string;
  /** Linha pequena abaixo do nome (ex.: BEAUTY). */
  tagline: string;
  /** Nome de quem usa o app (perfil). */
  ownerName: string;
  /** Paleta pronta (ver lib/theme.ts). */
  paletteId: string;
  /** Cor principal personalizada (#rrggbb), opcional. */
  customPrimary?: string;
  /** Logo em data URI (base64). No Supabase vira um arquivo no Storage. */
  logoUri?: string;
  /** Cor de destaque personalizada (#rrggbb), opcional. */
  customAccent?: string;
  /** Cor das letras personalizada (#rrggbb), opcional. */
  customText?: string;
  themeMode: ThemeMode;
  /** Tamanho do texto e dos botões: 0.9 (menor) a 1.2 (maior). */
  textScale: number;
  /** Uma pessoa só (esconde a escolha de profissional) ou equipe. */
  teamMode: TeamMode;
  /** No modo individual, quem atende. */
  mainProfessionalId?: string;
  /** Agenda */
  openingTime: string;
  closingTime: string;
  /** 0 = domingo. */
  workingWeekdays: number[];
  slotStepMinutes: number;
  minFreeSlotMinutes: number;
  maintenanceFromDays: number;
  maintenanceToDays: number;
  newClientDays: number;
  /** Pede confirmação antes de cancelar, marcar falta ou remarcar. */
  confirmDestructive: boolean;
  /** A dona já passou pelo passo a passo do primeiro acesso. */
  onboardingDone: boolean;
  /** Agendamento pela cliente com link. Indefinido antes da migração do link. */
  bookingEnabled?: boolean;
  /** Final do link (ex.: studio-bella). Só muda por set_booking_slug. */
  bookingSlug?: string;
  /** Até quantos dias à frente a cliente pode marcar. */
  bookingMaxDays?: number;
  /** Antecedência mínima, em horas. */
  bookingMinHours?: number;
  /** true: entra confirmado; false: entra aguardando confirmação. */
  bookingAutoConfirm?: boolean;
  /** Serviços que aparecem no link (vazio = todos os ativos). */
  bookingServiceIds?: string[];
  /** Textos das mensagens de WhatsApp (vazio = texto padrão, ver lib/messages.ts). */
  messageTemplates?: Partial<Record<'booked' | 'confirm' | 'reminder' | 'signal' | 'payment', string>>;
  /** Chave Pix que vai na mensagem de pedir sinal. */
  pixKey?: string;
  /** Fuso do salão, usado no link e nos bloqueios. Indefinido antes da migração. */
  timezone?: string;
  updatedAt: string;
}

export interface DbState {
  version: number;
  settings: StoreSettings[];
  tenants: Tenant[];
  professionals: Professional[];
  services: Service[];
  clients: Client[];
  appointments: Appointment[];
  blocks: TimeBlock[];
  expenses: Expense[];
  alerts: Alert[];
  /** Horários fixos (almoço etc.). */
  recurringBlocks?: RecurringBlock[];
  /** Só na conta on-line. */
  members?: Member[];
  invites?: Invite[];
}

/** O que a página pública do link mostra (sem dados de outras clientes). */
export interface PublicBookingPage {
  storeName: string;
  tagline: string;
  logoUrl?: string;
  workingWeekdays: number[];
  maxDays: number;
  autoConfirm: boolean;
  timezone: string;
  services: { id: string; name: string; durationMinutes: number; priceInCents: number; description?: string }[];
  professionals: { id: string; name: string }[];
}

export interface PublicBookingResult {
  id: string;
  startAt: string;
  serviceName: string;
  professionalName: string;
  priceInCents: number;
  status: AppointmentStatus;
  storeName: string;
}
