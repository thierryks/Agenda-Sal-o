import { beforeEach, describe, expect, it } from 'vitest';

import { changedColumns, mergeById } from '@/data/supabase/diff';
import { answerLocally } from '../supabase/functions/suporte/ajuda';
import { applySchedule, financeSummary, nextSlotFrom, nextStatuses, signalState } from '@/lib/rules';
import type { Appointment } from '@/lib/types';

const apt = (over: Partial<Appointment> = {}): Appointment => ({
  id: 'a1', tenantId: 't', clientId: 'c', clientName: 'Maria', serviceId: 's', serviceName: 'Corte', professionalId: 'p', professionalName: 'Ana',
  startAt: '2026-12-20T13:00:00.000Z', endAt: '2026-12-20T14:00:00.000Z', status: 'confirmed', priceInCents: 10000, signalInCents: 0,
  source: 'admin', history: [], createdAt: '2026-12-01T12:00:00Z', updatedAt: '2026-12-01T12:00:00Z', ...over,
});
const december = { from: '2026-12-01', to: '2026-12-31' };
const november = { from: '2026-11-01', to: '2026-11-30' };

beforeEach(() => applySchedule({ openingTime: '08:00', closingTime: '19:00', workingWeekdays: [1, 2, 3, 4, 5, 6], minFreeSlotMinutes: 30, maintenanceFromDays: 15, maintenanceToDays: 20, newClientDays: 30, slotStepMinutes: 20 }));

describe('gravar só o que mudou', () => {
  it('manda só as colunas diferentes, nunca o id nem o salão', () => {
    const before = { id: '1', tenant_id: 't', nome: 'Maria', telefone: '1', dias: [1, 2] };
    expect(changedColumns(before, { ...before, id: '2', tenant_id: 'x', telefone: '2', dias: [1, 2] })).toEqual({ telefone: '2' });
  });
  it('apagar um campo conta como mudança; vazio e nulo são iguais', () => {
    expect(changedColumns<{ a?: string | null }>({ a: 'x' }, { a: null })).toEqual({ a: null });
    expect(changedColumns<{ a?: string | null }>({}, { a: null })).toEqual({});
  });
  it('junta o que mudou no servidor sem repetir', () => {
    expect(mergeById([{ id: '1', v: 1 }, { id: '2', v: 1 }], [{ id: '2', v: 2 }, { id: '3', v: 2 }])).toEqual([{ id: '1', v: 1 }, { id: '2', v: 2 }, { id: '3', v: 2 }]);
  });
});

describe('sinal', () => {
  it('só é pago quando foi pago de verdade', () => {
    expect(signalState(apt({ signalInCents: 3000, status: 'in_progress' }))).toBe('pending');
    expect(signalState(apt({ signalInCents: 3000, status: 'in_progress', signalPaidAt: '2026-11-28T12:00:00Z' }))).toBe('paid');
    expect(signalState(apt({ signalInCents: 3000, history: [{ at: '2026-11-28T12:00:00Z', from: 'signal_pending', to: 'signal_paid' }] }))).toBe('paid');
  });
  it('entra no dia em que foi pago, e o restante ao concluir, sem contar duas vezes', () => {
    const done = apt({ status: 'completed', signalInCents: 3000, signalPaidAt: '2026-11-28T12:00:00Z', paidInCents: 10000, paymentMethod: 'pix' });
    const nov = financeSummary([done], [], november, '2026-12-22');
    const dec = financeSummary([done], [], december, '2026-12-22');
    expect([nov.income, nov.signalIncome]).toEqual([0, 3000]);
    expect([dec.income, dec.signalIncome, dec.averageTicket]).toEqual([7000, 0, 10000]);
  });
  it('fica com o salão na falta e sai quando o studio cancela', () => {
    const paid = { signalInCents: 3000, signalPaidAt: '2026-12-10T12:00:00Z' };
    expect(financeSummary([apt({ ...paid, status: 'no_show' })], [], december, '2026-12-22').balance).toBe(3000);
    expect(financeSummary([apt({ ...paid, status: 'cancelled_by_business' })], [], december, '2026-12-22').balance).toBe(0);
  });
  it('concluído sem registro de sinal pago conta o valor inteiro', () => {
    expect(financeSummary([apt({ status: 'completed', signalInCents: 3000 })], [], december, '2026-12-22').balance).toBe(10000);
  });
});

describe('agenda', () => {
  it('o atalho de horário livre cai num horário da grade', () => {
    expect(nextSlotFrom(8 * 60)).toBe(480);
    expect(nextSlotFrom(8 * 60 + 5)).toBe(500);
    expect(nextSlotFrom(-1)).toBe(480);
  });
  it('dá para desfazer a conclusão e marcar falta sem confirmar antes', () => {
    expect(nextStatuses.completed).toEqual(['in_progress']);
    expect(nextStatuses.pending_confirmation).toContain('no_show');
  });
});

it('a ajuda pronta continua respondendo as perguntas comuns', () => {
  expect(answerLocally('como pedir sinal?')).toMatchObject({ kind: 'topic', topic: { id: 'sinal' } });
  expect(answerLocally('quero falar com atendente').kind).toBe('human');
});
