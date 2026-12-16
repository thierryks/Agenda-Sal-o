import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, View } from 'react-native';

import { AppointmentRow, openAppointment, TabScreen } from '@/components/shared';
import { Button, Card, CardHeader, EmptyState, Fab, Icon, PageHeader, Text, type IconName } from '@/components/ui';
import { useDb, useNow } from '@/data/store';
import { capitalize, dateKeyOf, greeting, longDate, mediumDate, money, time, todayKey } from '@/lib/format';
import { dashboardSummary } from '@/lib/rules';
import { colors } from '@/lib/theme';

function Kpi({ label, value, hint, icon, attention, onPress, wide }: { label: string; value: string | number; hint?: string; icon: IconName; attention?: boolean; onPress?: () => void; wide?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={{ flexBasis: wide ? '100%' : '47%', flexGrow: 1 }}>
      <Card attention={attention} style={{ gap: 8, padding: 14, height: '100%' }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 6 }}>
          <Text variant="small" style={{ flex: 1 }}>{label}</Text>
          <Icon name={icon} size={17} color={attention ? colors.amber : colors.goldInk} />
        </View>
        <Text variant="value">{value}</Text>
        {hint ? <Text variant="caption" style={onPress ? { color: colors.goldInk } : undefined}>{hint}</Text> : null}
      </Card>
    </Pressable>
  );
}

export default function Dashboard() {
  const { scoped, session } = useDb();
  const now = useNow();
  const today = todayKey();
  const s = useMemo(() => dashboardSummary(scoped.appointments, scoped.clients, scoped.services, today, now), [scoped, today, now]);
  const firstName = session?.userName.split(' ')[0] ?? '';
  const when = (iso: string) => `${mediumDate(dateKeyOf(iso))}, ${time(iso)}`;

  const alerts = [
    ...s.pendingSignals.map((a) => ({ id: `s-${a.id}`, icon: 'dollar-sign' as IconName, title: `Sinal pendente · ${a.clientName}`, description: `${money(a.signalInCents)} para ${a.serviceName} em ${when(a.startAt)}.`, onPress: () => openAppointment(a.id), example: false })),
    ...s.awaitingConfirmation.map((a) => ({ id: `c-${a.id}`, icon: 'message-circle' as IconName, title: `Aguardando confirmação · ${a.clientName}`, description: `${a.serviceName} em ${when(a.startAt)}.`, onPress: () => openAppointment(a.id), example: false })),
    ...scoped.alerts.map((al) => ({ id: al.id, icon: (al.kind === 'stock_low' ? 'package' : 'bell-off') as IconName, title: al.title, description: al.description, onPress: undefined, example: !!al.isExample })),
  ];

  const shortcuts: { label: string; icon: IconName; onPress?: () => void; note?: string }[] = [
    { label: 'Novo agendamento', icon: 'calendar', onPress: () => router.push('/agendamento/novo') },
    { label: 'Nova cliente', icon: 'user-plus', onPress: () => router.push('/cliente/novo') },
    { label: 'Novo serviço', icon: 'scissors', onPress: () => router.push({ pathname: '/servico/[id]', params: { id: 'novo' } }) },
    { label: 'Bloquear horário', icon: 'slash', note: 'Em breve' },
  ];

  return (
    <TabScreen overlay={<Fab label="Novo agendamento" onPress={() => router.push('/agendamento/novo')} />}>
      <PageHeader title={`${greeting()}, ${firstName}`} description={capitalize(longDate(today))} />

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <Kpi label="Atendimentos hoje" icon="calendar" value={s.todayActiveCount} hint="Sem contar cancelados" />
        <Kpi label="Aguardando confirmação" icon="message-circle" value={s.awaitingConfirmation.length} attention={s.awaitingConfirmation.length > 0} hint="Hoje e próximos dias" />
        <Kpi label="Receita prevista hoje" icon="trending-up" value={money(s.expectedRevenueTodayInCents)} hint="Atendimentos ativos" />
        <Kpi label="Clientes para manutenção" icon="refresh-cw" value={s.maintenanceDueCount} hint="Ver quem está no prazo" onPress={() => router.navigate({ pathname: '/clientes', params: { filtro: 'manutencao' } })} />
        <Kpi wide label="Pagamentos pendentes" icon="dollar-sign" value={s.pendingSignals.length} attention={s.pendingSignals.length > 0} hint={`Sinais em aberto: ${money(s.pendingSignalsInCents)}`} />
      </View>

      <Card>
        <CardHeader title="Agenda de hoje" right={<Button label="Abrir agenda" variant="link" size="sm" onPress={() => router.navigate('/agenda')} />} />
        {s.today.length === 0 ? (
          <EmptyState icon="sun" title="Nenhum horário hoje" description="Aproveite para organizar a semana ou abrir novos horários." />
        ) : (
          s.today.map((a, i) => (
            <View key={a.id} style={i > 0 ? { borderTopWidth: 1, borderTopColor: colors.line } : undefined}>
              <AppointmentRow a={a} showProfessional />
            </View>
          ))
        )}
      </Card>

      <Card>
        <CardHeader title="Alertas" right={<Text variant="small">{alerts.length}</Text>} />
        {alerts.length === 0 ? (
          <Text variant="small">Tudo em dia por aqui.</Text>
        ) : (
          alerts.map((al) => (
            <Pressable key={al.id} onPress={al.onPress} disabled={!al.onPress} style={({ pressed }) => ({ flexDirection: 'row', gap: 12, paddingVertical: 10, opacity: pressed ? 0.7 : 1 })}>
              <Icon name={al.icon} color={colors.goldInk} />
              <View style={{ flex: 1 }}>
                <Text variant="label">
                  {al.title}
                  {al.example ? <Text variant="caption"> · exemplo</Text> : null}
                </Text>
                <Text variant="small">{al.description}</Text>
              </View>
            </Pressable>
          ))
        )}
      </Card>

      <Card>
        <CardHeader title="Atalhos" />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {shortcuts.map((sc) => (
            <Pressable
              key={sc.label}
              onPress={sc.onPress}
              disabled={!sc.onPress}
              style={({ pressed }) => ({ flexBasis: '47%', flexGrow: 1, minHeight: 88, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: pressed ? colors.surface : colors.background, padding: 12, justifyContent: 'space-between' })}
            >
              <Icon name={sc.icon} size={20} color={sc.onPress ? colors.goldInk : colors.muted} />
              <View>
                <Text variant="label" style={{ color: sc.onPress ? colors.brown : colors.muted }}>{sc.label}</Text>
                {sc.note ? <Text variant="caption">{sc.note}</Text> : null}
              </View>
            </Pressable>
          ))}
        </View>
      </Card>
    </TabScreen>
  );
}
