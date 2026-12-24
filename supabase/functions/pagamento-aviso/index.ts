// Recebe os avisos do Mercado Pago (webhook). Publique com --no-verify-jwt: quem chama é o Mercado Pago, sem login.
// Segredos: MERCADOPAGO_ACCESS_TOKEN e MERCADOPAGO_WEBHOOK_SECRET.
import { mercadoPago, MpError, validSignature } from '../_shared/mercadopago.ts';
import { handleNotice } from '../_shared/planos.ts';
import { planDb, serviceClient } from '../_shared/planos-banco.ts';

const reply = (status: number, text: string) => new Response(text, { status });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply(405, 'method');
  const token = Deno.env.get('MERCADOPAGO_ACCESS_TOKEN');
  const secret = Deno.env.get('MERCADOPAGO_WEBHOOK_SECRET');
  if (!token || !secret) return reply(503, 'not configured');

  const query = new URL(req.url).searchParams;
  const dataId = query.get('data.id');
  const type = query.get('type') ?? '';
  // Só o que está no endereço é assinado; o corpo do aviso não é usado.
  if (!dataId || !(await validSignature({ secret, signature: req.headers.get('x-signature'), requestId: req.headers.get('x-request-id'), dataId }))) {
    return reply(401, 'signature');
  }
  try {
    const result = await handleNotice(mercadoPago(token), planDb(serviceClient()), type, dataId);
    console.log('aviso', type, dataId, result);
    return reply(200, 'ok');
  } catch (err) {
    // 404: o número não existe (o botão "Simular" do painel usa um número inventado). Não adianta repetir.
    if (err instanceof MpError && err.status === 404) return reply(200, 'not found');
    console.error('aviso', type, dataId, err instanceof MpError ? err.status : '', String(err));
    // Sem 200, o Mercado Pago tenta de novo mais tarde.
    return reply(500, 'retry');
  }
});
