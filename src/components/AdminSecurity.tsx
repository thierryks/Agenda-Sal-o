import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import { AppState, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { friendlyError, useDb } from '@/data/store';
import { dateKeyOf, mediumDate, time } from '@/lib/format';
import { deviceName, newLogins, securityLabel } from '@/lib/security';
import { colors } from '@/lib/theme';
import type { SecurityEvent } from '@/lib/types';
import { Banner, Button, Card, CardHeader, ConfirmDialog, Icon, Text } from './ui';

const when = (iso: string) => `${mediumDate(dateKeyOf(iso))} às ${time(iso)}`;
const CHECK_MS = 5 * 60_000;

/** Aba Segurança do painel: quem entrou e o que foi feito. */
export function AdminSecurity() {
  const { admin } = useDb();
  const [events, setEvents] = useState<SecurityEvent[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    admin
      .security()
      .then((e) => alive && setEvents(e))
      .catch((err) => alive && setError(friendlyError(err)));
    return () => {
      alive = false;
    };
  }, [admin]);

  return (
    <Card style={{ gap: 12 }}>
      <CardHeader title="Registro de segurança" />
      <Text variant="small">Entradas na conta do administrador e ações feitas no painel nos últimos 6 meses. Aparecem as 100 mais recentes.</Text>
      {error ? <Banner title={error} /> : null}
      {!events && !error ? <Text variant="small">Carregando…</Text> : null}
      {events?.length === 0 ? <Text variant="small">Nada registrado ainda.</Text> : null}
      {events?.map((e) => {
        const login = e.kind === 'admin_login';
        const alert = e.kind === 'code_locked' || e.kind === 'admin_added';
        return (
          <View key={e.id} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
            <Icon name={login ? 'log-in' : alert ? 'alert-triangle' : 'activity'} size={16} color={alert ? colors.clay : colors.muted} />
            <View style={{ flex: 1 }}>
              <Text variant="label">{securityLabel(e.kind)}{e.detail ? `: ${e.detail}` : ''}</Text>
              <Text variant="caption">
                {when(e.createdAt)}{login ? ` · ${deviceName(e.device)}${e.ip ? ` · conexão ${e.ip}` : ''}${e.mine ? ' · este aparelho' : ''}` : ''}
              </Text>
            </View>
          </View>
        );
      })}
    </Card>
  );
}

/**
 * Aviso, em qualquer tela, de que alguém entrou na conta do administrador em outro aparelho.
 * A confirmação vale só para este aparelho: quem entrou não consegue esconder o aviso dos outros.
 */
export function AdminLoginAlert() {
  const insets = useSafeAreaInsets();
  const { admin, session, signOutEverywhere } = useDb();
  const [logins, setLogins] = useState<SecurityEvent[]>([]);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = `lmbeauty:admin-logins-seen:${session?.userId ?? ''}`;

  const check = useCallback(async () => {
    const events = await admin.security();
    let seenAt = await AsyncStorage.getItem(key);
    if (!seenAt) {
      // Primeira vez neste aparelho: avisa só do que acontecer a partir de agora.
      seenAt = events[0]?.createdAt ?? new Date().toISOString();
      await AsyncStorage.setItem(key, seenAt);
    }
    return newLogins(events, seenAt);
  }, [admin, key]);

  useEffect(() => {
    let alive = true;
    // Sem internet, ou antes da migração do banco, só não mostra o aviso.
    const run = () => void check().then((l) => alive && setLogins(l)).catch(() => {});
    run();
    const timer = setInterval(run, CHECK_MS);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && run());
    return () => {
      alive = false;
      clearInterval(timer);
      sub.remove();
    };
  }, [check]);

  const last = logins[0];
  if (!last) return null;
  return (
    <>
      <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, top: insets.top + 8, paddingHorizontal: 12, alignItems: 'center' }}>
        <View accessibilityRole="alert" style={{ width: '100%', maxWidth: 696, backgroundColor: colors.claySoft, borderRadius: 14, borderWidth: 1, borderColor: colors.clay, padding: 14, gap: 8 }}>
          <Text variant="label">Entraram na sua conta de administrador em outro aparelho</Text>
          <Text variant="small" style={{ color: colors.ink }}>
            {deviceName(last.device)}, {when(last.createdAt)}.{logins.length > 1 ? ` E mais ${logins.length - 1} ${logins.length === 2 ? 'entrada' : 'entradas'} antes dessa.` : ''} Foi você?
          </Text>
          {error ? <Text variant="small" style={{ color: colors.clay }}>{error}</Text> : null}
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Button
              label="Fui eu"
              size="sm"
              onPress={() => {
                setLogins([]);
                void AsyncStorage.setItem(key, last.createdAt).catch(() => {});
              }}
            />
            <Button label="Não fui eu" size="sm" variant="secondary" onPress={() => setAsking(true)} />
          </View>
        </View>
      </View>
      <ConfirmDialog
        visible={asking}
        title="Desconectar todos os aparelhos?"
        description="Este também sai. Depois, na tela de entrada, toque em Esqueci minha senha e crie uma senha nova. O outro aparelho pode levar até 1 hora para perder o acesso."
        confirmLabel="Desconectar todos"
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          signOutEverywhere().catch((err) => setError(friendlyError(err, 'Não foi possível desconectar agora. Tente de novo.')));
        }}
      />
    </>
  );
}
