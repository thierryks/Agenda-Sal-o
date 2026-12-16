import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { BarList, Columns, Stat, StatRow } from '@/components/Bars';
import { Card, CardHeader, ChipGroup, EmptyState, Screen, Text } from '@/components/ui';
import { useDb } from '@/data/store';
import { mediumDate, money, todayKey } from '@/lib/format';
import { periodFor, periodLabel, reportSummary, type PeriodPreset } from '@/lib/rules';
import { colors } from '@/lib/theme';

const PRESETS: PeriodPreset[] = ['week', 'month', 'last_month', '30d', '90d'];
const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const pct = (n: number) => `${Math.round(n * 100)}%`;

export default function ReportsScreen() {
  const { scoped, settings, financeAppointments, me } = useDb();
  const today = todayKey();
  const [preset, setPreset] = useState<PeriodPreset>('30d');
  const period = useMemo(() => periodFor(preset, today), [preset, today]);
  const r = useMemo(() => reportSummary(financeAppointments, scoped.clients, period), [financeAppointments, scoped.clients, period]);
  const busiestDay = r.weekdayCounts.indexOf(Math.max(...r.weekdayCounts));
  const team = settings.teamMode === 'team';

  if (me.financeAccess === 'none') {
    return (
      <Screen>
        <EmptyState icon="lock" title="Relatórios fechados" description="A dona do salão não liberou os números do salão para a sua conta." />
      </Screen>
    );
  }

  return (
    <Screen padBottom={48}>
      {me.financeAccess === 'own' ? <Text variant="caption">Números só dos seus atendimentos.</Text> : null}
      <ChipGroup options={PRESETS.map((p) => ({ value: p, label: periodLabel[p] }))} value={preset} onChange={setPreset} />
      <Text variant="caption">
        {mediumDate(period.from)} a {mediumDate(period.to)}
      </Text>

      <View style={{ gap: 10 }}>
        <StatRow>
          <Stat label="Agendamentos" value={String(r.total)} hint={`${r.completed} concluídos`} />
          <Stat label="Faturamento" value={money(r.revenue)} hint="Atendimentos concluídos" tone="good" />
        </StatRow>
        <StatRow>
          <Stat label="Cancelamentos" value={String(r.cancelled)} hint="Pela cliente ou pelo studio" tone={r.cancelled ? 'bad' : undefined} />
          <Stat label="Faltas" value={String(r.noShows)} hint={`Perda total: ${pct(r.lossRate)}`} tone={r.noShows ? 'bad' : undefined} />
        </StatRow>
        <StatRow>
          <Stat label="Clientes atendidas" value={String(r.clientsServed)} hint={`${r.firstTimeClients} pela 1ª vez · ${r.returningClients} voltaram`} />
          <Stat label="Novos cadastros" value={String(r.newRegistrations)} hint="Clientes cadastradas no período" />
        </StatRow>
      </View>

      <Card style={{ gap: 12 }}>
        <CardHeader title="Serviços mais feitos" />
        <BarList items={r.byService.slice(0, 6)} format={(n) => `${n}×`} empty="Nenhum atendimento concluído no período." />
      </Card>

      <Card style={{ gap: 12 }}>
        <CardHeader title="Faturamento por serviço" />
        <BarList items={r.revenueByService.slice(0, 6)} format={money} empty="Nenhum atendimento concluído no período." color={colors.sage} />
      </Card>

      {team ? (
        <Card style={{ gap: 12 }}>
          <CardHeader title="Por profissional" />
          <BarList
            items={r.byProfessional}
            format={money}
            empty="Nenhum atendimento concluído no período."
            color={colors.mauve}
          />
          <Text variant="caption">
            {r.countByProfessional.map(([name, n]) => `${name}: ${n} atendimento${n === 1 ? '' : 's'}`).join(' · ')}
          </Text>
        </Card>
      ) : null}

      <Card style={{ gap: 12 }}>
        <CardHeader title="Dias mais cheios" />
        <Columns items={WEEKDAYS.map((label, i) => ({ label, value: r.weekdayCounts[i] }))} highlight={r.total ? busiestDay : undefined} />
        {r.busiestHours.length ? (
          <Text variant="small">Horários mais pedidos: {r.busiestHours.map(([h]) => `${String(h).padStart(2, '0')}h`).join(', ')}.</Text>
        ) : null}
      </Card>

      <Card style={{ gap: 12 }}>
        <CardHeader title="Como as clientes marcaram" />
        <BarList items={r.bySource} format={(n) => String(n)} empty="Nenhum agendamento no período." color={colors.goldInk} />
      </Card>
    </Screen>
  );
}
