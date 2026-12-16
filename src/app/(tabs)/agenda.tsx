import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { DateStrip } from '@/components/DateStrip';
import { AppointmentRow, TabScreen } from '@/components/shared';
import { Button, ChipGroup, EmptyState, Fab, Icon, IconButton, PageHeader, Text } from '@/components/ui';
import { useDb } from '@/data/store';
import { addDays, capitalize, dateKeyOf, hhmm, longDate, minutesOfDay, todayKey } from '@/lib/format';
import { agendaStatusFilters, freeGaps, isWorkingDay, matchesAgendaFilter, type AgendaStatusFilter } from '@/lib/rules';
import { alpha, colors, fonts } from '@/lib/theme';
import type { Appointment } from '@/lib/types';

type Item = { kind: 'apt'; a: Appointment; at: number } | { kind: 'free'; start: number; end: number; at: number };

export default function AgendaScreen() {
  const { scoped } = useDb();
  const today = todayKey();
  const [day, setDay] = useState(today);
  const activeProfs = scoped.professionals.filter((p) => p.active);
  const [prof, setProf] = useState<string>(activeProfs[0]?.id ?? 'all');
  const [status, setStatus] = useState<AgendaStatusFilter>('all');

  const dayApts = useMemo(() => scoped.appointments.filter((a) => dateKeyOf(a.startAt) === day), [scoped.appointments, day]);
  const closed = !isWorkingDay(day);

  const items: Item[] = useMemo(() => {
    const list: Item[] = dayApts
      .filter((a) => (prof === 'all' || a.professionalId === prof) && matchesAgendaFilter(a.status, status))
      .map((a) => ({ kind: 'apt', a, at: minutesOfDay(a.startAt) }));
    if (prof !== 'all' && !closed && status === 'all') {
      const nowMin = day === today ? new Date().getHours() * 60 + new Date().getMinutes() : -1;
      const pastDay = day < today;
      if (!pastDay) {
        for (const g of freeGaps(dayApts, prof)) {
          const start = Math.max(g.start, nowMin > 0 ? Math.ceil(nowMin / 15) * 15 : g.start);
          if (g.end - start >= 30) list.push({ kind: 'free', start, end: g.end, at: start });
        }
      }
    }
    return list.sort((x, y) => x.at - y.at || (x.kind === 'free' ? 1 : -1));
  }, [dayApts, prof, status, closed, day, today]);

  const newBooking = (time?: string) =>
    router.push({ pathname: '/agendamento/novo', params: { data: day, ...(time ? { hora: time } : {}), ...(prof !== 'all' ? { profissional: prof } : {}) } });

  return (
    <TabScreen overlay={<Fab label="Novo agendamento" onPress={() => newBooking()} />}>
      <PageHeader title="Agenda" description="Horários do dia em ordem, com os intervalos livres da profissional escolhida." />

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
        <ChipGroup options={[...activeProfs.map((p) => ({ value: p.id, label: p.name })), { value: 'all', label: 'Todas' }]} value={prof} onChange={setProf} />
        <ChipGroup options={agendaStatusFilters} value={status} onChange={setStatus} />
      </View>

      {closed ? (
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: alpha(colors.sand, 0.7), borderRadius: 12, padding: 12 }}>
          <Icon name="moon" color={colors.goldInk} />
          <Text variant="small" style={{ flex: 1, color: colors.ink }}>O studio não atende neste dia da semana. Horários livres não são exibidos.</Text>
        </View>
      ) : prof === 'all' ? (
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
            <View key={it.kind === 'apt' ? it.a.id : `free-${it.start}`} style={i > 0 ? { borderTopWidth: 1, borderTopColor: colors.line } : undefined}>
              {it.kind === 'apt' ? (
                <AppointmentRow a={it.a} showProfessional={prof === 'all'} />
              ) : (
                <Pressable
                  onPress={() => newBooking(hhmm(it.start))}
                  accessibilityLabel={`Horário livre das ${hhmm(it.start)} às ${hhmm(it.end)}. Marcar.`}
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, opacity: pressed ? 0.7 : 1 })}
                >
                  <Text style={{ width: 52, fontFamily: fonts.sansSemibold, fontSize: 15, color: colors.sage }}>{hhmm(it.start)}</Text>
                  <View style={{ flex: 1, borderWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(79,110,75,0.4)', backgroundColor: 'rgba(230,238,225,0.6)', borderRadius: 10, paddingVertical: 8, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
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
    </TabScreen>
  );
}
