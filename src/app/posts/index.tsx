import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { restricted } from '@/components/OwnerOnly';
import { Banner, Button, Card, Field, Icon, Input, Logo, Screen, Select, Text, type IconName } from '@/components/ui';
import { useDb } from '@/data/store';
import { mediumDate, money, todayKey } from '@/lib/format';
import { openScreen } from '@/lib/nav';
import { freeSlots, newDraft, setDraft, suggestSlots, upcomingBirthdays, type PostType } from '@/lib/posts';
import { colors, lightPalette } from '@/lib/theme';

const TYPES: { value: PostType; label: string; icon: IconName; description: string }[] = [
  { value: 'promocao', label: 'Promoção', icon: 'tag', description: 'Preço antigo, preço novo e prazo.' },
  { value: 'servico', label: 'Serviço em destaque', icon: 'star', description: 'Nome, descrição e preço do cadastro.' },
  { value: 'horarios', label: 'Horários livres', icon: 'clock', description: 'Vagas da semana, direto da agenda.' },
  { value: 'antes_depois', label: 'Antes e depois', icon: 'columns', description: 'Duas fotos lado a lado.' },
  { value: 'aniversario', label: 'Aniversariante', icon: 'gift', description: 'Parabéns para uma cliente.' },
  { value: 'aviso', label: 'Aviso', icon: 'bell', description: 'Feriado, férias ou novo horário.' },
];

/** Passo 1: escolher o tipo do post. */
function PostTypeScreen() {
  const { settings, scoped, bookableProfessionals } = useDb();
  const [type, setType] = useState<PostType>('promocao');
  const services = useMemo(() => scoped.services.filter((s) => s.active), [scoped.services]);
  const [serviceId, setServiceId] = useState('');
  const [clientName, setClientName] = useState('');
  const birthdays = useMemo(() => upcomingBirthdays(scoped.clients), [scoped.clients]);
  const service = services.find((s) => s.id === serviceId) ?? services[0];
  const usesService = type === 'promocao' || type === 'servico' || type === 'antes_depois';
  const palette = lightPalette(settings);

  function create() {
    const slots =
      type === 'horarios'
        ? suggestSlots(freeSlots({ appointments: scoped.appointments, blocks: scoped.blocks, recurring: scoped.recurringBlocks, professionalIds: bookableProfessionals.map((p) => p.id) }))
        : [];
    setDraft(newDraft(settings.tenantId, type, { service: usesService ? service : undefined, clientName, slots }));
    openScreen('/posts/editar');
  }

  return (
    <Screen padBottom={48}>
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.sand, borderColor: colors.sand }}>
        <Logo size={46} />
        <View style={{ flex: 1, gap: 3 }}>
          <Text variant="heading">{settings.storeName || 'Seu salão'}</Text>
          <Text variant="caption">Seu logo e suas cores já entram no post.</Text>
        </View>
        <View style={{ flexDirection: 'row' }}>
          {[palette.brown, palette.gold, palette.background].map((c, i) => (
            <View key={i} style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: c, marginLeft: i ? -5 : 0, borderWidth: 1, borderColor: colors.line }} />
          ))}
        </View>
      </Card>

      <Text variant="heading">O que você quer divulgar?</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {TYPES.map((t) => {
          const active = t.value === type;
          return (
            <Pressable key={t.value} onPress={() => setType(t.value)} accessibilityRole="button" accessibilityLabel={t.label} accessibilityState={{ selected: active }} style={{ flexBasis: '47%', flexGrow: 1 }}>
              <Card style={{ flex: 1, padding: 12, gap: 6, borderColor: active ? colors.brown : colors.line, boxShadow: active ? `inset 0 0 0 1px ${colors.brown}` : undefined }}>
                <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.sand, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name={t.icon} color={colors.goldInk} />
                </View>
                <Text variant="label">{t.label}</Text>
                <Text variant="caption">{t.description}</Text>
              </Card>
            </Pressable>
          );
        })}
      </View>

      {usesService && services.length ? (
        <Field label="Serviço">
          <Select title="Serviço" placeholder="Escolha o serviço" value={service?.id ?? ''} onChange={setServiceId} options={services.map((s) => ({ value: s.id, label: s.name, detail: money(s.priceInCents) }))} />
        </Field>
      ) : null}
      {usesService && !services.length ? <Banner tone="amber" title="Nenhum serviço cadastrado">Você pode escrever o nome e o preço na próxima tela.</Banner> : null}

      {type === 'aniversario' ? (
        <View style={{ gap: 12 }}>
          {birthdays.length ? (
            <Field label="Aniversários dos próximos dias">
              <Select
                title="Aniversariante"
                placeholder="Escolha a cliente"
                value={birthdays.find((b) => b.client.fullName === clientName)?.client.id ?? ''}
                onChange={(id) => setClientName(birthdays.find((b) => b.client.id === id)?.client.fullName ?? '')}
                options={birthdays.map((b) => ({ value: b.client.id, label: b.client.fullName, detail: b.dateKey === todayKey() ? 'Hoje' : mediumDate(b.dateKey) }))}
              />
            </Field>
          ) : null}
          <Field label="Nome" hint="Só o primeiro nome aparece no post. Antes de publicar, confirme se a cliente concorda.">
            <Input value={clientName} onChangeText={setClientName} placeholder="Nome da aniversariante" maxLength={60} />
          </Field>
        </View>
      ) : null}

      <Button label="Criar post" onPress={create} />
    </Screen>
  );
}

export default restricted(PostTypeScreen);
