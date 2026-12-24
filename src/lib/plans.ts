import type { AgendaAccess, AppConfig, Billing, ClientsAccess, FinanceAccess, PayMethod, PlanCycle, PlanId, PlanOrder, PlanPayment } from './types';

// Valores de exemplo, usados até o administrador salvar os preços no painel (aba Configurações).
// A cliente paga pelo app (Mercado Pago, se estiver ligado no painel) ou por fora, e aí
// recebe um código de ativação gerado no painel do administrador.
export const PLAN_PRICES = {
  individual: 3990,
  /** Plano equipe: preço com 2 pessoas e quanto soma cada pessoa a mais. */
  equipeBase: 5990,
  equipeExtraPerson: 1990,
} as const;

/** Validades oferecidas ao gerar um código (0 = só muda as vagas). */
export const CODE_DURATIONS = [30, 90, 180, 365, 0] as const;

export function durationLabel(days: number): string {
  if (days === 0) return 'Só vagas';
  if (days === 30) return '1 mês';
  if (days === 365) return '1 ano';
  return `${Math.round(days / 30)} meses`;
}

/** ABCDEFGH → ABCD-EFGH, para ler e ditar com mais facilidade. */
export function formatCode(code: string): string {
  const c = code.replace(/[^a-z0-9]/gi, '').toUpperCase();
  return c.length > 4 ? `${c.slice(0, 4)}-${c.slice(4, 8)}` : c;
}

export type PlanPrices = { individual: number; equipeBase: number; equipeExtraPerson: number };

/** Preço por mês. Os valores vêm das configurações do painel (ou os de exemplo acima). */
export function planPrice(plan: PlanId, seats: number, prices: PlanPrices = PLAN_PRICES): number {
  if (plan === 'individual') return prices.individual;
  return prices.equipeBase + Math.max(0, seats - 2) * prices.equipeExtraPerson;
}

export const CYCLES: PlanCycle[] = ['month', 'quarter', 'semester', 'year'];
export const cycleMonths: Record<PlanCycle, number> = { month: 1, quarter: 3, semester: 6, year: 12 };
export const cycleLabel: Record<PlanCycle, string> = { month: '1 mês', quarter: '3 meses', semester: '6 meses', year: '1 ano' };
/** Depois do preço: "R$ 16,90/mês". Em 3 e 6 meses fica só o preço, porque o texto não cabe no cartão. */
export const cycleUnit: Record<PlanCycle, string> = { month: '/mês', quarter: '', semester: '', year: '/ano' };

const timesPrices = (p: PlanPrices, n: number): PlanPrices => ({ individual: p.individual * n, equipeBase: p.equipeBase * n, equipeExtraPerson: p.equipeExtraPerson * n });
/** Preço cheio do período: o do mês vezes o número de meses. */
export const fullCyclePrices = (prices: PlanPrices, cycle: PlanCycle) => timesPrices(prices, cycleMonths[cycle]);

/** Preços de cada período até o administrador mudar no painel. O ano começa com 12 meses pelo preço de 10. */
export function defaultCyclePrices(prices: PlanPrices): AppConfig['cyclePrices'] {
  return { quarter: timesPrices(prices, 3), semester: timesPrices(prices, 6), year: timesPrices(prices, 10) };
}
export const NO_DISCOUNTS: AppConfig['discounts'] = { month: 0, quarter: 0, semester: 0, year: 0 };

type PriceConfig = Pick<AppConfig, 'prices' | 'cyclePrices' | 'discounts'>;

/** Preço do período sem o desconto. */
export function listPrice(plan: PlanId, seats: number, cycle: PlanCycle, config: PriceConfig): number {
  return planPrice(plan, seats, cycle === 'month' ? config.prices : config.cyclePrices[cycle]);
}

/** Valor cobrado, com o desconto. Quem cobra é o servidor, com a mesma conta (plan_price no banco). */
export function cyclePrice(plan: PlanId, seats: number, cycle: PlanCycle, config: PriceConfig): number {
  return Math.round((listPrice(plan, seats, cycle, config) * (100 - config.discounts[cycle])) / 100);
}

/** Quanto o período sai mais barato que pagar mês a mês, em centavos (0 se não sai). */
export function cycleSaving(plan: PlanId, seats: number, cycle: PlanCycle, config: PriceConfig): number {
  return Math.max(0, cyclePrice(plan, seats, 'month', config) * cycleMonths[cycle] - cyclePrice(plan, seats, cycle, config));
}

export const payMethodLabel: Record<PayMethod, string> = { pix: 'Pix', card: 'Cartão' };

/** Assinatura no cartão que ainda cobra (ou está pausada). */
export function activeSubscription(b: Billing): PlanOrder | undefined {
  return b.orders.find((o) => o.recurring && (o.status === 'active' || o.status === 'paused'));
}

const WAIT_MS = 24 * 3_600_000;
/** Pagamento aberto no último dia que ainda não teve resposta: o app mostra "aguardando". */
export function waitingOrder(b: Billing, now: number): PlanOrder | undefined {
  const last = b.orders[0];
  if (!last || !last.checkoutUrl || now - new Date(last.createdAt).getTime() > WAIT_MS) return undefined;
  const credited = b.payments.some((p) => p.orderId === last.id && p.credited);
  return !credited && (last.status === 'pending' || last.status === 'active') ? last : undefined;
}

export function paymentStatusLabel(p: PlanPayment): string {
  if (p.status === 'refunded' || p.status === 'charged_back') return 'Devolvido';
  if (p.held) return 'Pago, em análise';
  if (p.credited) return 'Pago';
  if (p.status === 'rejected' || p.status === 'cancelled') return 'Não aprovado';
  return 'Aguardando';
}

export const planLabel: Record<PlanId, string> = {
  individual: 'Individual',
  equipe: 'Equipe',
};

export const planDescription: Record<PlanId, string> = {
  individual: 'Um acesso só. Para quem atende sozinha.',
  equipe: 'Cada pessoa com o próprio login. Você escolhe o que cada uma vê.',
};

export const agendaAccessLabel: Record<AgendaAccess, { label: string; detail: string }> = {
  own: { label: 'Só a própria agenda', detail: 'Não vê os horários das outras.' },
  view_team: { label: 'Vê a agenda da equipe', detail: 'Vê os horários de todas, mas só marca na dela.' },
  edit_team: { label: 'Vê e marca para a equipe', detail: 'Pode marcar e mudar horários de todas.' },
};

export const financeAccessLabel: Record<FinanceAccess, { label: string; detail: string }> = {
  none: { label: 'Não vê o financeiro', detail: 'Valores e relatórios ficam escondidos.' },
  own: { label: 'Só o que ela atendeu', detail: 'Vê as próprias entradas, sem despesas do salão.' },
  all: { label: 'Financeiro do salão', detail: 'Vê tudo: entradas, despesas e relatórios.' },
};

export const clientsAccessLabel: Record<ClientsAccess, { label: string; detail: string }> = {
  own: { label: 'Só as clientes dela', detail: 'Vê a ficha de quem ela atende ou cadastrou.' },
  all: { label: 'Todas as clientes', detail: 'Vê telefone, observações e alergias de todas.' },
};
