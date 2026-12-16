import { Allura_400Regular } from '@expo-google-fonts/allura';
import { Cinzel_500Medium, Cinzel_600SemiBold } from '@expo-google-fonts/cinzel';
import { Montserrat_400Regular, Montserrat_500Medium, Montserrat_600SemiBold, Montserrat_700Bold } from '@expo-google-fonts/montserrat';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Logo } from '@/components/ui';
import { DataProvider, useDb } from '@/data/store';
import { applyPalette, colors, fonts, type PaletteId } from '@/lib/theme';

function RootStack() {
  const { ready, session, settings } = useDb();
  // Ao trocar a paleta, aplica as cores e redesenha o app inteiro (a chave muda).
  const themeKey = `${settings.paletteId}|${settings.customPrimary ?? ''}`;
  applyPalette(settings.paletteId as PaletteId, settings.customPrimary);
  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background, gap: 12 }}>
        <Logo size={56} />
        <ActivityIndicator color={colors.goldInk} />
      </View>
    );
  }
  const loggedIn = !!session;
  return (
    <Stack
      key={themeKey}
      screenOptions={{
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.brown,
        headerTitleStyle: { fontFamily: fonts.display, fontSize: 17, color: colors.brown },
        headerShadowVisible: false,
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Protected guard={!loggedIn}>
        <Stack.Screen name="login" options={{ headerShown: false, title: 'Entrar' }} />
      </Stack.Protected>
      <Stack.Protected guard={loggedIn}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Início' }} />
        <Stack.Screen name="agendamento/novo" options={{ title: 'Novo agendamento', presentation: 'modal' }} />
        <Stack.Screen name="agendamento/[id]" options={{ title: 'Agendamento' }} />
        <Stack.Screen name="cliente/novo" options={{ title: 'Nova cliente', presentation: 'modal' }} />
        <Stack.Screen name="cliente/[id]" options={{ title: 'Cliente' }} />
        <Stack.Screen name="cliente/editar/[id]" options={{ title: 'Editar cliente', presentation: 'modal' }} />
        <Stack.Screen name="servico/[id]" options={{ title: 'Serviço', presentation: 'modal' }} />
        <Stack.Screen name="configuracoes" options={{ title: 'Configurações' }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Montserrat_400Regular,
    Montserrat_500Medium,
    Montserrat_600SemiBold,
    Montserrat_700Bold,
    Cinzel_500Medium,
    Cinzel_600SemiBold,
    Allura_400Regular,
  });
  if (!fontsLoaded) return <View style={{ flex: 1, backgroundColor: colors.background }} />;
  return (
    <SafeAreaProvider>
      <DataProvider>
        <StatusBar style="dark" />
        <RootStack />
      </DataProvider>
    </SafeAreaProvider>
  );
}
