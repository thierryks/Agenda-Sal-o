import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

// Marca no aparelho quais mensagens já foram abertas no WhatsApp (horário + tipo),
// para a lista de lembretes mostrar o que falta. Guarda só os últimos 30 dias.
const KEY = 'lmbeauty:msg-sent';
const KEEP_MS = 30 * 86_400_000;
let marks: Record<string, number> = {};
const listeners = new Set<() => void>();
let loaded = false;

function emit() {
  for (const l of listeners) l();
}

async function load() {
  if (loaded) return;
  loaded = true;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) marks = { ...(JSON.parse(raw) as Record<string, number>), ...marks };
    emit();
  } catch {
    // sem marcas antigas, tudo bem
  }
}

export async function markSent(appointmentId: string, kind: string) {
  const now = Date.now();
  const next: Record<string, number> = {};
  for (const [k, t] of Object.entries(marks)) if (now - t < KEEP_MS) next[k] = t;
  next[`${appointmentId}:${kind}`] = now;
  marks = next;
  emit();
  await AsyncStorage.setItem(KEY, JSON.stringify(marks)).catch(() => {});
}

function subscribe(l: () => void) {
  listeners.add(l);
  void load();
  return () => {
    listeners.delete(l);
  };
}

/** Mapa "idDoHorário:tipo" → quando foi aberto. */
export function useSentMarks(): Record<string, number> {
  return useSyncExternalStore(subscribe, () => marks, () => marks);
}
