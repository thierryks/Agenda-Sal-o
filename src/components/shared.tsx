import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PLAN_WARNING_DAYS, useDb } from '@/data/store';
import { duration, initials, mediumDate, money, dateKeyOf, time } from '@/lib/format';
import { occupiesSchedule, signalState } from '@/lib/rules';
import { colors, fonts, fs } from '@/lib/theme';
import type { Appointment } from '@/lib/types';
import { Brand, Icon, Screen, StatusBadge, Text } from './ui';
import { openScreen } from '@/lib/nav';

/** Tela de aba: barra com a marca no topo e conteúdo rolável. */
export function TabScreen({ children, overlay }: { children: ReactNode; overlay?: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { settings, syncError, clearSyncError, plan, me, session, signOut, onlineBookingsNotice, clearOnlineBookingsNotice } = useDb();
  // No teste grátis o aviso fica sempre, para a dona lembrar de assinar.
  const warn = me.isOwner && plan.daysLeft !== undefined && !plan.expired && (plan.trial || plan.daysLeft <= PLAN_WARNING_DAYS);
  const left = plan.daysLeft === 1 ? 'falta 1 dia' : plan.daysLeft === 0 ? 'acaba hoje' : `faltam ${plan.daysLeft} dias`;
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={{ paddingTop: insets.top, backgroundColor: colors.background, borderBottomWidth: 1, borderBottomColor: colors.line }}>
        <View style={{ height: 60, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, width: '100%', maxWidth: 720, alignSelf: 'center' }}>
          <Pressable onPress={() => router.navigate('/')} accessibilityLabel="Início" style={{ flex: 1 }}>
            <Brand compact />
          </Pressable>
          <Pressable onPress={() => router.navigate('/mais')} accessibilityLabel="Conta e configurações">
            <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.brown, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontFamily: fonts.display, color: colors.background, fontSize: fs(13), letterSpacing: 1 }}>{initials((me.isOwner ? settings.ownerName : me.name) || settings.ownerName)}</Text>
            </View>
          </Pressable>
        </View>
      </View>
      {syncError ? (
        <Pressable onPress={clearSyncError} accessibilityRole="button" accessibilityLabel={`${syncError} Toque para fechar.`} style={{ backgroundColor: colors.claySoft, paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <Icon name="cloud-off" size={16} color={colors.clay} />
          <Text variant="small" style={{ flex: 1, color: colors.ink }}>{syncError}</Text>
          <Icon name="x" size={16} color={colors.clay} />
        </Pressable>
      ) : null}
      {onlineBookingsNotice > 0 ? (
        <Pressable
          onPress={() => {
            clearOnlineBookingsNotice();
            router.navigate('/agenda');
          }}
          accessibilityRole="button"
          style={{ backgroundColor: colors.sageSoft, paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', gap: 10, alignItems: 'center' }}
        >
          <Icon name="calendar" size={16} color={colors.sage} />
          <Text variant="small" style={{ flex: 1, color: colors.ink }}>
            {onlineBookingsNotice === 1 ? 'Uma cliente marcou um horário pelo link.' : `${onlineBookingsNotice} horários novos marcados pelo link.`} Toque para ver na agenda.
          </Text>
          <Icon name="chevron-right" size={16} color={colors.sage} />
        </Pressable>
      ) : null}
      {session?.demoFromAdmin ? (
        <Pressable onPress={() => signOut().then(() => setTimeout(() => openScreen('/admin'), 80))} accessibilityRole="button" style={{ backgroundColor: colors.sand, paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <Icon name="eye" size={16} color={colors.brown} />
          <Text variant="small" style={{ flex: 1, color: colors.ink }}>Demonstração com dados fictícios. Nada aqui é salvo. Toque para voltar ao painel.</Text>
          <Icon name="x" size={16} color={colors.brown} />
        </Pressable>
      ) : null}
      {warn ? (
        <Pressable onPress={() => router.navigate('/configuracoes/plano')} accessibilityRole="button" style={{ backgroundColor: colors.amberSoft, paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <Icon name="clock" size={16} color={colors.amber} />
          <Text variant="small" style={{ flex: 1, color: colors.ink }}>
            {plan.trial ? `Teste grátis: ${left}. Toque para ver como assinar e manter seus dados.` : plan.daysLeft === 1 ? 'Seu plano vence amanhã.' : plan.daysLeft === 0 ? 'Seu plano vence hoje.' : `Seu plano vence em ${plan.daysLeft} dias.`} {plan.trial ? '' : 'Toque para renovar com um código.'}
          </Text>
          <Icon name="chevron-right" size={16} color={colors.amber} />
        </Pressable>
      ) : null}
      <Screen padBottom={overlay ? 96 : 32}>{children}</Screen>
      {overlay}
    </View>
  );
}

export function openAppointment(id: string) {
  openScreen({ pathname: '/agendamento/[id]', params: { id } });
}

export function AppointmentRow({ a, showDate, showProfessional }: { a: Appointment; showDate?: boolean; showProfessional?: boolean }) {
  const { scoped, settings } = useDb();
  const inactive = !occupiesSchedule(a.status);
  // Na equipe, cada profissional tem uma cor na agenda.
  const proColor = settings.teamMode === 'team' ? scoped.professionals.find((p) => p.id === a.professionalId)?.color : undefined;
  const minutes = Math.round((new Date(a.endAt).getTime() - new Date(a.startAt).getTime()) / 60000);
  return (
    <Pressable
      onPress={() => openAppointment(a.id)}
      accessibilityRole="button"
      accessibilityLabel={`Ver agendamento de ${a.clientName} às ${time(a.startAt)}`}
      style={({ pressed }) => ({ flexDirection: 'row', gap: 12, paddingVertical: 12, alignItems: 'flex-start', opacity: pressed ? 0.7 : 1 })}
    >
      {proColor ? <View style={{ width: 3, alignSelf: 'stretch', borderRadius: 2, backgroundColor: proColor, marginRight: -4 }} /> : null}
      <View style={{ width: showDate ? 84 : 52 }}>
        {showDate ? <Text variant="caption" style={{ color: colors.ink }}>{mediumDate(dateKeyOf(a.startAt))}</Text> : null}
        <Text style={{ fontFamily: fonts.sansSemibold, fontSize: fs(showDate ? 14 : 17), color: inactive ? colors.muted : colors.brown, textDecorationLine: inactive ? 'line-through' : 'none' }}>{time(a.startAt)}</Text>
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <Text variant="label" numberOfLines={1}>{a.clientName}</Text>
        <Text variant="small" numberOfLines={1}>
          {a.serviceName} · {duration(minutes)} · {money(a.priceInCents)}
        </Text>
        {showProfessional ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {proColor ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: proColor }} /> : null}
            <Text variant="caption" numberOfLines={1}>{a.professionalName}</Text>
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
          <StatusBadge status={a.status} />
          {signalState(a) === 'pending' && a.status !== 'signal_pending' ? <Text variant="caption" style={{ color: colors.amber, alignSelf: 'center' }}>Sinal pendente</Text> : null}
        </View>
      </View>
      <View style={{ paddingTop: 4 }}>
        <Icon name="chevron-right" />
      </View>
    </Pressable>
  );
}

export function AppointmentList({ items, empty, showDate }: { items: Appointment[]; empty: string; showDate?: boolean }) {
  if (items.length === 0) {
    return (
      <View style={{ borderWidth: 1, borderStyle: 'dashed', borderColor: colors.sandStrong, borderRadius: 12, padding: 14 }}>
        <Text variant="small">{empty}</Text>
      </View>
    );
  }
  return (
    <View style={{ backgroundColor: colors.surface, borderRadius: 14, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 14 }}>
      {items.map((a, i) => (
        <View key={a.id} style={i > 0 ? { borderTopWidth: 1, borderTopColor: colors.line } : undefined}>
          <AppointmentRow a={a} showDate={showDate} />
        </View>
      ))}
    </View>
  );
}
