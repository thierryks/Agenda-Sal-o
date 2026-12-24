// Camada de dados local. Guarda tudo no aparelho (AsyncStorage: localStorage no navegador).
// A interface (useDb) foi pensada para trocar depois por um backend sem mexer nas telas.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Linking from 'expo-linking';
import { AppState, Platform } from 'react-native';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { OFFLINE_MESSAGE, OFFLINE_RE, SERVER_ERROR_CODE, serverMessage } from '@/lib/errors';
import { dateKeyOf, newId } from '@/lib/format';
import { EMPTY_LEGAL_INFO, PRIVACY_VERSION, TERMS_VERSION, type LegalInfo } from '@/lib/legal';
import { defaultCyclePrices, NO_DISCOUNTS, PLAN_PRICES } from '@/lib/plans';
import { endAtFor, expandRecurring, findBlockConflicts, findConflicts, nextStatuses, occupiesSchedule, sortByStart, timeToMinutes } from '@/lib/rules';
import type { ActivationCode, AdminTenant, AgendaAccess, AppConfig, Appointment, AppointmentStatus, Billing, BookingSource, Client, ClientsAccess, DbState, Expense, FinanceAccess, Invite, Member, PaymentMethod, PlanEvent, PlanId, Professional, RecurringBlock, SecurityEvent, Service, StoreSettings, TimeBlock } from '@/lib/types';
import { createSeed, DB_VERSION, defaultSettings, emptyDb, TENANT_ID } from './seed';
import { AUTH_STORAGE_KEY, retryLoginNow, supabase } from './supabase/client';
import * as remote from './supabase/remote';

const DB_KEY = 'lmbeauty:db';
const SESSION_KEY = 'lmbeauty:session';
/** Senha da demonstração antiga (não existe mais); só é apagada do aparelho. */
const LEGACY_AUTH_KEY = 'lmbeauty:auth';
/** Última cópia dos dados da conta on-line, para abrir rápido e sem internet. */
const CLOUD_KEY = 'lmbeauty:cloud-cache';
/** Último salão aberto por conta (quem trabalha em mais de um). */
const LAST_TENANT_KEY = 'lmbeauty:last-tenant';
/** Até quando os horários marcados pelo link já foram avisados, por salão. */
const BOOKINGS_SEEN_KEY = 'lmbeauty:bookings-seen';
/** De quanto em quanto tempo o app confere se algo mudou em outro aparelho. */
const POLL_MS = 45_000;
/** Quanto esperar as gravações pendentes antes de sair da conta. */
const FLUSH_MS = 5_000;

// Demonstração aberta pelo painel do administrador (dados fictícios, só na memória).
export const DEMO_LOGIN = { phone: '5521900000000', userName: 'Ana Souza' };

export class ConflictError extends Error {
  constructor(public conflicts: Appointment[], public blocks: TimeBlock[] = []) {
    super(conflicts.length ? 'Este horário já está ocupado para esta profissional.' : 'Este horário está bloqueado na agenda.');
  }
}
export class ValidationError extends Error {}
export class DuplicatePhoneError extends Error {
  constructor(public existing: Client) {
    super('Já existe uma cliente com este telefone.');
  }
}

export interface Session {
  userName: string;
  tenantId: string;
  /** demo: dados fictícios só no aparelho. cloud: conta de verdade no Supabase. */
  mode?: 'demo' | 'cloud';
  userId?: string;
  email?: string;
  /** Conta criada, mas ainda sem loja (falta o passo "Criar sua loja"). */
  needsStore?: boolean;
  /** Dono do sistema: gera códigos de ativação no painel do administrador. */
  isAdmin?: boolean;
  /** Demonstração aberta pelo painel do administrador: ao sair, volta para a conta dele. */
  demoFromAdmin?: boolean;
}

/** Usado até carregar as configurações do servidor (ou antes da migração delas). */
export const DEFAULT_APP_CONFIG: AppConfig = {
  prices: { ...PLAN_PRICES },
  trialEnabled: false,
  trialDays: 7,
  trialPlan: 'equipe',
  trialSeats: 2,
  sellerName: '',
  sellerWhatsapp: '',
  paymentInfo: '',
  payEnabled: false,
  payPix: true,
  payCard: true,
  cyclePrices: defaultCyclePrices(PLAN_PRICES),
  discounts: NO_DISCOUNTS,
};

/** Bloqueios de um dia mais os horários fixos que caem entre as datas do período. */
function blocksAround(d: DbState, startAt: string, endAt: string): TimeBlock[] {
  return [...d.blocks, ...expandRecurring(d.recurringBlocks, dateKeyOf(startAt), dateKeyOf(endAt))];
}

/** Traduz o erro para algo que a pessoa entenda. O que não conhecemos vira a frase padrão (ver lib/errors). */
export function friendlyError(err: unknown, fallback = 'Não foi possível concluir agora. Tente de novo.'): string {
  // Frases escritas no próprio app.
  if (err instanceof ValidationError) return err.message;
  if (err instanceof remote.RemoteError) return (err.ours ? err.message : serverMessage(err.message, err.code)) ?? fallback;
  if (err instanceof Error && OFFLINE_RE.test(err.message)) return OFFLINE_MESSAGE;
  return fallback;
}

/**
 * O login ainda está guardado? Se `getSession` não devolve a sessão mas ele continua aqui, é só falta de
 * internet (ou outra aba renovando). Quando o login acaba de verdade, o Supabase apaga o que estava guardado.
 */
async function loginStored(): Promise<boolean> {
  return !!(await AsyncStorage.getItem(AUTH_STORAGE_KEY).catch(() => null));
}

/** Sem login válido o Supabase trataria a pessoa como visitante, e pareceria que ela perdeu o acesso. */
async function requireLogin() {
  const { data } = await supabase.auth.getSession();
  if (data.session) return;
  if (await loginStored()) throw new remote.RemoteError('network');
  throw new remote.RemoteError('Seu login venceu. Saia e entre de novo.');
}

/** O salão não aparece mais para a conta: foi tirada da equipe ou o salão foi apagado. */
function isLostAccess(err: unknown): boolean {
  return err instanceof remote.RemoteError && err.code === 'PGRST116';
}

/** Erro do login do Supabase: a mensagem é em inglês e só aparece depois de traduzida por friendlyError. */
function authCheck<T extends { error: { message: string } | null }>(res: T): T {
  if (res.error) throw new remote.RemoteError(res.error.message, SERVER_ERROR_CODE);
  return res;
}

export interface NewAppointmentInput {
  clientId: string;
  serviceId: string;
  professionalId: string;
  startAt: string;
  status: AppointmentStatus;
  signalInCents: number;
  notes?: string;
  source: BookingSource;
}

export type ClientInput = Omit<Client, 'id' | 'tenantId' | 'createdAt' | 'updatedAt' | 'active'>;
export type ServiceInput = Omit<Service, 'id' | 'tenantId'>;
export type SettingsInput = Partial<Omit<StoreSettings, 'tenantId' | 'updatedAt'>>;
export type ProfessionalInput = Omit<Professional, 'id' | 'tenantId'>;
export type BlockInput = Omit<TimeBlock, 'id' | 'tenantId' | 'createdAt'>;
export type ExpenseInput = Omit<Expense, 'id' | 'tenantId' | 'createdAt'>;
export interface PaymentInput {
  /** Vazio = quem registra não vê o valor: o banco considera o preço. */
  paidInCents?: number;
  paymentMethod: PaymentMethod;
}
export interface MemberAccess {
  agendaAccess: AgendaAccess;
  financeAccess: FinanceAccess;
  clientsAccess: ClientsAccess;
}

/** Atualiza dados salvos de versões anteriores sem perder o que a usuária criou. */
const PRO_COLORS = ['#b8860b', '#7a5c8e', '#4f6e4b', '#a0524d', '#3f6c8a', '#8a6d3b'];

function migrate(raw: any): DbState | null {
  if (!raw || typeof raw.version !== 'number' || raw.version > DB_VERSION) return null;
  let d = raw;
  if (d.version === 1) d = { ...d, version: 2, settings: d.tenants.map((t: { id: string }) => defaultSettings(t.id)) };
  if (d.version === 2) {
    d = {
      ...d,
      version: 3,
      // Configurações novas ganham o valor padrão; o que já existia é mantido.
      settings: d.settings.map((x: StoreSettings) => ({ ...defaultSettings(x.tenantId), ...x })),
      professionals: d.professionals.map((p: Omit<Professional, 'specialties' | 'color'>, i: number) => ({ specialties: ['lash'], color: PRO_COLORS[i % PRO_COLORS.length], ...p })),
    };
  }
  if (d.version === 3) d = { ...d, version: 4, blocks: [], expenses: [] };
  if (d.version === 4) {
    d = {
      ...d,
      version: 5,
      settings: d.settings.map((x: Omit<StoreSettings, 'onboardingDone'>) => ({ onboardingDone: true, ...x })),
      tenants: d.tenants.map((t: { id: string }) => ({ plan: 'equipe', seats: 2, ...t })),
    };
  }
  return d as DbState;
}

/** Para onde o link do e-mail de nova senha volta: a página web ou o app (lmbeauty://). */
/** Para onde volta o link de confirmação de conta: a tela de login deste mesmo endereço. */
/** Navegador ou aparelho usado no aceite (prova do consentimento). */
function userAgent(): string {
  if (Platform.OS === 'web' && typeof navigator !== 'undefined') return String(navigator.userAgent ?? '').slice(0, 400);
  return `${Platform.OS} ${String(Platform.Version ?? '')}`.trim();
}

