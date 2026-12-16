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

export type ServiceCategory = 'extensao' | 'manutencao' | 'remocao' | 'sobrancelhas';

export interface Tenant {
  id: string;
  name: string;
  active: boolean;
}

export interface Professional {
  id: string;
  tenantId: string;
  name: string;
  active: boolean;
}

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
  priceInCents: number;
  signalInCents: number;
  notes?: string;
  source: BookingSource;
  history: StatusChange[];
  createdAt: string;
  updatedAt: string;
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
  alerts: Alert[];
}
