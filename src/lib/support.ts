import { supabase } from '@/data/supabase/client';

export interface SupportTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface SupportReply {
  answer: string;
  /** Assunto da base de ajuda ligado à resposta (para o botão "Abrir ..."). */
  topicId: string | null;
  /** A IA não resolve: oferecer o WhatsApp. */
  human: boolean;
}

/** limit: acabou o uso de hoje. unavailable: IA fora do ar, sem internet ou não configurada. */
export type SupportFailure = 'limit' | 'unavailable';

const TIMEOUT_MS = 15_000;

/** Pergunta à IA do suporte (função "suporte" no Supabase, que guarda a chave do Gemini). */
export async function askSupport(question: string, history: SupportTurn[]): Promise<SupportReply | SupportFailure> {
  try {
    const { data, error } = await supabase.functions.invoke('suporte', {
      // Só a última pergunta e resposta: basta para entender "e depois?" e gasta pouco.
      body: { question, history: history.slice(-2) },
      signal: AbortSignal.timeout ? AbortSignal.timeout(TIMEOUT_MS) : undefined,
    });
    if (error) {
      const status = (error as { context?: { status?: number } }).context?.status;
      return status === 429 ? 'limit' : 'unavailable';
    }
    if (!data || typeof data.answer !== 'string' || !data.answer.trim()) return 'unavailable';
    return { answer: data.answer, topicId: typeof data.topicId === 'string' ? data.topicId : null, human: data.human === true };
  } catch {
    return 'unavailable';
  }
}

/** Link do WhatsApp do suporte com o salão e a dúvida já escritos. */
export function supportWhatsappUrl(phone: string, text: string): string {
  return `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
}

export function supportMessage(storeName: string, question: string): string {
  const store = storeName.trim();
  const intro = `Olá! ${store ? `Sou do salão ${store} e preciso` : 'Preciso'} de ajuda na Agenda Mágica.`;
  return question.trim() ? `${intro}\n\nMinha dúvida: ${question.trim()}` : intro;
}
