// Camada de dados local. Guarda tudo no aparelho (AsyncStorage: localStorage no navegador).
// A interface (useDb) foi pensada para trocar depois por um backend sem mexer nas telas.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { newId } from '@/lib/format';
import { endAtFor, findConflicts, nextStatuses, sortByStart } from '@/lib/rules';
import type { Appointment, AppointmentStatus, BookingSource, Client, DbState, Service, StoreSettings } from '@/lib/types';
import { createSeed, DB_VERSION, defaultSettings, TENANT_ID } from './seed';

const DB_KEY = 'lmbeauty:db';
const SESSION_KEY = 'lmbeauty:session';

// Conta de demonstração (etapa sem backend). Trocar por autenticação real depois.
export const DEMO_LOGIN = { phone: '5521900000000', password: 'cilios2026', userName: 'Letícia Mariana' };

export class ConflictError extends Error {
  constructor(public conflicts: Appointment[]) {
    super('Este horário já está ocupado para esta profissional.');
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

/** Atualiza dados salvos de versões anteriores sem perder o que a usuária criou. */
function migrate(raw: DbState | (Omit<DbState, 'settings'> & { version: number })): DbState | null {
  if (raw.version === DB_VERSION) return raw as DbState;
  if (raw.version === 1) {
    return { ...(raw as Omit<DbState, 'settings'>), version: DB_VERSION, settings: raw.tenants.map((t) => defaultSettings(t.id)) };
  }
  return null;
}

interface DbContextValue {
  ready: boolean;
  session: Session | null;
  signIn(phone: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  db: DbState;
  /** Só os dados da empresa da sessão. */
  scoped: Omit<DbState, 'version' | 'tenants' | 'settings'> & { tenantName: string };
  checkAvailability(input: { serviceId: string; professionalId: string; startAt: string; ignoreId?: string }): { endAt: string; conflicts: Appointment[] } | null;
  createAppointment(input: NewAppointmentInput): Appointment;
  setAppointmentStatus(id: string, status: AppointmentStatus): void;
  findClientByPhone(phone: string, ignoreId?: string): Client | undefined;
  createClient(input: ClientInput, opts?: { allowDuplicatePhone?: boolean }): Client;
  updateClient(id: string, input: ClientInput): Client;
  setClientActive(id: string, active: boolean): void;
  saveService(id: string | null, input: ServiceInput): Service;
  /** Configurações da loja da sessão (nome, perfil, cores, logo). */
  settings: StoreSettings;
  updateSettings(patch: SettingsInput): void;
  resetDemo(): void;
}

const DbContext = createContext<DbContextValue | null>(null);

export function DataProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [db, setDb] = useState<DbState>(() => createSeed());
  const [session, setSession] = useState<Session | null>(null);
  const loaded = useRef(false);

  useEffect(() => {
    (async () => {
      try {
        const [rawDb, rawSession] = await Promise.all([AsyncStorage.getItem(DB_KEY), AsyncStorage.getItem(SESSION_KEY)]);
        if (rawDb) {
          const migrated = migrate(JSON.parse(rawDb));
          if (migrated) setDb(migrated);
        }
        if (rawSession) setSession(JSON.parse(rawSession));
      } catch {
        // Dados corrompidos: segue com a demonstração.
      } finally {
        loaded.current = true;
        setReady(true);
      }
    })();
  }, []);

  // Grava no aparelho com um pequeno atraso, para não travar a tela a cada toque.
  useEffect(() => {
    if (!loaded.current) return;
    const t = setTimeout(() => {
      AsyncStorage.setItem(DB_KEY, JSON.stringify(db)).catch(() => {});
    }, 400);
    return () => clearTimeout(t);
  }, [db]);

  // Referência sempre atual para validações síncronas.
  const dbRef = useRef(db);
  useLayoutEffect(() => {
    dbRef.current = db;
  }, [db]);
  const tenantId = session?.tenantId ?? TENANT_ID;

  const scoped = useMemo(() => {
    const mine = <T extends { tenantId: string }>(list: T[]) => list.filter((x) => x.tenantId === tenantId);
    return {
      tenantName: db.tenants.find((t) => t.id === tenantId)?.name ?? '',
      professionals: mine(db.professionals),
      services: mine(db.services),
      clients: mine(db.clients).sort((a, b) => a.fullName.localeCompare(b.fullName, 'pt-BR')),
      appointments: sortByStart(mine(db.appointments)),
      alerts: mine(db.alerts),
    };
  }, [db, tenantId]);

  const signIn = useCallback(async (phone: string, password: string) => {
    await new Promise((r) => setTimeout(r, 300));
    if (phone !== DEMO_LOGIN.phone || password !== DEMO_LOGIN.password) {
      throw new ValidationError('Telefone ou senha incorretos.');
    }
    const s = { userName: DEMO_LOGIN.userName, tenantId: TENANT_ID };
    await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(s));
    setSession(s);
  }, []);

  const signOut = useCallback(async () => {
    await AsyncStorage.removeItem(SESSION_KEY);
    setSession(null);
  }, []);

  const checkAvailability: DbContextValue['checkAvailability'] = useCallback(
    ({ serviceId, professionalId, startAt, ignoreId }) => {
      const d = dbRef.current;
      const service = d.services.find((s) => s.id === serviceId && s.tenantId === tenantId);
      if (!service) return null;
      const endAt = endAtFor(startAt, service);
      return { endAt, conflicts: findConflicts({ id: ignoreId, tenantId, professionalId, startAt, endAt }, d.appointments) };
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
      if (conflicts.length) throw new ConflictError(conflicts);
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
      return apt;
    },
    [tenantId],
  );

  const setAppointmentStatus = useCallback(
    (id: string, status: AppointmentStatus) => {
      setDb((d) => ({
        ...d,
        appointments: d.appointments.map((a) => {
          if (a.id !== id || a.tenantId !== tenantId) return a;
          if (!nextStatuses[a.status].includes(status)) return a;
          const now = new Date().toISOString();
          return { ...a, status, updatedAt: now, history: [...(a.history ?? []), { at: now, from: a.status, to: status }] };
        }),
      }));
    },
    [tenantId],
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
      return client;
    },
    [findClientByPhone, tenantId],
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
      return updated;
    },
    [tenantId],
  );

  const setClientActive = useCallback(
    (id: string, active: boolean) => {
      setDb((d) => ({
        ...d,
        clients: d.clients.map((c) => (c.id === id && c.tenantId === tenantId ? { ...c, active, updatedAt: new Date().toISOString() } : c)),
      }));
    },
    [tenantId],
  );

  const saveService: DbContextValue['saveService'] = useCallback(
    (id, input) => {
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
      return saved;
    },
    [tenantId],
  );

  const settings = useMemo(() => db.settings.find((x) => x.tenantId === tenantId) ?? defaultSettings(tenantId), [db.settings, tenantId]);

  const updateSettings = useCallback(
    (patch: SettingsInput) => {
      setDb((d) => {
        const current = d.settings.find((x) => x.tenantId === tenantId) ?? defaultSettings(tenantId);
        const next = { ...current, ...patch, tenantId, updatedAt: new Date().toISOString() };
        const others = d.settings.filter((x) => x.tenantId !== tenantId);
        return { ...d, settings: [...others, next] };
      });
    },
    [tenantId],
  );

  const resetDemo = useCallback(() => {
    // Mantém as configurações da loja; volta só os dados de exemplo.
    const fresh = { ...createSeed(), settings: dbRef.current.settings };
    dbRef.current = fresh;
    setDb(fresh);
  }, []);

  const value = useMemo<DbContextValue>(() => ({
    ready,
    session,
    signIn,
    signOut,
    db,
    scoped,
    checkAvailability,
    createAppointment,
    setAppointmentStatus,
    findClientByPhone,
    createClient,
    updateClient,
    setClientActive,
    saveService,
    settings,
    updateSettings,
    resetDemo,
  }), [ready, session, signIn, signOut, db, scoped, checkAvailability, createAppointment, setAppointmentStatus, findClientByPhone, createClient, updateClient, setClientActive, saveService, settings, updateSettings, resetDemo]);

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
