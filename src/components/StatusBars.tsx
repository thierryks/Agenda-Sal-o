import { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { friendlyError, useDb } from '@/data/store';
import { colors } from '@/lib/theme';
import { Button, Icon, Logo, Text } from './ui';

/** Avisos que valem em qualquer tela: alteração que não foi salva, sem internet, entrou em outro salão. */
export function StatusBars() {
  const insets = useSafeAreaInsets();
  const { syncError, clearSyncError, notice, clearNotice } = useDb();
  const text = syncError ?? notice;
  if (!text) return null;
  const color = syncError ? colors.clay : colors.sage;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + 72, paddingHorizontal: 12, alignItems: 'center' }}>
      <Pressable
        onPress={syncError ? clearSyncError : clearNotice}
        accessibilityRole="alert"
        accessibilityLabel={`${text} Toque para fechar.`}
        style={{ width: '100%', maxWidth: 696, backgroundColor: syncError ? colors.claySoft : colors.sageSoft, borderRadius: 14, borderWidth: 1, borderColor: color, paddingHorizontal: 14, paddingVertical: 12, flexDirection: 'row', gap: 10, alignItems: 'center' }}
      >
        <Icon name={syncError ? 'cloud-off' : 'check-circle'} size={18} color={color} />
        <Text variant="small" style={{ flex: 1, color: colors.ink }}>{text}</Text>
        <Icon name="x" size={16} color={color} />
      </Pressable>
    </View>
  );
}

/** Conta aberta, mas nenhum dado do salão neste aparelho ainda. */
export function NoData() {
  const { refresh, signOut, syncError } = useDb();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const message = error ?? syncError;
  const retry = async () => {
    setBusy(true);
    setError(null);
    await refresh().catch((err) => setError(friendlyError(err)));
    setBusy(false);
  };
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background, gap: 14, padding: 24 }}>
      <Logo size={56} />
      {message ? (
        <>
          <Text variant="heading" style={{ textAlign: 'center' }}>Não deu para baixar a sua agenda</Text>
          <Text variant="small" style={{ textAlign: 'center' }}>Este aparelho ainda não tem uma cópia dos dados. Confira a internet e tente de novo.</Text>
          <Button label="Tentar de novo" icon="refresh-cw" onPress={retry} loading={busy} />
          <Button label="Sair da conta" variant="ghost" onPress={signOut} />
        </>
      ) : (
        <ActivityIndicator color={colors.goldInk} />
      )}
    </View>
  );
}
