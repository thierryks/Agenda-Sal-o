import { Pressable, View } from 'react-native';

import { Brand, Card, Icon, Screen, Text, type IconName } from '@/components/ui';
import { useDb, useNow } from '@/data/store';
import { colors } from '@/lib/theme';
import { openScreen } from '@/lib/nav';

const THEME_LABEL = { light: 'Claro', dark: 'Escuro', system: 'Automático' } as const;
const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

export default function SettingsHome() {
  const { settings, scoped } = useDb();
  const activePros = scoped.professionals.filter((p) => p.active).length;
  const now = useNow();
  const blocks = scoped.blocks.filter((b) => new Date(b.endAt).getTime() >= now).length;
  const items: { href: '/configuracoes/perfil' | '/configuracoes/equipe' | '/configuracoes/aparencia' | '/configuracoes/agenda' | '/configuracoes/seguranca' | '/bloqueios'; icon: IconName; title: string; detail: string }[] = [
    { href: '/configuracoes/perfil', icon: 'user', title: 'Perfil e loja', detail: `${settings.ownerName} · ${settings.storeName}${settings.logoUri ? ' · com logo' : ''}` },
    { href: '/configuracoes/equipe', icon: 'users', title: 'Equipe', detail: settings.teamMode === 'solo' ? 'Só eu atendo' : `${activePros} ${activePros === 1 ? 'profissional ativa' : 'profissionais ativas'}` },
    { href: '/configuracoes/aparencia', icon: 'droplet', title: 'Aparência', detail: `Modo ${THEME_LABEL[settings.themeMode].toLowerCase()} · texto ${settings.textScale === 1 ? 'normal' : settings.textScale < 1 ? 'menor' : 'maior'}` },
    {
      href: '/configuracoes/agenda',
      icon: 'clock',
      title: 'Agenda',
      detail: `${settings.openingTime} às ${settings.closingTime} · ${settings.workingWeekdays.map((d) => WEEKDAYS[d]).join(', ')}`,
    },
    { href: '/bloqueios', icon: 'slash', title: 'Bloqueios de horário', detail: blocks ? `${blocks} ${blocks === 1 ? 'bloqueio marcado' : 'bloqueios marcados'}` : 'Folgas, almoço, cursos' },
    { href: '/configuracoes/seguranca', icon: 'lock', title: 'Conta e segurança', detail: 'Trocar senha, sair' },
  ];
  return (
    <Screen>
      <Card style={{ gap: 8, backgroundColor: colors.sand, borderColor: colors.sand }}>
        <Text variant="caption">Como aparece no app</Text>
        <Brand />
      </Card>
      <View style={{ gap: 10 }}>
        {items.map((it) => (
          <Pressable key={it.href} onPress={() => openScreen(it.href)} accessibilityRole="button" accessibilityLabel={it.title} style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}>
            <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14 }}>
              <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.sand, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={it.icon} color={colors.goldInk} />
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="title">{it.title}</Text>
                <Text variant="small" numberOfLines={1}>
                  {it.detail}
                </Text>
              </View>
              <Icon name="chevron-right" />
            </Card>
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}
