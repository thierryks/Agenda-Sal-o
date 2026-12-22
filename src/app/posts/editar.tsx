import { Redirect } from 'expo-router';
import { useMemo, useState } from 'react';
import { Image, Pressable, View } from 'react-native';

import { MoneyInput } from '@/components/MoneyInput';
import { restricted } from '@/components/OwnerOnly';
import { PostCanvas } from '@/components/posts/PostCanvas';
import { Banner, Button, Card, ChipGroup, Field, Input, Screen, Text } from '@/components/ui';
import { useDb } from '@/data/store';
import { openScreen } from '@/lib/nav';
import { pickPhoto } from '@/lib/pickPhoto';
import { defaultCaption, draftProblem, freeSlots, patchDraft, POST_LIMITS, slotDayLabel, toggleSlot, useDraft, type PostDraft, type PostFormat, type PostTemplate } from '@/lib/posts';
import { colors, radius } from '@/lib/theme';

const TEMPLATES: { value: PostTemplate; label: string }[] = [
  { value: 'elegante', label: 'Elegante' },
  { value: 'minimalista', label: 'Minimalista' },
  { value: 'colorido', label: 'Colorido' },
];

/** Passo 2: modelo, foto e textos, com a prévia na hora. */
function EditPostScreen() {
  const { settings } = useDb();
  const draft = useDraft(settings.tenantId);
  // Página recarregada no meio do caminho: o rascunho não fica guardado.
  if (!draft) return <Redirect href="/posts" />;
  return <Editor draft={draft} />;
}

