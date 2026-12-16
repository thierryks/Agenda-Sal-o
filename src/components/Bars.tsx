import type { ReactNode } from 'react';
import { View } from 'react-native';

import { colors, fonts, fs } from '@/lib/theme';
import { Text } from './ui';

/** Lista com barras horizontais simples (sem biblioteca de gráfico, leve no celular). */
export function BarList({ items, format = String, empty = 'Nada no período.', color }: { items: [string, number][]; format?: (n: number) => string; empty?: string; color?: string }) {
  if (items.length === 0) return <Text variant="small">{empty}</Text>;
  const max = Math.max(...items.map(([, v]) => v), 1);
  return (
    <View style={{ gap: 10 }}>
      {items.map(([label, value]) => (
        <View key={label} style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Text variant="small" numberOfLines={1} style={{ flex: 1, color: colors.ink }}>
              {label}
            </Text>
            <Text style={{ fontFamily: fonts.sansSemibold, fontSize: fs(13), color: colors.brown }}>{format(value)}</Text>
          </View>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.sand, overflow: 'hidden' }}>
            <View style={{ height: 8, borderRadius: 4, width: `${Math.max(3, (value / max) * 100)}%`, backgroundColor: color ?? colors.gold }} />
          </View>
        </View>
      ))}
    </View>
  );
}

/** Colunas verticais (ex.: dias da semana). */
export function Columns({ items, highlight }: { items: { label: string; value: number }[]; highlight?: number }) {
  const max = Math.max(...items.map((i) => i.value), 1);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 132 }}>
      {items.map((it, i) => (
        <View key={it.label} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
          <Text variant="caption">{it.value}</Text>
          <View style={{ width: '70%', height: Math.max(4, (it.value / max) * 80), borderRadius: 6, backgroundColor: i === highlight ? colors.gold : colors.sandStrong }} />
          <Text variant="caption" style={{ color: colors.ink }}>{it.label}</Text>
        </View>
      ))}
    </View>
  );
}

/** Indicador pequeno: rótulo e valor. */
export function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: 'good' | 'bad' }) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface, borderRadius: 14, borderWidth: 1, borderColor: colors.line, padding: 12, gap: 4, minHeight: 86 }}>
      <Text variant="caption" numberOfLines={1}>{label}</Text>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
        style={{ fontFamily: fonts.sansSemibold, fontSize: fs(value.length > 10 ? 17 : 20), color: tone === 'good' ? colors.sage : tone === 'bad' ? colors.clay : colors.brown }}
      >
        {value}
      </Text>
      {hint ? <Text variant="caption" numberOfLines={2}>{hint}</Text> : null}
    </View>
  );
}

export function StatRow({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: 'row', gap: 10 }}>{children}</View>;
}
