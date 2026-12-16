import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Switch, View } from 'react-native';

import { DateStrip } from '@/components/DateStrip';
import { Banner, Button, ChipGroup, Field, Input, Screen, Select, Text } from '@/components/ui';
import { useDb, ValidationError } from '@/data/store';
import { addDays, capitalize, longDate, time, todayKey, toIso } from '@/lib/format';
import { occupiesSchedule, overlaps, studioSettings, timeToMinutes } from '@/lib/rules';
import { goBack } from '@/lib/nav';
import { colors } from '@/lib/theme';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const REASONS = ['Folga', 'Almoço', 'Curso', 'Consulta médica', 'Imprevisto', 'Feriado'];

// Horários de meia em meia hora entre a abertura e o fechamento (o fim pode ser o fechamento).
function halfHours(): string[] {
  const out: string[] = [];
  const open = Math.floor(timeToMinutes(studioSettings.openingTime) / 30) * 30;
  const close = timeToMinutes(studioSettings.closingTime);
  for (let m = open; m <= close; m += 30) out.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
  return out;
}

export default function NewBlock() {
  const params = useLocalSearchParams<{ data?: string; profissional?: string }>();
  const { scoped, settings, bookableProfessionals: bookable, addBlock, me } = useDb();
  // A dona bloqueia para o studio todo ou para qualquer pessoa; as outras, só para si.
  const bookableProfessionals = me.isOwner ? bookable : bookable.filter((p) => p.id === me.professionalId);
  const studioOption = me.isOwner ? [{ value: 'all', label: 'Todo o studio' }] : [];
  const today = todayKey();
  const solo = settings.teamMode === 'solo';
  const times = halfHours();

  const [date, setDate] = useState(params.data && DATE_RE.test(params.data) && params.data >= today ? params.data : today);
  const [allDay, setAllDay] = useState(false);
  const [start, setStart] = useState(times.includes('12:00') ? '12:00' : (times[0] ?? '08:00'));
  const [end, setEnd] = useState(times.includes('13:00') ? '13:00' : (times[1] ?? '09:00'));
  const [who, setWho] = useState<string>(
    solo || !me.isOwner ? (bookableProfessionals[0]?.id ?? 'all') : params.profissional && bookableProfessionals.some((p) => p.id === params.profissional) ? params.profissional : 'all',
  );
  const [reason, setReason] = useState('Folga');
  const [error, setError] = useState<string | null>(null);

  const startAt = allDay ? toIso(date, '00:00') : toIso(date, start);
  const endAt = allDay ? toIso(addDays(date, 1), '00:00') : toIso(date, end);
  const professionalId = who === 'all' ? null : who;

  // Atendimentos que já estão marcados no período (não são apagados, só avisamos).
  const affected = useMemo(
    () =>
      scoped.appointments.filter(
        (a) => occupiesSchedule(a.status) && a.status !== 'completed' && (professionalId === null || a.professionalId === professionalId) && overlaps(startAt, endAt, a.startAt, a.endAt),
      ),
    [scoped.appointments, professionalId, startAt, endAt],
  );

  function save() {
    setError(null);
    try {
      addBlock({ professionalId, startAt, endAt, reason });
      goBack('/agenda');
    } catch (err) {
      setError(err instanceof ValidationError ? err.message : 'Não foi possível bloquear o horário.');
    }
  }

  return (
    <Screen padBottom={48}>
      <Text variant="small">O período bloqueado some dos horários livres e ninguém consegue marcar nele.</Text>
      {error ? <Banner title={error} /> : null}

      <Field label="Data" hint={capitalize(longDate(date))}>
        <DateStrip value={date} onChange={setDate} start={today} count={60} />
      </Field>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Text variant="label" style={{ flex: 1 }}>Dia inteiro</Text>
        <Switch value={allDay} onValueChange={setAllDay} trackColor={{ true: colors.sage, false: colors.sandStrong }} thumbColor={colors.surface} accessibilityLabel="Bloquear o dia inteiro" />
      </View>

      {!allDay ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Field label="Das">
              <Select title="Início do bloqueio" placeholder="Início" value={start} onChange={(v) => {
                setStart(v);
                if (timeToMinutes(end) <= timeToMinutes(v)) setEnd(times.find((t) => timeToMinutes(t) > timeToMinutes(v)) ?? end);
              }} options={times.slice(0, -1).map((t) => ({ value: t, label: t }))} />
            </Field>
          </View>
          <View style={{ flex: 1 }}>
            <Field label="Até">
              <Select title="Fim do bloqueio" placeholder="Fim" value={end} onChange={setEnd} options={times.filter((t) => timeToMinutes(t) > timeToMinutes(start)).map((t) => ({ value: t, label: t }))} />
            </Field>
          </View>
        </View>
      ) : null}

      {!solo ? (
        <Field label="Para quem">
          <ChipGroup wrap options={[...studioOption, ...bookableProfessionals.map((p) => ({ value: p.id, label: p.name }))]} value={who} onChange={setWho} />
        </Field>
      ) : null}

      <Field label="Motivo">
        <ChipGroup wrap options={REASONS.map((r) => ({ value: r, label: r }))} value={REASONS.includes(reason) ? reason : ''} onChange={setReason} />
        <Input value={reason} onChangeText={setReason} placeholder="Ex.: dentista, viagem" maxLength={80} style={{ marginTop: 8 }} />
      </Field>

      {affected.length > 0 ? (
        <Banner tone="amber" title={affected.length === 1 ? 'Já existe 1 atendimento neste período' : `Já existem ${affected.length} atendimentos neste período`}>
          <View style={{ gap: 2 }}>
            {affected.map((a) => (
              <Text key={a.id} variant="small" style={{ color: colors.ink }}>
                {time(a.startAt)} · {a.clientName} ({a.serviceName})
              </Text>
            ))}
            <Text variant="caption" style={{ marginTop: 4 }}>Eles continuam na agenda. Remarque ou cancele se precisar.</Text>
          </View>
        </Banner>
      ) : null}

      <View style={{ gap: 10, marginTop: 6 }}>
        <Button label="Bloquear horário" size="lg" icon="slash" onPress={save} />
        <Button label="Cancelar" variant="secondary" onPress={() => goBack('/agenda')} />
      </View>
    </Screen>
  );
}
