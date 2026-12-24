// Conversa com o Mercado Pago. Só as funções do servidor usam.
// A chave fica no segredo MERCADOPAGO_ACCESS_TOKEN do Supabase e nunca vai para o app.

const API = 'https://api.mercadopago.com';

/** Erro do Mercado Pago. status 0 = não respondeu. */
export class MpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export interface MpPayment {
  id: number | string;
  status: string;
  transaction_amount: number;
  transaction_amount_refunded?: number | null;
  currency_id?: string;
  external_reference?: string | null;
  date_approved?: string | null;
  date_last_updated?: string | null;
}

export interface MpSubscription {
  id: string;
  status: string;
  external_reference?: string | null;
  init_point?: string;
}

export interface MpInvoice {
  preapproval_id?: string;
  payment?: { id?: number | string | null } | null;
}

export type MpCall = <T>(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown, idempotencyKey?: string) => Promise<T>;

export function mercadoPago(token: string, fetcher: typeof fetch = fetch): MpCall {
  return async <T>(method: string, path: string, body?: unknown, idempotencyKey?: string): Promise<T> => {
    let res: Response;
    try {
      res = await fetcher(`${API}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          ...(idempotencyKey ? { 'X-Idempotency-Key': idempotencyKey } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(8_000),
      });
    } catch (err) {
      throw new MpError(0, `sem resposta: ${String(err)}`);
    }
    if (!res.ok) throw new MpError(res.status, (await res.text()).slice(0, 300));
    return (await res.json()) as T;
  };
}

/** Compara sem parar na primeira letra diferente. */
function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Confere se o aviso veio mesmo do Mercado Pago (cabeçalho x-signature). */
export async function validSignature(input: { secret: string; signature: string | null; requestId: string | null; dataId: string | null }): Promise<boolean> {
  const parts = Object.fromEntries((input.signature ?? '').split(',').map((p) => p.split('=').map((x) => x.trim())).filter((p) => p.length === 2)) as { ts?: string; v1?: string };
  if (!input.secret || !parts.ts || !parts.v1) return false;
  // O que não veio no aviso fica fora do texto assinado.
  const manifest = [
    input.dataId ? `id:${input.dataId.toLowerCase()};` : '',
    input.requestId ? `request-id:${input.requestId};` : '',
    `ts:${parts.ts};`,
  ].join('');
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(input.secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(manifest)));
  return sameText([...mac].map((b) => b.toString(16).padStart(2, '0')).join(''), parts.v1.toLowerCase());
}
