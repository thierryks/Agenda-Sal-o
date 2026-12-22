import { dateKeyOf, longDate, money, time, todayKey, addDays } from './format';
import type { Appointment, AppointmentStatus, StoreSettings } from './types';

/** Mensagens prontas para mandar à cliente pelo WhatsApp (sem API paga: o app abre o WhatsApp com o texto). */
export type MessageKind = 'booked' | 'confirm' | 'reminder' | 'signal' | 'payment';

export const MESSAGE_KINDS: MessageKind[] = ['booked', 'confirm', 'reminder', 'signal', 'payment'];

export const messageMeta: Record<MessageKind, { label: string; action: string; description: string; icon: 'calendar' | 'check-circle' | 'bell' | 'dollar-sign' | 'check' }> = {
  booked: { label: 'Horário marcado', action: 'Avisar que está marcado', description: 'Logo depois de marcar o horário.', icon: 'calendar' },
  confirm: { label: 'Pedir confirmação', action: 'Pedir confirmação', description: 'Para a cliente responder se vem.', icon: 'check-circle' },
  reminder: { label: 'Lembrete', action: 'Mandar lembrete', description: 'Na véspera ou no dia do horário.', icon: 'bell' },
  signal: { label: 'Pedir sinal', action: 'Pedir o sinal', description: 'Com o valor do sinal e a sua chave Pix.', icon: 'dollar-sign' },
  payment: { label: 'Pagamento recebido', action: 'Confirmar pagamento', description: 'Agradece e confirma o valor pago.', icon: 'check' },
};

export const DEFAULT_TEMPLATES: Record<MessageKind, string> = {
  booked: 'Oi, {cliente}! Seu horário de {servico} está marcado para {data}, às {hora}, com {profissional}. Qualquer coisa é só me chamar. {loja}',
  confirm: 'Oi, {cliente}! Tudo bem? Posso confirmar seu horário de {servico} {quando}, às {hora}? Responda SIM para confirmar. {loja}',
  reminder: 'Oi, {cliente}! Passando para lembrar do seu horário de {servico} {quando}, às {hora}. Te espero! {loja}',
  signal: 'Oi, {cliente}! Para garantir seu horário de {servico} em {data}, às {hora}, o sinal é de {sinal}. Chave Pix: {pix}. Me mande o comprovante por aqui, por favor. {loja}',
  payment: 'Oi, {cliente}! Recebi o seu pagamento de {pago}. Obrigada pela confiança e até a próxima! {loja}',
};

/** Variáveis que podem ir nos modelos. */
export const TEMPLATE_VARIABLES: { key: string; label: string }[] = [
  { key: 'cliente', label: 'primeiro nome da cliente' },
  { key: 'servico', label: 'serviço' },
  { key: 'data', label: 'dia do horário (ex.: quinta-feira, 18 de dezembro)' },
  { key: 'quando', label: '"hoje", "amanhã" ou "em quinta-feira, 18 de dezembro"' },
  { key: 'hora', label: 'hora do horário' },
  { key: 'profissional', label: 'quem atende' },
  { key: 'valor', label: 'preço do serviço' },
  { key: 'sinal', label: 'valor do sinal' },
  { key: 'pago', label: 'valor pago' },
  { key: 'pix', label: 'sua chave Pix' },
  { key: 'loja', label: 'nome da loja' },
];

export function templateFor(settings: Pick<StoreSettings, 'messageTemplates'>, kind: MessageKind): string {
  const t = settings.messageTemplates?.[kind];
  return t && t.trim() ? t : DEFAULT_TEMPLATES[kind];
}

/** "quinta-feira, 18 de dezembro" (sem o ano). */
function dayLabel(key: string): string {
  return longDate(key).replace(/ de \d{4}$/, '');
}

export function fillTemplate(template: string, a: Appointment, settings: Pick<StoreSettings, 'storeName' | 'pixKey'>, today = todayKey()): string {
  const key = dateKeyOf(a.startAt);
  const when = key === today ? 'hoje' : key === addDays(today, 1) ? 'amanhã' : `em ${dayLabel(key)}`;
  // Quem não vê o financeiro manda a mensagem sem o valor, ou completa à mão.
  const amount = (cents: number | undefined) => (cents === undefined ? '(valor)' : money(cents));
  const paid = a.paidInCents ?? a.priceInCents;
  const values: Record<string, string> = {
    cliente: a.clientName.split(' ')[0] ?? a.clientName,
    servico: a.serviceName,
    data: dayLabel(key),
    quando: when,
    hora: time(a.startAt),
    profissional: a.professionalName.split(' ')[0] ?? a.professionalName,
    valor: amount(a.priceInCents),
    sinal: amount(a.signalInCents),
    pago: amount(paid),
    pix: settings.pixKey?.trim() || '(chave Pix)',
    loja: settings.storeName,
  };
  return (paid === undefined ? template.replace(/ de \{pago\}/g, '') : template)
    .replace(/\{(\w+)\}/g, (m, k: string) => values[k] ?? m)
    .replace(/[ \t]+\n/g, '\n')
    .trim();
}

/** Abre a conversa com a cliente já com o texto. */
export function whatsappMessageUrl(phone: string, text: string): string {
  return `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
}

const ACTIVE: AppointmentStatus[] = ['pending_confirmation', 'confirmed', 'signal_pending', 'signal_paid'];

/** Quais mensagens fazem sentido para o horário agora, a mais útil primeiro. */
export function suggestedMessages(a: Appointment, today = todayKey()): MessageKind[] {
  if (a.status === 'completed') return ['payment'];
  if (!ACTIVE.includes(a.status)) return [];
  const key = dateKeyOf(a.startAt);
  const soon = key === today || key === addDays(today, 1);
  const list: MessageKind[] = [];
  if (a.status === 'signal_pending') list.push('signal');
  if (a.status === 'pending_confirmation') list.push('confirm');
  if (soon) list.push('reminder');
  if (a.status === 'signal_paid') list.push('payment');
  list.push('booked');
  for (const k of MESSAGE_KINDS) if (!list.includes(k) && k !== 'payment') list.push(k);
  return list;
}

/** Horário que ainda vai acontecer (entra na lista de lembretes). */
export function isUpcomingActive(a: Appointment): boolean {
  return ACTIVE.includes(a.status);
}