function confirmRedirectUrl(): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined') return `${window.location.origin}/login?confirmado=1`;
  return Linking.createURL('login', { queryParams: { confirmado: '1' } });
}

function recoveryRedirectUrl(): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined') return `${window.location.origin}/nova-senha`;
  return Linking.createURL('nova-senha');
}

/** A página foi aberta pelo link de "Esqueci minha senha"? */
function isRecoveryUrl(url: string | null | undefined): boolean {
  return !!url && /(^|\/)nova-senha([/?#]|$)/.test(url);
}

/** Lê os parâmetros do link (depois do # ou do ?). */
function linkParams(url: string): Record<string, string> {
  const out: Record<string, string> = {};
  const parts = [url.split('#')[1] ?? '', (url.split('?')[1] ?? '').split('#')[0]];
  for (const part of parts) {
    for (const pair of part.split('&')) {
      if (!pair) continue;
      const [k, v = ''] = pair.split('=');
      out[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, ' '));
    }
  }
  return out;
}

export interface Me {
  isOwner: boolean;
  professionalId?: string;
  agendaAccess: AgendaAccess;
  financeAccess: FinanceAccess;
  /** Pode mexer em agendamentos desta profissional? */
  canEditFor(professionalId: string): boolean;
  /** Pode ver o preço e o valor recebido dos atendimentos desta profissional? */
  seesMoneyOf(professionalId: string): boolean;
  /** Nome de quem está usando (vazio na demonstração). */
  name?: string;
}

export interface PlanStatus {
  plan: PlanId;
  seats: number;
  /** Pessoas com login + convites pendentes. */
  used: number;
  paidUntil?: string | null;
  /** Dias até vencer (negativo = vencido). Indefinido na demonstração. */
  daysLeft?: number;
  /** Plano vencido, nunca ativado ou suspenso: o app para na tela do plano. */
  expired: boolean;
  /** Salão suspenso pelo administrador (um código não libera). */
  suspended?: boolean;
  /** Salão no teste grátis. */
  trial?: boolean;
}

/** Quantos dias antes de vencer o app começa a avisar. */
export const PLAN_WARNING_DAYS = 7;

interface DbContextValue {
  ready: boolean;
  session: Session | null;
  signOut(): Promise<void>;
  /** Desconecta a conta em todos os aparelhos (inclusive este). */
  signOutEverywhere(): Promise<void>;
  /** Conta de verdade no Supabase. */
  cloud: boolean;
  signInEmail(email: string, password: string): Promise<void>;
  /** Devolve 'confirm' quando o Supabase pede para confirmar o e-mail antes de entrar. */
  signUp(name: string, email: string, password: string, acceptedTerms: boolean): Promise<'ok' | 'confirm'>;
  /** Cria a loja com o código de ativação recebido depois do pagamento. */
  createMyStore(storeName: string, ownerName: string, code: string): Promise<void>;
  /** Esta conta pode abrir o salão em teste grátis (sem código). */
  trialAvailable: boolean;
  startTrial(storeName: string, ownerName: string): Promise<void>;
  /** Cria o salão sem plano e abre a tela de pagamento. */
  createUnpaidStore(storeName: string, ownerName: string): Promise<void>;
  /** Pagamento do plano pelo Mercado Pago (só a dona, conta on-line). */
  billing: {
    load(): Promise<Billing>;
    start(c: remote.PaymentChoice): Promise<{ orderId: string; url: string }>;
    /** Confere no Mercado Pago e atualiza o plano. */
    check(orderId: string): Promise<void>;
    cancel(orderId: string): Promise<void>;
    trialAvailable(): Promise<boolean>;
    startTrial(): Promise<void>;
  };
  /** Preços, contato do vendedor e regras do teste grátis (painel do administrador). */
  appConfig: AppConfig;
  /** Abre a demonstração com dados fictícios, sem sair da conta. Nada vai para o servidor. */
  openDemo(): void;
  /** Quem está usando e o que pode ver. Na demonstração, a dona. */
  me: Me;
  /** Plano da loja e vagas usadas (pessoas com login + convites pendentes). */
  plan: PlanStatus;
  members: Member[];
  invites: Invite[];
  /** Renova o plano ou aumenta as vagas com um novo código. */
  redeemCode(code: string): Promise<void>;
  /** Painel do administrador (só funciona para quem está em app_admins). */
  admin: {
    createCode(plan: PlanId, seats: number, days: number, note: string): Promise<string>;
    cancelCode(code: string): Promise<void>;
    codes(): Promise<ActivationCode[]>;
    tenants(): Promise<AdminTenant[]>;
    renew(tenantId: string, days: number): Promise<string>;
    setPlan(tenantId: string, plan: PlanId, seats: number): Promise<void>;
    setActive(tenantId: string, active: boolean, reason: string): Promise<void>;
    events(tenantId: string): Promise<PlanEvent[]>;
    security(): Promise<SecurityEvent[]>;
    billing(tenantId: string): Promise<Billing>;
    saveConfig(c: AppConfig): Promise<void>;
  };
  inviteMember(input: { email: string; professionalId?: string } & MemberAccess): Invite;
  cancelInvite(id: string): void;
  setMemberAccess(userId: string, access: MemberAccess): void;
  removeMember(userId: string): void;
  /** Profissionais que aparecem nas abas da agenda (o que a pessoa pode ver). */
  visibleProfessionals: Professional[];
  /** Atendimentos que entram no financeiro e nos relatórios de quem está usando (todos, só os seus ou nenhum). */
  financeAppointments: Appointment[];
  /** Manda o e-mail com o link para criar uma nova senha. */
  requestPasswordReset(email: string): Promise<void>;
  /** Aberto pelo link de nova senha: o app fica nessa tela até a pessoa salvar ou desistir. */
  recovering: boolean;
  /** Desiste de trocar a senha e volta para como estava. */
  cancelRecovery(): Promise<void>;
  /** Abre a sessão a partir do link do e-mail (tela "nova senha"). */
  startRecoveryFromUrl(url: string): Promise<string>;
  /** Grava a nova senha depois de abrir o link e entra na conta. */
  finishRecovery(newPassword: string): Promise<void>;
  confirmPasswordReset(email: string, code: string, newPassword: string): Promise<void>;
  /** Conta aberta, mas o salão ainda não foi baixado neste aparelho (ex.: abriu sem internet). */
  waitingData: boolean;
  /** Salões em que a pessoa tem acesso. */
  tenants: remote.MyTenant[];
  switchTenant(id: string): Promise<void>;
  /** Aviso que não é erro (ex.: entrou na equipe de outro salão). */
  notice: string | null;
  clearNotice(): void;
  /** Último erro ao salvar no servidor (a mudança que falhou é desfeita na tela). */
  syncError: string | null;
  clearSyncError(): void;
  /** Baixa de novo tudo do servidor. */
  refresh(): Promise<void>;
  db: DbState;
  /** Só os dados da empresa da sessão. */
  scoped: Omit<DbState, 'version' | 'tenants' | 'settings' | 'recurringBlocks'> & { tenantName: string; recurringBlocks: RecurringBlock[] };
  /** Horário fixo (almoço etc.): cria ou altera. */
  saveRecurringBlock(id: string | null, input: Omit<RecurringBlock, 'id' | 'tenantId' | 'createdAt'>): RecurringBlock;
  removeRecurringBlock(id: string): void;
  checkAvailability(input: { serviceId: string; professionalId: string; startAt: string; ignoreId?: string }): { endAt: string; conflicts: Appointment[]; blocks: TimeBlock[] } | null;
  createAppointment(input: NewAppointmentInput): Appointment;
  /** Muda o status. Ao concluir, registra quanto e como a cliente pagou; ao pedir sinal, o valor dele. */
  setAppointmentStatus(id: string, status: AppointmentStatus, extra?: { payment?: PaymentInput; signalInCents?: number }): void;
  setPayment(id: string, payment: PaymentInput): void;
  addBlock(input: BlockInput): TimeBlock;
  removeBlock(id: string): void;
  saveExpense(id: string | null, input: ExpenseInput): Expense;
  removeExpense(id: string): void;
  /** Troca a senha da conta e desconecta os outros aparelhos. */
  changePassword(current: string, next: string): Promise<void>;
  findClientByPhone(phone: string, ignoreId?: string): Client | undefined;
  createClient(input: ClientInput, opts?: { allowDuplicatePhone?: boolean }): Client;
  updateClient(id: string, input: ClientInput): Client;
  setClientActive(id: string, active: boolean): void;
  /** LGPD: apaga os dados pessoais da cliente (só a dona). Os atendimentos ficam anônimos. */
  anonymizeClient(id: string): Promise<void>;
  saveService(id: string | null, input: ServiceInput): Service;
  saveProfessional(id: string | null, input: ProfessionalInput): Professional;
  /** Profissionais que aparecem na agenda: no modo individual, só a principal. */
  bookableProfessionals: Professional[];
  /** Configurações da loja da sessão (nome, perfil, cores, logo). */
  settings: StoreSettings;
  updateSettings(patch: SettingsInput): void;
  resetDemo(): void;
  /** Termos de Uso e Política de Privacidade (LGPD). */
  legal: {
    /** Último aceite. null = nunca aceitou; undefined = ainda não se sabe (ou fora da conta on-line). */
    accepted: remote.LegalAcceptance | null | undefined;
    /** A conta on-line ainda não aceitou a versão atual: o app mostra a tela de aceite. */
    needsAcceptance: boolean;
    accept(): Promise<void>;
    /** Quem responde pela privacidade (painel do administrador). */
    info: LegalInfo;
    saveInfo(info: Pick<LegalInfo, 'legalName' | 'legalDocument' | 'privacyEmail'>): Promise<void>;
  };
  /** Endereço do link de agendamento da loja (vazio se ainda não tem). */
  bookingUrl: string;
  /** Grava o final do link (studio-bella). Devolve o que ficou, se já existia em outro salão. */
  claimBookingSlug(wanted: string): Promise<string>;
  /** Horários novos marcados pelas clientes no link desde o último aviso. */
  onlineBookingsNotice: number;
  clearOnlineBookingsNotice(): void;
}

/** Endereço do site (para montar o link). Na web, o próprio endereço aberto. */
export function siteOrigin(): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined') return window.location.origin;
  return (process.env.EXPO_PUBLIC_SITE_URL ?? '').replace(/\/+$/, '');
}

