import { router } from 'expo-router';

/**
 * Mudanças de aparência e de agenda redesenham o app inteiro (a navegação volta ao início).
 * Isto reabre a tela de configurações onde a pessoa estava.
 */
export function reopenSettings(sub?: 'perfil' | 'aparencia' | 'equipe' | 'agenda') {
  setTimeout(() => {
    router.push('/configuracoes');
    if (sub) setTimeout(() => router.push(`/configuracoes/${sub}`), 30);
  }, 60);
}

/** Volta para a tela anterior; se a página foi aberta direto pelo link, vai para `fallback`. */
export function goBack(fallback: '/financeiro' | '/bloqueios' | '/agenda') {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}
