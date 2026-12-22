import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { DateStrip } from '@/components/DateStrip';
import { MoneyInput } from '@/components/MoneyInput';
import { Banner, Button, ChipGroup, Field, Input, Screen, Select, Text } from '@/components/ui';
import { ConflictError, useDb, useNow, ValidationError } from '@/data/store';
import { addDays, capitalize, duration, longDate, money, time, todayKey, toIso } from '@/lib/format';
import { bookingSourceLabel, initialStatuses, isWorkingDay, slotTimes, statusMeta, studioSettings, timeToMinutes } from '@/lib/rules';
import { colors, fonts, fs } from '@/lib/theme';
import type { AppointmentStatus, BookingSource } from '@/lib/types';
import { openScreen } from '@/lib/nav';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export default function NewAppointment() {
  const params = useLocalSearchParams<{ data?: string; hora?: string; profissional?: string; cliente?: string }>();
  const { scoped, checkAvailability, createAppointment, bookableProfessionals: profs, settings, me } = useDb();
  const showPrice = me.financeAccess !== 'none';
  const solo = settings.teamMode === 'solo';
  const today = todayKey();
  const nowMs = useNow();
  // Depois do horário de fechamento, sugere o próximo dia.
  const nowDate = new Date(nowMs);
  const closingPassed = nowDate.getHours() * 60 + nowDate.getMinutes() >= timeToMinutes(studioSettings.closingTime) - 30;
  const firstDay = closingPassed ? addDays(today, 1) : today;

  const clients = scoped.clients.filter((c) => c.active);
  const services = scoped.services.filter((s) => s.active);

  const [clientId, setClientId] = useState(params.cliente && clients.some((c) => c.id === params.cliente) ? params.cliente : '');
  const [serviceId, setServiceId] = useState('');
  const [professionalId, setProfessionalId] = useState(params.profissional && profs.some((p) => p.id === params.profissional) ? params.profissional : (profs[0]?.id ?? ''));
  const [date, setDate] = useState(params.data && DATE_RE.test(params.data) && params.data >= today ? params.data : firstDay);
  const [hour, setHour] = useState(params.hora ?? '');
  const [status, setStatus] = useState<AppointmentStatus>('pending_confirmation');
  const [signal, setSignal] = useState(0);
  const [source, setSource] = useState<BookingSource>('whatsapp');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<{ title: string; detail?: string } | null>(null);

  const service = services.find((s) => s.id === serviceId);

  // Para cada horário, verifica se está livre para o serviço e a profissional escolhidos.
  const slots = useMemo(() => {
    const service = scoped.services.find((s) => s.id === serviceId && s.active);
    return slotTimes().map((t) => {
      const startAt = toIso(date, t);
      const past = new Date(startAt).getTime() < nowMs;
      if (!service || !professionalId) return { t, free: !past, past };
      const r = checkAvailability({ serviceId: service.id, professionalId, startAt });
      // O atendimento (sem o preparo) precisa terminar até o fechamento.
      const fits = timeToMinutes(t) + service.durationMinutes <= timeToMinutes(studioSettings.closingTime);
      return { t, free: !past && fits && !!r && r.conflicts.length === 0 && r.blocks.length === 0, past };
    });
  }, [date, serviceId, scoped.services, professionalId, checkAvailability, nowMs]);

  // Trocou o dia, o serviço ou a profissional e o horário escolhido não serve mais: precisa escolher outro.
  const hourFree = !!hour && slots.some((x) => x.t === hour && x.free);
  const availability = service && professionalId && hour ? checkAvailability({ serviceId: service.id, professionalId, startAt: toIso(date, hour) }) : null;
  const conflicts = availability?.conflicts ?? [];
  const blocked = availability?.blocks ?? [];

  function submit() {
    const e: Record<string, string> = {};
    if (!clientId) e.clientId = 'Escolha a cliente.';
    if (!serviceId) e.serviceId = 'Escolha o serviço.';
    if (!professionalId) e.professionalId = 'Escolha a profissional.';
    if (!hour) e.hour = 'Escolha o horário.';
    else if (new Date(toIso(date, hour)).getTime() < nowMs) e.hour = 'Este horário já passou. Escolha outro.';
    else if (!hourFree) e.hour = 'Este horário não está livre. Escolha outro.';
    if ((status === 'signal_pending' || status === 'signal_paid') && signal === 0) e.signal = 'Informe o valor do sinal.';
    if (service && signal > service.priceInCents) e.signal = 'O sinal não pode ser maior que o valor do serviço.';
    setErrors(e);
    setFormError(null);
    if (Object.keys(e).length) return;
    try {
      const apt = createAppointment({ clientId, serviceId, professionalId, startAt: toIso(date, hour), status, signalInCents: signal, notes: notes.trim() || undefined, source });
      router.replace({ pathname: '/agendamento/[id]', params: { id: apt.id } });
    } catch (err) {
      if (err instanceof ConflictError) {
        const c = err.conflicts[0];
        if (!c && err.blocks[0]) {
          setFormError({ title: 'Este horário está bloqueado na agenda. O agendamento não foi salvo.', detail: `Motivo: ${err.blocks[0].reason}.` });
          return;
        }
        setFormError({ title: 'Este horário já está ocupado. O agendamento não foi salvo.', detail: c ? `${c.clientName} está das ${time(c.startAt)} às ${time(c.endAt)} com ${c.professionalName}. Escolha outro horário ou outra profissional.` : undefined });
        return;
      }
      setFormError({ title: err instanceof ValidationError ? err.message : 'Não foi possível salvar o agendamento.' });
    }
  }

  return (
    <Screen padBottom={48}>
      {formError ? <Banner title={formError.title}>{formError.detail}</Banner> : null}

      <Field label="Cliente" error={errors.clientId} hint={<Button label="Cadastrar nova cliente" variant="link" size="sm" style={{ alignSelf: 'flex-start' }} onPress={() => openScreen('/cliente/novo')} />}>
        <Select title="Escolha a cliente" placeholder="Escolha a cliente" value={clientId} onChange={setClientId} invalid={!!errors.clientId} options={clients.map((c) => ({ value: c.id, label: c.fullName }))} />
      </Field>

      <Field label="Serviço" error={errors.serviceId}>
        <Select title="Escolha o serviço" placeholder="Escolha o serviço" value={serviceId} onChange={setServiceId} invalid={!!errors.serviceId} options={services.map((s) => ({ value: s.id, label: s.name, detail: `${duration(s.durationMinutes)} + ${s.preparationIntervalMinutes} min de preparo${showPrice ? ` · ${money(s.priceInCents)}` : ''}` }))} />
      </Field>

      {!solo ? (
        <Field label="Profissional" error={errors.professionalId}>
          <ChipGroup wrap options={profs.map((p) => ({ value: p.id, label: p.name }))} value={professionalId} onChange={setProfessionalId} />
        </Field>
      ) : errors.professionalId ? (
        <Banner title="Nenhuma profissional ativa. Cadastre quem atende em Configurações > Equipe." />
      ) : null}

      <Field label="Data" hint={capitalize(longDate(date))}>
        <DateStrip value={date} onChange={setDate} start={today} count={45} />
      </Field>
      {!isWorkingDay(date) ? <Banner tone="amber" title="O studio normalmente não atende neste dia." /> : null}

      <Field label="Horário" error={errors.hour} hint={!service ? 'Escolha o serviço para ver os horários livres.' : 'Horários apagados já estão ocupados (inclui o tempo de preparo).'}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {slots.map(({ t, free }) => {
            const active = t === hour && hourFree;
            return (
              <Pressable
                key={t}
                onPress={() => setHour(t)}
                disabled={!free && !active}
                accessibilityState={{ selected: active, disabled: !free }}
                accessibilityLabel={`${t}${free ? '' : ', ocupado'}`}
                style={{ width: 66, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: active ? colors.brown : colors.sandStrong, backgroundColor: active ? colors.brown : free ? colors.surface : colors.sand, opacity: free || active ? 1 : 0.45 }}
              >
                <Text style={{ fontFamily: fonts.sansMedium, fontSize: fs(14), color: active ? colors.background : colors.brown, textDecorationLine: free || active ? 'none' : 'line-through' }}>{t}</Text>
              </Pressable>
            );
          })}
        </View>
      </Field>

      {service && professionalId && !slots.some((x) => x.free) ? (
        <Banner tone="amber" title="Nenhum horário livre neste dia">
          {solo ? 'Para este serviço não sobra espaço na agenda. Tente outro dia.' : 'Para este serviço com esta profissional não sobra espaço na agenda. Tente outro dia ou outra profissional.'}
        </Banner>
      ) : null}
      {blocked.length > 0 ? (
        <Banner tone="amber" title="Horário bloqueado">
          {blocked.map((b) => `${b.reason}, das ${time(b.startAt)} às ${time(b.endAt)}.`).join(' ')}
        </Banner>
      ) : null}
      {service && hour && !hourFree && conflicts.length === 0 && blocked.length === 0 ? (
        <Banner tone="amber" title={`O horário das ${hour} não serve para esta escolha. Escolha outro horário.`} />
      ) : null}
      {availability && hourFree && service && conflicts.length === 0 && blocked.length === 0 ? (
        <Banner tone="sage" title="Horário livre.">
          <Text variant="small" style={{ color: colors.ink }}>
            Termina às {time(availability.endAt)} ({duration(service.durationMinutes)} + {service.preparationIntervalMinutes} min de preparo).{showPrice ? ` Valor: ${money(service.priceInCents)}.` : ''}
          </Text>
        </Banner>
      ) : null}
      {conflicts.length > 0 ? (
        <Banner title="Conflito de horário">
          {conflicts.map((c) => (
            <Text key={c.id} variant="small" style={{ color: colors.ink }}>
              {c.clientName} — {c.serviceName}, das {time(c.startAt)} às {time(c.endAt)} (inclui preparo).
            </Text>
          ))}
        </Banner>
      ) : null}

      <Field label="Status inicial">
        <ChipGroup wrap options={initialStatuses.map((s) => ({ value: s, label: statusMeta[s].label }))} value={status} onChange={setStatus} />
      </Field>

      <Field label="Sinal" optional error={errors.signal}>
        <MoneyInput value={signal} onChange={setSignal} invalid={!!errors.signal} />
      </Field>

      <Field label="Como a cliente marcou">
        <Select title="Como a cliente marcou" placeholder="Escolha" value={source} onChange={(v) => setSource(v as BookingSource)} options={(Object.keys(bookingSourceLabel) as BookingSource[]).map((k) => ({ value: k, label: bookingSourceLabel[k] }))} />
      </Field>

      <Field label="Observações" optional>
        <Input value={notes} onChangeText={setNotes} multiline placeholder="Ex.: prefere fios mais curtos no canto interno." maxLength={500} />
      </Field>

      <View style={{ gap: 10, marginTop: 6 }}>
        <Button label="Salvar agendamento" size="lg" onPress={submit} disabled={conflicts.length > 0 || blocked.length > 0} />
        <Button label="Cancelar" variant="secondary" onPress={() => router.back()} />
      </View>
    </Screen>
  );
}
