// Chat de suporte: responde dúvidas de uso do app com IA (Groq).
// A chave fica no segredo GROQ_API_KEY. O limite por dia é o da migração 20261222000000_ia_uso.sql.
import { createClient } from 'npm:@supabase/supabase-js@2';

import { AiError, askGroq, corsHeaders, json } from '../_shared/groq.ts';
import { parseReply, systemPrompt, type Turn } from './prompt.ts';

// Modelo menor e mais rápido, e diferente do usado nas legendas: no Groq o limite é por modelo.
const MODEL = 'openai/gpt-oss-20b';
const KIND = 'suporte';
const MAX_QUESTION = 300;
const MAX_HISTORY_TEXT = 400;

function readHistory(raw: unknown): Turn[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(-2)
    .filter((t) => (t?.role === 'user' || t?.role === 'assistant') && typeof t?.text === 'string' && t.text.trim())
    .map((t) => ({ role: t.role, text: t.text.slice(0, MAX_HISTORY_TEXT) }));
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);

  const body = await req.json().catch(() => null);
  const question = typeof body?.question === 'string' ? body.question.trim() : '';
  if (!question || question.length > MAX_QUESTION) return json({ error: 'question' }, 400);
  const history = readHistory(body.history);

  const url = Deno.env.get('SUPABASE_URL')!;
  const user = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false },
  });
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: auth } = await user.auth.getUser(token);
  if (!auth?.user) return json({ error: 'auth' }, 401);

  // O salão vem do login, nunca do que o app mandou.
  const { data: member } = await user.from('tenant_members').select('tenant_id, role').eq('user_id', auth.user.id).order('created_at').limit(1).maybeSingle();
  if (!member) return json({ error: 'member' }, 403);
  const usage = { tenant: member.tenant_id, kind: KIND };

  const used = await user.rpc('ai_consume', usage);
  if (used.error) {
    if (/ai_limit_/.test(used.error.message)) return json({ error: 'limit' }, 429);
    console.error('ai_consume', used.error.code, used.error.message);
    return json({ error: 'usage' }, used.error.code === '42501' ? 403 : 500);
  }

  try {
    const raw = await askGroq({
      system: systemPrompt(question, history, member.role === 'owner'),
      messages: [...history.map((t) => ({ role: t.role, content: t.text })), { role: 'user' as const, content: question }],
      model: MODEL,
      maxTokens: 500,
      temperature: 0.2,
      // Menos que os 15 s que o app espera (src/lib/support.ts): se demorar, a pergunta do dia é devolvida.
      timeoutMs: 11_000,
    });
    const reply = parseReply(raw);
    if (!reply.answer) throw new Error('resposta vazia');
    return json(reply, 200);
  } catch (err) {
    // A pessoa não perde uma pergunta do dia quando a IA falha.
    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    const refund = await admin.rpc('ai_refund', usage);
    if (refund.error) console.error('ai_refund', refund.error.message);
    const code = err instanceof AiError ? err.code : 'failed';
    console.error('suporte', code);
    return json({ error: code }, 503);
  }
});
