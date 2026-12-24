import { Pressable, View } from 'react-native';

import { useDb } from '@/data/store';
import { money } from '@/lib/format';
import { cyclePrice, cycleUnit, listPrice, planDescription, planLabel } from '@/lib/plans';
import { colors, fonts, fs } from '@/lib/theme';
import type { PlanCycle, PlanId } from '@/lib/types';
import { Card, Icon, IconButton, Text } from './ui';

/** Escolha do plano: individual ou equipe, com o número de pessoas e o preço do período. */
export function PlanPicker({ plan, seats, onChange, minSeats = 2, cycle = 'month' }: { plan: PlanId; seats: number; onChange: (plan: PlanId, seats: number) => void; minSeats?: number; cycle?: PlanCycle }) {
  const { appConfig } = useDb();
  const option = (id: PlanId) => {
    const active = plan === id;
    const n = id === 'individual' ? 1 : Math.max(seats, minSeats, 2);
    return (
      <Pressable key={id} onPress={() => onChange(id, n)} accessibilityRole="radio" accessibilityState={{ selected: active }} accessibilityLabel={`Plano ${planLabel[id]}`}>
        <Card style={{ padding: 14, gap: 6, borderWidth: active ? 2 : 1, borderColor: active ? colors.brown : colors.line }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Icon name={id === 'individual' ? 'user' : 'users'} color={colors.goldInk} />
            <Text variant="title" style={{ flex: 1 }}>{planLabel[id]}</Text>
            <Text style={{ fontFamily: fonts.sansSemibold, fontSize: fs(15), color: colors.brown }}>{money(cyclePrice(id, n, cycle, appConfig))}{cycleUnit[cycle]}</Text>
            <Icon name={active ? 'check-circle' : 'circle'} color={active ? colors.sage : colors.muted} />
          </View>
          {appConfig.discounts[cycle] > 0 ? (
            <Text variant="small" style={{ color: colors.sage }}>
              {appConfig.discounts[cycle]}% de desconto. Antes: <Text variant="small" style={{ textDecorationLine: 'line-through' }}>{money(listPrice(id, n, cycle, appConfig))}</Text>
            </Text>
          ) : null}
          <Text variant="small">{planDescription[id]}</Text>
          {id === 'equipe' && active ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
              <Text variant="label" style={{ flex: 1 }}>Pessoas com acesso</Text>
              <IconButton name="minus" label="Menos uma pessoa" onPress={() => onChange('equipe', Math.max(minSeats, 2, seats - 1))} />
              <Text style={{ fontFamily: fonts.sansSemibold, fontSize: fs(18), color: colors.brown, minWidth: 28, textAlign: 'center' }}>{seats}</Text>
              <IconButton name="plus" label="Mais uma pessoa" onPress={() => onChange('equipe', Math.min(50, seats + 1))} />
            </View>
          ) : null}
        </Card>
      </Pressable>
    );
  };
  return <View style={{ gap: 10 }}>{(['individual', 'equipe'] as PlanId[]).map(option)}</View>;
}
