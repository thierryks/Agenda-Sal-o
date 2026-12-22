import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { DateStrip } from '@/components/DateStrip';
import { AppointmentRow, TabScreen } from '@/components/shared';
import { Button, ChipGroup, ConfirmDialog, EmptyState, Fab, Icon, IconButton, PageHeader, Text } from '@/components/ui';
import { useDb } from '@/data/store';
import { addDays, capitalize, dateKeyOf, hhmm, longDate, minutesOfDay, todayKey } from '@/lib/format';
import { agendaStatusFilters, blockRangeOnDay, blocksOnDay, expandRecurring, freeGaps, isWorkingDay, matchesAgendaFilter, nextSlotFrom, studioSettings, type AgendaStatusFilter } from '@/lib/rules';
import { alpha, colors, fonts, fs } from '@/lib/theme';
import type { Appointment, TimeBlock } from '@/lib/types';
import { openScreen } from '@/lib/nav';

type Item = { kind: 'apt'; a: Appointment; at: number } | { kind: 'free'; start: number; end: number; at: number } | { kind: 'block'; b: TimeBlock; start: number; end: number; at: number };

export default function AgendaScreen() {
  const { scoped, visibleProfessionals: shown, settings, removeBlock, me } = useDb();
  const solo = settings.teamMode === 'solo';
  const today = todayKey();
  const [day, setDay] = useState(today);
  const [pickedProf, setProf] = useState<string>((shown.find((p) => p.id === me.professionalId) ?? shown[0])?.id ?? 'all');
  // No modo individual (ou se a profissional escolhida saiu da equipe), mostra quem atende.
  const prof = solo || (pickedProf !== 'all' && !shown.some((p) => p.id === pickedProf)) ? (shown[0]?.id ?? 'all') : pickedProf;
  const [status, setStatus] = useState<AgendaStatusFilter>('all');
  const [removing, setRemoving] = useState<TimeBlock | null>(null);

  const dayApts = useMemo(
    () => scoped.appointments.filter((a) => dateKeyOf(a.startAt) === day && (!solo || a.professionalId === prof)),
    [scoped.appointments, day, solo, prof],
  );
  const dayBlocks = useMemo(() => blocksOnDay([...scoped.blocks, ...expandRecurring(scoped.recurringBlocks, day, day)], day), [scoped.blocks, scoped.recurringBlocks, day]);
  const closed = !isWorkingDay(day);

  const items: Item[] = useMemo(() => {
    const list: Item[] = dayApts
      .filter((a) => (prof === 'all' || a.professionalId === prof) && matchesAgendaFilter(a.status, status))
      .map((a) => ({ kind: 'apt', a, at: minutesOfDay(a.startAt) }));
    if (status === 'all') {
      for (const b of dayBlocks) {
        if (prof !== 'all' && b.professionalId !== null && b.professionalId !== prof) continue;
        const r = blockRangeOnDay(b, day);
        list.push({ kind: 'block', b, start: r.start, end: r.end, at: r.start });
      }
    }
    if (prof !== 'all' && me.canEditFor(prof) && !closed && status === 'all') {
      const nowMin = day === today ? new Date().getHours() * 60 + new Date().getMinutes() : -1;
      const pastDay = day < today;
      if (!pastDay) {
        for (const g of freeGaps(dayApts, prof, dayBlocks, day)) {
          // O começo precisa ser um dos horários que dá para escolher ao marcar.
          const start = nextSlotFrom(Math.max(g.start, nowMin));
          if (g.end - start >= studioSettings.minFreeSlotMinutes) list.push({ kind: 'free', start, end: g.end, at: start });
        }
      }
    }
    return list.sort((x, y) => x.at - y.at || (x.kind === 'free' ? 1 : -1));
  }, [dayApts, dayBlocks, prof, status, closed, day, today, me]);
  const profName = (id: string | null) => (id ? (scoped.professionals.find((p) => p.id === id)?.name ?? 'Profissional') : 'Todo o studio');

  // Quem só vê a agenda da equipe marca para si mesma.
  const bookFor = prof !== 'all' && me.canEditFor(prof) ? prof : me.isOwner ? undefined : me.professionalId;
  const canBlock = (b: TimeBlock) => me.isOwner || (b.professionalId !== null && b.professionalId === me.professionalId);
  const newBooking = (time?: string) =>
    openScreen({ pathname: '/agendamento/novo', params: { data: day, ...(time ? { hora: time } : {}), ...(bookFor ? { profissional: bookFor } : {}) } });

  return (
    <TabScreen overlay={<Fab label="Novo agendamento" onPress={() => newBooking()} />}>
      <PageHeader
        title="Agenda"
        description={solo ? 'Horários do dia em ordem, com os intervalos livres.' : 'Horários do dia em ordem, com os intervalos livres da profissional escolhida.'}
        right={<Button label="Bloquear" icon="slash" size="sm" variant="secondary" onPress={() => openScreen({ pathname: '/bloqueios/novo', params: { data: day, ...(bookFor && !solo ? { profissional: bookFor } : {}) } })} />}
      />

      <View style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <IconButton name="chevron-left" label="Dia anterior" onPress={() => setDay(addDays(day, -1))} />
          <Text variant="label" style={{ flex: 1, textAlign: 'center' }}>{capitalize(longDate(day))}</Text>
          <IconButton name="chevron-right" label="Próximo dia" onPress={() => setDay(addDays(day, 1))} />
        </View>
        <DateStrip value={day} onChange={setDay} />
        {day !== today ? (
          <View style={{ alignItems: 'center' }}>
            <Button label="Voltar para hoje" variant="link" size="sm" onPress={() => setDay(today)} />
          </View>
        ) : null}
        {!solo && shown.length > (me.agendaAccess === 'own' ? 1 : 0) ? (
          <ChipGroup options={[...shown.map((p) => ({ value: p.id, label: p.name })), { value: 'all', label: 'Todas' }]} value={prof} onChange={setProf} />
        ) : null}
        <ChipGroup options={agendaStatusFilters} value={status} onChange={setStatus} />
      </View>

      {closed ? (
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: alpha(colors.sand, 0.7), borderRadius: 12, padding: 12 }}>
          <Icon name="moon" color={colors.goldInk} />
          <Text variant="small" style={{ flex: 1, color: colors.ink }}>O studio não atende neste dia da semana. Horários livres não são exibidos.</Text>
        </View>
      ) : prof === 'all' && !solo ? (
        <Text variant="small">Escolha uma profissional para ver os horários livres.</Text>
      ) : null}

      {items.length === 0 ? (
        <EmptyState
          icon="calendar"
          title={status === 'all' ? 'Nenhum horário neste dia' : 'Nenhum horário com este filtro'}
          description={status === 'all' ? 'Use o botão abaixo para marcar um atendimento.' : 'Mude o filtro de status para ver os outros horários do dia.'}
          action={status === 'all' ? <Button label="Novo agendamento" icon="plus" onPress={() => newBooking()} /> : <Button label="Ver todos os status" variant="secondary" onPress={() => setStatus('all')} />}
        />
      ) : (
        <View style={{ backgroundColor: colors.surface, borderRadius: 14, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 14 }}>
          {items.map((it, i) => (
            <View key={it.kind === 'apt' ? it.a.id : it.kind === 'block' ? it.b.id : `free-${it.start}`} style={i > 0 ? { borderTopWidth: 1, borderTopColor: colors.line } : undefined}>
              {it.kind === 'apt' ? (
                <AppointmentRow a={it.a} showProfessional={prof === 'all' && !solo} />
              ) : it.kind === 'block' ? (
                <Pressable
                  disabled={!it.b.recurringId && !canBlock(it.b)}
                  onPress={() => (it.b.recurringId ? openScreen('/bloqueios') : setRemoving(it.b))}
                  accessibilityLabel={`Bloqueado das ${hhmm(it.start)} às ${hhmm(it.end)}: ${it.b.reason}. ${it.b.recurringId ? 'Horário fixo: toque para ver.' : 'Toque para liberar.'}`}
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, opacity: pressed ? 0.7 : 1 })}
                >
                  <Text style={{ width: 52, fontFamily: fonts.sansSemibold, fontSize: fs(15), color: colors.muted }}>{it.start === 0 ? 'Dia' : hhmm(it.start)}</Text>
                  <View style={{ flex: 1, backgroundColor: alpha(colors.muted, 0.12), borderRadius: 10, paddingVertical: 8, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Icon name={it.b.recurringId ? 'repeat' : 'slash'} size={16} color={colors.muted} />
                    <View style={{ flex: 1 }}>
                      <Text variant="label" style={{ color: colors.ink }} numberOfLines={1}>{it.b.reason}</Text>
                      <Text variant="caption" numberOfLines={1}>
                        {it.start === 0 && it.end >= 24 * 60 ? 'Dia inteiro' : `Até ${hhmm(Math.min(it.end, 24 * 60 - 1))}`}
                        {solo ? '' : ` · ${profName(it.b.professionalId)}`}
                      </Text>
                    </View>
                  </View>
                </Pressable>
              ) : (
                <Pressable
                  onPress={() => newBooking(hhmm(it.start))}
                  accessibilityLabel={`Horário livre das ${hhmm(it.start)} às ${hhmm(it.end)}. Marcar.`}
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, opacity: pressed ? 0.7 : 1 })}
                >
                  <Text style={{ width: 52, fontFamily: fonts.sansSemibold, fontSize: fs(15), color: colors.sage }}>{hhmm(it.start)}</Text>
                  <View style={{ flex: 1, borderWidth: 1, borderStyle: 'dashed', borderColor: alpha(colors.sage, 0.4), backgroundColor: alpha(colors.sage, 0.1), borderRadius: 10, paddingVertical: 8, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Icon name="plus-circle" size={16} color={colors.sage} />
                    <Text variant="small" style={{ color: colors.sage, flex: 1 }}>
                      Livre até {hhmm(it.end)} · toque para marcar
                    </Text>
                  </View>
                </Pressable>
              )}
            </View>
          ))}
        </View>
      )}

      <ConfirmDialog
        visible={removing !== null}
        title="Liberar este horário?"
        description={removing ? `O bloqueio “${removing.reason}” sai da agenda e o período volta a ficar livre para marcar.` : ''}
        confirmLabel="Liberar horário"
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          if (removing) removeBlock(removing.id);
          setRemoving(null);
        }}
      />
    </TabScreen>
  );
}
