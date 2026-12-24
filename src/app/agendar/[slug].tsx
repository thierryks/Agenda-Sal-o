import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppIcon, Banner, Button, Card, Field, Icon, Input, Text } from '@/components/ui';
import { friendlyError } from '@/data/store';
import * as remote from '@/data/supabase/remote';
import { duration, initials, maskPhone, money, normalizePhone } from '@/lib/format';
import { bookingPrivacyNotice } from '@/lib/legal';
import { DEFAULT_TIMEZONE } from '@/lib/timezones';
import { colors, fonts, fs } from '@/lib/theme';
import type { PublicBookingPage, PublicBookingResult } from '@/lib/types';

const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** Data (AAAA-MM-DD) no fuso do salão. */
function dayIn(zone: string, d: Date): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
    return parts.slice(0, 10);
  } catch {
    const x = new Date(d.getTime() - 3 * 3_600_000);
    return x.toISOString().slice(0, 10);
  }
}
function timeIn(zone: string, iso: string): string {
  try {
    return new Intl.DateTimeFormat('pt-BR', { timeZone: zone, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
  } catch {
    return new Date(new Date(iso).getTime() - 3 * 3_600_000).toISOString().slice(11, 16);
  }
}
function keyPlus(key: string, days: number): string {
  const [y, m, d] = key.split('-').map(Number);
  const x = new Date(Date.UTC(y, m - 1, d + days));
  return x.toISOString().slice(0, 10);
}
function weekdayOf(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}
function longDay(key: string): string {
  const [, m, d] = key.split('-').map(Number);
  const full = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
  return `${full[weekdayOf(key)]}, ${d} de ${MONTHS[m - 1]}.`;
}

type Slot = { startAt: string; professionalId: string };

/** Página que a cliente abre pelo link do WhatsApp para marcar sozinha. Não precisa de login. */
export default function PublicBookingScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const insets = useSafeAreaInsets();
  const [page, setPage] = useState<PublicBookingPage | null | undefined>(undefined);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [serviceId, setServiceId] = useState('');
  const [professionalId, setProfessionalId] = useState<string>('any');
  // Tudo no horário do salão, mesmo que a cliente esteja em outro fuso.
  const zone = page?.timezone ?? DEFAULT_TIMEZONE;
  const [openedAt] = useState(() => new Date());
  const today = dayIn(zone, openedAt);
  const [day, setDay] = useState('');
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [slotsFor, setSlotsFor] = useState('');
  const [slot, setSlot] = useState<Slot | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [done, setDone] = useState<PublicBookingResult | null>(null);
  const [reloadSlots, setReloadSlots] = useState(0);

  useEffect(() => {
    if (!slug) return;
    let alive = true;
    remote
      .publicBookingPage(String(slug))
      .then((p) => alive && setPage(p))
      .catch((err) => alive && setLoadError(friendlyError(err)));
    return () => {
      alive = false;
    };
  }, [slug]);

  const days = useMemo(() => {
    if (!page) return [];
    return Array.from({ length: page.maxDays + 1 }, (_, i) => keyPlus(today, i)).filter((k) => page.workingWeekdays.includes(weekdayOf(k)));
  }, [page, today]);
  const chosenDay = day || days[0] || '';
  const solo = (page?.professionals.length ?? 0) <= 1;
  const prof = solo ? (page?.professionals[0]?.id ?? null) : professionalId === 'any' ? null : professionalId;
  const query = serviceId && chosenDay ? `${serviceId}|${prof ?? 'any'}|${chosenDay}|${reloadSlots}` : '';

  useEffect(() => {
    if (!query || !slug) return;
    let alive = true;
    const [svc, p, d] = query.split('|');
    remote
      .publicBookingSlots(String(slug), svc, p === 'any' ? null : p, d)
      .then((list) => {
        if (!alive) return;
        setSlots(list);
        setSlotsFor(query);
      })
      .catch(() => {
        if (!alive) return;
        setSlots([]);
        setSlotsFor(query);
      });
    return () => {
      alive = false;
    };
  }, [query, slug]);
  const loadingSlots = !!query && slotsFor !== query;
  const visibleSlots = slotsFor === query ? (slots ?? []) : [];

  const wrap = (children: ReactNode) => (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ headerShown: false, title: page?.storeName ? `Agendar · ${page.storeName}` : 'Agendar horário' }} />
      <ScrollView contentContainerStyle={{ padding: 20, paddingTop: insets.top + 20, paddingBottom: insets.bottom + 40 }} keyboardShouldPersistTaps="handled">
        <View style={{ width: '100%', maxWidth: 520, alignSelf: 'center', gap: 18 }}>{children}</View>
      </ScrollView>
    </KeyboardAvoidingView>
  );

  if (page === undefined && !loadError) {
    return wrap(
      <View style={{ alignItems: 'center', paddingTop: 80, gap: 12 }}>
        <ActivityIndicator color={colors.goldInk} />
        <Text variant="small">Abrindo a agenda…</Text>
      </View>,
    );
  }
  if (loadError || !page) {
    return wrap(
      <View style={{ alignItems: 'center', paddingTop: 60, gap: 14 }}>
        <AppIcon size={56} />
        <Text variant="heading" style={{ textAlign: 'center' }}>Agendamento indisponível</Text>
        <Text variant="small" style={{ textAlign: 'center' }}>
          {loadError ? `Não deu para abrir agora. ${loadError}` : 'Este link não está aceitando marcações no momento. Fale com o salão pelo WhatsApp.'}
        </Text>
      </View>,
    );
  }

  const service = page.services.find((s) => s.id === serviceId);
  const profName = (id: string) => page.professionals.find((p) => p.id === id)?.name ?? '';

  async function submit() {
    if (!page || !service || !slot) return;
    const e: Record<string, string> = {};
    if (name.trim().replace(/\s+/g, ' ').length < 3) e.name = 'Informe seu nome.';
    if (!normalizePhone(phone)) e.phone = 'Confira o WhatsApp: DDD e número.';
    setErrors(e);
    setSendError(null);
    if (Object.keys(e).length) return;
    setSending(true);
    try {
      const r = await remote.publicBook({ slug: String(slug), serviceId: service.id, professionalId: solo ? slot.professionalId : prof, startAt: slot.startAt, fullName: name, phone, notes });
      setDone(r);
    } catch (err) {
      setSendError(friendlyError(err));
      setSlot(null);
      setReloadSlots((n) => n + 1);
    } finally {
      setSending(false);
    }
  }

  const header = (
    <View style={{ alignItems: 'center', gap: 10 }}>
      {page.logoUrl ? (
        <Image source={{ uri: page.logoUrl }} style={{ width: 72, height: 72, borderRadius: 16 }} accessibilityIgnoresInvertColors />
      ) : (
        <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: colors.brown, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontFamily: fonts.displaySemibold, color: colors.background, fontSize: fs(24), letterSpacing: 1 }}>{initials(page.storeName)}</Text>
        </View>
      )}
      <Text variant="display" style={{ fontSize: fs(22), textAlign: 'center' }}>{page.storeName}</Text>
      {page.tagline ? <Text variant="caption">{page.tagline}</Text> : null}
    </View>
  );

  if (done) {
    const key = dayIn(zone, new Date(done.startAt));
    return wrap(
      <>
        {header}
        <Card style={{ gap: 10, alignItems: 'center', backgroundColor: colors.sageSoft, borderColor: colors.sageSoft }}>
          <Icon name="check-circle" size={32} color={colors.sage} />
          <Text variant="heading" style={{ textAlign: 'center' }}>{done.status === 'confirmed' ? 'Horário marcado!' : 'Pedido enviado!'}</Text>
          <Text variant="small" style={{ textAlign: 'center' }}>
            {done.serviceName} com {done.professionalName}
            {'\n'}
            {longDay(key)} às {timeIn(zone, done.startAt)}
          </Text>
          <Text variant="small" style={{ textAlign: 'center' }}>
            {done.status === 'confirmed' ? 'Está tudo certo. Se precisar mudar, fale com o salão.' : 'O salão vai confirmar com você pelo WhatsApp.'}
          </Text>
        </Card>
        <Button label="Marcar outro horário" variant="ghost" onPress={() => { setDone(null); setSlot(null); setReloadSlots((n) => n + 1); }} />
      </>,
    );
  }

  return wrap(
    <>
      {header}
      <Text variant="small" style={{ textAlign: 'center' }}>Escolha o serviço, o dia e o horário. Leva menos de um minuto.</Text>

      <Field label="1. Serviço">
        <View style={{ gap: 8 }}>
          {page.services.length === 0 ? <Text variant="small">Nenhum serviço disponível para marcar pelo link.</Text> : null}
          {page.services.map((s) => {
            const active = s.id === serviceId;
            return (
              <Pressable
                key={s.id}
                onPress={() => {
                  setServiceId(s.id);
                  setSlot(null);
                }}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                accessibilityLabel={s.name}
              >
                <Card style={{ padding: 14, gap: 4, borderColor: active ? colors.brown : colors.line, borderWidth: active ? 2 : 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text variant="title" style={{ flex: 1 }}>{s.name}</Text>
                    <Text style={{ fontFamily: fonts.sansSemibold, color: colors.brown }}>{money(s.priceInCents)}</Text>
                  </View>
                  <Text variant="caption">{duration(s.durationMinutes)}{s.description ? ` · ${s.description}` : ''}</Text>
                </Card>
              </Pressable>
            );
          })}
        </View>
      </Field>

      {!solo && service ? (
        <Field label="2. Com quem">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {[{ id: 'any', name: 'Qualquer uma' }, ...page.professionals].map((p) => {
              const active = professionalId === p.id;
              return (
                <Pressable
                  key={p.id}
                  onPress={() => {
                    setProfessionalId(p.id);
                    setSlot(null);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                  style={{ paddingHorizontal: 14, height: 40, borderRadius: 20, justifyContent: 'center', borderWidth: 1, borderColor: active ? colors.brown : colors.sandStrong, backgroundColor: active ? colors.brown : colors.surface }}
                >
                  <Text style={{ fontFamily: fonts.sansMedium, color: active ? colors.background : colors.brown }}>{p.name}</Text>
                </Pressable>
              );
            })}
          </View>
        </Field>
      ) : null}

      {service ? (
        <Field label={`${solo ? '2' : '3'}. Dia`} hint={chosenDay ? longDay(chosenDay) : undefined}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 8 }}>
            {days.map((k) => {
              const active = k === chosenDay;
              const [, m, d] = k.split('-').map(Number);
              return (
                <Pressable
                  key={k}
                  onPress={() => {
                    setDay(k);
                    setSlot(null);
                  }}
                  accessibilityLabel={longDay(k)}
                  accessibilityState={{ selected: active }}
                  style={{ width: 56, paddingVertical: 8, borderRadius: 14, alignItems: 'center', backgroundColor: active ? colors.brown : colors.surface, borderWidth: 1, borderColor: active ? colors.brown : k === today ? colors.gold : colors.line }}
                >
                  <Text style={{ fontFamily: fonts.sansMedium, fontSize: fs(11), color: active ? colors.background : colors.muted }}>{k === today ? 'hoje' : WEEKDAYS[weekdayOf(k)]}</Text>
                  <Text style={{ fontFamily: fonts.sansSemibold, fontSize: fs(17), color: active ? colors.background : colors.brown }}>{d}</Text>
                  <Text style={{ fontFamily: fonts.sans, fontSize: fs(10), color: active ? colors.background : colors.muted }}>{MONTHS[m - 1]}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </Field>
      ) : null}

      {service && chosenDay ? (
        <Field label={`${solo ? '3' : '4'}. Horário`}>
          {loadingSlots ? (
            <ActivityIndicator color={colors.goldInk} style={{ alignSelf: 'flex-start' }} />
          ) : visibleSlots.length === 0 ? (
            <Text variant="small">Não sobrou horário livre neste dia. Escolha outro dia.</Text>
          ) : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {visibleSlots.map((x) => {
                const active = slot?.startAt === x.startAt;
                const t = timeIn(zone, x.startAt);
                return (
                  <Pressable
                    key={x.startAt}
                    onPress={() => setSlot(x)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={t}
                    style={{ width: 70, height: 42, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: active ? colors.brown : colors.sandStrong, backgroundColor: active ? colors.brown : colors.surface }}
                  >
                    <Text style={{ fontFamily: fonts.sansMedium, fontSize: fs(15), color: active ? colors.background : colors.brown }}>{t}</Text>
                  </Pressable>
                );
              })}
            </View>
          )}
        </Field>
      ) : null}

      {sendError ? <Banner title={sendError} /> : null}

      {service && slot ? (
        <Card style={{ gap: 14 }}>
          <Text variant="small">
            <Text variant="label">{service.name}</Text>
            {!solo || professionalId === 'any' ? ` com ${profName(slot.professionalId)}` : ''}, {longDay(dayIn(zone, new Date(slot.startAt)))} às {timeIn(zone, slot.startAt)}. Valor: {money(service.priceInCents)}.
          </Text>
          <Field label="Seu nome" error={errors.name}>
            <Input value={name} onChangeText={setName} placeholder="Nome e sobrenome" maxLength={120} autoComplete="name" invalid={!!errors.name} />
          </Field>
          <Field label="Seu WhatsApp" error={errors.phone} hint="O salão usa para confirmar o horário.">
            <Input value={phone} onChangeText={(v) => setPhone(maskPhone(v))} placeholder="(21) 99999-8888" keyboardType="phone-pad" autoComplete="tel" invalid={!!errors.phone} />
          </Field>
          <Field label="Recado para o salão" optional>
            <Input value={notes} onChangeText={setNotes} placeholder="Ex.: é a primeira vez" maxLength={300} multiline />
          </Field>
          <Text variant="caption">
            {bookingPrivacyNotice(page.storeName)}{' '}
            <Text variant="caption" style={{ textDecorationLine: 'underline' }} onPress={() => router.push('/legal/privacidade')} accessibilityRole="link">
              Política de Privacidade
            </Text>
          </Text>
          <Button label={sending ? 'Enviando…' : page.autoConfirm ? 'Confirmar horário' : 'Pedir este horário'} size="lg" onPress={submit} loading={sending} />
        </Card>
      ) : null}

      <Text variant="caption" style={{ textAlign: 'center', marginTop: 8 }}>Agenda Mágica</Text>
    </>,
  );
}
