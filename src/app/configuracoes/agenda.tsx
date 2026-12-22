import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Banner, Button, ChipGroup, Field, Input, Screen, Select, Text, Toggle } from '@/components/ui';
import { useDb } from '@/data/store';
import { reopenSettings } from '@/lib/nav';
import { timeToMinutes } from '@/lib/rules';
import { DEFAULT_TIMEZONE, TIMEZONES } from '@/lib/timezones';
import { colors, fonts, fs, radius } from '@/lib/theme';
import { restricted } from '@/components/OwnerOnly';

const DAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const HOURS = Array.from({ length: 34 }, (_, i) => {
  const m = 6 * 60 + i * 30;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
});

function ScheduleSettings() {
  const { settings, updateSettings } = useDb();
  const [opening, setOpening] = useState(settings.openingTime);
  const [closing, setClosing] = useState(settings.closingTime);
  const [days, setDays] = useState(settings.workingWeekdays);
  const [step, setStep] = useState(String(settings.slotStepMinutes));
  const [minFree, setMinFree] = useState(String(settings.minFreeSlotMinutes));
  const [from, setFrom] = useState(String(settings.maintenanceFromDays));
  const [to, setTo] = useState(String(settings.maintenanceToDays));
  const [newDays, setNewDays] = useState(String(settings.newClientDays));
  const [confirmDestructive, setConfirmDestructive] = useState(settings.confirmDestructive);
  const [zone, setZone] = useState(settings.timezone ?? DEFAULT_TIMEZONE);
  const [error, setError] = useState<string | null>(null);

  function save() {
    const f = Number(from);
    const t = Number(to);
    const n = Number(newDays);
    if (timeToMinutes(closing) <= timeToMinutes(opening)) return setError('O horário de fechar precisa ser depois do de abrir.');
    if (days.length === 0) return setError('Escolha pelo menos um dia de atendimento.');
    if (!Number.isInteger(f) || !Number.isInteger(t) || f < 1 || t < f || t > 120) return setError('Confira a janela de manutenção: o “até” precisa ser maior ou igual ao “de”.');
    if (!Number.isInteger(n) || n < 1 || n > 365) return setError('Cliente nova: use de 1 a 365 dias.');
    setError(null);
    updateSettings({ openingTime: opening, closingTime: closing, workingWeekdays: [...days].sort(), slotStepMinutes: Number(step), minFreeSlotMinutes: Number(minFree), maintenanceFromDays: f, maintenanceToDays: t, newClientDays: n, confirmDestructive, ...(settings.timezone ? { timezone: zone } : {}) });
    reopenSettings('agenda');
  }

  const hourOptions = HOURS.map((h) => ({ value: h, label: h }));
  const digits = (v: string) => v.replace(/\D/g, '').slice(0, 3);

  return (
    <Screen padBottom={48}>
      {error ? <Banner title={error} /> : null}
      <Text variant="heading">Funcionamento</Text>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Field label="Abre às">
            <Select title="Abre às" placeholder="--:--" value={opening} onChange={setOpening} options={hourOptions} />
          </Field>
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Fecha às">
            <Select title="Fecha às" placeholder="--:--" value={closing} onChange={setClosing} options={hourOptions} />
          </Field>
        </View>
      </View>
      <Field label="Dias de atendimento">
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

      {settings.timezone ? (
        <Field label="Fuso horário do salão" hint="Usado no link de agendamento e nos horários bloqueados.">
          <Select title="Fuso horário do salão" placeholder="Fuso horário" value={zone} onChange={setZone} options={TIMEZONES} />
        </Field>
      ) : null}

      <Text variant="heading" style={{ marginTop: 6 }}>Horários</Text>
      <Field label="Intervalo entre horários" hint="De quanto em quanto tempo aparecem os horários para marcar.">
        <ChipGroup wrap options={['10', '15', '20', '30', '60'].map((v) => ({ value: v, label: `${v} min` }))} value={step} onChange={setStep} />
      </Field>
      <Field label="Menor intervalo livre exibido" hint="Buracos menores que isso não aparecem como horário livre na agenda.">
        <ChipGroup wrap options={['15', '30', '45', '60', '90'].map((v) => ({ value: v, label: `${v} min` }))} value={minFree} onChange={setMinFree} />
      </Field>

      <Text variant="heading" style={{ marginTop: 6 }}>Clientes</Text>
      <Field label="Janela da manutenção (dias após o atendimento)">
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <Text variant="small">de</Text>
          <View style={{ flex: 1 }}>
            <Input value={from} onChangeText={(v) => setFrom(digits(v))} keyboardType="number-pad" />
          </View>
          <Text variant="small">até</Text>
          <View style={{ flex: 1 }}>
            <Input value={to} onChangeText={(v) => setTo(digits(v))} keyboardType="number-pad" />
          </View>
        </View>
      </Field>
      <Field label="Cliente é “nova” por (dias)">
        <Input value={newDays} onChangeText={(v) => setNewDays(digits(v))} keyboardType="number-pad" />
      </Field>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, borderRadius: 12, padding: 14 }}>
        <View style={{ flex: 1 }}>
          <Text variant="label">Confirmar antes de cancelar</Text>
          <Text variant="caption">Pergunta antes de cancelar, marcar falta ou remarcar um atendimento.</Text>
        </View>
        <Toggle value={confirmDestructive} onValueChange={setConfirmDestructive} trackColor={{ true: colors.sage, false: colors.sandStrong }} accessibilityLabel="Confirmar antes de cancelar" />
      </View>

      <Button label="Salvar regras da agenda" size="lg" onPress={save} />
    </Screen>
  );
}

export default restricted(ScheduleSettings);
