import Feather from '@expo/vector-icons/Feather';
import type { ComponentProps } from 'react';
import { Tabs } from 'expo-router/tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, fonts, fs } from '@/lib/theme';

type IconName = ComponentProps<typeof Feather>['name'];

const tab = (title: string, icon: IconName) => ({
  title,
  tabBarIcon: ({ color, size }: { color: unknown; size: number }) => <Feather name={icon} size={size - 2} color={typeof color === 'string' ? color : undefined} />,
});

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.brown,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.line, height: 64 + insets.bottom, paddingTop: 4, paddingBottom: Math.max(insets.bottom, 6) },
        tabBarLabelStyle: { fontFamily: fonts.sansMedium, fontSize: fs(11), lineHeight: fs(16) },
        sceneStyle: { backgroundColor: colors.background },
        // Abas ficam congeladas quando não estão na tela: menos trabalho ao navegar.
        freezeOnBlur: true,
        lazy: true,
        animation: 'shift',
      }}
    >
      <Tabs.Screen name="index" options={tab('Início', 'home')} />
      <Tabs.Screen name="agenda" options={tab('Agenda', 'calendar')} />
      <Tabs.Screen name="clientes" options={tab('Clientes', 'users')} />
      <Tabs.Screen name="servicos" options={tab('Serviços', 'scissors')} />
      <Tabs.Screen name="mais" options={tab('Mais', 'menu')} />
    </Tabs>
  );
}