function Editor({ draft }: { draft: PostDraft }) {
  const { settings } = useDb();
  const [error, setError] = useState<string | null>(null);
  const hasPrice = draft.type === 'promocao' || draft.type === 'servico';

  function next() {
    const problem = draftProblem(draft);
    setError(problem);
    if (problem) return;
    patchDraft({ caption: defaultCaption(draft, settings) });
    openScreen('/posts/legenda');
  }

  return (
    <Screen padBottom={48}>
      <ChipGroup<PostFormat>
        options={[
          { value: 'feed', label: 'Feed' },
          { value: 'story', label: 'Story' },
        ]}
        value={draft.format}
        onChange={(format) => patchDraft({ format })}
      />
      <View style={{ alignSelf: 'center', borderRadius: 8, overflow: 'hidden', borderWidth: 1, borderColor: colors.line }}>
        <PostCanvas draft={draft} store={settings} width={draft.format === 'story' ? 232 : 288} />
      </View>

      <Text variant="heading">Modelo</Text>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 14 }}>
        {TEMPLATES.map((t) => {
          const active = t.value === draft.template;
          return (
            <Pressable key={t.value} onPress={() => patchDraft({ template: t.value })} accessibilityRole="button" accessibilityLabel={`Modelo ${t.label}`} accessibilityState={{ selected: active }} style={{ alignItems: 'center', gap: 6 }}>
              <View style={{ padding: 2, borderWidth: 2, borderColor: active ? colors.brown : 'transparent', borderRadius: 12 }}>
                <View style={{ borderRadius: 8, overflow: 'hidden', borderWidth: 1, borderColor: colors.line }}>
                  <PostCanvas draft={{ ...draft, template: t.value, format: 'feed' }} store={settings} width={92} />
                </View>
              </View>
              <Text variant={active ? 'label' : 'caption'}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {draft.type === 'antes_depois' ? (
        <>
          <PhotoCard draft={draft} index={0} label="Foto de antes" onError={setError} />
          <PhotoCard draft={draft} index={1} label="Foto de depois" onError={setError} />
        </>
      ) : (
        <PhotoCard draft={draft} index={0} label="Foto" onError={setError} />
      )}

      <Field label="Título">
        <Input value={draft.title} onChangeText={(title) => patchDraft({ title })} maxLength={POST_LIMITS.title} placeholder="Ex.: Volume russo" />
      </Field>
      <Field label="Texto" optional={draft.type !== 'aviso'} hint={`${draft.text.length} de ${POST_LIMITS.text} letras`}>
        <Input value={draft.text} onChangeText={(text) => patchDraft({ text: text.replace(/\n/g, ' ') })} maxLength={POST_LIMITS.text} multiline placeholder={draft.type === 'aviso' ? 'Ex.: Não abrimos no dia 25 de dezembro.' : ''} />
      </Field>
      {hasPrice ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {draft.type === 'promocao' ? (
            <View style={{ flex: 1 }}>
              <Field label="De">
                <MoneyInput value={draft.oldPrice} onChange={(oldPrice) => patchDraft({ oldPrice })} />
              </Field>
            </View>
          ) : null}
          <View style={{ flex: 1 }}>
            <Field label={draft.type === 'promocao' ? 'Por' : 'Preço'} optional={draft.type !== 'promocao'}>
              <MoneyInput value={draft.price} onChange={(price) => patchDraft({ price })} />
            </Field>
          </View>
        </View>
      ) : null}
      {draft.type === 'horarios' ? <SlotPicker draft={draft} /> : null}
      <Field label="Chamada" optional>
        <Input value={draft.cta} onChangeText={(cta) => patchDraft({ cta })} maxLength={POST_LIMITS.cta} placeholder="Ex.: Agende pelo link da bio" />
      </Field>

      {error ? <Banner title={error} /> : null}
      <Button label="Continuar" onPress={next} />
    </Screen>
  );
}

function PhotoCard({ draft, index, label, onError }: { draft: PostDraft; index: 0 | 1; label: string; onError: (e: string | null) => void }) {
  const uri = draft.photos[index];
  const set = (value: string | undefined) => patchDraft({ photos: index === 0 ? [value, draft.photos[1]] : [draft.photos[0], value] });
  async function pick(from: 'gallery' | 'camera') {
    onError(null);
    const r = await pickPhoto(from);
    if (r.error) onError(r.error);
    if (r.uri) set(r.uri);
  }
  return (
    <Card style={{ gap: 12, padding: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        {uri ? <Image source={{ uri }} accessibilityLabel={label} style={{ width: 52, height: 52, borderRadius: radius.field }} /> : null}
        <View style={{ flex: 1 }}>
          <Text variant="label">{label}</Text>
          <Text variant="caption">{uri ? 'A foto não sai do seu aparelho.' : 'Use uma foto do seu trabalho.'}</Text>
        </View>
        {uri ? <Button label="Tirar" size="sm" variant="ghost" accessibilityLabel={`Tirar ${label.toLowerCase()}`} onPress={() => set(undefined)} /> : null}
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button label="Galeria" icon="image" size="sm" variant="secondary" style={{ flex: 1 }} accessibilityLabel={`${label}: escolher da galeria`} onPress={() => pick('gallery')} />
        <Button label="Câmera" icon="camera" size="sm" variant="secondary" style={{ flex: 1 }} accessibilityLabel={`${label}: abrir a câmera`} onPress={() => pick('camera')} />
      </View>
    </Card>
  );
}

function SlotPicker({ draft }: { draft: PostDraft }) {
  const { scoped, bookableProfessionals } = useDb();
  const [full, setFull] = useState(false);
  const free = useMemo(
    () => freeSlots({ appointments: scoped.appointments, blocks: scoped.blocks, recurring: scoped.recurringBlocks, professionalIds: bookableProfessionals.map((p) => p.id) }),
    [scoped.appointments, scoped.blocks, scoped.recurringBlocks, bookableProfessionals],
  );
  if (!free.length) return <Banner tone="amber" title="Nenhum horário livre">A agenda dos próximos 7 dias está cheia ou fechada.</Banner>;
  return (
    <View style={{ gap: 12 }}>
      <Text variant="heading">Horários no post</Text>
      <Text variant="caption" style={full ? { color: colors.clay } : undefined}>
        Cabem até {POST_LIMITS.days} dias, com {POST_LIMITS.timesPerDay} horários em cada um. Toque para marcar ou desmarcar.
      </Text>
      {free.map((day) => {
        const chosen = draft.slots.find((s) => s.dateKey === day.dateKey)?.times ?? [];
        return (
          <View key={day.dateKey} style={{ gap: 6 }}>
            <Text variant="label">{slotDayLabel(day.dateKey)}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {day.times.map((t) => {
                const on = chosen.includes(t);
                return (
                  <Pressable
                    key={t}
                    onPress={() => {
                      const next = toggleSlot(draft.slots, day.dateKey, t);
                      setFull(!next);
                      if (next) patchDraft({ slots: next });
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`${slotDayLabel(day.dateKey)} às ${t}`}
                    accessibilityState={{ selected: on }}
                    style={{ height: 38, paddingHorizontal: 14, justifyContent: 'center', borderRadius: radius.field, borderWidth: 1, borderColor: on ? colors.brown : colors.sandStrong, backgroundColor: on ? colors.brown : colors.surface }}
                  >
                    <Text variant="label" style={{ color: on ? colors.background : colors.brown }}>{t}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        );
      })}
    </View>
  );
}

export default restricted(EditPostScreen);
