import { Linking, View } from 'react-native';

import { Button, Card, Icon, Text } from './ui';
import { useDb } from '@/data/store';
import { colors } from '@/lib/theme';

/** Como funciona a renovação por código, sem pagamento dentro do app. */
export function PlanCodeHelp() {
  const { plan, appConfig } = useDb();
  const steps = [
    'Combine o plano e pague por Pix ou transferência.',
    'Você recebe um código de 8 letras e números.',
    plan.trial ? 'Digite o código aqui. Tudo o que você cadastrou no teste continua.' : 'Digite o código aqui. A validade soma com o que ainda falta.',
  ];
  return (
    <View style={{ gap: 8 }}>
      <Text variant="label">{plan.trial ? 'Como assinar' : 'Como renovar'}</Text>
      {steps.map((s, i) => (
        <View key={s} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
          <Icon name={i === 2 ? 'key' : i === 1 ? 'message-circle' : 'dollar-sign'} size={15} color={colors.goldInk} />
          <Text variant="small" style={{ flex: 1 }}>{s}</Text>
        </View>
      ))}
      {appConfig.paymentInfo || appConfig.sellerWhatsapp ? <SellerContact /> : null}
    </View>
  );
}

/** Dados de pagamento e botão do WhatsApp de quem vende o sistema (painel do administrador). */
export function SellerContact() {
  const { appConfig, settings, plan } = useDb();
  const who = appConfig.sellerName.trim();
  if (!appConfig.paymentInfo && !appConfig.sellerWhatsapp) return null;
  const store = settings.storeName.trim();
  const text = plan.suspended
    ? `Olá! O acesso do salão${store ? ` ${store}` : ''} na Agenda de Salão está suspenso. Pode me ajudar?`
    : plan.trial
      ? `Olá! Estou testando a Agenda de Salão${store ? ` no ${store}` : ''} e quero assinar.`
      : `Olá! Quero renovar o plano da Agenda de Salão${store ? ` do ${store}` : ''}.`;
  return (
    <Card style={{ gap: 8, marginTop: 4 }}>
      {who ? <Text variant="caption">Fale com {who}</Text> : null}
      {appConfig.paymentInfo ? <Text variant="small" selectable>{appConfig.paymentInfo}</Text> : null}
      {appConfig.sellerWhatsapp ? (
        <Button
          label="Chamar no WhatsApp"
          icon="message-circle"
          variant="secondary"
          onPress={() => Linking.openURL(`https://wa.me/${appConfig.sellerWhatsapp}?text=${encodeURIComponent(text)}`)}
        />
      ) : null}
    </Card>
  );
}
