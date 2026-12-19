import { Stack, useLocalSearchParams } from 'expo-router';

import { useLegalInfo } from '@/components/Legal';
import { LegalPage } from '@/components/LegalPage';
import { privacyPolicy, termsOfUse } from '@/lib/legal';

/** /legal/termos e /legal/privacidade. Rota com parâmetro para nunca virar destino de redirecionamento. */
export default function LegalScreen() {
  const { doc } = useLocalSearchParams<{ doc: string }>();
  const info = useLegalInfo();
  const d = doc === 'privacidade' ? privacyPolicy(info) : termsOfUse(info);
  return (
    <>
      <Stack.Screen options={{ title: d.title }} />
      <LegalPage doc={d} />
    </>
  );
}
