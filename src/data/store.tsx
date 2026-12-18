// Camada de dados local. Guarda tudo no aparelho (AsyncStorage: localStorage no navegador).
// A interface (useDb) foi pensada para trocar depois por um backend sem mexer nas telas.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Linking from 'expo-linking';
import { AppState, Platform } from 'react-native';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { dateKeyOf, newId } from '@/lib/format';
import { EMPTY_LEGAL_INFO, PRIVACY_VERSION, TERMS_VERSION, type LegalInfo } from '@/lib/legal';
import { PLAN_PRICES } from '@/lib/plans';
import { endAtFor, expandRecurring, findBlockConflicts, findConflicts, nextStatuses, sortByStart, timeToMinutes } from '@/lib/rules';
import type { ActivationCode, AdminTenant, AgendaAccess, Appointment, AppointmentStatus, BookingSource, Client, DbState, Expense, FinanceAccess, Invite, AppConfig, Member, PaymentMethod, PlanEvent, PlanId, Professional, RecurringBlock, Service, StoreSettings, TimeBlock } from '@/lib/types';
import { createSeed, DB_VERSION, defaultSettings, emptyDb, TENANT_ID } from './seed';
import { supabase } from './supabase/client';
import * as remote from './supabase/remote';

const DB_KEY = 'lmbeauty:db';
const SESSION_KEY = 'lmbeauty:session';
/** Senha da demonstração antiga (não existe mais); só é apagada do aparelho. */
const LEGACY_AUTH_KEY = 'lmbeauty:auth';
/** Última cópia dos dados da conta on-line, para abrir rápido e sem internet. */
const CLOUD_KEY = 'lmbeauty:cloud-cache';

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
};

/** Bloqueios de um dia mais os horários fixos que caem entre as datas do período. */
function blocksAround(d: DbState, startAt: string, endAt: string): TimeBlock[] {
  return [...d.blocks, ...expandRecurring(d.recurringBlocks, dateKeyOf(startAt), dateKeyOf(endAt))];
}

/** Traduz as mensagens do Supabase para algo que a pessoa entenda. */
export function friendlyError(err: unknown, fallback = 'Não foi possível concluir agora. Tente de novo.'): string {
  if (err instanceof ValidationError || err instanceof remote.RemoteError) {
    const m = err.message;
    if (/Invalid login credentials/i.test(m)) return 'E-mail ou senha incorretos.';
    if (/Email not confirmed/i.test(m)) return 'Confirme seu e-mail pelo link que enviamos e tente de novo.';
    if (/already registered|already been registered/i.test(m)) return 'Já existe uma conta com este e-mail. Use “Entrar”.';
    if (/expired|invalid.*(token|otp)|token.*invalid/i.test(m)) return 'Código inválido ou vencido. Peça um novo.';
    if (/email rate limit|over_email_send_rate_limit/i.test(m)) return 'O limite de e-mails por hora do servidor acabou. Espere uma hora ou peça para o administrador ligar um envio de e-mail próprio (SMTP).';
    if (/rate limit|too many|security purposes/i.test(m)) return 'Muitas tentativas seguidas. Espere um minuto e tente de novo.';
    if (/not authorized|error sending .*email/i.test(m)) return 'O servidor não conseguiu mandar o e-mail para este endereço. Peça para o administrador ligar um envio de e-mail próprio (SMTP) no Supabase.';
    if (/Password should be|weak/i.test(m)) return 'Senha fraca. Use pelo menos 8 caracteres, misturando letras e números.';
    if (/fetch|network/i.test(m)) return 'Sem conexão com o servidor. Confira a internet.';
    return m;
  }
  if (err instanceof Error && /fetch|network/i.test(err.message)) return 'Sem conexão com o servidor. Confira a internet.';
  return fallback;
}

/** O salão não aparece mais para a conta: foi tirada da equipe ou o salão foi apagado. */
function isLostAccess(err: unknown): boolean {
  return err instanceof remote.RemoteError && err.code === 'PGRST116';
}

