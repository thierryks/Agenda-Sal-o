import * as Linking from 'expo-linking';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, View } from 'react-native';

import { PlanCodeHelp, SellerContact } from './PlanCodeHelp';
import { RedeemCodeForm } from './PlanCode';
import { PlanPicker } from './PlanPicker';
import { Banner, Button, Card, CardHeader, ChipGroup, ConfirmDialog, Field, Input, Text } from './ui';
import { friendlyError, useDb, useNow } from '@/data/store';
import { dateKeyOf, mediumDate, money } from '@/lib/format';
import { activeSubscription, cycleLabel, cycleMonths, cyclePrice, cycleSaving, CYCLES, payMethodLabel, paymentStatusLabel, planLabel, waitingOrder } from '@/lib/plans';
import { colors } from '@/lib/theme';
import type { Billing, PayMethod, PlanCycle, PlanId, PlanOrder } from '@/lib/types';

/** De quanto em quanto tempo a tela confere um pagamento que está esperando, e quantas vezes. */
const CHECK_MS = 15_000;
const CHECK_TIMES = 20;

function openCheckout(url: string) {
  // No navegador abre na mesma aba: uma aba nova aberta depois da espera seria bloqueada.
  if (Platform.OS === 'web') window.location.assign(url);
  else Linking.openURL(url);
}

const people = (n: number) => `${n} ${n === 1 ? 'pessoa' : 'pessoas'}`;
const describe = (o: PlanOrder) => `${planLabel[o.plan]} · ${people(o.seats)} · ${money(o.amountInCents)}${o.recurring ? '/mês' : ` por ${cycleLabel[o.cycle]}`} · ${payMethodLabel[o.method]}`;

/** Como ativar ou renovar o plano: pagamento pelo app (se estiver ligado) e código de ativação. */
export function PlanActivation() {
  const { appConfig, cloud } = useDb();
  const [showCode, setShowCode] = useState(false);
  if (!appConfig.payEnabled || !cloud) {
    return (
      <>
        <RedeemCodeForm />
        <PlanCodeHelp />
      </>
    );
  }
  return (
    <>
      <PlanCheckout />
      {showCode ? <RedeemCodeForm /> : <Button label="Tenho um código de ativação" icon="key" variant="link" onPress={() => setShowCode(true)} />}
      <SellerContact />
    </>
  );
}

