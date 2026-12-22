// Compara linhas do banco. Usado para gravar só o que a pessoa mudou: um aparelho com dados
// antigos não pode apagar, sem querer, o que foi alterado em outro.

function same(a: unknown, b: unknown): boolean {
  return a === b || JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/** Colunas de `after` diferentes de `before` (sem id e salão, que nunca mudam). */
export function changedColumns<T extends object>(before: T, after: T): Partial<T> {
  const out: Partial<T> = {};
  for (const key of Object.keys(after) as (keyof T)[]) {
    if (key === 'id' || key === 'tenant_id') continue;
    if (!same(before[key], after[key])) out[key] = after[key];
  }
  return out;
}

/** Junta o que mudou no servidor com o que já estava no aparelho (pela chave `id`). */
export function mergeById<T extends { id: string }>(current: T[], changed: T[]): T[] {
  if (!changed.length) return current;
  const map = new Map(current.map((x) => [x.id, x]));
  for (const x of changed) map.set(x.id, x);
  return [...map.values()];
}
