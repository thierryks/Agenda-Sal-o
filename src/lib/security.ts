import type { SecurityEvent } from './types';

/** "iPhone, Safari" a partir do texto que o navegador manda. */
export function deviceName(agent: string | null | undefined): string {
  if (!agent) return 'Aparelho desconhecido';
  if (/okhttp/i.test(agent)) return 'Aplicativo no Android';
  if (/CFNetwork|Darwin/i.test(agent) && !/Mozilla/i.test(agent)) return 'Aplicativo no iPhone';
  const device = /iPhone/i.test(agent) ? 'iPhone' : /iPad/i.test(agent) ? 'iPad' : /Android/i.test(agent) ? 'Android' : /Windows/i.test(agent) ? 'Windows' : /Mac OS X|Macintosh/i.test(agent) ? 'Mac' : /Linux/i.test(agent) ? 'Linux' : null;
  const browser = /Edg/i.test(agent) ? 'Edge' : /OPR|Opera/i.test(agent) ? 'Opera' : /SamsungBrowser/i.test(agent) ? 'Samsung Internet' : /Firefox|FxiOS/i.test(agent) ? 'Firefox' : /Chrome|CriOS/i.test(agent) ? 'Chrome' : /Safari/i.test(agent) ? 'Safari' : null;
  return [device, browser].filter(Boolean).join(', ') || 'Aparelho desconhecido';
}

const LABELS: Record<string, string> = {
  admin_login: 'Entrada na conta do administrador',
  admin_added: 'Novo administrador',
  admin_removed: 'Administrador retirado',
  code_created: 'Código gerado',
  code_cancelled: 'Código cancelado',
  code_locked: 'Muitos códigos errados',
  config_changed: 'Configurações do painel mudaram',
  plan_code: 'Código usado',
  plan_renew: 'Plano renovado',
  plan_plan: 'Plano mudou',
  plan_suspend: 'Salão suspenso',
  plan_reactivate: 'Salão reativado',
  plan_payment: 'Pagamento pelo app',
  plan_refund: 'Pagamento devolvido',
};
export const securityLabel = (kind: string) => LABELS[kind] ?? 'Outra ação';

/** Entradas do administrador em outros aparelhos depois da última vez que este aparelho confirmou. */
export function newLogins(events: SecurityEvent[], seenAt: string): SecurityEvent[] {
  const seen = Date.parse(seenAt);
  return events.filter((e) => e.kind === 'admin_login' && !e.mine && Date.parse(e.createdAt) > seen);
}
