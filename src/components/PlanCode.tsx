import { useState } from 'react';
import { View } from 'react-native';

import { Banner, Button, Card, Field, Input, Text } from './ui';
import { friendlyError, PLAN_WARNING_DAYS, useDb } from '@/data/store';
import { dateKeyOf, mediumDate, money } from '@/lib/format';
import { formatCode, planLabel, planPrice } from '@/lib/plans';
import { colors } from '@/lib/theme';

/** Resumo do plano da loja: tipo, vagas usadas e até quando vale. */
export function PlanSummary() {
  const { plan, cloud, appConfig } = useDb();
  // mediumDate já termina com ponto ("16 de jan."); tira para não ficar "jan..".
  const until = plan.paidUntil ? mediumDate(dateKeyOf(plan.paidUntil)).replace(/\.$/, '') : null;
  const left = plan.daysLeft ?? 0;
  return (
    <Card style={{ gap: 6, backgroundColor: colors.sand, borderColor: colors.sand }}>
      <Text variant="caption">Plano atual</Text>
      <Text variant="heading">
        {planLabel[plan.plan]} · {plan.seats} {plan.seats === 1 ? 'pessoa' : 'pessoas'}
      </Text>
      <Text variant="small">
        {plan.used} de {plan.seats} {plan.seats === 1 ? 'acesso em uso' : 'acessos em uso'} · valor de referência {money(planPrice(plan.plan, plan.seats, appConfig.prices))}/mês
      </Text>
      {!cloud ? (
        <Text variant="small">Na demonstração o plano não vence.</Text>
      ) : plan.suspended ? (
        <Text variant="label" style={{ color: colors.clay }}>Acesso suspenso.</Text>
      ) : plan.expired ? (
        <Text variant="label" style={{ color: colors.clay }}>{until ? `Venceu em ${until}.` : 'Ainda sem código ativado.'}</Text>
      ) : (
        <Text variant="label" style={{ color: left <= PLAN_WARNING_DAYS ? colors.amber : colors.sage }}>
          {plan.trial ? 'Teste grátis até ' : 'Vale até '}{until}
          {left <= PLAN_WARNING_DAYS ? ` (${left === 1 ? 'falta 1 dia' : `faltam ${left} dias`})` : ''}.
        </Text>
      )}
    </Card>
  );
}

/** Campo para digitar o código recebido depois do pagamento. */
export function RedeemCodeForm({ onDone }: { onDone?: () => void }) {
  const { redeemCode, cloud } = useDb();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [loading, setLoading] = useState(false);

  async function submit() {
    setError(null);
    setOk(false);
    setLoading(true);
    try {
      await redeemCode(code);
      setOk(true);
      setCode('');
      onDone?.();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={{ gap: 12 }}>
      {ok ? <Banner tone="sage" title="Código ativado. O plano já foi atualizado." /> : null}
      {error ? <Banner title={error} /> : null}
      <Field label="Código de ativação" hint="Você recebe o código depois de pagar o plano. Serve para renovar ou para aumentar o número de pessoas.">
        <Input
          value={code}
          onChangeText={(v) => setCode(formatCode(v))}
          placeholder="ABCD-EFGH"
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={9}
          editable={cloud && !loading}
          onSubmitEditing={submit}
        />
      </Field>
      <Button label={loading ? 'Ativando…' : 'Ativar código'} icon="key" onPress={submit} loading={loading} disabled={!cloud || code.replace('-', '').length !== 8} />
      {!cloud ? <Text variant="caption">Na demonstração não dá para ativar códigos.</Text> : null}
    </View>
  );
}