/** Erro do Supabase vira ValidationError com a mensagem original (traduzida depois por friendlyError). */
function authCheck<T extends { error: { message: string } | null }>(res: T): T {
  if (res.error) throw new ValidationError(res.error.message);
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
  paidInCents: number;
  paymentMethod: PaymentMethod;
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
    saveConfig(c: AppConfig): Promise<void>;
  };
  inviteMember(input: { email: string; professionalId?: string; agendaAccess: AgendaAccess; financeAccess: FinanceAccess }): Invite;
  cancelInvite(id: string): void;
  setMemberAccess(userId: string, access: { agendaAccess: AgendaAccess; financeAccess: FinanceAccess }): void;
  removeMember(userId: string): void;
  /** Profissionais que aparecem nas abas da agenda (o que a pessoa pode ver). */
  visibleProfessionals: Professional[];
  /** Atendimentos que entram no financeiro e nos relatórios de quem está usando (todos, só os seus ou nenhum). */
  financeAppointments: Appointment[];
  /** Manda o e-mail com o link para criar uma nova senha. */
  requestPasswordReset(email: string): Promise<void>;
  /** Abre a sessão a partir do link do e-mail (tela "nova senha"). */
  startRecoveryFromUrl(url: string): Promise<string>;
  /** Grava a nova senha depois de abrir o link e entra na conta. */
  finishRecovery(newPassword: string): Promise<void>;
  confirmPasswordReset(email: string, code: string, newPassword: string): Promise<void>;
  /** Último erro ao salvar no servidor (os dados são recarregados do servidor). */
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
  /** Muda o status. Ao concluir, pode registrar quanto e como a cliente pagou. */
  setAppointmentStatus(id: string, status: AppointmentStatus, payment?: PaymentInput): void;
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

  useEffect(() => {
    (async () => {
      try {
        const rawSession = await AsyncStorage.getItem(SESSION_KEY);
        const saved: Session | null = rawSession ? JSON.parse(rawSession) : null;
        if (saved?.mode === 'cloud') {
          // Abre com a última cópia e atualiza do servidor logo em seguida.
          const { data } = await supabase.auth.getSession();
          if (!data.session) {
            await AsyncStorage.removeItem(SESSION_KEY);
          } else {
            const cached = await AsyncStorage.getItem(CLOUD_KEY);
            const migrated = cached ? migrate(JSON.parse(cached)) : null;
            if (migrated && migrated.tenants[0]?.id === saved.tenantId) setDb(migrated);
            if (!saved.needsStore) cloudRef.current = { userId: saved.userId ?? data.session.user.id, tenantId: saved.tenantId };
            setSession(saved);
            loadConfig();
            loadLegal();
            if (saved.needsStore) remote.trialAvailable().then(setTrialAvailable).catch(() => {});
            if (!saved.needsStore) {
              remote
                .loadTenant(saved.tenantId, data.session.user.id, DB_VERSION)
                .then((fresh) => {
                  dbRef.current = fresh;
                  setDb(fresh);
                })
                .catch((err) => {
                  if (isLostAccess(err)) lostAccessRef.current().catch(() => {});
                  else setSyncError(`Não deu para atualizar do servidor. ${friendlyError(err)}`);
                });
            }
          }
        } else if (saved) {
          // A demonstração saiu do app: quem estava nela volta para o login.
          await AsyncStorage.multiRemove([SESSION_KEY, DB_KEY]);
        }
      } catch {
        // Dados corrompidos: começa pelo login.
      } finally {
        loaded.current = true;
        setReady(true);
      }
    })();
  }, [loadConfig, loadLegal]);

  // Grava no aparelho com um pequeno atraso, para não travar a tela a cada toque.
  // A demonstração e a conta on-line ficam em lugares separados.
  // A demonstração aberta pelo painel fica só na memória.
  const storeKey = session?.mode === 'cloud' ? (session.needsStore ? null : CLOUD_KEY) : session && !session.demoFromAdmin ? DB_KEY : null;
  useEffect(() => {
    if (!loaded.current || !storeKey) return;
    const t = setTimeout(() => {
      AsyncStorage.setItem(storeKey, JSON.stringify(db)).catch(() => {});
    }, 400);
    return () => clearTimeout(t);
  }, [db, storeKey]);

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

  /**
   * A pessoa perdeu o acesso ao salão (foi tirada da equipe, ou o salão foi apagado):
   * apaga a cópia guardada no aparelho e procura de novo um salão para a conta.
   */

  const refresh = useCallback(async () => {
    const c = cloudRef.current;
    if (!c) return;
    try {
      const fresh = await remote.loadTenant(c.tenantId, c.userId, DB_VERSION);
      dbRef.current = fresh;
      setDb(fresh);
      setPlanNow(Date.now());
    } catch (err) {
      if (isLostAccess(err)) {
        await lostAccessRef.current();
        return;
      }
      throw err;
    }
  }, []);

  /** Na conta on-line, grava no servidor sem travar a tela. Se falhar, avisa e recarrega do servidor. */
  // Uma gravação por vez, na ordem em que a pessoa fez (ex.: cadastrar a profissional antes do convite dela).
  const queueRef = useRef<Promise<unknown>>(Promise.resolve());
  const push = useCallback(
    (task: () => Promise<unknown>) => {
      if (!cloudRef.current) return;
      queueRef.current = queueRef.current.then(task).catch((err) => {
        setSyncError(`Não foi possível salvar no servidor. ${friendlyError(err)}`);
        refresh().catch(() => {});
      });
    },
    [refresh],
  );

  /** Depois do login no Supabase: acha a loja e baixa os dados. */
  const finishCloudLoginRef = useRef<(user: { id: string; email?: string; user_metadata?: { full_name?: string } }) => Promise<void>>(async () => {});

  /**
   * Tira do aparelho tudo o que é da conta: sessão e a cópia dos dados do salão
   * (clientes, telefones, alergias, financeiro). Assim ninguém vê nada depois de sair.
   */
  const clearLocal = useCallback(async () => {
    const empty = emptyDb();
    dbRef.current = empty;
    setDb(empty);
    await AsyncStorage.multiRemove([SESSION_KEY, CLOUD_KEY, DB_KEY, LEGACY_AUTH_KEY]).catch(() => {});
    setSyncError(null);
    setLegalAccepted(undefined);
    setSession(null);
  }, []);

  const signOut = useCallback(async () => {
    if (session?.demoFromAdmin) {
      // Sai da demonstração e volta para a conta do administrador.
      const empty = emptyDb();
      dbRef.current = empty;
      setDb(empty);
      const { data } = await supabase.auth.getUser();
      if (data.user) {
        await finishCloudLoginRef.current(data.user);
        return;
      }
    }
    if (cloudRef.current || session?.mode === 'cloud') {
      cloudRef.current = null;
      await supabase.auth.signOut().catch(() => {});
    }
    await clearLocal();
  }, [session?.mode, session?.demoFromAdmin, clearLocal]);

  const signOutEverywhere = useCallback(async () => {
    if (session?.mode === 'cloud') authCheck(await supabase.auth.signOut({ scope: 'global' }));
    cloudRef.current = null;
    await clearLocal();
  }, [session?.mode, clearLocal]);

  const finishCloudLogin = useCallback(async (user: { id: string; email?: string; user_metadata?: { full_name?: string } }) => {
    const userName = user.user_metadata?.full_name || user.email || 'Minha conta';
    const [tid, isAdmin] = await Promise.all([remote.myTenantId(user.id), remote.isAdmin(), loadLegal()]);
    loadConfig();
    if (!tid) {
      setTrialAvailable(await remote.trialAvailable());
      const s: Session = { mode: 'cloud', userId: user.id, email: user.email, userName, tenantId: '', needsStore: true, isAdmin };
      await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(s));
      setSession(s);
      return;
    }
    const fresh = await remote.loadTenant(tid, user.id, DB_VERSION);
    cloudRef.current = { userId: user.id, tenantId: tid };
    dbRef.current = fresh;
    setDb(fresh);
    const s: Session = { mode: 'cloud', userId: user.id, email: user.email, userName, tenantId: tid, isAdmin };
    await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(s));
    setSyncError(null);
    setPlanNow(Date.now());
    setSession(s);
  }, [loadConfig, loadLegal]);
  useLayoutEffect(() => {
    finishCloudLoginRef.current = finishCloudLogin;
    lostAccessRef.current = async () => {
      cloudRef.current = null;
      const empty = emptyDb();
      dbRef.current = empty;
      setDb(empty);
      await AsyncStorage.removeItem(CLOUD_KEY).catch(() => {});
      const { data } = await supabase.auth.getUser();
      if (data.user) await finishCloudLogin(data.user);
      else await clearLocal();
    };
  }, [finishCloudLogin, clearLocal]);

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
    dbRef.current = fresh;
    setDb(fresh);
    setSyncError(null);
    // Não grava a sessão: ao recarregar a página, volta para a conta.
    setSession({ userName: DEMO_LOGIN.userName, tenantId: TENANT_ID, mode: 'demo', demoFromAdmin: true });
  }, []);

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

  const requestPasswordReset = useCallback(async (email: string) => {
    authCheck(await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo: recoveryRedirectUrl() }));
  }, []);

  const startRecoveryFromUrl = useCallback(async (url: string) => {
    const params = linkParams(url);
    if (params.error_description || params.error) throw new ValidationError(params.error_description || params.error || 'Link inválido.');
    if (params.code) {
      const { data } = authCheck(await supabase.auth.exchangeCodeForSession(params.code));
      return data.user?.email ?? '';
    }
    if (!params.access_token || !params.refresh_token) throw new ValidationError('Este link não é válido ou já foi usado. Peça um novo em “Esqueci minha senha”.');
    const { data } = authCheck(await supabase.auth.setSession({ access_token: params.access_token, refresh_token: params.refresh_token }));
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
      dbRef.current = next;
      setDb(next);
      push(() => remote.saveAppointment(apt));
      return apt;
    },
    [tenantId, push],
  );

  /** Troca um agendamento na memória e no servidor. */
  const replaceAppointment = useCallback(
    (updated: Appointment) => {
      const d = dbRef.current;
      const next = { ...d, appointments: d.appointments.map((a) => (a.id === updated.id ? updated : a)) };
      dbRef.current = next;
      setDb(next);
      push(() => remote.updateAppointment(updated));
    },
    [push],
  );

  const setAppointmentStatus = useCallback(
    (id: string, status: AppointmentStatus, payment?: PaymentInput) => {
      const a = dbRef.current.appointments.find((x) => x.id === id && x.tenantId === tenantId);
      if (!a || !nextStatuses[a.status].includes(status)) return;
      const now = new Date().toISOString();
      const paid = status === 'completed' && payment ? { paidInCents: Math.max(0, Math.round(payment.paidInCents)), paymentMethod: payment.paymentMethod, paidAt: now } : {};
      replaceAppointment({ ...a, ...paid, status, updatedAt: now, history: [...(a.history ?? []), { at: now, from: a.status, to: status }] });
    },
    [tenantId, replaceAppointment],
  );

  const setPayment = useCallback(
    (id: string, payment: PaymentInput) => {
      if (!Number.isInteger(payment.paidInCents) || payment.paidInCents < 0) throw new ValidationError('Valor inválido.');
      const a = dbRef.current.appointments.find((x) => x.id === id && x.tenantId === tenantId);
      if (!a || a.status !== 'completed') return;
      const now = new Date().toISOString();
      replaceAppointment({ ...a, paidInCents: payment.paidInCents, paymentMethod: payment.paymentMethod, paidAt: now, updatedAt: now });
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
      dbRef.current = next;
      setDb(next);
      push(() => remote.insertBlock(block));
      return block;
    },
    [tenantId, push],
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
      dbRef.current = next;
      setDb(next);
      push(() => remote.saveRecurringBlock(saved));
      return saved;
    },
    [tenantId, push],
  );

  const removeRecurringBlock = useCallback(
    (id: string) => {
      setDb((d) => ({ ...d, recurringBlocks: (d.recurringBlocks ?? []).filter((r) => !(r.id === id && r.tenantId === tenantId)) }));
      push(() => remote.deleteRecurringBlock(id));
    },
    [tenantId, push],
  );

  const removeBlock = useCallback(
    (id: string) => {
      setDb((d) => ({ ...d, blocks: d.blocks.filter((b) => !(b.id === id && b.tenantId === tenantId)) }));
      push(() => remote.deleteBlock(id));
    },
    [tenantId, push],
  );

  const saveExpense = useCallback(
    (id: string | null, input: ExpenseInput) => {
      const description = input.description.trim();
      if (description.length < 2) throw new ValidationError('Descreva a despesa.');
      if (!Number.isInteger(input.amountInCents) || input.amountInCents <= 0) throw new ValidationError('Informe o valor da despesa.');
      const d = dbRef.current;
      let saved: Expense;
      let expenses: Expense[];
      if (id) {
        const current = d.expenses.find((e) => e.id === id && e.tenantId === tenantId);
        if (!current) throw new ValidationError('Despesa não encontrada.');
        saved = { ...current, ...input, description };
        expenses = d.expenses.map((e) => (e.id === id ? saved : e));
      } else {
        saved = { ...input, description, id: newId('exp'), tenantId, createdAt: new Date().toISOString() };
        expenses = [...d.expenses, saved];
      }
      const next = { ...d, expenses };
      dbRef.current = next;
      setDb(next);
      push(() => remote.saveExpenseRow(saved));
      return saved;
    },
    [tenantId, push],
  );

  const removeExpense = useCallback(
    (id: string) => {
      setDb((d) => ({ ...d, expenses: d.expenses.filter((e) => !(e.id === id && e.tenantId === tenantId)) }));
      push(() => remote.deleteExpense(id));
    },
    [tenantId, push],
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
      dbRef.current = next;
      setDb(next);
      push(() => remote.saveClient(client, !!client.sensitivities));
      return client;
    },
    [findClientByPhone, tenantId, push],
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
      dbRef.current = next;
      setDb(next);
      push(() => remote.saveClient(updated, (current.sensitivities ?? '') !== (updated.sensitivities ?? '')));
      return updated;
    },
    [tenantId, push],
  );

  const setClientActive = useCallback(
    (id: string, active: boolean) => {
      const current = dbRef.current.clients.find((c) => c.id === id && c.tenantId === tenantId);
      if (!current) return;
      const updated = { ...current, active, updatedAt: new Date().toISOString() };
      const next = { ...dbRef.current, clients: dbRef.current.clients.map((c) => (c.id === id ? updated : c)) };
      dbRef.current = next;
      setDb(next);
      push(() => remote.saveClient(updated, false));
    },
    [tenantId, push],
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
      let services: Service[];
      if (id) {
        const current = d.services.find((s) => s.id === id && s.tenantId === tenantId);
        if (!current) throw new ValidationError('Serviço não encontrado.');
        saved = { ...current, ...input };
        services = d.services.map((s) => (s.id === id ? saved : s));
      } else {
        saved = { ...input, id: newId('svc'), tenantId };
        services = [...d.services, saved];
      }
      const next = { ...d, services };
      dbRef.current = next;
      setDb(next);
      push(() => remote.saveServiceRow(saved));
      return saved;
    },
    [tenantId, push],
  );

  const saveProfessional = useCallback(
    (id: string | null, input: ProfessionalInput) => {
      const name = input.name.trim();
      if (name.length < 2) throw new ValidationError('Informe o nome da profissional.');
      const d = dbRef.current;
      let saved: Professional;
      let professionals: Professional[];
      if (id) {
        const current = d.professionals.find((p) => p.id === id && p.tenantId === tenantId);
        if (!current) throw new ValidationError('Profissional não encontrada.');
        saved = { ...current, ...input, name };
        professionals = d.professionals.map((p) => (p.id === id ? saved : p));
      } else {
        saved = { ...input, name, id: newId('prof'), tenantId };
        professionals = [...d.professionals, saved];
      }
      // O nome também muda nos agendamentos já feitos.
      const appointments = id ? d.appointments.map((a) => (a.professionalId === id ? { ...a, professionalName: name } : a)) : d.appointments;
      const next = { ...d, professionals, appointments };
      dbRef.current = next;
      setDb(next);
      push(() => remote.saveProfessionalRow(saved));
      return saved;
    },
    [tenantId, push],
  );

  const clearSyncError = useCallback(() => setSyncError(null), []);

  const settings = useMemo(() => db.settings.find((x) => x.tenantId === tenantId) ?? defaultSettings(tenantId), [db.settings, tenantId]);

  const members = useMemo(() => (db.members ?? []).filter((m) => m.tenantId === tenantId), [db.members, tenantId]);
  const invites = useMemo(() => (db.invites ?? []).filter((i) => i.tenantId === tenantId), [db.invites, tenantId]);

  const me = useMemo<Me>(() => {
    const mine = session?.mode === 'cloud' ? members.find((m) => m.userId === session.userId) : undefined;
    // Conta on-line sem acesso encontrado (tirada da equipe ou dados ainda carregando):
    // vê o mínimo, nunca os menus da dona.
    if (session?.mode === 'cloud' && !session.needsStore && !mine) {
      return { isOwner: false, professionalId: undefined, agendaAccess: 'own', financeAccess: 'none', canEditFor: () => false, name: session.userName };
    }
    // Na demonstração, quem usa é a dona.
    if (!mine || mine.role === 'owner') {
      return { isOwner: true, professionalId: mine?.professionalId, agendaAccess: 'edit_team', financeAccess: 'all', canEditFor: () => true, name: mine?.name };
    }
    return {
      isOwner: false,
      professionalId: mine.professionalId,
      agendaAccess: mine.agendaAccess,
      financeAccess: mine.financeAccess,
      canEditFor: (pid: string) => pid === mine.professionalId || mine.agendaAccess === 'edit_team',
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
      saveConfig: async (c: AppConfig) => {
        await remote.adminUpdateConfig(c);
        const fresh = await remote.loadAppConfig();
        if (fresh) setAppConfig(fresh);
      },
    }),
    [],
  );

  const inviteMember = useCallback(
    (input: { email: string; professionalId?: string; agendaAccess: AgendaAccess; financeAccess: FinanceAccess }) => {
      const email = input.email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ValidationError('E-mail inválido.');
      if (plan.used >= plan.seats) throw new ValidationError('O plano não tem mais vagas. Aumente o número de pessoas no plano.');
      if (invites.some((i) => i.email === email)) throw new ValidationError('Já existe um convite para este e-mail.');
      const invite: Invite = { id: newId('inv'), tenantId, email, professionalId: input.professionalId, agendaAccess: input.agendaAccess, financeAccess: input.financeAccess, createdAt: new Date().toISOString() };
      setDb((d) => ({ ...d, invites: [...(d.invites ?? []), invite] }));
      push(() => remote.createInvite(invite));
      return invite;
    },
    [tenantId, push, plan, invites],
  );

  const cancelInvite = useCallback(
    (id: string) => {
      setDb((d) => ({ ...d, invites: (d.invites ?? []).filter((i) => i.id !== id) }));
      push(() => remote.deleteInvite(id));
    },
    [push],
  );

  const setMemberAccess = useCallback(
    (userId: string, access: { agendaAccess: AgendaAccess; financeAccess: FinanceAccess }) => {
      const current = (dbRef.current.members ?? []).find((m) => m.userId === userId && m.tenantId === tenantId);
      if (!current || current.role === 'owner') return;
      const updated = { ...current, ...access };
      setDb((d) => ({ ...d, members: (d.members ?? []).map((m) => (m.userId === userId && m.tenantId === tenantId ? updated : m)) }));
      push(() => remote.updateMember(updated));
    },
    [tenantId, push],
  );

  const removeMember = useCallback(
    (userId: string) => {
      setDb((d) => ({ ...d, members: (d.members ?? []).filter((m) => !(m.userId === userId && m.tenantId === tenantId && m.role !== 'owner')) }));
      push(() => remote.deleteMember(tenantId, userId));
    },
    [tenantId, push],
  );

  const updateSettings = useCallback(
    (patch: SettingsInput) => {
      const d = dbRef.current;
      const current = d.settings.find((x) => x.tenantId === tenantId) ?? defaultSettings(tenantId);
      const updated = { ...current, ...patch, tenantId, updatedAt: new Date().toISOString() };
      const next = { ...d, settings: [...d.settings.filter((x) => x.tenantId !== tenantId), updated] };
      dbRef.current = next;
      setDb(next);
      const userId = cloudRef.current?.userId;
      if (!userId) return;
      push(async () => {
        const url = await remote.saveSettings(updated, userId, { logo: 'logoUri' in patch, ownerName: 'ownerName' in patch });
        // Troca a logo em base64 pelo endereço do arquivo no servidor.
        if (url !== null) setDb((x) => ({ ...x, settings: x.settings.map((st) => (st.tenantId === tenantId ? { ...st, logoUri: url } : st)) }));
      });
    },
    [tenantId, push],
  );

  const claimBookingSlug = useCallback(
    async (wanted: string) => {
      if (!cloudRef.current) throw new ValidationError('Na demonstração não dá para criar o link.');
      const slug = await remote.setBookingSlug(tenantId, wanted);
      const d = dbRef.current;
      const next = { ...d, settings: d.settings.map((st) => (st.tenantId === tenantId ? { ...st, bookingSlug: slug } : st)) };
      dbRef.current = next;
      setDb(next);
      return slug;
    },
    [tenantId],
  );

  // Horários marcados pelas clientes no link: confere de tempos em tempos e ao voltar para o app.
  const [onlineBookingsNotice, setOnlineBookingsNotice] = useState(0);
  const clearOnlineBookingsNotice = useCallback(() => setOnlineBookingsNotice(0), []);
  const lastCheckRef = useRef(new Date().toISOString());
  useEffect(() => {
    if (!cloud) return;
    lastCheckRef.current = new Date().toISOString();
    let busy = false;
    const check = async () => {
      const c = cloudRef.current;
      if (!c || busy) return;
      busy = true;
      const since = lastCheckRef.current;
      const now = new Date().toISOString();
      try {
        const n = await remote.websiteBookingsSince(c.tenantId, since);
        lastCheckRef.current = now;
        if (n > 0) {
          // Depois das gravações pendentes, para não desfazer o que a pessoa acabou de fazer.
          await queueRef.current.catch(() => {});
          await refresh();
          setOnlineBookingsNotice((x) => x + n);
        }
      } catch {
        // Sem internet: tenta de novo na próxima volta.
      } finally {
        busy = false;
      }
    };
    const timer = setInterval(check, 45_000);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') check();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [cloud, tenantId, refresh]);

  const resetDemo = useCallback(() => {
    // Mantém as configurações da loja; volta só os dados de exemplo.
    const fresh = { ...createSeed(), settings: dbRef.current.settings };
    dbRef.current = fresh;
    setDb(fresh);
  }, []);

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
    appConfig,
    openDemo,
    signOut,
    signOutEverywhere,
    cloud,
    signInEmail,
    signUp,
    createMyStore,
    requestPasswordReset,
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
  }), [legal, claimBookingSlug, onlineBookingsNotice, clearOnlineBookingsNotice, ready, session, trialAvailable, startTrial, appConfig, openDemo, signOut, signOutEverywhere, cloud, signInEmail, signUp, createMyStore, requestPasswordReset, startRecoveryFromUrl, finishRecovery, confirmPasswordReset, syncError, clearSyncError, refresh, db, scoped, checkAvailability, createAppointment, setAppointmentStatus, setPayment, addBlock, removeBlock, saveRecurringBlock, removeRecurringBlock, saveExpense, removeExpense, changePassword, findClientByPhone, createClient, updateClient, setClientActive, anonymizeClient, saveService, saveProfessional, bookableProfessionals, visibleProfessionals, financeAppointments, me, plan, members, invites, redeemCode, admin, inviteMember, cancelInvite, setMemberAccess, removeMember, settings, updateSettings, resetDemo]);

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
