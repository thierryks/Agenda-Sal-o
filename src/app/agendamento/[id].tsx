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
  const next = nextStatuses[a.status];
  const primary = next.filter((s) => !DESTRUCTIVE.has(s));
  const secondary = next.filter((s) => DESTRUCTIVE.has(s));

  const openPayment = (mode: 'complete' | 'edit') => {
    setPaid(a.paidInCents ?? a.priceInCents);
    setMethod(a.paymentMethod ?? 'pix');
    setPayMode(mode);
  };
  const act = (s: AppointmentStatus) => {
    if (s === 'completed') openPayment('complete');
    else setAppointmentStatus(a.id, s);
  };
  const actDestructive = (s: AppointmentStatus) => (settings.confirmDestructive ? setConfirm(s) : setAppointmentStatus(a.id, s));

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
            <Button key={s} label={statusActionLabel[s] ?? statusMeta[s].label} onPress={() => act(s)} variant={s === primary[0] ? 'primary' : 'secondary'} />
          ))}
          {secondary.length > 0 ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
              {secondary.map((s) => (
                <Button key={s} label={statusActionLabel[s] ?? statusMeta[s].label} size="sm" variant="ghost" onPress={() => actDestructive(s)} />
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
        <InfoRow label="Valor" value={money(a.priceInCents)} />
        <Divider />
        <InfoRow
          label="Sinal"
          value={
            sig === 'none' ? (
              <Text variant="small">Sem sinal</Text>
            ) : (
              <Text variant="label" style={{ color: sig === 'paid' ? colors.sage : colors.amber }}>
                {sig === 'paid' ? 'Sinal pago' : 'Sinal pendente'} · {money(a.signalInCents)}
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
                    {money(a.paidInCents ?? a.priceInCents)}
                    {a.paymentMethod ? ` · ${paymentMethodLabel[a.paymentMethod]}` : ''}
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
                if (payMode === 'complete') setAppointmentStatus(a.id, 'completed', { paidInCents: paid, paymentMethod: method });
                else setPayment(a.id, { paidInCents: paid, paymentMethod: method });
                setPayMode(null);
              }}
            />
            <Button label="Voltar" variant="secondary" onPress={() => setPayMode(null)} />
          </View>
        }
      >
        <View style={{ gap: 14, paddingHorizontal: 4 }}>
          <Field label="Valor recebido no total" hint={a.signalInCents > 0 ? `Inclui o sinal de ${money(a.signalInCents)}. Preço do serviço: ${money(a.priceInCents)}.` : `Preço do serviço: ${money(a.priceInCents)}.`}>
            <MoneyInput value={paid} onChange={setPaid} />
          </Field>
          <Field label="Forma de pagamento">
            <ChipGroup wrap options={(Object.keys(paymentMethodLabel) as PaymentMethod[]).map((k) => ({ value: k, label: paymentMethodLabel[k] }))} value={method} onChange={setMethod} />
          </Field>
        </View>
      </Sheet>

      <ConfirmDialog
        visible={confirm !== null}
        title={confirm ? `${statusActionLabel[confirm] ?? statusMeta[confirm].label}?` : ''}
        description={confirm ? `${statusMeta[confirm].description} Essa mudança fica registrada no histórico e não pode ser desfeita por aqui.` : ''}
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
