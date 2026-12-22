import { useSyncExternalStore } from 'react';

import { addDays, capitalize, dateKeyOf, hhmm, minutesOfDay, money, parseDateKey, todayKey } from './format';
import { blocksOnDay, expandRecurring, freeGaps, isWorkingDay } from './rules';
import type { Appointment, Client, RecurringBlock, Service, StoreSettings, TimeBlock } from './types';

export type PostType = 'promocao' | 'servico' | 'horarios' | 'antes_depois' | 'aniversario' | 'aviso';
export type PostTemplate = 'elegante' | 'minimalista' | 'colorido';
export type PostFormat = 'feed' | 'story';

export const POST_WIDTH = 1080;
export const POST_HEIGHT: Record<PostFormat, number> = { feed: 1350, story: 1920 };
/** O que cabe na imagem sem apertar. */
export const POST_LIMITS = { title: 40, text: 140, cta: 34, days: 3, timesPerDay: 3 } as const;

export interface PostSlot {
  dateKey: string;
  times: string[];
}

export interface PostDraft {
  tenantId: string;
  type: PostType;
  template: PostTemplate;
  format: PostFormat;
  title: string;
  text: string;
  /** Chamada no fim da imagem (vazio = não aparece). */
  cta: string;
  /** Em centavos; 0 = não aparece. */
  oldPrice: number;
  price: number;
  slots: PostSlot[];
  /** Uma foto; no antes e depois, duas. */
  photos: [string | undefined, string | undefined];
  /** Nome da aniversariante: não é enviado para a IA. */
  clientName?: string;
  caption: string;
}

const DEFAULT_CTA = 'Agende pelo link da bio';

/** "Quarta, 23" */
export function slotDayLabel(dateKey: string): string {
  const d = parseDateKey(dateKey);
  const names = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
  return `${names[d.getDay()]}, ${d.getDate()}`;
}

/** R$ 280 em vez de R$ 280,00: na imagem, os centavos zerados só ocupam espaço. */
export function shortMoney(cents: number): string {
  return money(cents).replace(/,00$/, '');
}

export function newDraft(tenantId: string, type: PostType, opts: { service?: Service; clientName?: string; slots?: PostSlot[] } = {}): PostDraft {
  const s = opts.service;
  const first = opts.clientName?.trim().split(' ')[0];
  const base: PostDraft = { tenantId, type, template: 'elegante', format: 'feed', title: '', text: '', cta: DEFAULT_CTA, oldPrice: 0, price: 0, slots: [], photos: [undefined, undefined], caption: '' };
  const withCaption = (d: PostDraft) => ({ ...d, title: d.title.slice(0, POST_LIMITS.title), text: d.text.slice(0, POST_LIMITS.text) });
  switch (type) {
    case 'promocao':
      return withCaption({ ...base, title: s?.name ?? 'Promoção', text: 'Preço especial por tempo limitado.', oldPrice: s?.priceInCents ?? 0, price: 0 });
    case 'servico':
      return withCaption({ ...base, title: s?.name ?? 'Nosso serviço', text: s?.description ?? '', price: s?.priceInCents ?? 0 });
    case 'horarios':
      return withCaption({ ...base, template: 'minimalista', title: 'Horários livres', slots: opts.slots ?? [] });
    case 'antes_depois':
      return withCaption({ ...base, title: 'Antes e depois', text: s?.name ?? '' });
    case 'aniversario':
      return withCaption({ ...base, title: first ? `Feliz aniversário, ${first}!` : 'Feliz aniversário!', text: 'Que seu dia seja lindo como você.', cta: '', clientName: first });
    case 'aviso':
      return withCaption({ ...base, template: 'colorido', title: 'Aviso', text: '', cta: '' });
  }
}

// Horários livres ---------------------------------------------------------

/**
 * Começos de horário livres nos próximos dias, de hora em hora, somando as profissionais.
 * Hoje só entra o que ainda dá tempo de marcar.
 */
export function freeSlots(input: { appointments: Appointment[]; blocks: TimeBlock[]; recurring: RecurringBlock[]; professionalIds: string[]; now?: Date; days?: number; minMinutes?: number }): PostSlot[] {
  const { appointments, blocks, recurring, professionalIds, now = new Date(), days = 7, minMinutes = 60 } = input;
  const today = dateKeyOf(now);
  const out: PostSlot[] = [];
  for (let i = 0; i < days; i++) {
    const key = addDays(today, i);
    if (!isWorkingDay(key)) continue;
    const dayBlocks = blocksOnDay([...blocks, ...expandRecurring(recurring, key, key)], key);
    const dayAppointments = appointments.filter((a) => dateKeyOf(a.startAt) === key);
    const earliest = i === 0 ? minutesOfDay(now.toISOString()) + 60 : 0;
    const starts = new Set<number>();
    for (const id of professionalIds) {
      for (const g of freeGaps(dayAppointments, id, dayBlocks, key)) {
        for (let m = g.start; m + minMinutes <= g.end; m += 60) if (m >= earliest) starts.add(m);
      }
    }
    if (starts.size) out.push({ dateKey: key, times: [...starts].sort((a, b) => a - b).map(hhmm) });
  }
  return out;
}

/** Sugestão inicial: os primeiros dias, com um horário de manhã e um de tarde. */
export function suggestSlots(free: PostSlot[]): PostSlot[] {
  return free.slice(0, POST_LIMITS.days).map((d) => {
    const morning = d.times.find((t) => t < '12:00');
    const afternoon = d.times.find((t) => t >= '13:00');
    const times = [morning, afternoon].filter((t): t is string => !!t);
    return { dateKey: d.dateKey, times: times.length ? times : d.times.slice(0, 1) };
  });
}

