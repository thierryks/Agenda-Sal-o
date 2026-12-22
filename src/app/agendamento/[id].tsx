import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { MoneyInput } from '@/components/MoneyInput';
import { WhatsAppMessages } from '@/components/WhatsAppMessages';
import { Button, Card, ChipGroup, ConfirmDialog, Divider, EmptyState, Field, Icon, InfoRow, Screen, Sheet, StatusBadge, Text } from '@/components/ui';
import { useDb } from '@/data/store';
import { capitalize, dateKeyOf, longDate, money, shortDate, time } from '@/lib/format';
import { bookingSourceLabel, nextStatuses, occupiesSchedule, paymentMethodLabel, signalState, statusActionLabel, statusMeta } from '@/lib/rules';
import { alpha, colors, fs } from '@/lib/theme';
import type { AppointmentStatus, PaymentMethod } from '@/lib/types';
import { goTab, openScreen } from '@/lib/nav';

const DESTRUCTIVE = new Set<AppointmentStatus>(['cancelled_by_client', 'cancelled_by_business', 'no_show', 'rescheduled']);

export default function AppointmentDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { scoped, setAppointmentStatus, setPayment, settings, me } = useDb();
  const a = scoped.appointments.find((x) => x.id === id);
  const [confirm, setConfirm] = useState<AppointmentStatus | null>(null);
  // Folha de pagamento: 'complete' ao concluir, 'edit' para corrigir depois.
  const [payMode, setPayMode] = useState<'complete' | 'edit' | null>(null);
  const [signal, setSignal] = useState<number | null>(null);
  const [paid, setPaid] = useState(0);
  const [method, setMethod] = useState<PaymentMethod>('pix');

  if (!a) {
    return (
      <Screen>
        <EmptyState icon="calendar" title="Agendamento não encontrado" action={<Button label="Voltar para a agenda" variant="secondary" onPress={() => goTab('/agenda')} />} />
      </Screen>
    );
  }

  const sig = signalState(a);
  // Valor escondido não vira "R$ 0,00" na tela nem volta para o banco.
  const showPrice = me.seesMoneyOf(a.professionalId) && a.priceInCents !== undefined;
  const price = a.priceInCents ?? 0;
  const signalTooHigh = !!signal && a.priceInCents !== undefined && signal > a.priceInCents;
  const next = nextStatuses[a.status];
  const isDestructive = (s: AppointmentStatus) => DESTRUCTIVE.has(s) || a.status === 'completed';
  const primary = next.filter((s) => !isDestructive(s));
  const secondary = next.filter(isDestructive);
  const labelFor = (s: AppointmentStatus) => (a.status === 'completed' ? 'Desfazer conclusão' : a.status === 'signal_pending' && s === 'confirmed' ? 'Confirmar sem sinal' : (statusActionLabel[s] ?? statusMeta[s].label));

  const openPayment = (mode: 'complete' | 'edit') => {
    setPaid(a.paidInCents ?? price);
    setMethod(a.paymentMethod ?? 'pix');
    setPayMode(mode);
  };
  const payment = { paidInCents: showPrice ? paid : undefined, paymentMethod: method };
  const act = (s: AppointmentStatus) => {
    if (s === 'completed') openPayment('complete');
    else if (s === 'signal_pending') setSignal(a.signalInCents ?? 0);
    else setAppointmentStatus(a.id, s);
  };
  // Desfazer a conclusão apaga o pagamento registrado: sempre pergunta.
  const actDestructive = (s: AppointmentStatus) => (settings.confirmDestructive || a.status === 'completed' ? setConfirm(s) : setAppointmentStatus(a.id, s));

  return (
    <Screen padBottom={48}>
      <View style={{ backgroundColor: alpha(colors.sand, 0.6), borderRadius: 14, padding: 16, gap: 6 }}>
        <StatusBadge status={a.status} />
        <Text variant="display" style={{ fontSize: fs(22), marginTop: 6 }}>{a.clientName}</Text>
        <Text variant="title" style={{ color: colors.brown }}>{a.serviceName}</Text>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Icon name="calendar" size={15} color={colors.goldInk} />
          <Text variant="small" style={{ color: colors.ink }}>{capitalize(longDate(dateKeyOf(a.startAt)))}</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Icon name="clock" size={15} color={colors.goldInk} />
          <Text variant="small" style={{ color: colors.ink }}>
            {time(a.startAt)} às {time(a.endAt)} <Text variant="caption">(inclui preparo)</Text>
          </Text>
        </View>
        <Text variant="caption" style={{ marginTop: 4 }}>{statusMeta[a.status].description}</Text>
      </View>

      {next.length > 0 && me.canEditFor(a.professionalId) ? (
        <Card style={{ gap: 10 }}>
          <Text variant="heading">Atualizar atendimento</Text>
          {primary.map((s) => (
            <Button key={s} label={labelFor(s)} onPress={() => act(s)} variant={s === primary[0] ? 'primary' : 'secondary'} />
          ))}
          {secondary.length > 0 ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
              {secondary.map((s) => (
                <Button key={s} label={labelFor(s)} size="sm" variant="ghost" onPress={() => actDestructive(s)} />
              ))}
            </View>
          ) : null}
        </Card>
      ) : null}

      {me.canEditFor(a.professionalId) ? <WhatsAppMessages appointment={a} /> : null}

      {!me.canEditFor(a.professionalId) ? (
        <Text variant="caption">Você pode ver este horário, mas só {a.professionalName} ou a dona do salão mudam o status.</Text>
      ) : null}
      <Card>
        <InfoRow label="Profissional" value={a.professionalName} />
        <Divider />
        {showPrice ? (
          <>
            <InfoRow label="Valor" value={money(price)} />
            <Divider />
          </>
        ) : null}
        <InfoRow
          label="Sinal"
          value={
            sig === 'none' ? (
              <Text variant="small">{a.signalInCents === undefined ? 'Valor escondido' : 'Sem sinal'}</Text>
            ) : (
              <Text variant="label" style={{ color: sig === 'paid' ? colors.sage : colors.amber }}>
                {sig === 'paid' ? 'Sinal pago' : 'Sinal pendente'}{a.signalInCents === undefined ? '' : ` · ${money(a.signalInCents)}`}
              </Text>
            )
          }
        />
        {a.status === 'completed' ? (
          <>
            <Divider />
            <InfoRow
              label="Pagamento"
              value={
                <View style={{ alignItems: 'flex-start' }}>
                  <Text variant="label" style={{ color: colors.sage }}>
                    {[showPrice ? money(a.paidInCents ?? price) : null, a.paymentMethod ? paymentMethodLabel[a.paymentMethod] : null].filter(Boolean).join(' · ') || 'Concluído'}
                  </Text>
                  {me.canEditFor(a.professionalId) ? <Button label={a.paymentMethod ? 'Corrigir' : 'Registrar forma de pagamento'} variant="link" size="sm" onPress={() => openPayment('edit')} /> : null}
                </View>
              }
            />
          </>
        ) : null}
        <Divider />
        <InfoRow label="Origem" value={bookingSourceLabel[a.source]} />
        {!occupiesSchedule(a.status) ? (
          <>
            <Divider />
            <InfoRow label="Agenda" value="Horário liberado" />
          </>
        ) : null}
      </Card>

      {a.notes ? (
        <View style={{ gap: 6 }}>
          <Text variant="label">Observações</Text>
          <Card style={{ padding: 14 }}>
            <Text variant="body" style={{ fontSize: fs(14) }}>{a.notes}</Text>
          </Card>
        </View>
      ) : null}

      <View style={{ gap: 6 }}>
        <Text variant="label">Histórico de alterações</Text>
        <Card style={{ padding: 14, gap: 8 }}>
          {[...(a.history ?? [])].reverse().map((h, i) => (
            <View key={`${h.at}-${i}`} style={{ flexDirection: 'row', gap: 10 }}>
              <Text variant="caption" style={{ width: 110 }}>
                {shortDate(h.at)} {time(h.at)}
              </Text>
              <Text variant="small" style={{ flex: 1, color: colors.ink }}>
                {h.from ? `${statusMeta[h.from].label} → ${statusMeta[h.to].label}` : `Criado como ${statusMeta[h.to].label}`}
              </Text>
            </View>
          ))}
        </Card>
      </View>

      <Button label="Ver perfil da cliente" icon="user" variant="secondary" onPress={() => openScreen({ pathname: '/cliente/[id]', params: { id: a.clientId } })} />

      <Sheet
        visible={payMode !== null}
        onClose={() => setPayMode(null)}
        title={payMode === 'complete' ? 'Concluir e registrar pagamento' : 'Pagamento do atendimento'}
        footer={
          <View style={{ gap: 8 }}>
            <Button
              label={payMode === 'complete' ? 'Concluir atendimento' : 'Salvar pagamento'}
              onPress={() => {
                if (payMode === 'complete') setAppointmentStatus(a.id, 'completed', { payment });
                else setPayment(a.id, payment);
                setPayMode(null);
              }}
            />
            <Button label="Voltar" variant="secondary" onPress={() => setPayMode(null)} />
          </View>
        }
      >
        <View style={{ gap: 14, paddingHorizontal: 4 }}>
          {showPrice ? (
          <Field label="Valor recebido no total" hint={a.signalInCents ? `Inclui o sinal de ${money(a.signalInCents)}. Preço do serviço: ${money(price)}.` : `Preço do serviço: ${money(price)}.`}>
            <MoneyInput value={paid} onChange={setPaid} />
          </Field>
          ) : null}
          <Field label="Forma de pagamento">
            <ChipGroup wrap options={(Object.keys(paymentMethodLabel) as PaymentMethod[]).map((k) => ({ value: k, label: paymentMethodLabel[k] }))} value={method} onChange={setMethod} />
          </Field>
        </View>
      </Sheet>

      <Sheet
        visible={signal !== null}
        onClose={() => setSignal(null)}
        title="Pedir sinal"
        footer={
          <View style={{ gap: 8 }}>
            <Button
              label="Pedir sinal"
              disabled={!signal || signalTooHigh}
              onPress={() => {
                setAppointmentStatus(a.id, 'signal_pending', { signalInCents: signal ?? 0 });
                setSignal(null);
              }}
            />
            <Button label="Voltar" variant="secondary" onPress={() => setSignal(null)} />
          </View>
        }
      >
        <View style={{ paddingHorizontal: 4 }}>
          <Field
            label="Valor do sinal"
            hint="Depois, mande a mensagem “Pedir o sinal” pelo WhatsApp."
            error={signalTooHigh ? 'O sinal não pode ser maior que o valor do serviço.' : undefined}
          >
            <MoneyInput value={signal ?? 0} onChange={setSignal} />
          </Field>
        </View>
      </Sheet>

      <ConfirmDialog
        visible={confirm !== null}
        title={confirm ? `${labelFor(confirm)}?` : ''}
        description={confirm && a.status === 'completed' ? 'O horário volta para “Em atendimento” e o pagamento registrado sai do financeiro.' : confirm ? `${statusMeta[confirm].description} Essa mudança fica registrada no histórico e não pode ser desfeita por aqui.` : ''}
        confirmLabel="Confirmar"
        danger
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          if (confirm) setAppointmentStatus(a.id, confirm);
          setConfirm(null);
        }}
      />
    </Screen>
  );
}
