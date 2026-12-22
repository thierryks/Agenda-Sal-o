import type { Href } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Card, Icon, Input, Text } from '@/components/ui';
import { useDb } from '@/data/store';
import { openScreen } from '@/lib/nav';
import { askSupport, supportMessage, supportWhatsappUrl, type SupportTurn } from '@/lib/support';
import { colors, fs, radius } from '@/lib/theme';
import { answerLocally, HELP_SUGGESTIONS, topicById, type HelpTopic } from '../../supabase/functions/suporte/ajuda';

const MAX_QUESTION = 300;

interface Message {
  id: number;
  from: 'user' | 'support';
  text?: string;
  topic?: HelpTopic;
  /** Mostra o passo a passo do assunto (resposta pronta) ou só o botão da tela (resposta da IA). */
  steps?: boolean;
  /** Pergunta "Isso resolveu?" embaixo da resposta. */
  ask?: boolean;
  /** Oferece o WhatsApp com esta dúvida já escrita. */
  whatsapp?: string;
}

const HUMAN_TEXT = 'Isso eu não consigo resolver por aqui. Quem cuida disso é o suporte, pelo WhatsApp.';
const FAILURE_TEXT = {
  limit: 'As respostas da IA acabaram por hoje. Fale com o suporte pelo WhatsApp ou toque em uma das dúvidas prontas, que continuam funcionando.',
  unavailable: 'Não consegui responder agora. Tente de novo daqui a pouco ou fale com o suporte pelo WhatsApp.',
};

function plainText(m: Message): string {
  return [m.text, m.steps ? m.topic?.steps.join(' ') : ''].filter(Boolean).join(' ');
}

export default function HelpScreen() {
  const { cloud, me, settings, appConfig } = useDb();
  const insets = useSafeAreaInsets();
  const scroller = useRef<ScrollViewInstance>(null);
  const nextId = useRef(1);
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [thinking, setThinking] = useState(false);

  const question = text.trim();
  const suggestions = HELP_SUGGESTIONS.map(topicById).filter((t): t is HelpTopic => !!t && (me.isOwner || !t.ownerOnly));
  const add = (...list: Omit<Message, 'id'>[]) => setMessages((old) => [...old, ...list.map((m) => ({ ...m, id: nextId.current++ }))]);

  const showTopic = (asked: string, topic: HelpTopic) => add({ from: 'user', text: asked }, { from: 'support', topic, steps: true, ask: true });

  async function send() {
    if (!question || thinking) return;
    setText('');
    // Primeiro a base de ajuda: responde na hora e não gasta a IA.
    const local = answerLocally(question);
    if (local.kind === 'topic') return showTopic(question, local.topic);
    if (local.kind === 'human') return add({ from: 'user', text: question }, { from: 'support', text: HUMAN_TEXT, whatsapp: question });
    if (!cloud) return add({ from: 'user', text: question }, { from: 'support', text: 'Na demonstração, só as dúvidas prontas funcionam.' });

    const history: SupportTurn[] = messages.map((m) => ({ role: m.from === 'user' ? 'user' : 'assistant', text: plainText(m) }));
    add({ from: 'user', text: question });
    setThinking(true);
    const reply = await askSupport(question, history);
    setThinking(false);
    if (typeof reply === 'string') return add({ from: 'support', text: FAILURE_TEXT[reply], whatsapp: question });
    add({ from: 'support', text: reply.answer, topic: topicById(reply.topicId), ...(reply.human ? { whatsapp: question } : { ask: true }) });
  }

  function resolved(m: Message, yes: boolean) {
    setMessages((old) => old.map((x) => (x.id === m.id ? { ...x, ask: false } : x)));
    if (yes) return add({ from: 'support', text: 'Que bom! Se tiver outra dúvida, é só escrever.' });
    const index = messages.findIndex((x) => x.id === m.id);
    const asked = messages.slice(0, index).reverse().find((x) => x.from === 'user')?.text ?? '';
    add({ from: 'support', text: 'Tudo bem. Escreva com mais detalhes ou fale com o suporte.', whatsapp: asked });
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={insets.top + 44}>
      <ScrollView
        ref={scroller}
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, gap: 12, width: '100%', maxWidth: 720, alignSelf: 'center' }}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => messages.length > 0 && scroller.current?.scrollToEnd({ animated: true })}
      >
        <Bubble from="support">
          <Text variant="small" style={{ color: colors.ink }}>Olá! Sou a assistente da Agenda de Salão. Escolha uma dúvida ou escreva a sua.</Text>
        </Bubble>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {suggestions.map((t) => (
            <Pressable
              key={t.id}
              onPress={() => !thinking && showTopic(t.question, t)}
              accessibilityRole="button"
              style={({ pressed }) => ({ minHeight: 40, justifyContent: 'center', paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.sandStrong, backgroundColor: colors.surface, opacity: pressed ? 0.7 : 1 })}
            >
              <Text variant="small" style={{ color: colors.brown }}>{t.question}</Text>
            </Pressable>
          ))}
        </View>

        {messages.map((m) => (
          <View key={m.id} style={{ gap: 10 }}>
            <Bubble from={m.from}>
              {m.text ? <Text variant="small" style={{ color: m.from === 'user' ? colors.background : colors.ink }}>{m.text}</Text> : null}
              {m.topic && m.steps ? <Steps topic={m.topic} /> : null}
              {m.topic?.ownerOnly && !me.isOwner ? <Text variant="caption">Só a dona do salão consegue fazer isso.</Text> : null}
              {m.topic?.href && (me.isOwner || !m.topic.ownerOnly) ? (
                <Button label={`Abrir ${m.topic.screen}`} icon="arrow-right" variant="link" size="sm" style={{ alignSelf: 'flex-start' }} onPress={() => openScreen(m.topic!.href as Href)} />
              ) : null}
            </Bubble>
            {m.ask ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text variant="small">Isso resolveu?</Text>
                <Button label="Sim" size="sm" variant="secondary" onPress={() => resolved(m, true)} />
                <Button label="Não" size="sm" variant="secondary" onPress={() => resolved(m, false)} />
              </View>
            ) : null}
            {m.whatsapp !== undefined ? <WhatsAppCard phone={appConfig.sellerWhatsapp} message={supportMessage(settings.storeName, m.whatsapp)} /> : null}
          </View>
        ))}
        {thinking ? (
          <Bubble from="support">
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }} accessibilityLiveRegion="polite">
              <ActivityIndicator size="small" color={colors.goldInk} />
              <Text variant="small">Respondendo…</Text>
            </View>
          </Bubble>
        ) : null}
      </ScrollView>

      <View style={{ borderTopWidth: 1, borderTopColor: colors.line, paddingHorizontal: 16, paddingTop: 10, paddingBottom: Math.max(insets.bottom, 10), gap: 6, width: '100%', maxWidth: 720, alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Input value={text} onChangeText={setText} placeholder="Escreva sua dúvida" accessibilityLabel="Escreva sua dúvida" maxLength={MAX_QUESTION} returnKeyType="send" onSubmitEditing={send} submitBehavior="submit" />
          </View>
          <Pressable
            onPress={send}
            disabled={!question || thinking}
            accessibilityRole="button"
            accessibilityLabel="Enviar dúvida"
            style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: colors.brown, alignItems: 'center', justifyContent: 'center', opacity: !question || thinking ? 0.45 : 1 }}
          >
            <Icon name="send" size={18} color={colors.background} />
          </Pressable>
        </View>
        <Text variant="caption" style={{ textAlign: 'center', fontSize: fs(11) }}>Algumas respostas são feitas por IA. Não escreva dados de clientes.</Text>
      </View>
    </KeyboardAvoidingView>
  );
}