/** Marca ou desmarca um horário. Devolve null se já está no máximo que cabe na imagem. */
export function toggleSlot(selected: PostSlot[], dateKey: string, t: string): PostSlot[] | null {
  const day = selected.find((d) => d.dateKey === dateKey);
  if (!day) {
    if (selected.length >= POST_LIMITS.days) return null;
    return [...selected, { dateKey, times: [t] }].sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  }
  if (day.times.includes(t)) {
    const times = day.times.filter((x) => x !== t);
    return times.length ? selected.map((d) => (d === day ? { ...d, times } : d)) : selected.filter((d) => d !== day);
  }
  if (day.times.length >= POST_LIMITS.timesPerDay) return null;
  return selected.map((d) => (d === day ? { ...d, times: [...d.times, t].sort() } : d));
}

/** Clientes ativas que fazem aniversário hoje ou nos próximos dias. */
export function upcomingBirthdays(clients: Client[], days = 15, today = todayKey()): { client: Client; dateKey: string }[] {
  const byDay = new Map<string, string>();
  for (let i = 0; i < days; i++) {
    const key = addDays(today, i);
    byDay.set(key.slice(5), key);
  }
  return clients
    .filter((c) => c.active && !c.anonymizedAt && c.birthDate)
    .map((client) => ({ client, dateKey: byDay.get(client.birthDate!.slice(5, 10)) ?? '' }))
    .filter((x) => x.dateKey)
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey));
}

// Legenda -----------------------------------------------------------------

const slotLine = (s: PostSlot) => `${slotDayLabel(s.dateKey)}: ${s.times.join(', ')}`;

const hashtag = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toLowerCase();

/** Legenda pronta, sem IA. Serve de ponto de partida e quando a IA não está disponível. */
export function defaultCaption(d: PostDraft, s: Pick<StoreSettings, 'storeName' | 'tagline'>): string {
  const lines: string[] = [];
  if (d.type === 'horarios') {
    lines.push(`${d.title || 'Horários livres'}:`, d.slots.map(slotLine).join('\n'));
    if (d.text) lines.push(d.text);
  } else {
    lines.push(d.title);
    if (d.text) lines.push(d.text);
    if (d.price && d.oldPrice > d.price) lines.push(`De ${shortMoney(d.oldPrice)} por ${shortMoney(d.price)}.`);
    else if (d.price) lines.push(`Valor: ${shortMoney(d.price)}.`);
  }
  if (d.cta) lines.push(/[.!?]$/.test(d.cta) ? d.cta : `${d.cta}.`);
  const tags = [s.storeName, d.type === 'promocao' || d.type === 'servico' ? d.title : '', 'salao de beleza'].map(hashtag).filter((t) => t.length > 2);
  lines.push([...new Set(tags)].map((t) => `#${t}`).join(' '));
  return lines.filter((l) => l.trim()).join('\n\n');
}

export interface CaptionRequest {
  type: PostType;
  storeName: string;
  tagline: string;
  title: string;
  text: string;
  oldPrice?: string;
  price?: string;
  slots?: string[];
  cta?: string;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** O que vai para a IA. O nome da cliente vira [NOME]: dado pessoal não sai do app. */
export function captionRequest(d: PostDraft, s: Pick<StoreSettings, 'storeName' | 'tagline'>): CaptionRequest {
  const hide = (t: string) => (d.clientName ? t.replace(new RegExp(escapeRe(d.clientName), 'gi'), '[NOME]') : t);
  return {
    type: d.type,
    storeName: s.storeName,
    tagline: s.tagline,
    title: hide(d.title),
    text: hide(d.text),
    ...(d.price && d.oldPrice > d.price ? { oldPrice: shortMoney(d.oldPrice) } : {}),
    ...(d.price ? { price: shortMoney(d.price) } : {}),
    ...(d.type === 'horarios' ? { slots: d.slots.map(slotLine) } : {}),
    ...(d.cta ? { cta: d.cta } : {}),
  };
}

/** Coloca o nome de volta na legenda que a IA escreveu. */
export function restoreName(caption: string, d: PostDraft): string {
  return caption.replace(/\[NOME\]/gi, d.clientName ? capitalize(d.clientName) : 'você');
}

export function draftProblem(d: PostDraft): string | null {
  if (!d.title.trim()) return 'Escreva um título.';
  if (d.type === 'promocao' && !d.price) return 'Coloque o preço da promoção.';
  if (d.type === 'promocao' && d.oldPrice > 0 && d.price >= d.oldPrice) return 'O preço novo precisa ser menor que o antigo.';
  if (d.type === 'horarios' && !d.slots.length) return 'Escolha pelo menos um horário.';
  if (d.type === 'antes_depois' && !(d.photos[0] && d.photos[1])) return 'Escolha as duas fotos.';
  if (d.type === 'aviso' && !d.text.trim()) return 'Escreva o aviso.';
  return null;
}

// Rascunho ----------------------------------------------------------------
// Fica só na memória enquanto a dona passa pelas três telas.

let draft: PostDraft | null = null;
const listeners = new Set<() => void>();

export function setDraft(next: PostDraft | null) {
  draft = next;
  listeners.forEach((l) => l());
}

export function patchDraft(patch: Partial<PostDraft>) {
  if (draft) setDraft({ ...draft, ...patch });
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** Rascunho do salão aberto. O de outro salão (troca de conta) é ignorado. */
export function useDraft(tenantId: string): PostDraft | null {
  const d = useSyncExternalStore(subscribe, () => draft, () => draft);
  return d && d.tenantId === tenantId ? d : null;
}
