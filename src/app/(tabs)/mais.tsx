import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { TabScreen } from '@/components/shared';
import { Banner, Button, Card, Icon, Logo, PageHeader, Text, type IconName } from '@/components/ui';
import { friendlyError, useDb } from '@/data/store';
import { colors } from '@/lib/theme';
import { openScreen } from '@/lib/nav';

const tools: { label: string; icon: IconName; description: string; href: '/financeiro' | '/relatorios' | '/lembretes' | '/posts' | '/bloqueios' | '/configuracoes/equipe' | '/configuracoes/agenda' }[] = [
  { label: 'Financeiro', icon: 'dollar-sign', description: 'Entradas, despesas, sinais e formas de pagamento.', href: '/financeiro' },
  { label: 'Relatórios', icon: 'bar-chart-2', description: 'Atendimentos por período, serviços mais feitos, faltas e cancelamentos.', href: '/relatorios' },
  { label: 'Lembretes no WhatsApp', icon: 'message-circle', description: 'Mande lembrete, confirmação e sinal para as clientes de amanhã ou de hoje.', href: '/lembretes' },
  { label: 'Posts para Instagram', icon: 'instagram', description: 'Crie posts com o logo e as cores do seu salão.', href: '/posts' },
  { label: 'Bloquear horário', icon: 'slash', description: 'Horário fixo de almoço, folga, curso ou imprevisto.', href: '/bloqueios' },
  { label: 'Equipe', icon: 'users', description: 'Profissionais, especialidades e modo individual.', href: '/configuracoes/equipe' },
  { label: 'Horário do studio', icon: 'clock', description: 'Abertura, fechamento, dias e regras da agenda.', href: '/configuracoes/agenda' },
];

export default function MoreScreen() {
  const { settings, signOut, cloud, session, refresh, me, tenants, switchTenant } = useDb();
  const others = tenants.filter((t) => t.id !== session?.tenantId);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const shownTools = tools.filter((t) => (t.href === '/financeiro' || t.href === '/relatorios' ? me.financeAccess !== 'none' : t.href.startsWith('/configuracoes') || t.href === '/posts' ? me.isOwner : true));
  const [refreshing, setRefreshing] = useState(false);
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

      <View style={{ gap: 10 }}>
        <Text variant="heading">Precisa de ajuda?</Text>
        <Pressable onPress={() => openScreen('/ajuda')} accessibilityRole="button" accessibilityLabel="Ajuda e suporte" style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}>
          <Card style={{ flexDirection: 'row', gap: 12, alignItems: 'center', padding: 14 }}>
            <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: colors.sand, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="help-circle" color={colors.goldInk} />
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="label">Ajuda e suporte</Text>
              <Text variant="caption">Tire dúvidas na hora ou fale com a gente no WhatsApp.</Text>
            </View>
            <Icon name="chevron-right" />
          </Card>
        </Pressable>
      </View>

      {cloud && others.length > 0 ? (
        <View style={{ gap: 10 }}>
          <Text variant="heading">Trocar de salão</Text>
          {switchError ? <Banner title={switchError} /> : null}
          {others.map((t) => (
            <Button
              key={t.id}
              label={`Abrir ${t.name}`}
              icon="repeat"
              variant="secondary"
              onPress={() => {
                setSwitchError(null);
                switchTenant(t.id).catch((err) => setSwitchError(friendlyError(err)));
              }}
            />
          ))}
        </View>
      ) : null}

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
        <Button label="Sair" icon="log-out" variant="ghost" onPress={signOut} />
      )}

      <Text variant="caption" style={{ textAlign: 'center', marginTop: 8 }}>Agenda de Salão</Text>

    </TabScreen>
  );
}
