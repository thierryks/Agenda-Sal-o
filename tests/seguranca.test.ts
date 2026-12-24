import { describe, expect, it } from 'vitest';

import { OFFLINE_MESSAGE, serverMessage } from '@/lib/errors';
import { deviceName, newLogins } from '@/lib/security';
import type { SecurityEvent } from '@/lib/types';

describe('mensagens de erro', () => {
  it('mostra as frases das nossas funções do banco', () => {
    expect(serverMessage('Este horário acabou de ser ocupado. Escolha outro.', 'P0001')).toBe('Este horário acabou de ser ocupado. Escolha outro.');
    expect(serverMessage('Só a dona muda o link.', '42501')).toBe('Só a dona muda o link.');
    expect(serverMessage('O plano da loja não tem mais vagas.', '23514')).toBe('O plano da loja não tem mais vagas.');
  });
  it('nunca mostra detalhes técnicos', () => {
    for (const [m, code] of [
      ['Could not find the function public.x(slug) in the schema cache', 'PGRST202'],
      ['column "abc" of relation "clients" does not exist', '42703'],
      ['conflicting key value violates exclusion constraint "appointments_no_overlap"', '23P01'],
      ['must be owner of table clients', '42501'],
      ['<html>502 Bad Gateway</html>', 'servidor'],
      ['Database error querying schema', 'servidor'],
      ['Frase qualquer', undefined],
    ] as const) expect(serverMessage(m, code)).toBeNull();
    expect(serverMessage('new row for relation "services" violates check constraint "x"', '23514')).not.toContain('relation');
    expect(serverMessage('permission denied for table clients', '42501')).not.toContain('table');
  });
  it('continua traduzindo o que é conhecido', () => {
    expect(serverMessage('Invalid login credentials', 'servidor')).toBe('E-mail ou senha incorretos.');
    expect(serverMessage('TypeError: Failed to fetch', 'servidor')).toBe(OFFLINE_MESSAGE);
  });
});

describe('entradas do administrador', () => {
  const e = (over: Partial<SecurityEvent>): SecurityEvent => ({ id: '1', kind: 'admin_login', detail: '', device: null, ip: null, createdAt: '2026-12-24T10:00:00.5+00:00', mine: false, ...over });
  it('avisa só de entradas novas em outros aparelhos', () => {
    const list = [e({ id: 'nova' }), e({ id: 'minha', mine: true }), e({ id: 'acao', kind: 'code_created' }), e({ id: 'antiga', createdAt: '2026-12-24T08:00:00Z' })];
    expect(newLogins(list, '2026-12-24T09:00:00Z').map((x) => x.id)).toEqual(['nova']);
    expect(newLogins(list, list[0]!.createdAt)).toEqual([]);
  });
  it('dá um nome simples ao aparelho', () => {
    expect(deviceName('Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 Version/26.1 Mobile/15E148 Safari/604.1')).toBe('iPhone, Safari');
    expect(deviceName('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0 Safari/537.36 Edg/143.0')).toBe('Windows, Edge');
    expect(deviceName(null)).toBe('Aparelho desconhecido');
  });
});
