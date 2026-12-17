import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { TabScreen } from '@/components/shared';
import { Button, Card, ConfirmDialog, Icon, Logo, PageHeader, Text, type IconName } from '@/components/ui';
import { useDb } from '@/data/store';
import { alpha, colors, fs } from '@/lib/theme';
import { openScreen } from '@/lib/nav';

const tools: { label: string; icon: IconName; description: string; href: '/financeiro' | '/relatorios' | '/lembretes' | '/bloqueios' | '/configuracoes/equipe' | '/configuracoes/agenda' }[] = [
  { label: 'Financeiro', icon: 'dollar-sign', description: 'Entradas, despesas, sinais e formas de pagamento.', href: '/financeiro' },
  { label: 'Relatórios', icon: 'bar-chart-2', description: 'Atendimentos por período, serviços mais feitos, faltas e cancelamentos.', href: '/relatorios' },
  { label: 'Lembretes no WhatsApp', icon: 'message-circle', description: 'Mande lembrete, confirmação e sinal para as clientes de amanhã ou de hoje.', href: '/lembretes' },
  { label: 'Bloquear horário', icon: 'slash', description: 'Folga, almoço, curso ou imprevisto.', href: '/bloqueios' },
  { label: 'Equipe', icon: 'users', description: 'Profissionais, especialidades e modo individual.', href: '/configuracoes/equipe' },
  { label: 'Horário do studio', icon: 'clock', description: 'Abertura, fechamento, dias e regras da agenda.', href: '/configuracoes/agenda' },
];

export default function MoreScreen() {
  const { settings, signOut, resetDemo, cloud, session, refresh, me } = useDb();
  const shownTools = tools.filter((t) => (t.href === '/financeiro' || t.href === '/relatorios' ? me.financeAccess !== 'none' : t.href.startsWith('/configuracoes') ? me.isOwner : true));
  const [refreshing, setRefreshing] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  return (
    <TabScreen>
      <PageHeader title="Mais" />
      <Pressable onPress={() => openScreen('/configuracoes')} accessibilityRole="button" accessibilityLabel="Abrir configurações">
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Logo size={48} />
          <View style={{ flex: 1 }}>
            <Text variant="title">{(me.isOwner ? settings.ownerName : me.name) || settings.ownerName}</Text>
            <Text variant="small">{settings.storeName}</Text>
          </View>
          <Icon name="chevron-right" />
        </Card>
      </Pressable>
      <Button label="Configurações" icon="settings" variant="secondary" onPress={() => openScreen('/configuracoes')} />
      {session?.isAdmin ? <Button label="Painel do administrador" icon="shield" variant="secondary" onPress={() => openScreen('/admin')} /> : null}

      <View style={{ gap: 10 }}>
        <Text variant="heading">Gestão</Text>
        {shownTools.map((t) => (
          <Pressable key={t.label} onPress={() => openScreen(t.href)} accessibilityRole="button" accessibilityLabel={t.label} style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}>
            <Card style={{ flexDirection: 'row', gap: 12, alignItems: 'center', padding: 14 }}>
              <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: colors.sand, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={t.icon} color={colors.goldInk} />
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="label">{t.label}</Text>
                <Text variant="caption">{t.description}</Text>
              </View>
              <Icon name="chevron-right" />
            </Card>
          </Pressable>
        ))}
      </View>

      {cloud ? (
        <View style={{ gap: 10 }}>
          <Text variant="heading">Conta on-line</Text>
          <Text variant="small">Conectada como {session?.email}. Tudo fica salvo no servidor e aparece em qualquer aparelho em que você entrar.</Text>
          <Button
            label={refreshing ? 'Atualizando…' : 'Atualizar dados do servidor'}
            icon="refresh-cw"
            variant="secondary"
            loading={refreshing}
            onPress={async () => {
              setRefreshing(true);
              await refresh().catch(() => {});
              setRefreshing(false);
            }}
          />
          <Button label="Sair" icon="log-out" variant="ghost" onPress={signOut} />
        </View>
      ) : (
      <View style={{ gap: 10 }}>
        <Text variant="heading">Demonstração</Text>
        <Text variant="small">Os dados ficam salvos neste aparelho. Você pode voltar aos dados fictícios de exemplo a qualquer momento.</Text>
        <Button label="Restaurar dados de exemplo" icon="rotate-ccw" variant="secondary" onPress={() => setConfirmReset(true)} />
        <Button label="Sair" icon="log-out" variant="ghost" onPress={signOut} />
      </View>
      )}

      <Text variant="script" style={{ fontSize: fs(24), textAlign: 'center', marginTop: 8, color: alpha(colors.brown, 0.75) }}>Voltado para a beleza na naturalidade.</Text>

      <ConfirmDialog
        visible={confirmReset}
        title="Restaurar dados de exemplo?"
        description="Todos os agendamentos, clientes e serviços que você criou neste aparelho serão apagados e substituídos pelos dados fictícios. Suas configurações (nome, cores e logo) continuam."
        confirmLabel="Restaurar"
        danger
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => {
          resetDemo();
          setConfirmReset(false);
        }}
      />
    </TabScreen>
  );
}
