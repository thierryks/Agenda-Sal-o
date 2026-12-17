import { router, type Href } from 'expo-router';

// Mudanças de aparência e de agenda redesenham o app inteiro (a navegação volta ao início).
// A tela pede para ser reaberta; o layout raiz só reabre se o redesenho realmente acontecer.
// Antes a tela era reaberta sempre, e escolher a mesma opção empilhava telas repetidas.
type SettingsSub = 'perfil' | 'aparencia' | 'equipe' | 'agenda';
let pending: { sub?: SettingsSub; at: number } | null = null;

export function reopenSettings(sub?: SettingsSub) {
  pending = { sub, at: Date.now() };
}

/** Chamado pelo layout raiz depois de redesenhar o app. */
export function takePendingReopen(): { sub?: SettingsSub } | null {
  const p = pending;
  pending = null;
  return p && Date.now() - p.at < 3000 ? p : null;
}

export function restoreSettings(sub?: SettingsSub) {
  setTimeout(() => {
    router.push('/configuracoes');
    if (sub) setTimeout(() => router.push(`/configuracoes/${sub}`), 30);
  }, 60);
}

// Toque duplo rápido no mesmo botão abria a mesma tela duas vezes.
let last: { key: string; at: number } | null = null;

/** Abre uma tela, ignorando o mesmo pedido repetido em menos de 0,8 s. */
export function openScreen(href: Href) {
  const key = JSON.stringify(href);
  const now = Date.now();
  if (last && last.key === key && now - last.at < 800) return;
  last = { key, at: now };
  router.push(href);
}

/**
 * Volta para uma aba (Início, Agenda, Clientes...) fechando as telas abertas por cima,
 * em vez de abrir outra cópia das abas por cima de tudo.
 */
export function goTab(href: '/' | '/agenda' | '/clientes' | '/servicos' | '/mais') {
  router.dismissTo(href);
}

/** Volta para a tela anterior; se a página foi aberta direto pelo link, vai para `fallback`. */
export function goBack(fallback: '/financeiro' | '/bloqueios' | '/agenda' | '/configuracoes') {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}
