import './polyfill';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

import { SUPABASE_ANON_KEY, SUPABASE_URL } from './config';

/** Onde o login fica guardado no aparelho. */
export const AUTH_STORAGE_KEY = `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`;

/** Conexão ruim: depois disso a leitura ou gravação de dados conta como falha, em vez de ficar pendurada. */
const DATA_TIMEOUT_MS = 30_000;

const fetchWithTimeout: typeof fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  // Só os dados (/rest/). Envio de logo e as funções de IA podem demorar mais.
  if (!url.includes('/rest/v1/') || init?.signal) return fetch(input, init);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DATA_TIMEOUT_MS);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
};

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  global: { fetch: fetchWithTimeout },
  auth: {
    storageKey: AUTH_STORAGE_KEY,
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

// No celular, só renova o login enquanto o app está aberto na tela.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

/**
 * Depois de uma falha ao renovar o login, o Supabase espera 1 minuto antes de tentar de novo.
 * Quando a internet volta (ou a pessoa pede para atualizar), não faz sentido esperar.
 * É um campo interno da biblioteca: se ele mudar de nome, só volta a existir a espera.
 */
export function retryLoginNow() {
  (supabase.auth as unknown as { lastRefreshFailure: unknown }).lastRefreshFailure = null;
}
