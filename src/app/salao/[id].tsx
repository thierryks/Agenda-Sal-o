import Feather from '@expo/vector-icons/Feather';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState, type ComponentProps } from 'react';
import { View } from 'react-native';

import { PlanPicker } from '@/components/PlanPicker';
import { Badge, Banner, Button, Card, CardHeader, ChipGroup, ConfirmDialog, Field, Input, Screen, Text } from '@/components/ui';
import { friendlyError, PLAN_WARNING_DAYS, useDb, useNow } from '@/data/store';
import { dateKeyOf, mediumDate, money } from '@/lib/format';
import { activeSubscription, payMethodLabel, paymentStatusLabel, planLabel, planPrice } from '@/lib/plans';
import { colors } from '@/lib/theme';
import type { AdminTenant, Billing, PlanEvent, PlanId } from '@/lib/types';

const DAY = 86_400_000;
const RENEW_OPTIONS = [
  { days: 30, label: '+1 mês' },
  { days: 90, label: '+3 meses' },
  { days: 180, label: '+6 meses' },
  { days: 365, label: '+1 ano' },
];

const eventInfo: Record<PlanEvent['kind'], { label: string; icon: ComponentProps<typeof Feather>['name']; color: string }> = {
  code: { label: 'Código ativado', icon: 'key', color: colors.brown },
  renew: { label: 'Renovado', icon: 'refresh-cw', color: colors.sage },
  plan: { label: 'Plano alterado', icon: 'users', color: colors.brown },
  suspend: { label: 'Suspenso', icon: 'pause-circle', color: colors.clay },
  reactivate: { label: 'Reativado', icon: 'play-circle', color: colors.sage },
  payment: { label: 'Pagamento pelo app', icon: 'dollar-sign', color: colors.sage },
  refund: { label: 'Pagamento devolvido', icon: 'corner-up-left', color: colors.clay },
};

