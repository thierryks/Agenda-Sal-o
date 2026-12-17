import { useEffect, useRef } from 'react';
import { Pressable, ScrollView, type ScrollViewInstance } from 'react-native';

import { addDays, longDate, parseDateKey, todayKey, weekdayShort } from '@/lib/format';
import { isWorkingDay } from '@/lib/rules';
import { colors, fonts, fs } from '@/lib/theme';
import { Text } from './ui';

export function DateStrip({ value, onChange, start, count = 21 }: { value: string; onChange: (k: string) => void; start?: string; count?: number }) {
  const today = todayKey();
  const first = start ?? addDays(value, -3);
  const days = Array.from({ length: count }, (_, i) => addDays(first, i));
  // Mostra o dia escolhido ao abrir (antes ele podia ficar fora da tela, no fim da lista).
  const ref = useRef<ScrollViewInstance>(null);
  const index = days.indexOf(value);
  useEffect(() => {
    if (index <= 0) return;
    const t = setTimeout(() => ref.current?.scrollTo({ x: Math.max(0, (index - 1) * 62), animated: false }), 0);
    return () => clearTimeout(t);
    // Só ao abrir: depois, quem rola é a pessoa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <ScrollView ref={ref} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 16 }} style={{ marginHorizontal: -16, paddingLeft: 16, flexGrow: 0 }}>
      {days.map((k) => {
        const active = k === value;
        const closed = !isWorkingDay(k);
        return (
          <Pressable
            key={k}
            onPress={() => onChange(k)}
            accessibilityLabel={longDate(k)}
            accessibilityState={{ selected: active }}
            style={{ width: 54, paddingVertical: 8, borderRadius: 14, alignItems: 'center', backgroundColor: active ? colors.brown : colors.surface, borderWidth: 1, borderColor: active ? colors.brown : k === today ? colors.gold : colors.line, opacity: closed && !active ? 0.55 : 1 }}
          >
            <Text style={{ fontFamily: fonts.sansMedium, fontSize: fs(11), color: active ? colors.background : colors.muted }}>{weekdayShort(k)}</Text>
            <Text style={{ fontFamily: fonts.sansSemibold, fontSize: fs(18), color: active ? colors.background : colors.brown }}>{parseDateKey(k).getDate()}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

