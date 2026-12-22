import { router } from 'expo-router';
import { useMemo, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { AppointmentRow, openAppointment, TabScreen } from '@/components/shared';
import { Button, Card, CardHeader, EmptyState, Fab, Icon, PageHeader, Text, type IconName } from '@/components/ui';
import { useDb, useNow } from '@/data/store';
import { capitalize, dateKeyOf, greeting, longDate, mediumDate, money, time, todayKey } from '@/lib/format';
import { dashboardSummary, financeSummary, periodFor } from '@/lib/rules';
import { colors, fs } from '@/lib/theme';
import { goTab, openScreen } from '@/lib/nav';

// Cards de indicadores. Linhas fixas de 2 colunas (porcentagem + gap quebrava no Android).
function Kpi({ label, value, hint, icon, attention, onPress }: { label: string; value: string | number; hint?: string; icon: IconName; attention?: boolean; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => ({ flex: 1, opacity: pressed ? 0.8 : 1 })} accessibilityRole={onPress ? 'button' : undefined}>
      <Card attention={attention} style={{ flex: 1, padding: 14, minHeight: 124, justifyContent: 'space-between', gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6 }}>
          <Text variant="small" numberOfLines={2} style={{ flex: 1, minHeight: 38 }}>
            {label}
          </Text>
          <Icon name={icon} size={17} color={attention ? colors.amber : colors.goldInk} />
        </View>
        <Text variant="value" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={valueSize(value)}>
          {value}
        </Text>
        {hint ? (
          <Text variant="caption" numberOfLines={2} style={onPress ? { color: colors.goldInk } : undefined}>
            {hint}
          </Text>
        ) : null}
      </Card>
    </Pressable>
  );
}

// Valores longos (ex.: R$ 1.250,00) diminuem para caber em telas estreitas.
function valueSize(value: string | number) {
  const len = String(value).length;
  return len > 10 ? { fontSize: fs(17) } : len > 7 ? { fontSize: fs(19) } : undefined;
}

function KpiRow({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: 'row', gap: 10, alignItems: 'stretch' }}>{children}</View>;
}