function PlanCheckout() {
  const { billing, plan } = useDb();
  const now = useNow();
  const [data, setData] = useState<Billing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [skipped, setSkipped] = useState<string | null>(null);
  const [trial, setTrial] = useState(false);
  const [busy, setBusy] = useState<'check' | 'cancel' | 'trial' | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const load = useCallback(() => billing.load().then(setData), [billing]);
  useEffect(() => {
    let alive = true;
    billing.load().then((d) => alive && setData(d)).catch((err) => alive && setError(friendlyError(err)));
    billing.trialAvailable().then((ok) => alive && setTrial(ok)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [billing]);

  const waiting = data ? waitingOrder(data, now) : undefined;
  const subscription = data ? activeSubscription(data) : undefined;
  const held = data?.payments.find((p) => p.held);
  const waitingId = waiting?.id;

  // Enquanto espera: confere ao abrir, ao voltar para o app e de tempos em tempos.
  const checking = useRef(false);
  const check = useCallback(
    async (orderId: string) => {
      if (checking.current) return;
      checking.current = true;
      try {
        await billing.check(orderId);
        await load();
      } finally {
        checking.current = false;
      }
    },
    [billing, load],
  );
  useEffect(() => {
    if (!waitingId) return;
    let left = CHECK_TIMES;
    const quiet = () => check(waitingId).catch(() => {});
    quiet();
    const timer = setInterval(() => {
      if (left-- > 0) quiet();
      else clearInterval(timer);
    }, CHECK_MS);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') quiet();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [waitingId, check]);

  async function run(kind: 'check' | 'cancel' | 'trial', task: () => Promise<unknown>) {
    setError(null);
    setBusy(kind);
    try {
      await task();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(null);
    }
  }

  if (!data) return error ? <Banner title={error} /> : <Text variant="small">Carregando o pagamento…</Text>;

  return (
    <View style={{ gap: 14 }}>
      {error ? <Banner title={error} /> : null}
      {held ? (
        <Banner tone="amber" title="Recebemos um pagamento que ainda não liberou o plano.">
          <View style={{ gap: 8 }}>
            <Text variant="small">
              {held.held === 'seats' ? 'O salão tem mais pessoas com acesso ou convidadas do que o plano pago. Tire alguém em Acessos e permissões e confira de novo, ou fale com o suporte.' : 'O valor recebido é menor que o do plano. Fale com o suporte.'}
            </Text>
            {held.held === 'seats' ? <Button label="Conferir de novo" size="sm" variant="secondary" loading={busy === 'check'} onPress={() => run('check', () => check(held.orderId))} /> : null}
          </View>
        </Banner>
      ) : null}

      {waiting && !held && waiting.id !== skipped ? (
        <Card style={{ gap: 10 }}>
          <CardHeader title="Aguardando o pagamento" />
          <Text variant="small">{describe(waiting)}</Text>
          <Text variant="small">
            {waiting.status === 'active'
              ? 'A assinatura foi autorizada. A primeira cobrança pode levar até 1 hora, e o plano abre sozinho depois dela.'
              : `Assim que o Mercado Pago confirmar, o plano abre sozinho.${waiting.method === 'pix' ? ' O Pix costuma levar poucos segundos.' : ''}`}
          </Text>
          {waiting.checkoutUrl && waiting.status === 'pending' ? <Button label="Abrir a página de pagamento" icon="external-link" onPress={() => openCheckout(waiting.checkoutUrl!)} /> : null}
          <Button label="Já paguei, conferir" icon="refresh-cw" variant="secondary" loading={busy === 'check'} onPress={() => run('check', () => check(waiting.id))} />
          {waiting.status === 'pending' ? <Button label="Escolher outro plano ou forma" variant="link" size="sm" onPress={() => setSkipped(waiting.id)} /> : null}
        </Card>
      ) : subscription ? null : (
        <CheckoutForm />
      )}

      {subscription ? (
        <Card style={{ gap: 10 }}>
          <CardHeader title="Assinatura no cartão" />
          <Text variant="small">{describe(subscription)}</Text>
          <Text variant="small">
            {subscription.status === 'paused'
              ? 'A cobrança está pausada no Mercado Pago. Cancele para escolher outra forma de pagar.'
              : 'Renova sozinha todo mês. Para mudar de plano, cancele esta assinatura e escolha outro plano.'}
          </Text>
          <Button label="Cancelar assinatura" variant="ghost" loading={busy === 'cancel'} onPress={() => setCancelling(true)} />
        </Card>
      ) : null}

      {trial && !plan.paidUntil ? <Button label="Prefiro começar pelo teste grátis" variant="link" loading={busy === 'trial'} onPress={() => run('trial', billing.startTrial)} /> : null}

      {data.payments.length ? (
        <Card style={{ gap: 10 }}>
          <CardHeader title="Pagamentos" />
          {data.payments.map((p) => (
            <View key={p.id} style={{ flexDirection: 'row', gap: 8 }}>
              <Text variant="small" style={{ flex: 1 }}>{mediumDate(dateKeyOf(p.createdAt))}</Text>
              <Text variant="small">{money(p.amountInCents)}</Text>
              <Text variant="label" style={{ color: p.credited ? colors.sage : colors.muted }}>{paymentStatusLabel(p)}</Text>
            </View>
          ))}
        </Card>
      ) : null}

      <ConfirmDialog
        visible={cancelling}
        title="Cancelar a assinatura?"
        description="O cartão não será mais cobrado. O plano continua valendo até o fim do período já pago."
        confirmLabel="Cancelar assinatura"
        danger
        onCancel={() => setCancelling(false)}
        onConfirm={() => {
          setCancelling(false);
          if (subscription) run('cancel', () => billing.cancel(subscription.id).then(load));
        }}
      />
    </View>
  );
}

function CheckoutForm() {
  const { appConfig, billing, plan: current, session } = useDb();
  const minSeats = Math.max(2, current.used);
  // Quem está no teste ou sem plano começa pelo menor plano em que a equipe cabe.
  const start: PlanId = current.used > 1 ? 'equipe' : current.trial || !current.paidUntil ? 'individual' : current.plan;
  const [plan, setPlan] = useState<PlanId>(start);
  const [seats, setSeats] = useState(start === 'equipe' ? Math.max(minSeats, current.seats) : 1);
  const [cycle, setCycle] = useState<PlanCycle>('month');
  const [method, setMethod] = useState<PayMethod>(appConfig.payPix ? 'pix' : 'card');
  const [email, setEmail] = useState(session?.email ?? '');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const n = plan === 'individual' ? 1 : Math.max(minSeats, seats);
  const price = cyclePrice(plan, n, cycle, appConfig);
  const saving = cycleSaving(plan, n, cycle, appConfig);
  const cycleOption = (value: PlanCycle) => {
    const off = Math.floor((cycleSaving(plan, n, value, appConfig) * 100) / Math.max(1, cyclePrice(plan, n, 'month', appConfig) * cycleMonths[value]));
    return { value, label: off > 0 ? `${cycleLabel[value]} (−${off}%)` : cycleLabel[value] };
  };
  const recurring = method === 'card' && cycle === 'month';
  const tooMany = plan === 'individual' && current.used > 1;
  const changing = !current.trial && !current.expired && (plan !== current.plan || n !== current.seats);

  async function pay() {
    setError(null);
    if (recurring && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Confira o e-mail da sua conta do Mercado Pago.');
      return;
    }
    setLoading(true);
    try {
      const { url } = await billing.start({ plan, seats: n, cycle, method, email: recurring ? email.trim() : undefined });
      openCheckout(url);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setLoading(false);
    }
  }

  if (!appConfig.payPix && !appConfig.payCard) return <Text variant="small">Nenhuma forma de pagamento está disponível agora.</Text>;

  return (
    <View style={{ gap: 14 }}>
      <Field label="Pagar por">
        <ChipGroup wrap options={CYCLES.map(cycleOption)} value={cycle} onChange={setCycle} />
      </Field>
      {cycle !== 'month' ? (
        <Text variant="small">
          Sai por {money(Math.round(price / cycleMonths[cycle]))} por mês.{saving > 0 ? ` Você economiza ${money(saving)} em relação a pagar mês a mês.` : ''}
        </Text>
      ) : null}
      <PlanPicker
        plan={plan}
        seats={plan === 'individual' ? 1 : n}
        minSeats={minSeats}
        cycle={cycle}
        onChange={(p, s) => {
          setPlan(p);
          setSeats(s);
        }}
      />
      {tooMany ? <Text variant="caption" style={{ color: colors.clay }}>O salão tem {people(current.used)} com acesso ou convidadas. Para o Individual, tire as outras antes.</Text> : null}
      {appConfig.payPix && appConfig.payCard ? (
        <Field label="Forma de pagamento">
          <ChipGroup options={[{ value: 'pix', label: 'Pix' }, { value: 'card', label: 'Cartão de crédito' }]} value={method} onChange={setMethod} />
        </Field>
      ) : null}
      <Text variant="small">
        {recurring
          ? `O cartão é cobrado em ${money(price)} todo mês, até você cancelar aqui no app.`
          : `${money(price)} uma vez, por ${cycle === 'month' ? '30 dias' : cycleLabel[cycle]}. Não renova sozinho: o app avisa antes de vencer.`}
        {!current.expired ? (changing ? ' Os dias que ainda faltam são convertidos para o plano novo, pelo valor.' : ' Os dias que ainda faltam continuam valendo.') : ''}
      </Text>
      {recurring ? (
        <Field label="E-mail da sua conta do Mercado Pago" hint="Use o mesmo e-mail com que você entra no Mercado Pago.">
          <Input value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} maxLength={120} editable={!loading} />
        </Field>
      ) : null}
      {error ? <Banner title={error} /> : null}
      <Button label={loading ? 'Abrindo…' : `Pagar ${money(price)}`} icon="lock" size="lg" loading={loading} disabled={tooMany} onPress={pay} />
      <Text variant="caption">O pagamento é feito na página do Mercado Pago. O app não vê nem guarda os dados do cartão.</Text>
    </View>
  );
}
