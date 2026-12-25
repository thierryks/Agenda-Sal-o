// Conversa com o Google Gemini. Usado por todas as funções de IA (legenda dos posts, suporte).
// A chave fica no segredo GEMINI_API_KEY do Supabase e nunca vai para o app.

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

/** Erro com uma mensagem que pode aparecer para quem usa o app. */
export class AiError extends Error {
  constructor(public code: 'not_configured' | 'busy' | 'failed', message: string, public status: number) {
    super(message);
  }
}

export interface AiMessage {
  role: 'user' | 'assistant';
  content: string;
}

// O Flash-Lite é o que tem o maior limite no plano grátis. Os modelos 2.5 não aceitam chaves novas.
const MODEL = Deno.env.get('GEMINI_MODEL') || 'gemini-3.5-flash-lite';

export async function askGemini(input: { system: string; messages: AiMessage[]; maxTokens: number; timeoutMs?: number }): Promise<string> {
  const key = Deno.env.get('GEMINI_API_KEY')?.trim();
  if (!key) throw new AiError('not_configured', 'A inteligência artificial ainda não foi ligada.', 503);
  // A conversa enviada precisa começar por quem usa o app.
  const messages = input.messages.slice(Math.max(0, input.messages.findIndex((m) => m.role === 'user')));
  let res: Response;
  let raw: string;
  try {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: input.system }] },
        contents: messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
        // Sem temperature: o Google recomenda o valor padrão nos modelos Gemini 3.
        // O pensamento conta no limite de tokens, por isso fica no mínimo.
        generationConfig: { maxOutputTokens: input.maxTokens, thinkingConfig: { thinkingLevel: 'minimal' } },
      }),
      signal: AbortSignal.timeout(input.timeoutMs ?? 25_000),
    });
    raw = await res.text();
  } catch (err) {
    console.error('gemini: sem resposta', String(err));
    throw new AiError('failed', 'A inteligência artificial demorou para responder. Tente de novo.', 504);
  }
  if (!res.ok) {
    console.error('gemini', res.status, raw.slice(0, 500));
    // 503: o modelo está sobrecarregado.
    if (res.status === 429 || res.status === 503) throw new AiError('busy', 'Muitos pedidos agora. Espere um pouco e tente de novo.', 429);
    // Chave errada volta como 400, com este motivo no corpo.
    if (res.status === 401 || res.status === 403 || raw.includes('API_KEY_INVALID')) throw new AiError('not_configured', 'A chave da inteligência artificial não está funcionando.', 503);
    throw new AiError('failed', 'A inteligência artificial não respondeu. Tente de novo.', 502);
  }
  const candidate = JSON.parse(raw)?.candidates?.[0];
  const parts: { text?: string; thought?: boolean }[] = candidate?.content?.parts ?? [];
  const text = parts.filter((p) => !p.thought).map((p) => p.text ?? '').join('').trim();
  if (!text) {
    console.error('gemini: resposta vazia', candidate?.finishReason);
    throw new AiError('failed', 'A inteligência artificial não respondeu. Tente de novo.', 502);
  }
  return text;
}
