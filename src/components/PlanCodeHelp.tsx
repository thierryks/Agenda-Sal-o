import { View } from 'react-native';

import { Icon, Text } from './ui';
import { colors } from '@/lib/theme';

/** Como funciona a renovação por código, sem pagamento dentro do app. */
export function PlanCodeHelp() {
  const steps = ['Combine o plano e pague por Pix ou transferência.', 'Você recebe um código de 8 letras e números.', 'Digite o código aqui. A validade soma com o que ainda falta.'];
  return (
    <View style={{ gap: 8 }}>
      <Text variant="label">Como renovar</Text>
      {steps.map((s, i) => (
        <View key={s} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
          <Icon name={i === 2 ? 'key' : i === 1 ? 'message-circle' : 'dollar-sign'} size={15} color={colors.goldInk} />
          <Text variant="small" style={{ flex: 1 }}>{s}</Text>
        </View>
      ))}
    </View>
  );
}
