import * as Clipboard from 'expo-clipboard';
import { Redirect } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { View } from 'react-native';

import { restricted } from '@/components/OwnerOnly';
import { PostCanvas } from '@/components/posts/PostCanvas';
import { Banner, Button, Card, CardHeader, ChipGroup, Input, Screen, Text } from '@/components/ui';
import { friendlyError, useDb } from '@/data/store';
import { captionUsage, generateCaption, type AiUsage } from '@/data/supabase/remote';
import { todayKey } from '@/lib/format';
import { canShare, CAPTURE_WIDTH, capturePost, savePost, sharePost, type PostImage } from '@/lib/postImage';
import { captionRequest, patchDraft, POST_HEIGHT, restoreName, useDraft, type PostDraft, type PostFormat } from '@/lib/posts';
import { colors } from '@/lib/theme';

/** Passo 3: legenda e envio. */
function CaptionScreen() {
  const { settings } = useDb();
  const draft = useDraft(settings.tenantId);
  if (!draft) return <Redirect href="/posts" />;
  return <Finish draft={draft} />;
}

type Message = { tone: 'sage' | 'clay'; text: string };

function Finish({ draft }: { draft: PostDraft }) {
  const { settings, cloud } = useDb();
  const canvas = useRef<ComponentRef<typeof View>>(null);
  const [image, setImage] = useState<PostImage | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState<'share' | 'save' | 'ai' | null>(null);
  const [msg, setMsg] = useState<Message | null>(null);
  const [captionMsg, setCaptionMsg] = useState<Message | null>(null);
  const [usage, setUsage] = useState<AiUsage | null>(null);
  const { format } = draft;

  // A imagem fica pronta antes do toque: o Safari só deixa compartilhar se for logo depois dele.
  useEffect(() => {
    let alive = true;
    let made: PostImage | null = null;
    // Um respiro para a foto e as letras aparecerem no desenho em tamanho real.
    const timer = setTimeout(async () => {
      try {
        made = await capturePost(canvas, POST_HEIGHT[format]);
        if (alive) setImage(made);
        else if (made.blob) URL.revokeObjectURL(made.uri);
      } catch (err) {
        if (alive) setImageError(err instanceof Error ? err.message : 'Não deu para gerar a imagem.');
      }
    }, 400);
    return () => {
      alive = false;
      clearTimeout(timer);
      if (made?.blob) URL.revokeObjectURL(made.uri);
    };
  }, [format, attempt]);

  useEffect(() => {
    if (!cloud) return;
    let alive = true;
    captionUsage(draft.tenantId).then((u) => alive && setUsage(u)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [cloud, draft.tenantId]);

  function changeFormat(next: PostFormat) {
    if (next === format) return;
    setImage(null);
    setImageError(null);
    patchDraft({ format: next });
  }

  async function askAi() {
    setBusy('ai');
    setCaptionMsg(null);
    try {
      const r = await generateCaption(draft.tenantId, captionRequest(draft, settings));
      patchDraft({ caption: restoreName(r.caption, draft) });
      setUsage({ used: r.used, limit: r.limit });
    } catch (err) {
      setCaptionMsg({ tone: 'clay', text: friendlyError(err, 'Não deu para gerar a legenda agora. Tente de novo.') });
    } finally {
      setBusy(null);
    }
  }

  async function copy() {
    const ok = await Clipboard.setStringAsync(draft.caption).catch(() => false);
    setCaptionMsg(ok ? { tone: 'sage', text: 'Legenda copiada. É só colar no Instagram.' } : { tone: 'clay', text: 'Não deu para copiar. Selecione o texto e copie.' });
  }

  async function send(kind: 'share' | 'save') {
    if (!image) return;
    const name = `post-${format}-${todayKey()}`;
    setBusy(kind);
    setMsg(null);
    try {
      if (kind === 'share') await sharePost(image, name);
      else setMsg({ tone: 'sage', text: await savePost(image, name) });
    } catch (err) {
      setMsg({ tone: 'clay', text: err instanceof Error && /permissão/.test(err.message) ? err.message : kind === 'share' ? 'Não deu para compartilhar. Baixe a imagem e publique pelo Instagram.' : 'Não deu para salvar a imagem. Tente de novo.' });
    } finally {
      setBusy(null);
    }
  }

  const share = canShare();
  const outOfCaptions = !!usage && usage.used >= usage.limit;
  return (
    <Screen padBottom={48}>
      <ChipGroup<PostFormat>
        options={[
          { value: 'feed', label: 'Feed' },
          { value: 'story', label: 'Story' },
        ]}
        value={format}
        onChange={changeFormat}
      />
      <View style={{ alignSelf: 'center', borderRadius: 8, overflow: 'hidden', borderWidth: 1, borderColor: colors.line }}>
        <PostCanvas draft={draft} store={settings} width={format === 'story' ? 150 : 200} />
      </View>
      {/* O mesmo post em tamanho real, fora da tela: é dele que sai a imagem. */}
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden style={{ position: 'absolute', left: -20000, top: 0 }}>
        <PostCanvas ref={canvas} draft={draft} store={settings} width={CAPTURE_WIDTH} />
      </View>

      <Card style={{ gap: 12 }}>
        <CardHeader title="Legenda" right={usage ? <Text variant="caption">{usage.used} de {usage.limit} com IA hoje</Text> : undefined} />
        <Input value={draft.caption} onChangeText={(caption) => patchDraft({ caption })} multiline maxLength={2200} accessibilityLabel="Legenda" style={{ minHeight: 190, lineHeight: 21 }} />
        <Button label={busy === 'ai' ? 'Escrevendo…' : 'Gerar com IA'} icon="edit-3" variant="secondary" loading={busy === 'ai'} disabled={!cloud || outOfCaptions} onPress={askAi} />
        {!cloud ? <Text variant="caption">A legenda com IA não funciona na demonstração.</Text> : outOfCaptions ? <Text variant="caption">As legendas com IA de hoje acabaram. Amanhã tem mais.</Text> : null}
        <Button label="Copiar legenda" icon="copy" variant="link" size="sm" onPress={copy} />
        {captionMsg ? <Banner tone={captionMsg.tone} title={captionMsg.text} /> : null}
      </Card>

      {imageError ? (
        <Banner title={imageError}>
          <Button
            label="Tentar de novo"
            size="sm"
            variant="secondary"
            onPress={() => {
              setImageError(null);
              setAttempt((n) => n + 1);
            }}
          />
        </Banner>
      ) : null}
      {msg ? <Banner tone={msg.tone} title={msg.text} /> : null}
      {share ? <Button label="Compartilhar no Instagram" icon="share-2" loading={busy === 'share' || (!image && !imageError)} disabled={!image} onPress={() => send('share')} /> : null}
      <Button label="Baixar imagem" icon="download" variant={share ? 'secondary' : 'primary'} loading={busy === 'save' || (!image && !imageError && !share)} disabled={!image} onPress={() => send('save')} />
      <Text variant="caption" style={{ textAlign: 'center' }}>Você confere e publica pelo Instagram.</Text>
    </Screen>
  );
}

export default restricted(CaptionScreen);
