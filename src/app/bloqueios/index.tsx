import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, ConfirmDialog, EmptyState, IconButton, Screen, Text } from '@/components/ui';
import { useDb, useNow } from '@/data/store';
import { capitalize, dateKeyOf, mediumDate, time } from '@/lib/format';
import type { TimeBlock } from '@/lib/types';

export default function BlocksList() {
  const { scoped, settings, removeBlock } = useDb();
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
      <Button label="Bloquear novo horário" icon="slash" onPress={() => router.push('/bloqueios/novo')} />
      {upcoming.length === 0 ? (
        <EmptyState icon="calendar" title="Nenhum bloqueio marcado" description="Bloqueie folgas, almoço, cursos ou imprevistos para ninguém marcar nesses horários." />
      ) : (
        <View style={{ gap: 10 }}>
          {upcoming.map((b) => (
            <Card key={b.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }}>
              <View style={{ flex: 1 }}>
                <Text variant="label">{b.reason}</Text>
                <Text variant="small">{when(b)}</Text>
                {settings.teamMode === 'team' ? <Text variant="caption">{who(b.professionalId)}</Text> : null}
              </View>
              <IconButton name="trash-2" label={`Liberar ${b.reason}`} onPress={() => setRemoving(b)} />
            </Card>
          ))}
        </View>
      )}
      <Button label="Ver na agenda" variant="link" onPress={() => router.navigate('/agenda')} />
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