function Bubble({ from, children }: { from: Message['from']; children: React.ReactNode }) {
  const mine = from === 'user';
  return (
    <View
      style={{
        alignSelf: mine ? 'flex-end' : 'flex-start',
        maxWidth: '88%',
        gap: 8,
        paddingVertical: 11,
        paddingHorizontal: 14,
        borderRadius: 16,
        borderBottomRightRadius: mine ? 4 : 16,
        borderBottomLeftRadius: mine ? 16 : 4,
        backgroundColor: mine ? colors.brown : colors.sand,
      }}
    >
      {children}
    </View>
  );
}

function Steps({ topic }: { topic: HelpTopic }) {
  return (
    <View style={{ gap: 6 }}>
      {topic.steps.map((s, i) => (
        <View key={s} style={{ flexDirection: 'row', gap: 8 }}>
          <Text variant="small" style={{ color: colors.goldInk }}>{i + 1}.</Text>
          <Text variant="small" style={{ flex: 1, color: colors.ink }}>{s}</Text>
        </View>
      ))}
    </View>
  );
}

/** Passa a dúvida para uma pessoa: a mensagem já vai pronta e quem envia é o usuário. */
function WhatsAppCard({ phone, message }: { phone: string; message: string }) {
  if (!phone) return <Text variant="caption">O WhatsApp do suporte ainda não foi cadastrado no painel do administrador.</Text>;
  return (
    <Card style={{ gap: 10 }}>
      <Text variant="heading">Falar com o suporte</Text>
      <Text variant="caption">A mensagem já vai pronta. Você confere antes de enviar.</Text>
      <View style={{ padding: 12, borderRadius: radius.field, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.background }}>
        <Text variant="small" style={{ color: colors.ink }}>{message}</Text>
      </View>
      <Button label="Falar no WhatsApp" icon="message-circle" onPress={() => Linking.openURL(supportWhatsappUrl(phone, message))} />
    </Card>
  );
}
