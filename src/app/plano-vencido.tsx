import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PlanActivation } from '@/components/PlanCheckout';
import { PlanSummary } from '@/components/PlanCode';
import { SellerContact } from '@/components/PlanCodeHelp';
import { Button, Logo, Text } from '@/components/ui';
import { useDb } from '@/data/store';
import { colors, fs } from '@/lib/theme';

/** Aparece no lugar da agenda quando o plano venceu ou ainda não foi ativado. */
export default function PlanExpiredScreen() {
  const { me, signOut, plan, appConfig } = useDb();
  const pay = appConfig.payEnabled;
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled">
        <View style={{ width: '100%', maxWidth: 400, alignSelf: 'center', gap: 18 }}>
          <View style={{ alignItems: 'center' }}>
            <Logo size={64} />
          </View>
          <View>
            <Text variant="display" style={{ fontSize: fs(22) }}>{plan.suspended ? 'Acesso suspenso' : plan.trial ? 'O teste grátis acabou' : plan.paidUntil ? 'O plano venceu' : pay ? 'Escolha o seu plano' : 'Ative o seu plano'}</Text>
            <Text variant="small" style={{ marginTop: 4 }}>
              {plan.suspended
                ? me.isOwner
                  ? 'Seus dados continuam guardados. O acesso deste salão foi suspenso. Fale com quem te passou o código de ativação para liberar de novo.'
                  : 'Seus dados continuam guardados. O acesso deste salão foi suspenso. Fale com a dona do salão.'
                : plan.trial
                  ? me.isOwner
                    ? pay
                      ? 'Tudo o que você cadastrou continua guardado. Assine para continuar de onde parou.'
                      : 'Tudo o que você cadastrou continua guardado. Assine e digite o código de ativação para continuar de onde parou.'
                    : 'Seus dados continuam guardados. Peça para a dona do salão assinar o plano.'
                : me.isOwner
                ? pay
                  ? plan.paidUntil
                    ? 'Seus dados continuam guardados. Renove o plano para voltar a usar a agenda.'
                    : 'A agenda abre assim que o pagamento for confirmado.'
                  : 'Seus dados continuam guardados. Digite um código de ativação para voltar a usar a agenda.'
                : 'Seus dados continuam guardados. Peça para a dona do salão renovar o plano.'}
            </Text>
          </View>
          {pay && !plan.paidUntil && !plan.suspended ? null : <PlanSummary />}
          {me.isOwner && !plan.suspended ? (
            <PlanActivation />
          ) : me.isOwner && plan.suspended ? (
            <SellerContact />
          ) : null}
          <Button label="Sair" variant="ghost" onPress={signOut} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