export function bookingUrlFor(slug?: string): string {
  const origin = siteOrigin();
  return slug && origin ? `${origin}/agendar/${slug}` : '';
}

const DbContext = createContext<DbContextValue | null>(null);

export function DataProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [db, setDb] = useState<DbState>(() => emptyDb());
  // Referência sempre atual para validações síncronas.
  const dbRef = useRef(db);
  // Quem está usando (para validações dentro das funções de gravação).
  const meRef = useRef<{ isOwner: boolean }>({ isOwner: true });
  useLayoutEffect(() => {
    dbRef.current = db;
  }, [db]);
  const [session, setSession] = useState<Session | null>(null);
  // Hora usada para ver se o plano venceu: atualiza ao entrar e ao baixar os dados de novo.
  const [planNow, setPlanNow] = useState(() => Date.now());
  const [syncError, setSyncError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [tenants, setTenants] = useState<remote.MyTenant[]>([]);
  const [recovering, setRecovering] = useState(() => Platform.OS === 'web' && typeof window !== 'undefined' && isRecoveryUrl(window.location.pathname));
  const [appConfig, setAppConfig] = useState<AppConfig>(DEFAULT_APP_CONFIG);
  const [trialAvailable, setTrialAvailable] = useState(false);
  const [legalAccepted, setLegalAccepted] = useState<remote.LegalAcceptance | null | undefined>(undefined);
  const [legalInfo, setLegalInfo] = useState<LegalInfo>(EMPTY_LEGAL_INFO);
  const loadLegal = useCallback(async () => {
    const [acc, info] = await Promise.all([remote.myLegalAcceptance().catch(() => undefined), remote.publicLegalInfo().catch(() => null)]);
    setLegalAccepted(acc);
    if (info) setLegalInfo(info);
  }, []);
  const loadConfig = useCallback(() => {
    remote
      .loadAppConfig()
      .then((c) => c && setAppConfig(c))
      .catch(() => {});
  }, []);
  const loaded = useRef(false);
  const cloud = session?.mode === 'cloud' && !session.needsStore;
  const cloudRef = useRef<{ userId: string; tenantId: string } | null>(null);
  /** Chamado quando a pessoa perdeu o acesso ao salão (definido mais abaixo). */
  const lostAccessRef = useRef<() => Promise<void>>(async () => {});
  /** O que veio do servidor na última vez (base para baixar só o que mudou). */
  const serverRef = useRef<DbState | null>(null);
  /** Último estado que o servidor confirmou: é para onde a tela volta se uma gravação falhar sem internet. */
  const confirmedRef = useRef<DbState | null>(null);
  /** Resumo dos dados na última vez que baixou. null = precisa baixar de novo. */
  const versionRef = useRef<string | null>(null);

  const apply = useCallback((next: DbState) => {
    dbRef.current = next;
    setDb(next);
  }, []);
  /** Troca de conta ou de salão: esquece o que veio do servidor antes. */
  const forgetServer = useCallback(() => {
    serverRef.current = null;
    confirmedRef.current = null;
    versionRef.current = null;
  }, []);

  // Grava no aparelho com um pequeno atraso, para não travar a tela a cada toque.
  // A demonstração aberta pelo painel fica só na memória. Da conta on-line, só o que o servidor já
  // confirmou: ao abrir sem internet, a pessoa não vê como salvo algo que não foi.
  const pendingRef = useRef(0);
  const persist = useCallback(() => {
    if (!cloudRef.current || pendingRef.current > 0 || !dbRef.current.tenants.length) return;
    AsyncStorage.setItem(CLOUD_KEY, JSON.stringify(dbRef.current)).catch(() => {});
  }, []);
  useEffect(() => {
    if (!loaded.current || !cloud) return;
    const t = setTimeout(persist, 400);
    return () => clearTimeout(t);
  }, [db, cloud, persist]);

  const tenantId = session?.tenantId ?? TENANT_ID;

  const scoped = useMemo(() => {
    const mine = <T extends { tenantId: string }>(list: T[]) => list.filter((x) => x.tenantId === tenantId);
    return {
      tenantName: db.tenants.find((t) => t.id === tenantId)?.name ?? '',
      professionals: mine(db.professionals),
      services: mine(db.services),
      clients: mine(db.clients).sort((a, b) => a.fullName.localeCompare(b.fullName, 'pt-BR')),
      appointments: sortByStart(mine(db.appointments)),
      blocks: sortByStart(mine(db.blocks)),
      recurringBlocks: mine(db.recurringBlocks ?? []).sort((a, b) => a.startTime.localeCompare(b.startTime)),
      expenses: mine(db.expenses).sort((a, b) => b.date.localeCompare(a.date)),
      alerts: mine(db.alerts),
    };
  }, [db, tenantId]);

  // Gravações: uma por vez, na ordem em que a pessoa fez (ex.: cadastrar a profissional antes do convite dela).
  const queueRef = useRef<Promise<unknown>>(Promise.resolve());
  /** Conta as gravações, para saber se entrou uma nova enquanto os dados eram baixados. */
  const pushCountRef = useRef(0);
  const batchErrorRef = useRef<unknown>(null);
  const loadCountRef = useRef(0);

  /**
   * Baixa os dados do servidor e troca os da tela. Espera as gravações pendentes e, se a pessoa mexer
   * em algo no meio do caminho, baixa de novo, para nunca desfazer o que ela acabou de fazer.
   */
  const load = useCallback(
    async (full: boolean) => {
      const c = cloudRef.current;
      if (!c) return;
      versionRef.current = null;
      const mine = ++loadCountRef.current;
      try {
        for (let attempt = 0; attempt < 3; attempt++) {
          await queueRef.current;
          await requireLogin();
          const before = pushCountRef.current;
          // A versão vem antes dos dados: se algo mudar no meio, a próxima conferência baixa de novo.
          const version = await remote.tenantVersion(c.tenantId).catch(() => undefined);
          const fresh = await remote.loadTenant(c.tenantId, c.userId, DB_VERSION, full ? null : serverRef.current);
          // Trocou de conta, ou outra atualização mais nova já começou.
          if (cloudRef.current !== c || loadCountRef.current !== mine) return;
          if (pushCountRef.current !== before) continue;
          serverRef.current = fresh;
          confirmedRef.current = fresh;
          versionRef.current = version ?? null;
          apply(fresh);
          setPlanNow(Date.now());
          return;
        }
      } catch (err) {
        if (cloudRef.current !== c) return;
        if (isLostAccess(err)) {
          await lostAccessRef.current();
          return;
        }
        throw err;
      }
    },
    [apply],
  );
  const refresh = useCallback(() => {
    retryLoginNow();
    return load(true);
  }, [load]);

  /** Alguma gravação falhou: volta a tela para o que está mesmo no servidor. */
  const recover = useCallback(
    async (err: unknown) => {
      setSyncError(`Sua última alteração não foi salva e foi desfeita. ${friendlyError(err)}`);
      const c = cloudRef.current;
      try {
        await load(true);
      } catch {
        // Sem internet: volta para a última cópia confirmada e tenta baixar de novo na próxima conferência.
        if (cloudRef.current === c && pendingRef.current === 0 && confirmedRef.current) apply(confirmedRef.current);
      }
    },
    [load, apply],
  );

  /** Na conta on-line, grava no servidor sem travar a tela. Se falhar, avisa e desfaz na tela. */
  const push = useCallback(
    (task: () => Promise<unknown>) => {
      const c = cloudRef.current;
      if (!c) return;
      pushCountRef.current += 1;
      pendingRef.current += 1;
      queueRef.current = queueRef.current
        .then(async () => {
          // Saiu da conta ou trocou de salão antes de gravar.
          if (cloudRef.current !== c) return;
          await requireLogin();
          await task();
        })
        .catch((err) => {
          batchErrorRef.current ??= err;
        })
        .then(() => {
          pendingRef.current -= 1;
          if (pendingRef.current > 0) return;
          const err = batchErrorRef.current;
          batchErrorRef.current = null;
          if (cloudRef.current !== c) return;
          if (err) recover(err).catch(() => {});
          else {
            confirmedRef.current = dbRef.current;
            persist();
          }
        });
    },
    [recover, persist],
  );

  // Fechar a página com algo ainda sendo salvo: o navegador pergunta antes.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const warn = (e: BeforeUnloadEvent) => {
      if (pendingRef.current > 0) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  /** Espera as gravações pendentes por alguns segundos (ao sair ou trocar de salão). */
  const flush = useCallback(() => Promise.race([queueRef.current, new Promise((r) => setTimeout(r, FLUSH_MS))]), []);

  /** Depois do login no Supabase: acha a loja e baixa os dados. */
  const finishCloudLoginRef = useRef<(user: { id: string; email?: string; user_metadata?: { full_name?: string } }) => Promise<void>>(async () => {});

  /**
   * Tira do aparelho tudo o que é da conta: sessão e a cópia dos dados do salão
   * (clientes, telefones, alergias, financeiro). Assim ninguém vê nada depois de sair.
   */
  const clearLocal = useCallback(async () => {
    apply(emptyDb());
    forgetServer();
    // O login também: sem internet, o Supabase não consegue avisar o servidor e deixaria o acesso guardado.
    await AsyncStorage.multiRemove([SESSION_KEY, CLOUD_KEY, DB_KEY, LEGACY_AUTH_KEY, AUTH_STORAGE_KEY]).catch(() => {});
    setSyncError(null);
    setNotice(null);
    setTenants([]);
    setLegalAccepted(undefined);
    setSession(null);
  }, [apply, forgetServer]);

  const signOut = useCallback(async () => {
    if (session?.demoFromAdmin) {
      // Sai da demonstração e volta para a conta do administrador.
      apply(emptyDb());
      const { data } = await supabase.auth.getUser();
      if (data.user) {
        await finishCloudLoginRef.current(data.user);
        return;
      }
    }
    if (cloudRef.current || session?.mode === 'cloud') {
      await flush();
      cloudRef.current = null;
      // Só neste aparelho. Para desconectar todos existe "Sair de todos os aparelhos".
      // Sem internet a resposta pode demorar: não segura a pessoa, o login sai do aparelho logo abaixo.
      await Promise.race([supabase.auth.signOut({ scope: 'local' }).catch(() => {}), new Promise((r) => setTimeout(r, FLUSH_MS))]);
    }
    await clearLocal();
  }, [session?.mode, session?.demoFromAdmin, clearLocal, apply, flush]);

  const signOutEverywhere = useCallback(async () => {
    await flush();
    if (session?.mode === 'cloud') authCheck(await supabase.auth.signOut({ scope: 'global' }));
    cloudRef.current = null;
    await clearLocal();
  }, [session?.mode, clearLocal, flush]);

  const finishCloudLogin = useCallback(async (user: { id: string; email?: string; user_metadata?: { full_name?: string } }, wantedTenant?: string, joined?: string) => {
    const userName = user.user_metadata?.full_name || user.email || 'Minha conta';
    // O convite vem primeiro: quem já tem um salão também pode ser chamada para a equipe de outro.
    const invited = joined ?? (await remote.acceptInvite());
    const [mine, isAdmin, last] = await Promise.all([remote.myTenants(user.id), remote.isAdmin(), AsyncStorage.getItem(`${LAST_TENANT_KEY}:${user.id}`).catch(() => null), loadLegal()]);
    loadConfig();
    setTenants(mine);
    const tid = [invited, wantedTenant, last].find((id) => id && mine.some((t) => t.id === id)) ?? mine[0]?.id;
    if (!tid) {
      setTrialAvailable(await remote.trialAvailable());
      const s: Session = { mode: 'cloud', userId: user.id, email: user.email, userName, tenantId: '', needsStore: true, isAdmin };
      await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(s));
      setRecovering(false);
      setSession(s);
      return;
    }
    const version = await remote.tenantVersion(tid).catch(() => undefined);
    const fresh = await remote.loadTenant(tid, user.id, DB_VERSION);
    cloudRef.current = { userId: user.id, tenantId: tid };
    serverRef.current = fresh;
    confirmedRef.current = fresh;
    versionRef.current = version ?? null;
    apply(fresh);
    const s: Session = { mode: 'cloud', userId: user.id, email: user.email, userName, tenantId: tid, isAdmin };
    await AsyncStorage.multiSet([[SESSION_KEY, JSON.stringify(s)], [`${LAST_TENANT_KEY}:${user.id}`, tid]]);
    setSyncError(null);
    setNotice(invited === tid && mine.length > 1 ? `Você entrou na equipe de ${fresh.tenants[0]?.name}. Para voltar ao outro salão, use Mais › Trocar de salão.` : null);
    setPlanNow(Date.now());
    setRecovering(false);
    setSession(s);
  }, [loadConfig, loadLegal, apply]);

  const switchTenant = useCallback(
    async (id: string) => {
      const { data } = authCheck(await supabase.auth.getUser());
      if (!data.user) throw new ValidationError('Entre de novo na sua conta.');
      await flush();
      await finishCloudLogin(data.user, id);
    },
    [finishCloudLogin, flush],
  );

  useLayoutEffect(() => {
    finishCloudLoginRef.current = finishCloudLogin;
    // Foi tirada da equipe, ou o salão foi apagado: apaga a cópia do aparelho e procura outro salão da conta.
    lostAccessRef.current = async () => {
      cloudRef.current = null;
      forgetServer();
      apply(emptyDb());
      await AsyncStorage.removeItem(CLOUD_KEY).catch(() => {});
      const { data } = await supabase.auth.getUser();
      if (data.user) await finishCloudLogin(data.user);
      else await clearLocal();
    };
  }, [finishCloudLogin, clearLocal, apply, forgetServer]);

  /** Abre o app: mostra a última cópia guardada na hora e atualiza do servidor logo em seguida. */
  const boot = useCallback(async () => {
    let saved: Session | null = null;
    try {
      const [rawSession, login] = await Promise.all([AsyncStorage.getItem(SESSION_KEY), AsyncStorage.getItem(AUTH_STORAGE_KEY)]);
      saved = rawSession ? JSON.parse(rawSession) : null;
      if (saved && (saved.mode !== 'cloud' || !login)) {
        // Sem login guardado (ou da demonstração antiga, que saiu do app): volta para a tela de entrar.
        await clearLocal();
        saved = null;
      }
      if (saved && !saved.needsStore) {
        const cached = await AsyncStorage.getItem(CLOUD_KEY);
        const migrated = cached ? migrate(JSON.parse(cached)) : null;
        if (migrated && migrated.tenants[0]?.id === saved.tenantId) {
          confirmedRef.current = migrated;
          apply(migrated);
        }
        if (saved.userId) cloudRef.current = { userId: saved.userId, tenantId: saved.tenantId };
      }
      if (saved) setSession(saved);
    } catch {
      // Dados corrompidos: começa pelo login.
      saved = null;
    } finally {
      loaded.current = true;
      setReady(true);
    }
    if (!saved) return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) {
      // Só sai da conta se o login acabou de verdade. Sem internet, segue com a cópia guardada.
      if (await loginStored()) setSyncError('Sem internet. Mostrando a última cópia guardada neste aparelho.');
      else {
        cloudRef.current = null;
        await clearLocal();
      }
      return;
    }
    const user = data.session.user;
    if (saved.userId && saved.userId !== user.id) {
      // Sobrou o login de um link de nova senha que não foi concluído: é outra conta.
      cloudRef.current = null;
      await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
      await clearLocal();
      return;
    }
    cloudRef.current ??= saved.needsStore ? null : { userId: user.id, tenantId: saved.tenantId };
    loadConfig();
    loadLegal();
    if (saved.needsStore) {
      remote.trialAvailable().then(setTrialAvailable).catch(() => {});
      return;
    }
    remote.myTenants(user.id).then(setTenants).catch(() => {});
    try {
      await load(true);
      // Convite feito enquanto a pessoa já estava com a conta aberta.
      const invited = await remote.acceptInvite();
      if (invited && cloudRef.current && invited !== cloudRef.current.tenantId) await finishCloudLogin(user, undefined, invited);
    } catch (err) {
      setSyncError(`Não deu para atualizar do servidor. Mostrando a última cópia. ${friendlyError(err)}`);
    }
  }, [apply, clearLocal, finishCloudLogin, load, loadConfig, loadLegal]);

  // Aberto pelo link de nova senha: não entra na conta que estava aberta neste aparelho.
  const recoveringRef = useRef(recovering);
  const booted = useRef(false);
  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    (async () => {
      const initial = Platform.OS === 'web' ? null : await Linking.getInitialURL().catch(() => null);
      if (recoveringRef.current || isRecoveryUrl(initial)) {
        setRecovering(true);
        loaded.current = true;
        setReady(true);
        return;
      }
      await boot();
    })();
  }, [boot]);
  // No celular, o link pode chegar com o app já aberto.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = Linking.addEventListener('url', ({ url }) => {
      if (isRecoveryUrl(url)) setRecovering(true);
    });
    return () => sub.remove();
  }, []);

  /** O link abriu uma sessão nova por cima da que estava no aparelho? (ao desistir, ela não pode ficar) */
  const recoveryOpenedRef = useRef(false);
  const cancelRecovery = useCallback(async () => {
    if (recoveryOpenedRef.current) {
      recoveryOpenedRef.current = false;
      cloudRef.current = null;
      await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
      await clearLocal();
    } else if (!session) {
      await boot();
    }
    setRecovering(false);
  }, [boot, clearLocal, session]);

  // Login encerrado fora do app (senha trocada em outro aparelho, "sair de todos"):
  // apaga os dados do aparelho e volta para a tela de entrar.
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT' && cloudRef.current) {
        cloudRef.current = null;
        clearLocal().catch(() => {});
      }
    });
    return () => data.subscription.unsubscribe();
  }, [clearLocal]);

  const openDemo = useCallback(() => {
    cloudRef.current = null;
    const fresh = createSeed();
    apply(fresh);
    setSyncError(null);
    // Não grava a sessão: ao recarregar a página, volta para a conta.
    setSession({ userName: DEMO_LOGIN.userName, tenantId: TENANT_ID, mode: 'demo', demoFromAdmin: true });
  }, [apply]);

  const signInEmail = useCallback(
    async (email: string, password: string) => {
      const { data } = authCheck(await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password }));
      if (!data.user) throw new ValidationError('Não foi possível entrar agora.');
      await finishCloudLogin(data.user);
    },
    [finishCloudLogin],
  );

  const signUp = useCallback(
    async (name: string, email: string, password: string, acceptedTerms: boolean): Promise<'ok' | 'confirm'> => {
      if (!acceptedTerms) throw new ValidationError('Para criar a conta, aceite os Termos de Uso e a Política de Privacidade.');
      // O aceite vai junto com a conta; o banco grava o registro quando a conta é criada.
      const acceptance = { terms_version: TERMS_VERSION, privacy_version: PRIVACY_VERSION, accept_platform: Platform.OS, accept_agent: userAgent() };
      const { data } = authCheck(await supabase.auth.signUp({ email: email.trim().toLowerCase(), password, options: { data: { full_name: name.trim(), ...acceptance }, emailRedirectTo: confirmRedirectUrl() } }));
      if (!data.session || !data.user) return 'confirm';
      await finishCloudLogin(data.user);
      return 'ok';
    },
    [finishCloudLogin],
  );

  const createMyStore = useCallback(
    async (storeName: string, ownerName: string, code: string) => {
      const clean = code.replace(/[^a-z0-9]/gi, '').toUpperCase();
      if (clean.length !== 8) throw new ValidationError('O código de ativação tem 8 letras e números.');
      const { data } = authCheck(await supabase.auth.getUser());
      if (!data.user) throw new ValidationError('Entre de novo na sua conta.');
      await remote.createStore(storeName.trim(), ownerName.trim(), clean);
      await finishCloudLogin(data.user);
    },
    [finishCloudLogin],
  );

  const startTrial = useCallback(
    async (storeName: string, ownerName: string) => {
      const { data } = authCheck(await supabase.auth.getUser());
      if (!data.user) throw new ValidationError('Entre de novo na sua conta.');
      await remote.createTrialStore(storeName.trim(), ownerName.trim());
      await finishCloudLogin(data.user);
    },
    [finishCloudLogin],
  );

  const createUnpaidStore = useCallback(
    async (storeName: string, ownerName: string) => {
      const { data } = authCheck(await supabase.auth.getUser());
      if (!data.user) throw new ValidationError('Entre de novo na sua conta.');
      await remote.createUnpaidStore(storeName.trim(), ownerName.trim());
      await finishCloudLogin(data.user);
    },
    [finishCloudLogin],
  );

  const requestPasswordReset = useCallback(async (email: string) => {
    authCheck(await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo: recoveryRedirectUrl() }));
  }, []);

  const startRecoveryFromUrl = useCallback(async (url: string) => {
    const params = linkParams(url);
    if (params.error_description || params.error) throw new ValidationError(params.error_description || params.error || 'Link inválido.');
    if (params.code) {
      const { data } = authCheck(await supabase.auth.exchangeCodeForSession(params.code));
      recoveryOpenedRef.current = true;
      cloudRef.current = null;
      return data.user?.email ?? '';
    }
    if (!params.access_token || !params.refresh_token) throw new ValidationError('Este link não é válido ou já foi usado. Peça um novo em “Esqueci minha senha”.');
    const { data } = authCheck(await supabase.auth.setSession({ access_token: params.access_token, refresh_token: params.refresh_token }));
    recoveryOpenedRef.current = true;
    cloudRef.current = null;
    return data.user?.email ?? '';
  }, []);

  const finishRecovery = useCallback(
    async (newPassword: string) => {
      if (newPassword.length < 8) throw new ValidationError('A nova senha precisa ter pelo menos 8 caracteres.');
      const { data } = authCheck(await supabase.auth.updateUser({ password: newPassword }));
      if (!data.user) throw new ValidationError('O link venceu. Peça um novo em “Esqueci minha senha”.');
      await finishCloudLogin(data.user);
    },
    [finishCloudLogin],
  );

  const confirmPasswordReset = useCallback(
    async (email: string, code: string, newPassword: string) => {
      if (newPassword.length < 8) throw new ValidationError('A nova senha precisa ter pelo menos 8 caracteres.');
      const { data } = authCheck(await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: 'recovery' }));
      authCheck(await supabase.auth.updateUser({ password: newPassword }));
      if (data.user) await finishCloudLogin(data.user);
    },
    [finishCloudLogin],
  );

  const changePassword = useCallback(async (current: string, next: string) => {
    if (next.length < 8) throw new ValidationError('A nova senha precisa ter pelo menos 8 caracteres.');
    if (session?.mode !== 'cloud' || !session.email) throw new ValidationError('Na demonstração não dá para trocar a senha.');
    if (next === current) throw new ValidationError('A nova senha precisa ser diferente da atual.');
    // Confere a senha atual antes de trocar.
    const check = await supabase.auth.signInWithPassword({ email: session.email, password: current });
    if (check.error) throw new ValidationError('A senha atual está incorreta.');
    authCheck(await supabase.auth.updateUser({ password: next }));
    // Quem tinha a senha antiga em outro aparelho perde o acesso.
    await supabase.auth.signOut({ scope: 'others' }).catch(() => {});
  }, [session]);

  const checkAvailability: DbContextValue['checkAvailability'] = useCallback(
    ({ serviceId, professionalId, startAt, ignoreId }) => {
      const d = dbRef.current;
      const service = d.services.find((s) => s.id === serviceId && s.tenantId === tenantId);
      if (!service) return null;
      const endAt = endAtFor(startAt, service);
      return {
        endAt,
        conflicts: findConflicts({ id: ignoreId, tenantId, professionalId, startAt, endAt }, d.appointments),
        blocks: findBlockConflicts({ tenantId, professionalId, startAt, endAt }, blocksAround(d, startAt, endAt)),
      };
    },
    [tenantId],
  );

  const createAppointment: DbContextValue['createAppointment'] = useCallback(
    (input) => {
      const d = dbRef.current;
      const client = d.clients.find((c) => c.id === input.clientId && c.tenantId === tenantId);
      const service = d.services.find((s) => s.id === input.serviceId && s.tenantId === tenantId);
      const prof = d.professionals.find((p) => p.id === input.professionalId && p.tenantId === tenantId);
      if (!client?.active) throw new ValidationError('Escolha uma cliente ativa.');
      if (!service?.active) throw new ValidationError('Escolha um serviço ativo.');
      if (!prof?.active) throw new ValidationError('Escolha uma profissional ativa.');
      if (input.signalInCents > service.priceInCents) throw new ValidationError('O sinal não pode ser maior que o valor do serviço.');
      const endAt = endAtFor(input.startAt, service);
      const conflicts = findConflicts({ tenantId, professionalId: prof.id, startAt: input.startAt, endAt }, d.appointments);
      const blocked = findBlockConflicts({ tenantId, professionalId: prof.id, startAt: input.startAt, endAt }, blocksAround(d, input.startAt, endAt));
      if (conflicts.length || blocked.length) throw new ConflictError(conflicts, blocked);
      const now = new Date().toISOString();
      const apt: Appointment = {
        id: newId('apt'),
        tenantId,
        clientId: client.id,
        clientName: client.fullName,
        serviceId: service.id,
        serviceName: service.name,
        professionalId: prof.id,
        professionalName: prof.name,
        startAt: input.startAt,
        endAt,
        status: input.status,
        priceInCents: service.priceInCents,
        signalInCents: input.signalInCents,
        notes: input.notes,
        source: input.source,
        history: [{ at: now, from: null, to: input.status }],
        createdAt: now,
        updatedAt: now,
      };
      const next = { ...d, appointments: [...d.appointments, apt] };
      apply(next);
      push(() => remote.saveAppointment(apt));
      return apt;
    },
    [tenantId, push, apply],
  );

  /** Troca um agendamento na memória e no servidor. */
  const replaceAppointment = useCallback(
    (before: Appointment, after: Appointment) => {
      const d = dbRef.current;
      apply({ ...d, appointments: d.appointments.map((a) => (a.id === after.id ? after : a)) });
      push(() => remote.updateAppointment(before, after));
    },
    [push, apply],
  );

  const setAppointmentStatus: DbContextValue['setAppointmentStatus'] = useCallback(
    (id, status, extra) => {
      const a = dbRef.current.appointments.find((x) => x.id === id && x.tenantId === tenantId);
      if (!a || !nextStatuses[a.status].includes(status)) return;
      const now = new Date().toISOString();
      const after: Appointment = { ...a, status, updatedAt: now, history: [...(a.history ?? []), { at: now, from: a.status, to: status }] };
      if (status === 'signal_pending') {
        const signal = Math.round(extra?.signalInCents ?? a.signalInCents ?? 0);
        if (signal <= 0) throw new ValidationError('Informe o valor do sinal.');
        // Sem ver o preço, quem confere é o banco.
        if (a.priceInCents !== undefined && signal > a.priceInCents) throw new ValidationError('O sinal não pode ser maior que o valor do serviço.');
        after.signalInCents = signal;
      }
      // "Confirmar sem sinal": deixa de cobrar.
      if (a.status === 'signal_pending' && status === 'confirmed') after.signalInCents = 0;
      if (status === 'signal_paid') after.signalPaidAt = a.signalPaidAt ?? now;
      if (status === 'completed' && extra?.payment) {
        const paid = extra.payment.paidInCents;
        if (paid !== undefined) after.paidInCents = Math.max(0, Math.round(paid));
        after.paymentMethod = extra.payment.paymentMethod;
        after.paidAt = now;
      }
      if (a.status === 'completed') {
        // Conclusão desfeita: o pagamento registrado sai do financeiro.
        after.paidInCents = undefined;
        after.paymentMethod = undefined;
        after.paidAt = undefined;
      }
      replaceAppointment(a, after);
    },
    [tenantId, replaceAppointment],
  );

  const setPayment = useCallback(
    (id: string, payment: PaymentInput) => {
      const paid = payment.paidInCents;
      if (paid !== undefined && (!Number.isInteger(paid) || paid < 0)) throw new ValidationError('Valor inválido.');
      const a = dbRef.current.appointments.find((x) => x.id === id && x.tenantId === tenantId);
      if (!a || a.status !== 'completed') return;
      const now = new Date().toISOString();
      replaceAppointment(a, { ...a, paidInCents: paid ?? a.paidInCents, paymentMethod: payment.paymentMethod, paidAt: now, updatedAt: now });
    },
    [tenantId, replaceAppointment],
  );

  const addBlock = useCallback(
    (input: BlockInput) => {
      if (new Date(input.endAt).getTime() <= new Date(input.startAt).getTime()) throw new ValidationError('O fim precisa ser depois do início.');
      const d = dbRef.current;
      if (input.professionalId && !d.professionals.some((p) => p.id === input.professionalId && p.tenantId === tenantId)) {
        throw new ValidationError('Profissional não encontrada.');
      }
      const block: TimeBlock = { ...input, reason: input.reason.trim() || 'Horário bloqueado', id: newId('blk'), tenantId, createdAt: new Date().toISOString() };
      const next = { ...d, blocks: [...d.blocks, block] };
      apply(next);
      push(() => remote.insertBlock(block));
      return block;
    },
    [tenantId, push, apply],
  );

  const saveRecurringBlock = useCallback(
    (id: string | null, input: Omit<RecurringBlock, 'id' | 'tenantId' | 'createdAt'>) => {
      if (input.weekdays.length === 0) throw new ValidationError('Escolha pelo menos um dia da semana.');
      if (timeToMinutes(input.endTime) <= timeToMinutes(input.startTime)) throw new ValidationError('O fim precisa ser depois do início.');
      const d = dbRef.current;
      if (input.professionalId && !d.professionals.some((p) => p.id === input.professionalId && p.tenantId === tenantId)) throw new ValidationError('Profissional não encontrada.');
      const list = d.recurringBlocks ?? [];
      const current = id ? list.find((r) => r.id === id && r.tenantId === tenantId) : undefined;
      if (id && !current) throw new ValidationError('Horário fixo não encontrado.');
      const saved: RecurringBlock = {
        ...input,
        weekdays: [...new Set(input.weekdays)].sort(),
        reason: input.reason.trim().slice(0, 60) || 'Almoço',
        id: current?.id ?? newId('fixo'),
        tenantId,
        createdAt: current?.createdAt ?? new Date().toISOString(),
      };
      const next = { ...d, recurringBlocks: current ? list.map((r) => (r.id === saved.id ? saved : r)) : [...list, saved] };
      apply(next);
      push(() => remote.saveRecurringBlock(current ?? null, saved));
      return saved;
    },
    [tenantId, push, apply],
  );

  const removeRecurringBlock = useCallback(
    (id: string) => {
      apply({ ...dbRef.current, recurringBlocks: (dbRef.current.recurringBlocks ?? []).filter((r) => !(r.id === id && r.tenantId === tenantId)) });
      push(() => remote.deleteRecurringBlock(id));
    },
    [tenantId, push, apply],
  );

  const removeBlock = useCallback(
    (id: string) => {
      apply({ ...dbRef.current, blocks: dbRef.current.blocks.filter((b) => !(b.id === id && b.tenantId === tenantId)) });
      push(() => remote.deleteBlock(id));
    },
    [tenantId, push, apply],
  );

  const saveExpense = useCallback(
    (id: string | null, input: ExpenseInput) => {
      const description = input.description.trim();
      if (description.length < 2) throw new ValidationError('Descreva a despesa.');
      if (!Number.isInteger(input.amountInCents) || input.amountInCents <= 0) throw new ValidationError('Informe o valor da despesa.');
      const d = dbRef.current;
      let saved: Expense;
      const before = id ? (d.expenses.find((e) => e.id === id && e.tenantId === tenantId) ?? null) : null;
      let expenses: Expense[];
      if (id) {
        if (!before) throw new ValidationError('Despesa não encontrada.');
        saved = { ...before, ...input, description };
        expenses = d.expenses.map((e) => (e.id === id ? saved : e));
      } else {
        saved = { ...input, description, id: newId('exp'), tenantId, createdAt: new Date().toISOString() };
        expenses = [...d.expenses, saved];
      }
      const next = { ...d, expenses };
      apply(next);
      push(() => remote.saveExpenseRow(before, saved));
      return saved;
    },
    [tenantId, push, apply],
  );

  const removeExpense = useCallback(
    (id: string) => {
      apply({ ...dbRef.current, expenses: dbRef.current.expenses.filter((e) => !(e.id === id && e.tenantId === tenantId)) });
      push(() => remote.deleteExpense(id));
    },
    [tenantId, push, apply],
  );

  const findClientByPhone = useCallback(
    (phone: string, ignoreId?: string) => dbRef.current.clients.find((c) => c.tenantId === tenantId && c.phone === phone && c.id !== ignoreId),
    [tenantId],
  );

  const createClient: DbContextValue['createClient'] = useCallback(
    (input, opts) => {
      const existing = findClientByPhone(input.phone);
      if (existing && !opts?.allowDuplicatePhone) throw new DuplicatePhoneError(existing);
      const now = new Date().toISOString();
      const client: Client = { ...input, id: newId('cli'), tenantId, active: true, createdAt: now, updatedAt: now };
      const next = { ...dbRef.current, clients: [...dbRef.current.clients, client] };
      apply(next);
      push(() => remote.saveClient(null, client));
      return client;
    },
    [findClientByPhone, tenantId, push, apply],
  );

  const updateClient: DbContextValue['updateClient'] = useCallback(
    (id, input) => {
      const current = dbRef.current.clients.find((c) => c.id === id && c.tenantId === tenantId);
      if (!current) throw new ValidationError('Cliente não encontrada.');
      const updated: Client = { ...current, ...input, updatedAt: new Date().toISOString() };
      const d = dbRef.current;
      const next = {
        ...d,
        clients: d.clients.map((c) => (c.id === id ? updated : c)),
        appointments: d.appointments.map((a) => (a.clientId === id ? { ...a, clientName: updated.fullName } : a)),
      };
      apply(next);
      push(() => remote.saveClient(current, updated));
      return updated;
    },
    [tenantId, push, apply],
  );

  const setClientActive = useCallback(
    (id: string, active: boolean) => {
      const current = dbRef.current.clients.find((c) => c.id === id && c.tenantId === tenantId);
      if (!current) return;
      const updated = { ...current, active, updatedAt: new Date().toISOString() };
      const next = { ...dbRef.current, clients: dbRef.current.clients.map((c) => (c.id === id ? updated : c)) };
      apply(next);
      push(() => remote.saveClient(current, updated));
    },
    [tenantId, push, apply],
  );

  const anonymizeClient = useCallback(
    async (id: string) => {
      if (!cloudRef.current) throw new ValidationError('Na demonstração não dá para apagar dados.');
      if (!meRef.current.isOwner) throw new ValidationError('Só a dona do salão apaga os dados de uma cliente.');
      await queueRef.current.catch(() => {});
      await remote.anonymizeClient(id);
      await refresh();
    },
    [refresh],
  );

  const saveService: DbContextValue['saveService'] = useCallback(
    (id, input) => {
      if (cloudRef.current && !meRef.current.isOwner) throw new ValidationError('Só a dona do salão cadastra e muda serviços.');
      if (!Number.isInteger(input.priceInCents) || input.priceInCents < 0) throw new ValidationError('Preço inválido.');
      if (input.durationMinutes <= 0) throw new ValidationError('Duração inválida.');
      const d = dbRef.current;
      let saved: Service;
      const before = id ? (d.services.find((s) => s.id === id && s.tenantId === tenantId) ?? null) : null;
      let services: Service[];
      if (id) {
        if (!before) throw new ValidationError('Serviço não encontrado.');
        saved = { ...before, ...input };
        services = d.services.map((s) => (s.id === id ? saved : s));
      } else {
        saved = { ...input, id: newId('svc'), tenantId };
        services = [...d.services, saved];
      }
      const next = { ...d, services };
      apply(next);
      push(() => remote.saveServiceRow(before, saved));
      return saved;
    },
    [tenantId, push, apply],
  );

  const saveProfessional = useCallback(
    (id: string | null, input: ProfessionalInput) => {
      const name = input.name.trim();
      if (name.length < 2) throw new ValidationError('Informe o nome da profissional.');
      const d = dbRef.current;
      let saved: Professional;
      const before = id ? (d.professionals.find((p) => p.id === id && p.tenantId === tenantId) ?? null) : null;
      let professionals: Professional[];
      if (id) {
        if (!before) throw new ValidationError('Profissional não encontrada.');
        saved = { ...before, ...input, name };
        professionals = d.professionals.map((p) => (p.id === id ? saved : p));
      } else {
        saved = { ...input, name, id: newId('prof'), tenantId };
        professionals = [...d.professionals, saved];
      }
      // O nome também muda nos agendamentos já feitos.
      const appointments = id ? d.appointments.map((a) => (a.professionalId === id ? { ...a, professionalName: name } : a)) : d.appointments;
      const next = { ...d, professionals, appointments };
      apply(next);
      push(() => remote.saveProfessionalRow(before, saved));
      return saved;
    },
    [tenantId, push, apply],
  );

  const clearSyncError = useCallback(() => setSyncError(null), []);
  const clearNotice = useCallback(() => setNotice(null), []);
  const waitingData = cloud && !db.tenants.some((t) => t.id === tenantId);

  const settings = useMemo(() => db.settings.find((x) => x.tenantId === tenantId) ?? defaultSettings(tenantId), [db.settings, tenantId]);

  const members = useMemo(() => (db.members ?? []).filter((m) => m.tenantId === tenantId), [db.members, tenantId]);
  const invites = useMemo(() => (db.invites ?? []).filter((i) => i.tenantId === tenantId), [db.invites, tenantId]);

  const me = useMemo<Me>(() => {
    const mine = session?.mode === 'cloud' ? members.find((m) => m.userId === session.userId) : undefined;
    // Conta on-line sem acesso encontrado (tirada da equipe ou dados ainda carregando):
    // vê o mínimo, nunca os menus da dona.
    if (session?.mode === 'cloud' && !session.needsStore && !mine) {
      return { isOwner: false, professionalId: undefined, agendaAccess: 'own', financeAccess: 'none', canEditFor: () => false, seesMoneyOf: () => false, name: session.userName };
    }
    // Na demonstração, quem usa é a dona.
    if (!mine || mine.role === 'owner') {
      return { isOwner: true, professionalId: mine?.professionalId, agendaAccess: 'edit_team', financeAccess: 'all', canEditFor: () => true, seesMoneyOf: () => true, name: mine?.name };
    }
    return {
      isOwner: false,
      professionalId: mine.professionalId,
      agendaAccess: mine.agendaAccess,
      financeAccess: mine.financeAccess,
      canEditFor: (pid: string) => pid === mine.professionalId || mine.agendaAccess === 'edit_team',
      seesMoneyOf: (pid: string) => mine.financeAccess === 'all' || (mine.financeAccess === 'own' && pid === mine.professionalId),
      name: mine.name,
    };
  }, [members, session]);
  useLayoutEffect(() => {
    meRef.current = me;
  }, [me]);

  const plan = useMemo<PlanStatus>(() => {
    const t = db.tenants.find((x) => x.id === tenantId);
    const p: PlanId = t?.plan ?? 'equipe';
    const seats = t?.seats ?? (p === 'individual' ? 1 : 2);
    const used = Math.max(1, members.length) + invites.length;
    if (!cloud) return { plan: p, seats, used, expired: false };
    const until = t?.paidUntil ? new Date(t.paidUntil).getTime() : NaN;
    const daysLeft = Number.isFinite(until) ? Math.ceil((until - planNow) / 86_400_000) : -1;
    const suspended = t?.active === false;
    return { plan: p, seats, used, paidUntil: t?.paidUntil ?? null, daysLeft, suspended, trial: t?.trial === true, expired: suspended || !Number.isFinite(until) || until <= planNow };
  }, [db.tenants, tenantId, members.length, invites.length, cloud, planNow]);

  /** Quem aparece na agenda para a pessoa: tudo (dona e quem vê a equipe) ou só ela. */
  const visibleProfessionals = useMemo(() => {
    const active = scoped.professionals.filter((p) => p.active);
    if (me.agendaAccess === 'own') return active.filter((p) => p.id === me.professionalId);
    if (settings.teamMode !== 'solo') return active;
    const main = active.find((p) => p.id === settings.mainProfessionalId) ?? active[0];
    return main ? [main] : [];
  }, [scoped.professionals, settings.teamMode, settings.mainProfessionalId, me]);

  /** Para quem a pessoa pode marcar horário. */
  const bookableProfessionals = useMemo(() => (me.agendaAccess === 'edit_team' ? visibleProfessionals : visibleProfessionals.filter((p) => p.id === me.professionalId)), [visibleProfessionals, me]);

  const financeAppointments = useMemo(
    () => (me.financeAccess === 'all' ? scoped.appointments : me.financeAccess === 'own' ? scoped.appointments.filter((a) => a.professionalId === me.professionalId) : []),
    [scoped.appointments, me],
  );

  const redeemCode = useCallback(
    async (code: string) => {
      const clean = code.replace(/[^a-z0-9]/gi, '').toUpperCase();
      if (clean.length !== 8) throw new ValidationError('O código de ativação tem 8 letras e números.');
      if (!cloudRef.current) throw new ValidationError('Na demonstração não dá para ativar códigos.');
      await remote.redeemCode(tenantId, clean);
      await refresh();
    },
    [tenantId, refresh],
  );

  const billing = useMemo(() => {
    const online = () => {
      if (!cloudRef.current) throw new ValidationError('Na demonstração não dá para pagar.');
    };
    return {
      load: () => {
        online();
        return remote.loadBilling(tenantId);
      },
      start: (c: remote.PaymentChoice) => {
        online();
        return remote.startPayment(tenantId, c);
      },
      check: async (orderId: string) => {
        online();
        await remote.checkPayment(orderId);
        await refresh();
      },
      cancel: async (orderId: string) => {
        online();
        await remote.cancelSubscription(orderId);
      },
      trialAvailable: () => (cloudRef.current ? remote.trialAvailableFor(tenantId) : Promise.resolve(false)),
      startTrial: async () => {
        online();
        await remote.startTrialFor(tenantId);
        await refresh();
      },
    };
  }, [tenantId, refresh]);

  const admin = useMemo(
    () => ({
      createCode: (p: PlanId, seats: number, days: number, note: string) => remote.adminCreateCode(p, seats, days, note.trim()),
      cancelCode: (code: string) => remote.adminCancelCode(code),
      codes: () => remote.adminCodes(),
      tenants: () => remote.adminTenants(),
      renew: (t: string, days: number) => remote.adminRenew(t, days),
      setPlan: (t: string, p: PlanId, seats: number) => remote.adminSetPlan(t, p, seats),
      setActive: (t: string, active: boolean, reason: string) => remote.adminSetActive(t, active, reason.trim()),
      events: (t: string) => remote.adminTenantEvents(t),
      security: () => remote.adminSecurityEvents(),
      billing: (t: string) => remote.loadBilling(t),
      saveConfig: async (c: AppConfig) => {
        await remote.adminUpdateConfig(c);
        const fresh = await remote.loadAppConfig();
        if (fresh) setAppConfig(fresh);
      },
    }),
    [],
  );

  const inviteMember = useCallback(
    (input: { email: string; professionalId?: string } & MemberAccess) => {
      const email = input.email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ValidationError('E-mail inválido.');
      if (plan.used >= plan.seats) throw new ValidationError('O plano não tem mais vagas. Aumente o número de pessoas no plano.');
      if (invites.some((i) => i.email === email)) throw new ValidationError('Já existe um convite para este e-mail.');
      const invite: Invite = { id: newId('inv'), tenantId, email, professionalId: input.professionalId, agendaAccess: input.agendaAccess, financeAccess: input.financeAccess, clientsAccess: input.clientsAccess, createdAt: new Date().toISOString() };
      apply({ ...dbRef.current, invites: [...(dbRef.current.invites ?? []), invite] });
      push(() => remote.createInvite(invite));
      return invite;
    },
    [tenantId, push, plan, invites, apply],
  );

  const cancelInvite = useCallback(
    (id: string) => {
      apply({ ...dbRef.current, invites: (dbRef.current.invites ?? []).filter((i) => i.id !== id) });
      push(() => remote.deleteInvite(id));
    },
    [push, apply],
  );

  const setMemberAccess = useCallback(
    (userId: string, access: MemberAccess) => {
      const current = (dbRef.current.members ?? []).find((m) => m.userId === userId && m.tenantId === tenantId);
      if (!current || current.role === 'owner') return;
      const updated: Member = { ...current, agendaAccess: access.agendaAccess, financeAccess: access.financeAccess, clientsAccess: access.clientsAccess };
      apply({ ...dbRef.current, members: (dbRef.current.members ?? []).map((m) => (m.userId === userId && m.tenantId === tenantId ? updated : m)) });
      push(() => remote.updateMember(current, updated));
    },
    [tenantId, push, apply],
  );

  const removeMember = useCallback(
    (userId: string) => {
      apply({ ...dbRef.current, members: (dbRef.current.members ?? []).filter((m) => !(m.userId === userId && m.tenantId === tenantId && m.role !== 'owner')) });
      push(() => remote.deleteMember(tenantId, userId));
    },
    [tenantId, push, apply],
  );

  const updateSettings = useCallback(
    (patch: SettingsInput) => {
      const d = dbRef.current;
      const current = d.settings.find((x) => x.tenantId === tenantId) ?? defaultSettings(tenantId);
      const updated = { ...current, ...patch, tenantId, updatedAt: new Date().toISOString() };
      const next = { ...d, settings: [...d.settings.filter((x) => x.tenantId !== tenantId), updated] };
      apply(next);
      const userId = cloudRef.current?.userId;
      if (!userId) return;
      push(async () => {
        const url = await remote.saveSettings(current, updated, userId, { logo: 'logoUri' in patch, ownerName: 'ownerName' in patch });
        // Troca a logo em base64 pelo endereço do arquivo no servidor.
        if (url !== null) apply({ ...dbRef.current, settings: dbRef.current.settings.map((st) => (st.tenantId === tenantId ? { ...st, logoUri: url } : st)) });
      });
    },
    [tenantId, push, apply],
  );

  const claimBookingSlug = useCallback(
    async (wanted: string) => {
      if (!cloudRef.current) throw new ValidationError('Na demonstração não dá para criar o link.');
      const slug = await remote.setBookingSlug(tenantId, wanted);
      const d = dbRef.current;
      const next = { ...d, settings: d.settings.map((st) => (st.tenantId === tenantId ? { ...st, bookingSlug: slug } : st)) };
      apply(next);
      return slug;
    },
    [tenantId, apply],
  );

  // O que mudou em outro aparelho (ou pelo link): confere de tempos em tempos, ao voltar para o app
  // e quando a internet volta. Só baixa os dados quando algo mudou.
  useEffect(() => {
    if (!cloud) return;
    let busy = false;
    let lastBlindLoad = Date.now();
    const check = async () => {
      setPlanNow(Date.now());
      const c = cloudRef.current;
      if (!c || busy || pendingRef.current > 0) return;
      busy = true;
      try {
        await requireLogin();
        const version = await remote.tenantVersion(c.tenantId);
        // Banco sem a função de versão (migração não rodou): atualiza a cada 5 minutos.
        const unknown = version === undefined;
        if (unknown && versionRef.current === null && Date.now() - lastBlindLoad < 5 * 60_000) return;
        if (!unknown && version === versionRef.current && version !== null) return;
        await load(false);
        lastBlindLoad = Date.now();
      } catch {
        // Sem internet: tenta de novo na próxima volta.
      } finally {
        busy = false;
      }
    };
    const timer = setInterval(check, POLL_MS);
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') return;
      retryLoginNow();
      check();
    });
    const web = Platform.OS === 'web' && typeof window !== 'undefined';
    const backOnline = () => {
      retryLoginNow();
      check();
    };
    if (web) window.addEventListener('online', backOnline);
    return () => {
      clearInterval(timer);
      sub.remove();
      if (web) window.removeEventListener('online', backOnline);
    };
  }, [cloud, tenantId, load]);

  // Aviso de horários marcados pelas clientes no link. Guarda no aparelho até onde já avisou,
  // para contar também os que chegaram com o app fechado.
  const [bookingsSeen, setBookingsSeen] = useState<{ tenantId: string; at: number } | null>(null);
  const websiteBookings = useMemo(
    () => (cloud ? scoped.appointments.filter((a) => a.source === 'website' && occupiesSchedule(a.status) && (me.agendaAccess === 'edit_team' || a.professionalId === me.professionalId)) : []),
    [cloud, scoped.appointments, me],
  );
  const lastBookingAt = useMemo(() => websiteBookings.reduce((max, a) => Math.max(max, new Date(a.createdAt).getTime()), 0), [websiteBookings]);
  const markBookingsSeen = useCallback((t: string, at: number) => {
    setBookingsSeen({ tenantId: t, at });
    AsyncStorage.setItem(`${BOOKINGS_SEEN_KEY}:${t}`, String(at)).catch(() => {});
  }, []);
  const hasData = db.tenants.some((t) => t.id === tenantId);
  useEffect(() => {
    if (!cloud || !hasData || bookingsSeen?.tenantId === tenantId) return;
    let alive = true;
    AsyncStorage.getItem(`${BOOKINGS_SEEN_KEY}:${tenantId}`)
      .catch(() => null)
      .then((v) => {
        if (!alive) return;
        // Primeira vez neste aparelho: o que já existe não é novidade.
        if (v === null) markBookingsSeen(tenantId, lastBookingAt);
        else setBookingsSeen({ tenantId, at: Number(v) || 0 });
      });
    return () => {
      alive = false;
    };
  }, [cloud, hasData, tenantId, bookingsSeen, lastBookingAt, markBookingsSeen]);
  const onlineBookingsNotice = useMemo(
    () => (bookingsSeen?.tenantId === tenantId ? websiteBookings.filter((a) => new Date(a.createdAt).getTime() > bookingsSeen.at).length : 0),
    [bookingsSeen, tenantId, websiteBookings],
  );
  const clearOnlineBookingsNotice = useCallback(() => markBookingsSeen(tenantId, lastBookingAt), [markBookingsSeen, tenantId, lastBookingAt]);

  const resetDemo = useCallback(() => {
    // Mantém as configurações da loja; volta só os dados de exemplo.
    const fresh = { ...createSeed(), settings: dbRef.current.settings };
    apply(fresh);
  }, [apply]);

  const legal = useMemo<DbContextValue['legal']>(() => {
    const isCloud = session?.mode === 'cloud';
    return {
      accepted: isCloud ? legalAccepted : undefined,
      // Só bloqueia quando o servidor respondeu: se a migração ainda não rodou, o app segue normal.
      needsAcceptance: isCloud && legalAccepted !== undefined && (legalAccepted === null || legalAccepted.termsVersion !== TERMS_VERSION || legalAccepted.privacyVersion !== PRIVACY_VERSION),
      accept: async () => {
        const at = await remote.acceptLegal(TERMS_VERSION, PRIVACY_VERSION, Platform.OS, userAgent());
        setLegalAccepted({ termsVersion: TERMS_VERSION, privacyVersion: PRIVACY_VERSION, acceptedAt: at });
      },
      info: legalInfo,
      saveInfo: async (i) => {
        await remote.adminUpdateLegal({ legalName: i.legalName.trim(), legalDocument: i.legalDocument.trim(), privacyEmail: i.privacyEmail.trim().toLowerCase() });
        const fresh = await remote.publicLegalInfo();
        if (fresh) setLegalInfo(fresh);
      },
    };
  }, [session?.mode, legalAccepted, legalInfo]);

  const value = useMemo<DbContextValue>(() => ({
    ready,
    session,
    trialAvailable,
    startTrial,
    createUnpaidStore,
    billing,
    appConfig,
    openDemo,
    signOut,
    signOutEverywhere,
    cloud,
    signInEmail,
    signUp,
    createMyStore,
    requestPasswordReset,
    recovering,
    cancelRecovery,
    waitingData,
    tenants,
    switchTenant,
    notice,
    clearNotice,
    startRecoveryFromUrl,
    finishRecovery,
    confirmPasswordReset,
    syncError,
    clearSyncError,
    refresh,
    db,
    scoped,
    checkAvailability,
    createAppointment,
    setAppointmentStatus,
    setPayment,
    addBlock,
    removeBlock,
    saveRecurringBlock,
    removeRecurringBlock,
    saveExpense,
    removeExpense,
    changePassword,
    findClientByPhone,
    createClient,
    updateClient,
    setClientActive,
    anonymizeClient,
    saveService,
    saveProfessional,
    bookableProfessionals,
    visibleProfessionals,
    financeAppointments,
    me,
    plan,
    members,
    invites,
    redeemCode,
    admin,
    inviteMember,
    cancelInvite,
    setMemberAccess,
    removeMember,
    settings,
    updateSettings,
    resetDemo,
    bookingUrl: bookingUrlFor(settings.bookingSlug),
    claimBookingSlug,
    onlineBookingsNotice,
    clearOnlineBookingsNotice,
    legal,
  }), [recovering, cancelRecovery, waitingData, tenants, switchTenant, notice, clearNotice, legal, claimBookingSlug, onlineBookingsNotice, clearOnlineBookingsNotice, ready, session, trialAvailable, startTrial, createUnpaidStore, billing, appConfig, openDemo, signOut, signOutEverywhere, cloud, signInEmail, signUp, createMyStore, requestPasswordReset, startRecoveryFromUrl, finishRecovery, confirmPasswordReset, syncError, clearSyncError, refresh, db, scoped, checkAvailability, createAppointment, setAppointmentStatus, setPayment, addBlock, removeBlock, saveRecurringBlock, removeRecurringBlock, saveExpense, removeExpense, changePassword, findClientByPhone, createClient, updateClient, setClientActive, anonymizeClient, saveService, saveProfessional, bookableProfessionals, visibleProfessionals, financeAppointments, me, plan, members, invites, redeemCode, admin, inviteMember, cancelInvite, setMemberAccess, removeMember, settings, updateSettings, resetDemo]);

  return <DbContext.Provider value={value}>{children}</DbContext.Provider>;
}

export function useDb(): DbContextValue {
  const ctx = useContext(DbContext);
  if (!ctx) throw new Error('useDb precisa estar dentro do DataProvider.');
  return ctx;
}

/** "Agora" fixo por tela, para cálculos estáveis entre renders. */
export function useNow(): number {
  const [now] = useState(() => Date.now());
  return now;
}