export default function Dashboard() {
  const { scoped, settings, me, financeAppointments } = useDb();
  const money$ = me.financeAccess !== 'none';
  const team = settings.teamMode === 'team';
  const now = useNow();
  const today = todayKey();
  const s = useMemo(() => dashboardSummary(scoped.appointments, scoped.clients, scoped.services, today, now), [scoped, today, now]);
  const monthIncome = useMemo(() => {
    const f = financeSummary(financeAppointments, [], periodFor('month', today), today);
    return f.income + f.signalIncome;
  }, [financeAppointments, today]);
  const firstName = ((me.isOwner ? settings.ownerName : me.name) ?? '').split(' ')[0] ?? '';
  const when = (iso: string) => `${mediumDate(dateKeyOf(iso))}, ${time(iso)}`;

  const alerts = [
    ...s.pendingSignals.map((a) => ({
      id: `s-${a.id}`,
      icon: 'dollar-sign' as IconName,
      title: `Sinal pendente · ${a.clientName}`,
      description: `${a.signalInCents === undefined ? '' : `${money(a.signalInCents)} para `}${a.serviceName} em ${when(a.startAt)}.`,
      onPress: () => openAppointment(a.id),
      example: false,
    })),
    ...s.awaitingConfirmation.map((a) => ({
      id: `c-${a.id}`,
      icon: 'message-circle' as IconName,
      title: `Aguardando confirmação · ${a.clientName}`,
      description: `${a.serviceName} em ${when(a.startAt)}.`,
      onPress: () => openAppointment(a.id),
      example: false,
    })),
    ...scoped.alerts.map((al) => ({
      id: al.id,
      icon: (al.kind === 'stock_low' ? 'package' : 'bell-off') as IconName,
      title: al.title,
      description: al.description,
      onPress: undefined,
      example: !!al.isExample,
    })),
  ];

  const shortcuts: { label: string; icon: IconName; onPress?: () => void; note?: string }[] = [
    { label: 'Novo agendamento', icon: 'calendar', onPress: () => openScreen('/agendamento/novo') },
    { label: 'Nova cliente', icon: 'user-plus', onPress: () => openScreen('/cliente/novo') },
    { label: 'Novo serviço', icon: 'scissors', onPress: () => openScreen({ pathname: '/servico/[id]', params: { id: 'novo' } }) },
    { label: 'Lembretes', icon: 'message-circle', onPress: () => openScreen('/lembretes') },
    { label: 'Bloquear horário', icon: 'slash', onPress: () => openScreen('/bloqueios/novo') },
    ...(money$
      ? ([
          { label: 'Financeiro', icon: 'dollar-sign', onPress: () => openScreen('/financeiro') },
          { label: 'Relatórios', icon: 'bar-chart-2', onPress: () => openScreen('/relatorios') },
        ] as const)
      : []),
  ];

  return (
    <TabScreen overlay={<Fab label="Novo agendamento" onPress={() => openScreen('/agendamento/novo')} />}>
      <PageHeader title={`${greeting()}, ${firstName}`} description={capitalize(longDate(today))} />

      <View style={{ gap: 10 }}>
        <KpiRow>
          <Kpi label="Atendimentos hoje" icon="calendar" value={s.todayActiveCount} hint="Sem contar cancelados" />
          <Kpi
            label="Aguardando confirmação"
            icon="message-circle"
            value={s.awaitingConfirmation.length}
            attention={s.awaitingConfirmation.length > 0}
            hint="Hoje e próximos dias"
            onPress={s.awaitingConfirmation[0] ? () => openAppointment(s.awaitingConfirmation[0].id) : undefined}
          />
        </KpiRow>
        <KpiRow>
          {money$ ? <Kpi label="Receita prevista hoje" icon="trending-up" value={money(s.expectedRevenueTodayInCents)} hint={me.financeAccess === 'own' ? 'Seus atendimentos' : 'Atendimentos ativos'} /> : null}
          <Kpi
            label="Clientes para manutenção"
            icon="refresh-cw"
            value={s.maintenanceDueCount}
            hint="Ver quem está no prazo"
            onPress={() => router.navigate({ pathname: '/clientes', params: { filtro: 'manutencao' } })}
          />
        </KpiRow>
        <KpiRow>
          <Kpi label="Pagamentos pendentes" icon="alert-circle" value={s.pendingSignals.length} attention={s.pendingSignals.length > 0} hint={money$ && s.pendingSignalsInCents !== undefined ? `Sinais em aberto: ${money(s.pendingSignalsInCents)}` : 'Sinais em aberto'} />
          {money$ ? <Kpi label="Recebido este mês" icon="dollar-sign" value={money(monthIncome)} hint={me.financeAccess === 'own' ? 'Seus atendimentos' : 'Abrir financeiro'} onPress={() => openScreen('/financeiro')} /> : null}
        </KpiRow>
      </View>

      <Card>
        <CardHeader title="Agenda de hoje" right={<Button label="Abrir agenda" variant="link" size="sm" onPress={() => goTab('/agenda')} />} />
        {s.today.length === 0 ? (
          <EmptyState icon="sun" title="Nenhum horário hoje" description="Aproveite para organizar a semana ou abrir novos horários." />
        ) : (
          s.today.map((a, i) => (
            <View key={a.id} style={i > 0 ? { borderTopWidth: 1, borderTopColor: colors.line } : undefined}>
              <AppointmentRow a={a} showProfessional={team} />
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
        <View style={{ gap: 10 }}>
          {[shortcuts.slice(0, 2), shortcuts.slice(2, 4), shortcuts.slice(4, 6)].map((row, ri) => (
            <KpiRow key={ri}>
              {row.map((sc) => (
                <Pressable
                  key={sc.label}
                  onPress={sc.onPress}
                  disabled={!sc.onPress}
                  style={({ pressed }) => ({
                    flex: 1,
                    minHeight: 88,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: colors.line,
                    backgroundColor: pressed ? colors.surface : colors.background,
                    padding: 12,
                    justifyContent: 'space-between',
                  })}
                >
                  <Icon name={sc.icon} size={20} color={sc.onPress ? colors.goldInk : colors.muted} />
                  <View>
                    <Text variant="label" style={{ color: sc.onPress ? colors.brown : colors.muted }}>
                      {sc.label}
                    </Text>
                    {sc.note ? <Text variant="caption">{sc.note}</Text> : null}
                  </View>
                </Pressable>
              ))}
            </KpiRow>
          ))}
        </View>
      </Card>
    </TabScreen>
  );
}
