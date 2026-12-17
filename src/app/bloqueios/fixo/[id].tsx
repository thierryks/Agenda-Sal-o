import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Switch, View } from 'react-native';

import { Banner, Button, ChipGroup, ConfirmDialog, Field, Input, Screen, Select, Text } from '@/components/ui';
import { useDb, ValidationError } from '@/data/store';
import { goBack } from '@/lib/nav';
import { timeToMinutes } from '@/lib/rules';
import { colors, fonts, fs, radius } from '@/lib/theme';

const DAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const REASONS = ['Almoço', 'Intervalo', 'Café', 'Buscar filhos', 'Pessoal'];
// De meia em meia hora, das 5h às 23h30 (o horário fixo pode cair fora do expediente).
const TIMES = Array.from({ length: 38 }, (_, i) => {
  const m = 5 * 60 + i * 30;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
});

/** Horário fixo que se repete toda semana (ex.: almoço), com liga e desliga. */
export default function RecurringBlockScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { scoped, settings, bookableProfessionals, me, saveRecurringBlock, removeRecurringBlock } = useDb();
  const current = id && id !== 'novo' ? scoped.recurringBlocks.find((r) => r.id === id) : undefined;
  const solo = settings.teamMode === 'solo';
  // A dona escolhe para quem é; as outras, só para si.
  const people = me.isOwner ? bookableProfessionals : bookableProfessionals.filter((p) => p.id === me.professionalId);
  const whoOptions = [...(me.isOwner ? [{ value: 'all', label: 'Todo o studio' }] : []), ...people.map((p) => ({ value: p.id, label: p.name }))];

  const [reason, setReason] = useState(current?.reason ?? 'Almoço');
  const [days, setDays] = useState<number[]>(current?.weekdays ?? settings.workingWeekdays);
  const [start, setStart] = useState(current?.startTime ?? '12:00');
  const [end, setEnd] = useState(current?.endTime ?? '13:00');
  const [who, setWho] = useState<string>(current ? (current.professionalId ?? 'all') : solo || !me.isOwner ? (people[0]?.id ?? 'all') : 'all');
  const [active, setActive] = useState(current?.active ?? true);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);

  if (id !== 'novo' && !current) {
    return (
      <Screen>
        <Banner title="Este horário fixo não existe mais." />
        <Button label="Voltar" variant="secondary" onPress={() => goBack('/bloqueios')} />
      </Screen>
    );
  }

  function save() {
    try {
      saveRecurringBlock(current?.id ?? null, { reason, weekdays: days, startTime: start, endTime: end, professionalId: who === 'all' ? null : who, active });
      goBack('/bloqueios');
    } catch (err) {
      setError(err instanceof ValidationError ? err.message : 'Não foi possível salvar o horário fixo.');
    }
  }

  return (
    <Screen padBottom={48}>
      <Text variant="small">Este horário fica reservado em todas as semanas, nos dias escolhidos, enquanto estiver ligado. Ninguém consegue marcar nele.</Text>
      {error ? <Banner title={error} /> : null}

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Text variant="label">{active ? 'Ligado' : 'Desligado'}</Text>
          <Text variant="caption">{active ? 'Está bloqueando a agenda.' : 'Fica guardado, mas não bloqueia nada.'}</Text>
        </View>
        <Switch value={active} onValueChange={setActive} trackColor={{ true: colors.sage, false: colors.sandStrong }} thumbColor={colors.surface} accessibilityLabel="Ligar ou desligar o horário fixo" />
      </View>

      <Field label="Nome">
        <ChipGroup wrap options={REASONS.map((r) => ({ value: r, label: r }))} value={REASONS.includes(reason) ? reason : ''} onChange={setReason} />
        <Input value={reason} onChangeText={setReason} placeholder="Ex.: almoço, academia" maxLength={60} style={{ marginTop: 8 }} />
      </Field>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Field label="Das">
            <Select
              title="Começa às"
              placeholder="Início"
              value={start}
              onChange={(v) => {
                setStart(v);
                if (timeToMinutes(end) <= timeToMinutes(v)) setEnd(TIMES.find((t) => timeToMinutes(t) > timeToMinutes(v)) ?? end);
              }}
              options={TIMES.slice(0, -1).map((t) => ({ value: t, label: t }))}
            />
          </Field>
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Até">
            <Select title="Termina às" placeholder="Fim" value={end} onChange={setEnd} options={TIMES.filter((t) => timeToMinutes(t) > timeToMinutes(start)).map((t) => ({ value: t, label: t }))} />
          </Field>
        </View>
      </View>

      <Field label="Dias da semana">
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {DAYS.map((d, i) => {
            const on = days.includes(i);
            return (
              <Pressable
                key={d}
                onPress={() => setDays((list) => (on ? list.filter((x) => x !== i) : [...list, i]))}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={d}
                style={{ flex: 1, height: 42, borderRadius: radius.field, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: on ? colors.brown : colors.sandStrong, backgroundColor: on ? colors.brown : colors.surface }}
              >
                <Text style={{ fontFamily: fonts.sansMedium, fontSize: fs(13), color: on ? colors.background : colors.brown }}>{d}</Text>
              </Pressable>
            );
          })}
        </View>
      </Field>

      {!solo && whoOptions.length > 1 ? (
        <Field label="Para quem">
          <ChipGroup wrap options={whoOptions} value={who} onChange={setWho} />
        </Field>
      ) : null}

      <View style={{ gap: 10, marginTop: 6 }}>
        <Button label={current ? 'Salvar horário fixo' : 'Criar horário fixo'} size="lg" icon="repeat" onPress={save} />
        {current ? <Button label="Apagar horário fixo" variant="ghost" icon="trash-2" onPress={() => setRemoving(true)} /> : null}
      </View>

      <ConfirmDialog
        visible={removing}
        title="Apagar este horário fixo?"
        description="Ele sai de todas as semanas da agenda. Se quiser só pausar, desligue em vez de apagar."
        confirmLabel="Apagar"
        danger
        onCancel={() => setRemoving(false)}
        onConfirm={() => {
          setRemoving(false);
          if (current) removeRecurringBlock(current.id);
          goBack('/bloqueios');
        }}
      />
    </Screen>
  );
}