function when(iso: string) {
  return new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** Painel do administrador: plano de um salão (renovar, mudar plano, suspender) e o histórico. */
export default function AdminTenantScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session, admin, appConfig } = useDb();
  const now = useNow();
  const [tenant, setTenant] = useState<AdminTenant | null | undefined>(undefined);
  const [events, setEvents] = useState<PlanEvent[]>([]);
  const [bills, setBills] = useState<Billing | null>(null);
  const [version, setVersion] = useState(0);
  const reload = () => setVersion((v) => v + 1);

  const [renewDays, setRenewDays] = useState('30');
  const [plan, setPlan] = useState<PlanId | null>(null);
  const [seats, setSeats] = useState(2);
  const [reason, setReason] = useState('');
  const [confirm, setConfirm] = useState<'renew' | 'suspend' | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    if (!session?.isAdmin || !id) return;
    let alive = true;
    Promise.all([admin.tenants(), admin.events(id)])
      .then(([list, ev]) => {
        if (!alive) return;
        setTenant(list.find((t) => t.id === id) ?? null);
        setEvents(ev);
      })
      .catch((err) => alive && setError(friendlyError(err)));
    // Separado: antes da migração dos pagamentos esta parte só não aparece.
    admin.billing(id).then((b) => alive && setBills(b)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [session?.isAdmin, admin, id, version]);

  if (tenant === undefined) {
    return (
      <Screen>
        {error ? <Banner title={error} /> : <Text variant="small">Carregando…</Text>}
      </Screen>
    );
  }
  if (tenant === null) {
    return (
      <Screen>
        <Banner title="Salão não encontrado." />
      </Screen>
    );
  }

  const t = tenant;
  const subscription = bills ? activeSubscription(bills) : undefined;
  const until = t.paidUntil ? new Date(t.paidUntil).getTime() : NaN;
  const left = Number.isFinite(until) ? Math.ceil((until - now) / DAY) : -1;
  const n = Number(renewDays);
  const newUntil = Math.max(Number.isFinite(until) ? until : now, now) + n * DAY;
  const chosenPlan = plan ?? t.plan;
  const chosenSeats = plan ? seats : t.seats;
  const planChanged = plan !== null && (plan !== t.plan || (plan === 'equipe' && seats !== t.seats));

  async function run(label: string, task: () => Promise<unknown>, message: string) {
    setError(null);
    setDone(null);
    setBusy(label);
    try {
      await task();
      setDone(message);
      reload();
      return true;
    } catch (err) {
      setError(friendlyError(err));
      return false;
    } finally {
      setBusy(null);
    }
  }

  const badge = !t.active
    ? { tone: 'clay' as const, label: 'Suspenso' }
    : t.trial && left > 0
      ? { tone: 'amber' as const, label: `Teste · ${left === 1 ? '1 dia' : `${left} dias`}` }
    : left <= 0
      ? { tone: 'clay' as const, label: t.paidUntil ? 'Vencido' : 'Sem código' }
      : { tone: left <= PLAN_WARNING_DAYS ? ('amber' as const) : ('sage' as const), label: left === 1 ? '1 dia' : `${left} dias` };

  return (
    <Screen padBottom={48}>
      <Card style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text variant="title" style={{ flex: 1 }} numberOfLines={2}>{t.name}</Text>
          <Badge tone={badge.tone} label={badge.label} />
        </View>
        {t.ownerEmail ? <Text variant="small" selectable>{t.ownerEmail}</Text> : null}
        <Text variant="small">
          {planLabel[t.plan]} · {t.used} de {t.seats} {t.seats === 1 ? 'acesso' : 'acessos'} em uso · {money(planPrice(t.plan, t.seats, appConfig.prices))}/mês
        </Text>
        <Text variant="label" style={{ color: !t.active || left <= 0 ? colors.clay : left <= PLAN_WARNING_DAYS ? colors.amber : colors.sage }}>
          {t.paidUntil ? `${t.trial ? (left <= 0 ? 'Teste grátis acabou em' : 'Teste grátis até') : left <= 0 ? 'Venceu em' : 'Vale até'} ${mediumDate(dateKeyOf(t.paidUntil))}` : 'Ainda sem plano ativo'}
        </Text>
        <Text variant="caption">Cliente desde {mediumDate(dateKeyOf(t.createdAt))}</Text>
      </Card>

      {error ? <Banner title={error} /> : null}
      {done ? <Banner tone="sage" title={done} /> : null}

      <Card style={{ gap: 12 }}>
        <CardHeader title="Renovar" />
        <Text variant="small">{left > 0 ? 'Os dias somam com o que ainda falta.' : 'Como já venceu, conta a partir de hoje.'}</Text>
        <ChipGroup wrap options={RENEW_OPTIONS.map((o) => ({ value: String(o.days), label: o.label }))} value={renewDays} onChange={setRenewDays} />
        <Text variant="caption">Vai valer até {mediumDate(dateKeyOf(newUntil))}</Text>
        <Button label={`Renovar ${RENEW_OPTIONS.find((o) => o.days === n)?.label ?? ''}`} icon="refresh-cw" onPress={() => setConfirm('renew')} loading={busy === 'renew'} disabled={busy !== null} />
      </Card>

      <Card style={{ gap: 12 }}>
        <CardHeader title="Plano e pessoas" />
        <PlanPicker
          plan={chosenPlan}
          seats={chosenPlan === 'individual' ? 1 : Math.max(2, chosenSeats)}
          minSeats={Math.max(2, t.used)}
          onChange={(p, s) => {
            setPlan(p);
            setSeats(s);
          }}
        />
        {chosenPlan === 'individual' && t.used > 1 ? (
          <Text variant="caption" style={{ color: colors.clay }}>Este salão tem {t.used} pessoas com acesso ou convidadas. Para virar Individual, a dona precisa tirar as outras antes.</Text>
        ) : null}
        <Text variant="caption">A validade não muda. Valor de referência: {money(planPrice(chosenPlan, chosenPlan === 'individual' ? 1 : chosenSeats, appConfig.prices))}/mês.</Text>
        <Button
          label="Salvar plano"
          icon="check"
          variant="secondary"
          disabled={!planChanged || busy !== null}
          loading={busy === 'plan'}
          onPress={() =>
            run('plan', () => admin.setPlan(t.id, chosenPlan, chosenPlan === 'individual' ? 1 : chosenSeats), 'Plano alterado.').then((ok) => ok && setPlan(null))
          }
        />
      </Card>

      {bills?.orders.length ? (
        <Card style={{ gap: 10 }}>
          <CardHeader title="Pagamentos pelo app" />
          {subscription ? (
            <Text variant="small">
              Assinatura no cartão {subscription.status === 'paused' ? 'pausada' : 'ativa'}: {planLabel[subscription.plan]}, {subscription.seats} {subscription.seats === 1 ? 'pessoa' : 'pessoas'}, {money(subscription.amountInCents)}/mês. Cada cobrança volta o salão para este plano, e suspender o acesso não para a cobrança: cancele a assinatura no Mercado Pago.
            </Text>
          ) : null}
          {bills.payments.length === 0 ? <Text variant="small">Nenhum pagamento confirmado ainda.</Text> : null}
          {bills.payments.map((p) => {
            const o = bills.orders.find((x) => x.id === p.orderId);
            return (
              <View key={p.id}>
                <Text variant="label">{money(p.amountInCents)} · {paymentStatusLabel(p)}{p.held === 'amount' ? ' (valor menor)' : p.held === 'seats' ? ' (mais pessoas que o plano)' : ''}</Text>
                <Text variant="caption" selectable>{when(p.createdAt)}{o ? ` · ${planLabel[o.plan]} · ${payMethodLabel[o.method]}` : ''} · nº {p.id}</Text>
              </View>
            );
          })}
          <Text variant="caption">Para devolver um pagamento, use o Mercado Pago. Os dias são retirados sozinhos.</Text>
        </Card>
      ) : null}

      <Card style={{ gap: 12 }}>
        <CardHeader title="Acesso" />
        {t.active ? (
          <>
            <Text variant="small">Suspender trava o app do salão na tela do plano, para a dona e a equipe. Os dados ficam guardados e você pode reativar quando quiser.</Text>
            <Field label="Motivo" optional hint="Fica só no histórico.">
              <Input value={reason} onChangeText={setReason} placeholder="Ex.: pagamento atrasado" maxLength={200} />
            </Field>
            <Button label="Suspender acesso" icon="pause-circle" variant="ghost" onPress={() => setConfirm('suspend')} loading={busy === 'suspend'} disabled={busy !== null} />
          </>
        ) : (
          <>
            <Text variant="small">O salão está suspenso. Ninguém de lá consegue usar a agenda até você reativar.</Text>
            {left <= 0 ? <Text variant="caption" style={{ color: colors.clay }}>O plano também está vencido: renove acima para ele voltar a funcionar.</Text> : null}
            <Button label="Reativar acesso" icon="play-circle" onPress={() => run('reactivate', () => admin.setActive(t.id, true, ''), 'Acesso reativado.')} loading={busy === 'reactivate'} disabled={busy !== null} />
          </>
        )}
      </Card>

      <Card style={{ gap: 10 }}>
        <CardHeader title="Histórico" />
        {events.length === 0 ? <Text variant="small">Nada registrado ainda.</Text> : null}
        {events.map((e) => {
          const info = eventInfo[e.kind];
          return (
            <View key={e.id} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
              <Feather name={info.icon} size={16} color={info.color} style={{ marginTop: 2 }} />
              <View style={{ flex: 1 }}>
                <Text variant="label">{info.label}{e.detail ? `: ${e.detail}` : ''}</Text>
                <Text variant="caption">{when(e.createdAt)}</Text>
              </View>
            </View>
          );
        })}
      </Card>

      <ConfirmDialog
        visible={confirm !== null}
        title={confirm === 'renew' ? 'Renovar o plano?' : 'Suspender este salão?'}
        description={
          confirm === 'renew'
            ? `${t.name} passa a valer até ${mediumDate(dateKeyOf(newUntil))}`
            : `${t.name} fica travado na tela do plano até você reativar. Os dados não são apagados.`
        }
        confirmLabel={confirm === 'renew' ? 'Renovar' : 'Suspender'}
        danger={confirm === 'suspend'}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          const c = confirm;
          setConfirm(null);
          if (c === 'renew') run('renew', () => admin.renew(t.id, n), `Renovado até ${mediumDate(dateKeyOf(newUntil))}`);
          if (c === 'suspend') run('suspend', () => admin.setActive(t.id, false, reason), 'Salão suspenso.').then((ok) => ok && setReason(''));
        }}
      />
    </Screen>
  );
}
