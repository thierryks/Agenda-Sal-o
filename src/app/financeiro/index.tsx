import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { BarList, Stat, StatRow } from '@/components/Bars';
import { openAppointment } from '@/components/shared';
import { Button, Card, CardHeader, ChipGroup, EmptyState, Icon, Screen, Text } from '@/components/ui';
import { useDb } from '@/data/store';
import { dateKeyOf, mediumDate, money, todayKey } from '@/lib/format';
import { expenseCategoryLabel, financeSummary, paymentMethodLabel, periodFor, periodLabel, type PeriodPreset } from '@/lib/rules';
import { colors, fonts, fs } from '@/lib/theme';
import { openScreen } from '@/lib/nav';

const PRESETS: PeriodPreset[] = ['today', 'week', 'month', 'last_month', '90d'];
type EntryFilter = 'all' | 'income' | 'expense';

export default function FinanceScreen() {
  const { scoped, financeAppointments, me } = useDb();
  const all = me.financeAccess === 'all';
  const today = todayKey();
  const [preset, setPreset] = useState<PeriodPreset>('month');
  const [filter, setFilter] = useState<EntryFilter>('all');
  const period = useMemo(() => periodFor(preset, today), [preset, today]);
  const f = useMemo(() => financeSummary(financeAppointments, all ? scoped.expenses : [], period, today), [financeAppointments, all, scoped.expenses, period, today]);
  const entries = f.entries.filter((e) => filter === 'all' || (filter === 'expense' ? e.kind === 'expense' : e.kind !== 'expense'));

  if (me.financeAccess === 'none') {
    return (
      <Screen>
        <EmptyState icon="lock" title="Financeiro fechado" description="A dona do salão não liberou o financeiro para a sua conta." />
      </Screen>
    );
  }

  return (
    <Screen padBottom={48}>
      {!all ? <Text variant="caption">Você está vendo só os seus atendimentos. Despesas do salão ficam com a dona.</Text> : null}
      <ChipGroup options={PRESETS.map((p) => ({ value: p, label: periodLabel[p] }))} value={preset} onChange={setPreset} />
      <Text variant="caption">
        {period.from === period.to ? mediumDate(period.from) : `${mediumDate(period.from)} a ${mediumDate(period.to)}`}
      </Text>

      <View style={{ gap: 10 }}>
        <StatRow>
          <Stat label="Recebido" value={money(f.income + f.signalIncome)} hint={f.signalIncome ? `Inclui ${money(f.signalIncome)} de sinais` : `${f.completedCount} atendimentos`} tone="good" />
          {all ? <Stat label="Despesas" value={money(f.expenseTotal)} hint={`${f.byCategory.length} categorias`} tone={f.expenseTotal ? 'bad' : undefined} /> : <Stat label="A receber" value={money(f.toReceive)} hint="Atendimentos marcados a partir de hoje" />}
        </StatRow>
        {all ? (
          <StatRow>
            <Stat label="Saldo do período" value={money(f.balance)} tone={f.balance >= 0 ? 'good' : 'bad'} hint="Recebido menos despesas" />
            <Stat label="A receber" value={money(f.toReceive)} hint="Atendimentos marcados a partir de hoje" />
          </StatRow>
        ) : null}
        <StatRow>
          <Stat label="Ticket médio" value={money(f.averageTicket)} hint="Por atendimento, com o sinal" />
          <Stat label="Concluídos" value={String(f.completedCount)} hint="No período" />
        </StatRow>
      </View>

      <Card style={{ gap: 12 }}>
        <CardHeader title="Formas de pagamento" />
        <BarList
          items={f.byMethod.map(([k, v]) => [k === 'nao_informado' ? 'Não informado' : paymentMethodLabel[k], v])}
          format={money}
          empty="Nenhum atendimento concluído no período."
          color={colors.sage}
        />
      </Card>

      {all ? (
        <Card style={{ gap: 12 }}>
          <CardHeader title="Despesas por categoria" right={<Button label="Nova despesa" icon="plus" size="sm" variant="link" onPress={() => openScreen({ pathname: '/financeiro/despesa/[id]', params: { id: 'novo' } })} />} />
          <BarList items={f.byCategory.map(([k, v]) => [expenseCategoryLabel[k], v])} format={money} empty="Nenhuma despesa no período." color={colors.clay} />
        </Card>
      ) : null}

      <View style={{ gap: 10 }}>
        <Text variant="heading">Movimentações</Text>
        {all ? (
          <ChipGroup
            options={[
              { value: 'all', label: 'Tudo' },
              { value: 'income', label: 'Entradas' },
              { value: 'expense', label: 'Saídas' },
            ]}
            value={filter}
            onChange={setFilter}
          />
        ) : null}
        {entries.length === 0 ? (
          <Text variant="small">Nada por aqui neste período.</Text>
        ) : (
          <View style={{ backgroundColor: colors.surface, borderRadius: 14, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 14 }}>
            {entries.map((e, i) => {
              const out = e.kind === 'expense';
              return (
                <Pressable
                  key={e.id}
                  onPress={() => (e.appointmentId ? openAppointment(e.appointmentId) : e.expenseId ? openScreen({ pathname: '/financeiro/despesa/[id]', params: { id: e.expenseId } }) : undefined)}
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderTopWidth: i > 0 ? 1 : 0, borderTopColor: colors.line, opacity: pressed ? 0.7 : 1 })}
                >
                  <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: out ? colors.claySoft : colors.sageSoft }}>
                    <Icon name={out ? 'arrow-up-right' : 'arrow-down-left'} size={16} color={out ? colors.clay : colors.sage} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text variant="label" numberOfLines={1}>{e.title}</Text>
                    <Text variant="caption" numberOfLines={1}>
                      {mediumDate(dateKeyOf(e.date))} · {e.detail}
                    </Text>
                  </View>
                  <Text style={{ fontFamily: fonts.sansSemibold, fontSize: fs(14), color: out ? colors.clay : colors.sage }}>
                    {out ? '−' : '+'} {money(e.amountInCents)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </View>

      <Text variant="caption">
        O sinal entra no dia em que foi pago. Ao concluir o atendimento, entra só o restante. Se a cliente falta ou cancela, o sinal continua como recebido; se o studio cancela ou o horário é remarcado, ele sai da conta.
      </Text>
    </Screen>
  );
}
