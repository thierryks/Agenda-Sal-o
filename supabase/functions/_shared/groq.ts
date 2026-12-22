// Conversa com o Groq. Usado por todas as funções de IA (legenda dos posts, suporte).
// A chave fica no segredo GROQ_API_KEY do Supabase e nunca vai para o app.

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

export interface GroqMessage {
  role: 'user' | 'assistant';
  content: string;
}

export async function askGroq(input: { system: string; messages: GroqMessage[]; model: string; maxTokens?: number; temperature?: number; timeoutMs?: number }): Promise<string> {
  const key = Deno.env.get('GROQ_API_KEY');
  if (!key) throw new AiError('not_configured', 'A inteligência artificial ainda não foi ligada.', 503);
  let res: Response;
  try {
    res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: input.model,
        messages: [{ role: 'system', content: input.system }, ...input.messages],
        max_completion_tokens: input.maxTokens ?? 1000,
        temperature: input.temperature ?? 0.8,
        // Os modelos gpt-oss "pensam" antes de responder; o pensamento não interessa aqui.
        reasoning_effort: 'low',
        include_reasoning: false,
      }),
      signal: AbortSignal.timeout(input.timeoutMs ?? 25_000),
    });
  } catch (err) {
    console.error('groq: sem resposta', String(err));
    throw new AiError('failed', 'A inteligência artificial demorou para responder. Tente de novo.', 504);
  }
  if (!res.ok) {
    console.error('groq', res.status, (await res.text()).slice(0, 500));
    if (res.status === 429) throw new AiError('busy', 'Muitos pedidos agora. Espere um pouco e tente de novo.', 429);
    if (res.status === 401 || res.status === 403) throw new AiError('not_configured', 'A chave da inteligência artificial não está funcionando.', 503);
    throw new AiError('failed', 'A inteligência artificial não respondeu. Tente de novo.', 502);
  }
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content;
  if (typeof text !== 'string' || !text.trim()) throw new AiError('failed', 'A inteligência artificial não respondeu. Tente de novo.', 502);
  return text.trim();
}
