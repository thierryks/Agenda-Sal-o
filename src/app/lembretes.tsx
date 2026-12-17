import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { openAppointment } from '@/components/shared';
import { Button, Card, ChipGroup, EmptyState, Icon, Screen, Text } from '@/components/ui';
import { useSendMessage } from '@/components/WhatsAppMessages';
import { useDb } from '@/data/store';
import { addDays, capitalize, dateKeyOf, longDate, time, todayKey } from '@/lib/format';
import { isUpcomingActive, messageMeta, type MessageKind } from '@/lib/messages';
import { openScreen } from '@/lib/nav';
import { useSentMarks } from '@/lib/sentMarks';
import { colors } from '@/lib/theme';

type Day = 'today' | 'tomorrow';

/** Lista para mandar os lembretes do dia em sequência pelo WhatsApp. */
export default function RemindersScreen() {
  const { scoped, bookableProfessionals, me } = useDb();
  const send = useSendMessage();
  const sent = useSentMarks();
  const [day, setDay] = useState<Day>('tomorrow');
  const key = day === 'today' ? todayKey() : addDays(todayKey(), 1);
  const mine = useMemo(() => new Set(bookableProfessionals.map((p) => p.id)), [bookableProfessionals]);

  const list = useMemo(
    () =>
      scoped.appointments
        .filter((a) => dateKeyOf(a.startAt) === key && isUpcomingActive(a) && (me.isOwner || mine.has(a.professionalId)))
        .sort((x, y) => x.startAt.localeCompare(y.startAt)),
    [scoped.appointments, key, me.isOwner, mine],
  );
  // Quem ainda não confirmou recebe o pedido de confirmação; quem deve sinal, o pedido de sinal.
  const kindFor = (status: string): MessageKind => (status === 'pending_confirmation' ? 'confirm' : status === 'signal_pending' ? 'signal' : 'reminder');
  const done = list.filter((a) => sent[`${a.id}:${kindFor(a.status)}`]).length;
  const next = list.find((a) => !sent[`${a.id}:${kindFor(a.status)}`]);

  return (
    <Screen padBottom={48}>
      <ChipGroup
        options={[
          { value: 'tomorrow', label: 'Amanhã' },
          { value: 'today', label: 'Hoje' },
        ]}
        value={day}
        onChange={setDay}
      />
      <Text variant="caption">{capitalize(longDate(key))}</Text>
      {list.length === 0 ? (
        <EmptyState icon="bell" title="Nenhum horário para lembrar" description="Os horários marcados para este dia aparecem aqui." />
      ) : (
        <>
          <Card style={{ gap: 8, backgroundColor: colors.sand, borderColor: colors.sand }}>
            <Text variant="title">
              {done} de {list.length} {list.length === 1 ? 'mensagem enviada' : 'mensagens enviadas'}
            </Text>
            <Text variant="small">Toque em enviar: o WhatsApp abre com o texto pronto. Depois de enviar, volte para o app e siga para a próxima.</Text>
            {next ? (
              <Button label={`Enviar para ${next.clientName.split(' ')[0]} (${time(next.startAt)})`} icon="message-circle" onPress={() => send(next, kindFor(next.status))} />
            ) : (
              <Text variant="label" style={{ color: colors.sage }}>Tudo enviado para este dia.</Text>
            )}
          </Card>
          <View style={{ gap: 10 }}>
            {list.map((a) => {
              const k = kindFor(a.status);
              const ok = !!sent[`${a.id}:${k}`];
              return (
                <Card key={a.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 }}>
                  <Pressable onPress={() => openAppointment(a.id)} style={{ flex: 1 }} accessibilityRole="button" accessibilityLabel={`Abrir horário de ${a.clientName}`}>
                    <Text variant="label" numberOfLines={1}>
                      {time(a.startAt)} · {a.clientName}
                    </Text>
                    <Text variant="caption" numberOfLines={1}>
                      {a.serviceName} · {messageMeta[k].label}
                    </Text>
                  </Pressable>
                  {ok ? <Icon name="check-circle" color={colors.sage} /> : null}
                  <Button label={ok ? 'De novo' : 'Enviar'} size="sm" variant={ok ? 'ghost' : 'secondary'} onPress={() => send(a, k)} />
                </Card>
              );
            })}
          </View>
        </>
      )}
      {me.isOwner ? <Button label="Editar os textos das mensagens" variant="link" size="sm" onPress={() => openScreen('/configuracoes/mensagens')} /> : null}
    </Screen>
  );
}
