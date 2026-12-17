import { useState } from 'react';
import { Pressable, Switch, View } from 'react-native';

import { Button, Card, ConfirmDialog, EmptyState, Icon, IconButton, Screen, Text } from '@/components/ui';
import { useDb, useNow } from '@/data/store';
import { capitalize, dateKeyOf, mediumDate, time } from '@/lib/format';
import { goTab, openScreen } from '@/lib/nav';
import { colors } from '@/lib/theme';
import type { RecurringBlock, TimeBlock } from '@/lib/types';

const DAY_SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

function daysLabel(days: number[]): string {
  const key = [...days].sort().join('');
  if (key === '0123456') return 'Todos os dias';
  if (key === '12345') return 'Segunda a sexta';
  if (key === '123456') return 'Segunda a sábado';
  return [...days].sort().map((d) => DAY_SHORT[d]).join(', ');
}

export default function BlocksList() {
  const { scoped, settings, removeBlock, me, saveRecurringBlock } = useDb();
  const canEdit = (r: RecurringBlock) => me.isOwner || (r.professionalId !== null && r.professionalId === me.professionalId);
  const toggle = (r: RecurringBlock) => saveRecurringBlock(r.id, { reason: r.reason, weekdays: r.weekdays, startTime: r.startTime, endTime: r.endTime, professionalId: r.professionalId, active: !r.active });
  const now = useNow();
  const [removing, setRemoving] = useState<TimeBlock | null>(null);
  const upcoming = scoped.blocks.filter((b) => new Date(b.endAt).getTime() >= now);
  const who = (id: string | null) => (id ? (scoped.professionals.find((p) => p.id === id)?.name ?? 'Profissional') : 'Todo o studio');
  const when = (b: TimeBlock) => {
    const day = dateKeyOf(b.startAt);
    const fullDay = time(b.startAt) === '00:00' && time(b.endAt) === '00:00';
    if (fullDay) {
      const last = dateKeyOf(new Date(new Date(b.endAt).getTime() - 1));
      return last === day ? `${capitalize(mediumDate(day))} · dia inteiro` : `${capitalize(mediumDate(day))} a ${mediumDate(last)}`;
    }
    return `${capitalize(mediumDate(day))} · ${time(b.startAt)} às ${time(b.endAt)}`;
  };

  return (
    <Screen>
      <View style={{ gap: 10 }}>
        <Text variant="heading">Horários fixos</Text>
        <Text variant="small">Repetem toda semana, como o almoço. Desligue quando quiser liberar sem apagar.</Text>
        {scoped.recurringBlocks.map((r) => (
          <Card key={r.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, opacity: r.active ? 1 : 0.65 }}>
            <Pressable style={{ flex: 1 }} disabled={!canEdit(r)} onPress={() => openScreen({ pathname: '/bloqueios/fixo/[id]', params: { id: r.id } })} accessibilityRole="button" accessibilityLabel={`Editar ${r.reason}`}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon name="repeat" size={14} color={colors.goldInk} />
                <Text variant="label">{r.reason}</Text>
              </View>
              <Text variant="small">
                {r.startTime} às {r.endTime} · {daysLabel(r.weekdays)}
              </Text>
              {settings.teamMode === 'team' ? <Text variant="caption">{who(r.professionalId)}</Text> : null}
            </Pressable>
            <Switch
              value={r.active}
              disabled={!canEdit(r)}
              onValueChange={() => {
                toggle(r);
              }}
              trackColor={{ true: colors.sage, false: colors.sandStrong }}
              thumbColor={colors.surface}
              accessibilityLabel={`${r.active ? 'Desligar' : 'Ligar'} ${r.reason}`}
            />
          </Card>
        ))}
        <Button label="Novo horário fixo" icon="repeat" variant="secondary" onPress={() => openScreen({ pathname: '/bloqueios/fixo/[id]', params: { id: 'novo' } })} />
      </View>

      <Text variant="heading" style={{ marginTop: 8 }}>Bloqueios de um dia</Text>
      <Button label="Bloquear novo horário" icon="slash" onPress={() => openScreen('/bloqueios/novo')} />
      {upcoming.length === 0 ? (
        <EmptyState icon="calendar" title="Nenhum bloqueio marcado" description="Bloqueie folgas, cursos ou imprevistos para ninguém marcar nesses horários." />
      ) : (
        <View style={{ gap: 10 }}>
          {upcoming.map((b) => (
            <Card key={b.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }}>
              <View style={{ flex: 1 }}>
                <Text variant="label">{b.reason}</Text>
                <Text variant="small">{when(b)}</Text>
                {settings.teamMode === 'team' ? <Text variant="caption">{who(b.professionalId)}</Text> : null}
              </View>
              {me.isOwner || (b.professionalId !== null && b.professionalId === me.professionalId) ? <IconButton name="trash-2" label={`Liberar ${b.reason}`} onPress={() => setRemoving(b)} /> : null}
            </Card>
          ))}
        </View>
      )}
      <Button label="Ver na agenda" variant="link" onPress={() => goTab('/agenda')} />
      <ConfirmDialog
        visible={removing !== null}
        title="Liberar este horário?"
        description={removing ? `O bloqueio “${removing.reason}” sai da agenda e o período volta a ficar livre.` : ''}
        confirmLabel="Liberar horário"
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          if (removing) removeBlock(removing.id);
          setRemoving(null);
        }}
      />
    </Screen>
  );
}
