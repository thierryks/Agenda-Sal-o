import { Linking, View } from 'react-native';

import { Button, Card, Text } from './ui';
import { useDb } from '@/data/store';
import { fillTemplate, messageMeta, suggestedMessages, templateFor, whatsappMessageUrl, type MessageKind } from '@/lib/messages';
import { markSent, useSentMarks } from '@/lib/sentMarks';
import type { Appointment } from '@/lib/types';

/** Abre o WhatsApp da cliente com a mensagem pronta. Devolve false se a cliente não tem telefone. */
export function useSendMessage() {
  const { scoped, settings } = useDb();
  return (a: Appointment, kind: MessageKind) => {
    const phone = scoped.clients.find((c) => c.id === a.clientId)?.phone;
    if (!phone) return false;
    const text = fillTemplate(templateFor(settings, kind), a, settings);
    void Linking.openURL(whatsappMessageUrl(phone, text));
    void markSent(a.id, kind);
    return true;
  };
}

/** Botões de mensagem no detalhe do horário. */
export function WhatsAppMessages({ appointment }: { appointment: Appointment }) {
  const { scoped } = useDb();
  const send = useSendMessage();
  const sent = useSentMarks();
  const kinds = suggestedMessages(appointment);
  const hasPhone = !!scoped.clients.find((c) => c.id === appointment.clientId)?.phone;
  if (kinds.length === 0) return null;
  const [first, ...rest] = kinds;
  const label = (k: MessageKind) => `${messageMeta[k].action}${sent[`${appointment.id}:${k}`] ? ' ✓' : ''}`;
  return (
    <Card style={{ gap: 10 }}>
      <Text variant="heading">Mensagem no WhatsApp</Text>
      {!hasPhone ? (
        <Text variant="small">Esta cliente não tem telefone cadastrado.</Text>
      ) : (
        <>
          <Text variant="caption">Abre a conversa com o texto pronto. Você confere e toca em enviar.</Text>
          <Button label={label(first!)} icon="message-circle" onPress={() => send(appointment, first!)} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {rest.map((k) => (
              <Button key={k} label={label(k)} size="sm" variant="secondary" onPress={() => send(appointment, k)} />
            ))}
          </View>
        </>
      )}
    </Card>
  );
}
