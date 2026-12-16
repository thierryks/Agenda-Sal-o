import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, ConfirmDialog, Divider, EmptyState, Icon, InfoRow, Screen, StatusBadge, Text } from '@/components/ui';
import { useDb } from '@/data/store';
import { capitalize, dateKeyOf, longDate, money, shortDate, time } from '@/lib/format';
import { bookingSourceLabel, nextStatuses, occupiesSchedule, signalState, statusActionLabel, statusMeta } from '@/lib/rules';
import { alpha, colors } from '@/lib/theme';
import type { AppointmentStatus } from '@/lib/types';

const DESTRUCTIVE = new Set<AppointmentStatus>(['cancelled_by_client', 'cancelled_by_business', 'no_show', 'rescheduled']);

export default function AppointmentDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { scoped, setAppointmentStatus } = useDb();
  const a = scoped.appointments.find((x) => x.id === id);
  const [confirm, setConfirm] = useState<AppointmentStatus | null>(null);

  if (!a) {
    return (
      <Screen>
        <EmptyState icon="calendar" title="Agendamento não encontrado" action={<Button label="Voltar para a agenda" variant="secondary" onPress={() => router.navigate('/agenda')} />} />
      </Screen>
    );
  }

  const sig = signalState(a);
  const next = nextStatuses[a.status];
  const primary = next.filter((s) => !DESTRUCTIVE.has(s));
  const secondary = next.filter((s) => DESTRUCTIVE.has(s));

  return (
    <Screen padBottom={48}>
      <View style={{ backgroundColor: alpha(colors.sand, 0.6), borderRadius: 14, padding: 16, gap: 6 }}>
        <StatusBadge status={a.status} />
        <Text variant="display" style={{ fontSize: 22, marginTop: 6 }}>{a.clientName}</Text>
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

      {next.length > 0 ? (
        <Card style={{ gap: 10 }}>
          <Text variant="heading">Atualizar atendimento</Text>
          {primary.map((s) => (
            <Button key={s} label={statusActionLabel[s] ?? statusMeta[s].label} onPress={() => setAppointmentStatus(a.id, s)} variant={s === primary[0] ? 'primary' : 'secondary'} />
          ))}
          {secondary.length > 0 ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
              {secondary.map((s) => (
                <Button key={s} label={statusActionLabel[s] ?? statusMeta[s].label} size="sm" variant="ghost" onPress={() => setConfirm(s)} />
              ))}
            </View>
          ) : null}
        </Card>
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
            <Text variant="body" style={{ fontSize: 14 }}>{a.notes}</Text>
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

      <Button label="Ver perfil da cliente" icon="user" variant="secondary" onPress={() => router.push({ pathname: '/cliente/[id]', params: { id: a.clientId } })} />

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
