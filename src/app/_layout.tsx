import { Cinzel_500Medium } from '@expo-google-fonts/cinzel';
import { Montserrat_400Regular, Montserrat_500Medium, Montserrat_600SemiBold, Montserrat_700Bold } from '@expo-google-fonts/montserrat';
import { Poppins_500Medium, Poppins_600SemiBold, Poppins_700Bold } from '@expo-google-fonts/poppins';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { ActivityIndicator, Platform, useColorScheme, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AdminLoginAlert } from '@/components/AdminSecurity';
import { NoData, StatusBars } from '@/components/StatusBars';
import { Logo } from '@/components/ui';
import { DataProvider, useDb } from '@/data/store';
import { restoreSettings, takePendingReopen } from '@/lib/nav';
import { applySchedule } from '@/lib/rules';
import { applyTheme, colors, fonts, fs } from '@/lib/theme';

function RootStack() {
  // As cores ficam num objeto do módulo (mutável). Sem isto, o React Compiler guardaria
  // as opções do cabeçalho com as cores antigas ao trocar o tema.
  'use no memo';
  const { ready, session, settings, cloud, me, plan, legal, recovering, waitingData } = useDb();
  const scheme = useColorScheme();
  const dark = settings.themeMode === 'dark' || (settings.themeMode === 'system' && scheme === 'dark');
  // Ao mudar aparência ou regras da agenda, aplica e redesenha o app inteiro (a chave muda).
  const themeKey = [
    settings.paletteId,
    settings.customPrimary,
    settings.customAccent,
    settings.customText,
    dark,
    settings.textScale,
    settings.openingTime,
    settings.closingTime,
    settings.workingWeekdays.join(''),
    settings.slotStepMinutes,
    settings.minFreeSlotMinutes,
    settings.maintenanceFromDays,
    settings.maintenanceToDays,
    settings.newClientDays,
  ].join('|');
  // Depois que o app é redesenhado (nova chave), reabre a tela de configurações que pediu.
  const firstKey = useRef(themeKey);
  useEffect(() => {
    if (firstKey.current === themeKey) return;
    firstKey.current = themeKey;
    const p = takePendingReopen();
    if (p) restoreSettings(p.sub);
  }, [themeKey]);
  applyTheme({ paletteId: settings.paletteId, customPrimary: settings.customPrimary, customAccent: settings.customAccent, customText: settings.customText, dark, textScale: settings.textScale });
  applySchedule(settings);
  // Na web (e no atalho da tela de início), a barra do navegador acompanha a cor do app.
  const pageBg = colors.background;
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
      m.setAttribute('content', pageBg);
      m.removeAttribute('media');
    });
    document.body.style.backgroundColor = pageBg;
  }, [pageBg]);
  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background, gap: 12 }}>
        <Logo size={56} />
        <ActivityIndicator color={colors.goldInk} />
      </View>
    );
  }
  // Conta aberta sem nenhum dado neste aparelho (primeira vez sem internet, por exemplo).
  if (waitingData && !recovering) return <NoData />;
  // Conta on-line que ainda não aceitou a versão atual dos Termos e da Política: só a tela de aceite.
  const signedIn = !!session && !recovering;
  const needsTerms = signedIn && legal.needsAcceptance;
  const needsStore = signedIn && !!session.needsStore && !needsTerms;
  const loggedIn = signedIn && !session.needsStore && !needsTerms;
  // Primeiro acesso da dona na conta on-line: passo a passo antes da agenda.
  // Plano vencido ou nunca ativado: só a tela de código (os dados continuam guardados).
  const expired = loggedIn && cloud && plan.expired;
  const onboarding = loggedIn && cloud && !expired && me.isOwner && !settings.onboardingDone;
  return (
    <>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <Stack
        key={themeKey}
        screenOptions={{
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.brown,
          headerTitleStyle: { fontFamily: fonts.displaySemibold, fontSize: fs(17), color: colors.brown },
          headerShadowVisible: false,
          headerBackButtonDisplayMode: 'minimal',
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Protected guard={!session && !recovering}>
          <Stack.Screen name="login" options={{ headerShown: false, title: 'Entrar' }} />
        </Stack.Protected>
        {/* Link de nova senha: vale mesmo com outra conta aberta no aparelho. Nada mais abre até salvar ou desistir. */}
        <Stack.Protected guard={!session || recovering}>
          <Stack.Screen name="nova-senha" options={{ headerShown: false, title: 'Nova senha' }} />
        </Stack.Protected>
        <Stack.Protected guard={needsTerms}>
          <Stack.Screen name="aceitar-termos" options={{ headerShown: false, title: 'Termos e privacidade' }} />
        </Stack.Protected>
        <Stack.Protected guard={needsStore}>
          <Stack.Screen name="criar-loja" options={{ headerShown: false, title: 'Criar loja' }} />
        </Stack.Protected>
        <Stack.Protected guard={onboarding}>
          <Stack.Screen name="primeiros-passos" options={{ title: 'Primeiros passos', headerBackVisible: false }} />
        </Stack.Protected>
        <Stack.Protected guard={expired}>
          <Stack.Screen name="plano-vencido" options={{ headerShown: false, title: 'Plano' }} />
        </Stack.Protected>
        <Stack.Protected guard={loggedIn && !onboarding && !expired}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Início' }} />
          <Stack.Screen name="agendamento/novo" dangerouslySingular options={{ title: 'Novo agendamento', presentation: 'modal' }} />
          <Stack.Screen name="agendamento/[id]" dangerouslySingular={(_n, params) => String(params.id ?? "")} options={{ title: 'Agendamento' }} />
          <Stack.Screen name="cliente/novo" dangerouslySingular options={{ title: 'Nova cliente', presentation: 'modal' }} />
          <Stack.Screen name="cliente/[id]" dangerouslySingular={(_n, params) => String(params.id ?? "")} options={{ title: 'Cliente' }} />
          <Stack.Screen name="cliente/editar/[id]" dangerouslySingular={(_n, params) => String(params.id ?? "")} options={{ title: 'Editar cliente', presentation: 'modal' }} />
          <Stack.Screen name="servico/[id]" dangerouslySingular={(_n, params) => String(params.id ?? "")} options={{ title: 'Serviço', presentation: 'modal' }} />
          <Stack.Screen name="configuracoes/index" dangerouslySingular options={{ title: 'Configurações' }} />
          <Stack.Screen name="configuracoes/perfil" dangerouslySingular options={{ title: 'Perfil e loja' }} />
          <Stack.Screen name="configuracoes/aparencia" dangerouslySingular options={{ title: 'Aparência' }} />
          <Stack.Screen name="configuracoes/equipe" dangerouslySingular options={{ title: 'Equipe' }} />
          <Stack.Screen name="configuracoes/profissional/[id]" dangerouslySingular={(_n, params) => String(params.id ?? "")} options={{ title: 'Profissional', presentation: 'modal' }} />
          <Stack.Screen name="configuracoes/agenda" dangerouslySingular options={{ title: 'Agenda' }} />
          <Stack.Screen name="configuracoes/seguranca" dangerouslySingular options={{ title: 'Conta e segurança' }} />
          <Stack.Screen name="configuracoes/acessos" dangerouslySingular options={{ title: 'Acessos e permissões' }} />
          <Stack.Screen name="configuracoes/plano" dangerouslySingular options={{ title: 'Plano' }} />
          <Stack.Screen name="bloqueios/index" dangerouslySingular options={{ title: 'Bloqueios de horário' }} />
          <Stack.Screen name="bloqueios/novo" dangerouslySingular options={{ title: 'Bloquear horário', presentation: 'modal' }} />
          <Stack.Screen name="bloqueios/fixo/[id]" dangerouslySingular={(_n, params) => String(params.id ?? '')} options={{ title: 'Horário fixo', presentation: 'modal' }} />
          <Stack.Screen name="financeiro/index" dangerouslySingular options={{ title: 'Financeiro' }} />
          <Stack.Screen name="financeiro/despesa/[id]" dangerouslySingular={(_n, params) => String(params.id ?? "")} options={{ title: 'Despesa', presentation: 'modal' }} />
          <Stack.Screen name="relatorios" dangerouslySingular options={{ title: 'Relatórios' }} />
          <Stack.Screen name="lembretes" dangerouslySingular options={{ title: 'Lembretes no WhatsApp' }} />
          <Stack.Screen name="posts/index" dangerouslySingular options={{ title: 'Posts para Instagram' }} />
          <Stack.Screen name="posts/editar" dangerouslySingular options={{ title: 'Editar post' }} />
          <Stack.Screen name="posts/legenda" dangerouslySingular options={{ title: 'Legenda e envio' }} />
          <Stack.Screen name="ajuda" dangerouslySingular options={{ title: 'Ajuda e suporte' }} />
          <Stack.Screen name="configuracoes/mensagens" dangerouslySingular options={{ title: 'Mensagens de WhatsApp' }} />
          <Stack.Screen name="configuracoes/agendamento-online" dangerouslySingular options={{ title: 'Agendamento pelo link' }} />
          <Stack.Screen name="configuracoes/privacidade" dangerouslySingular options={{ title: 'Privacidade e termos' }} />
        </Stack.Protected>
        {/* Por último: o painel nunca deve ser a tela para onde o app redireciona. */}
        <Stack.Protected guard={signedIn && !!session.isAdmin && !needsTerms}>
          <Stack.Screen name="admin" dangerouslySingular options={{ title: 'Painel do administrador' }} />
          <Stack.Screen name="salao/[id]" dangerouslySingular={(_n, params) => String(params.id ?? '')} options={{ title: 'Salão' }} />
        </Stack.Protected>
        {/* Página pública do link de agendamento: abre com ou sem login. Fica no fim para nunca ser destino de redirecionamento. */}
        <Stack.Screen name="agendar/[slug]" options={{ headerShown: false, title: 'Agendar horário' }} />
        {/* Termos e Política: abrem com ou sem login (cadastro, tela de aceite, link de agendamento). */}
        <Stack.Screen name="legal/[doc]" options={{ title: 'Termos e privacidade' }} />
      </Stack>
      <StatusBars />
      {signedIn && session.isAdmin && !needsTerms ? <AdminLoginAlert /> : null}
    </>
  );
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Montserrat_400Regular,
    Montserrat_500Medium,
    Montserrat_600SemiBold,
    Montserrat_700Bold,
    Cinzel_500Medium,
    Poppins_500Medium,
    Poppins_600SemiBold,
    Poppins_700Bold,
  });
  if (!fontsLoaded) return <View style={{ flex: 1, backgroundColor: colors.background }} />;
  return (
    <SafeAreaProvider>
      <DataProvider>
        <RootStack />
      </DataProvider>
    </SafeAreaProvider>
  );
}
