import { router } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LegalDocView } from './Legal';
import { Button } from './ui';
import type { LegalDoc } from '@/lib/legal';
import { colors } from '@/lib/theme';

/** Página de leitura de um documento legal. Abre com ou sem login. */
export function LegalPage({ doc }: { doc: LegalDoc }) {
  const insets = useSafeAreaInsets();
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 32 }}>
      <View style={{ width: '100%', maxWidth: 720, alignSelf: 'center', gap: 24 }}>
        <LegalDocView doc={doc} />
        <Button label="Voltar" variant="secondary" icon="arrow-left" onPress={back} />
      </View>
    </ScrollView>
  );
}
