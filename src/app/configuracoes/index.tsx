import { Pressable, View } from 'react-native';

import { Brand, Card, Icon, Screen, Text, type IconName } from '@/components/ui';
import { useDb, useNow } from '@/data/store';
import { colors } from '@/lib/theme';
import { openScreen } from '@/lib/nav';
import { planLabel } from '@/lib/plans';

const THEME_LABEL = { light: 'Claro', dark: 'Escuro', system: 'Automático' } as const;
const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

export default function SettingsHome() {
  const { settings, scoped, me, plan } = useDb();
  const activePros = scoped.professionals.filter((p) => p.active).length;
  const now = useNow();
  const blocks = scoped.blocks.filter((b) => new Date(b.endAt).getTime() >= now).length;
  const all: { href: '/configuracoes/perfil' | '/configuracoes/equipe' | '/configuracoes/aparencia' | '/configuracoes/agenda' | '/configuracoes/seguranca' | '/configuracoes/mensagens' | '/configuracoes/agendamento-online' | '/configuracoes/acessos' | '/configuracoes/plano' | '/configuracoes/privacidade' | '/bloqueios'; icon: IconName; title: string; detail: string }[] = [
    { href: '/configuracoes/perfil', icon: 'user', title: 'Perfil e loja', detail: `${settings.ownerName} · ${settings.storeName}${settings.logoUri ? ' · com logo' : ''}` },
    { href: '/configuracoes/equipe', icon: 'users', title: 'Equipe', detail: settings.teamMode === 'solo' ? 'Só eu atendo' : `${activePros} ${activePros === 1 ? 'profissional ativa' : 'profissionais ativas'}` },
    { href: '/configuracoes/aparencia', icon: 'droplet', title: 'Aparência', detail: `Modo ${THEME_LABEL[settings.themeMode].toLowerCase()} · texto ${settings.textScale === 1 ? 'normal' : settings.textScale < 1 ? 'menor' : 'maior'}` },
    {
      href: '/configuracoes/agenda',
      icon: 'clock',
      title: 'Agenda',
      detail: `${settings.openingTime} às ${settings.closingTime} · ${settings.workingWeekdays.map((d) => WEEKDAYS[d]).join(', ')}`,
    },
    { href: '/configuracoes/agendamento-online', icon: 'link', title: 'Agendamento pelo link', detail: settings.bookingEnabled ? 'Ligado · clientes marcam sozinhas' : 'Clientes marcam sozinhas pelo WhatsApp' },
    { href: '/configuracoes/mensagens', icon: 'message-circle', title: 'Mensagens de WhatsApp', detail: settings.pixKey ? 'Textos e chave Pix' : 'Textos de lembrete, confirmação e pagamento' },
    { href: '/bloqueios', icon: 'slash', title: 'Bloqueios de horário', detail: blocks ? `${blocks} ${blocks === 1 ? 'bloqueio marcado' : 'bloqueios marcados'}` : 'Folgas, almoço, cursos' },
    { href: '/configuracoes/acessos', icon: 'shield', title: 'Acessos e permissões', detail: `${plan.used} de ${plan.seats} ${plan.seats === 1 ? 'acesso' : 'acessos'} · quem vê agenda e financeiro` },
    { href: '/configuracoes/plano', icon: 'credit-card', title: 'Plano', detail: `${planLabel[plan.plan]} · ${plan.seats} ${plan.seats === 1 ? 'pessoa' : 'pessoas'}` },
    { href: '/configuracoes/seguranca', icon: 'lock', title: 'Conta e segurança', detail: 'Trocar senha, sair' },
    { href: '/configuracoes/privacidade', icon: 'file-text', title: 'Privacidade e termos', detail: 'LGPD: termos, seus dados e pedidos de exclusão' },
  ];
  // Quem não é dona só mexe na própria conta e nos próprios bloqueios.
  const items = me.isOwner ? all : all.filter((it) => it.href === '/configuracoes/seguranca' || it.href === '/configuracoes/privacidade' || it.href === '/bloqueios');
  return (
    <Screen>
      <Card style={{ gap: 8, backgroundColor: colors.sand, borderColor: colors.sand }}>
        <Text variant="caption">Como aparece no app</Text>
        <Brand />
      </Card>
      {!me.isOwner ? (
        <Text variant="caption">As configurações do salão (loja, equipe, aparência, agenda e plano) ficam com a dona da conta.</Text>
      ) : null}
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
