import type { AgendaAccess, ClientsAccess, FinanceAccess, PlanId } from './types';

// Valores de exemplo, usados até o administrador salvar os preços no painel (aba Configurações).
// Não há cobrança dentro do app: a cliente paga por fora (Pix, transferência) e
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
