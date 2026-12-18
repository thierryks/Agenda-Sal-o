import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Banner, Button, Card, CardHeader, ChipGroup, Field, Icon, Input, Screen, Text, Toggle } from '@/components/ui';
import { bookingUrlFor, friendlyError, siteOrigin, useDb } from '@/data/store';
import { copyOrShare, sendBookingLink } from '@/lib/bookingLink';
import { duration, money } from '@/lib/format';
import { colors } from '@/lib/theme';
import { restricted } from '@/components/OwnerOnly';

const MAX_DAYS = [7, 15, 30, 60, 90];
const MIN_HOURS = [0, 1, 2, 4, 12, 24];

function slugPreview(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

/** A dona liga o link para as clientes marcarem sozinhas e escolhe as regras. */
function OnlineBookingSettings() {
  const { settings, updateSettings, claimBookingSlug, scoped, cloud } = useDb();
  const [slugText, setSlugText] = useState(settings.bookingSlug ?? slugPreview(settings.storeName));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const migrated = settings.bookingEnabled !== undefined;
  const enabled = !!settings.bookingEnabled;
  const url = bookingUrlFor(settings.bookingSlug);
  const services = scoped.services.filter((s) => s.active);
  const chosen = settings.bookingServiceIds ?? [];
  const allServices = chosen.length === 0;

  if (!cloud) {
    return (
      <Screen>
        <Banner tone="amber" title="O link de agendamento só funciona na conta on-line." />
      </Screen>
    );
  }
  if (!migrated) {
    return (
      <Screen>
        <Banner tone="amber" title="Falta preparar o banco">
          Peça para quem cuida do sistema rodar a atualização do agendamento pelo link no Supabase.
        </Banner>
      </Screen>
    );
  }

  async function saveSlug(text: string) {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const got = await claimBookingSlug(text || settings.storeName);
      setSlugText(got);
      setNotice(got !== slugPreview(text) && slugPreview(text) ? `Esse endereço já era de outro salão. Ficou ${got}.` : 'Link salvo.');
      return got;
    } catch (err) {
      setError(friendlyError(err));
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function toggle(on: boolean) {
    if (on && !settings.bookingSlug) {
      const got = await saveSlug(slugText);
      if (!got) return;
    }
    updateSettings({ bookingEnabled: on });
  }

  function toggleService(id: string) {
    const base = allServices ? services.map((s) => s.id) : chosen;
    const next = base.includes(id) ? base.filter((x) => x !== id) : [...base, id];
    if (next.length === 0) {
      setError('Deixe pelo menos um serviço no link.');
      return;
    }
    setError(null);
    updateSettings({ bookingServiceIds: next.length === services.length ? [] : next });
  }

  return (
    <Screen padBottom={48}>
      <Card style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Text variant="title">Clientes marcam pelo link</Text>
            <Text variant="small">Mande o link no WhatsApp. A cliente escolhe serviço, dia e horário livre, e o horário cai na sua agenda.</Text>
          </View>
          <Toggle value={enabled} onValueChange={toggle} disabled={busy} accessibilityLabel="Agendamento pelo link ligado" trackColor={{ true: colors.brown, false: colors.line }} />
        </View>
        {enabled && url ? (
          <>
            <Pressable onPress={() => copyOrShare(url).then((c) => c && setNotice('Link copiado.'))} accessibilityRole="button" accessibilityLabel="Copiar link">
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 12, backgroundColor: colors.sand }}>
                <Icon name="link" size={16} color={colors.goldInk} />
                <Text variant="label" selectable style={{ flex: 1 }} numberOfLines={2}>{url}</Text>
                <Icon name="copy" size={16} color={colors.goldInk} />
              </View>
            </Pressable>
            <Button label="Enviar link pelo WhatsApp" icon="message-circle" onPress={() => sendBookingLink(url, settings.storeName)} />
            <Text variant="caption">Para mandar a uma cliente já cadastrada, abra o perfil dela e toque em Enviar link de agendamento.</Text>
          </>
        ) : null}
        {enabled && !siteOrigin() ? <Banner tone="amber" title="Falta o endereço do site (EXPO_PUBLIC_SITE_URL) para montar o link no app do celular." /> : null}
      </Card>

      {error ? <Banner title={error} /> : null}
      {notice ? <Banner tone="sage" title={notice} /> : null}

      <Card style={{ gap: 12 }}>
        <CardHeader title="Endereço do link" />
        <Field label="Final do link" hint={`Fica assim: …/agendar/${slugPreview(slugText) || 'seu-salao'}`}>
          <Input value={slugText} onChangeText={setSlugText} autoCapitalize="none" autoCorrect={false} maxLength={40} placeholder="studio-bella" />
        </Field>
        <Button label="Salvar endereço" variant="secondary" size="sm" onPress={() => saveSlug(slugText)} loading={busy} disabled={busy || slugPreview(slugText) === settings.bookingSlug} />
        {settings.bookingSlug ? <Text variant="caption">Se trocar, o link antigo para de funcionar.</Text> : null}
      </Card>

      <Card style={{ gap: 12 }}>
        <CardHeader title="Regras" />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Text variant="small" style={{ flex: 1 }}>
            {settings.bookingAutoConfirm ? 'O horário já entra confirmado na agenda.' : 'O horário entra como "Aguardando confirmação" e você confirma com a cliente.'}
          </Text>
          <Toggle value={!!settings.bookingAutoConfirm} onValueChange={(v) => updateSettings({ bookingAutoConfirm: v })} accessibilityLabel="Já entra confirmado" trackColor={{ true: colors.brown, false: colors.line }} />
        </View>
        <Field label="Pode marcar até">
          <ChipGroup wrap options={MAX_DAYS.map((d) => ({ value: String(d), label: `${d} dias antes` }))} value={String(settings.bookingMaxDays ?? 30)} onChange={(v) => updateSettings({ bookingMaxDays: Number(v) })} />
        </Field>
        <Field label="Antecedência mínima" hint="Evita marcação em cima da hora.">
          <ChipGroup wrap options={MIN_HOURS.map((h) => ({ value: String(h), label: h === 0 ? 'Nenhuma' : h === 1 ? '1 hora' : `${h} horas` }))} value={String(settings.bookingMinHours ?? 2)} onChange={(v) => updateSettings({ bookingMinHours: Number(v) })} />
        </Field>
        <Text variant="caption">Os horários seguem o expediente, os bloqueios e os horários fixos da sua agenda.</Text>
      </Card>

      <Card style={{ gap: 10 }}>
        <CardHeader title="Serviços no link" />
        {services.length === 0 ? <Text variant="small">Cadastre um serviço ativo para aparecer no link.</Text> : null}
        {services.map((s) => {
          const on = allServices || chosen.includes(s.id);
          return (
            <Pressable key={s.id} onPress={() => toggleService(s.id)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={s.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Icon name={on ? 'check-square' : 'square'} size={20} color={on ? colors.brown : colors.muted} />
              <View style={{ flex: 1 }}>
                <Text variant="label">{s.name}</Text>
                <Text variant="caption">{duration(s.durationMinutes)} · {money(s.priceInCents)}</Text>
              </View>
            </Pressable>
          );
        })}
      </Card>
    </Screen>
  );
}

export default restricted(OnlineBookingSettings);
