import Feather from '@expo/vector-icons/Feather';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';

import { AdminConfig } from '@/components/AdminConfig';
import { AdminSecurity } from '@/components/AdminSecurity';
import { PlanPicker } from '@/components/PlanPicker';
import { Badge, Banner, Button, Card, CardHeader, ChipGroup, ConfirmDialog, Field, IconButton, Input, Screen, Text } from '@/components/ui';
import { friendlyError, PLAN_WARNING_DAYS, useDb, useNow } from '@/data/store';
import { dateKeyOf, mediumDate, money } from '@/lib/format';
import { openScreen } from '@/lib/nav';
import { CODE_DURATIONS, durationLabel, formatCode, planLabel, planPrice } from '@/lib/plans';
import { colors, fonts, fs } from '@/lib/theme';
import type { ActivationCode, AdminTenant, PlanId } from '@/lib/types';

type Tab = 'novo' | 'codigos' | 'saloes' | 'config' | 'seguranca';
const DAY = 86_400_000;

/** Painel do dono do sistema: gera códigos de ativação e acompanha os salões. */
export default function AdminScreen() {
  const { session, admin, signOut, appConfig } = useDb();
  const [tab, setTab] = useState<Tab>('novo');
  const [plan, setPlan] = useState<PlanId>('individual');
  const [seats, setSeats] = useState(1);
  const [days, setDays] = useState('30');
  const [note, setNote] = useState('');
  const [created, setCreated] = useState<ActivationCode | null>(null);
  const [codes, setCodes] = useState<ActivationCode[]>([]);
  const [tenants, setTenants] = useState<AdminTenant[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [cancelling, setCancelling] = useState<ActivationCode | null>(null);

  const [version, setVersion] = useState(0);
  const load = () => setVersion((v) => v + 1);
  const now = useNow();
  // Volta da tela do salão com os dados novos.
  useFocusEffect(useCallback(() => setVersion((v) => v + 1), []));

  useEffect(() => {
    if (!session?.isAdmin) return;
    let alive = true;
    Promise.all([admin.codes(), admin.tenants()])
      .then(([c, t]) => {
        if (!alive) return;
        setCodes(c);
        setTenants(t);
      })
      .catch((err) => alive && setError(friendlyError(err)));
    return () => {
      alive = false;
    };
  }, [session?.isAdmin, admin, version]);

  if (!session?.isAdmin) {
    return (
      <Screen>
        <Banner title="Só o administrador do sistema abre este painel." />
      </Screen>
    );
  }

  async function generate() {
    setError(null);
    setLoading(true);
    try {
      const n = plan === 'individual' ? 1 : seats;
      const code = await admin.createCode(plan, n, Number(days), note);
      setCreated({ code, plan, seats: n, days: Number(days), note: note.trim(), createdAt: new Date().toISOString() });
      setNote('');
      load();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setLoading(false);
    }
  }

  const describe = (c: ActivationCode) => `${planLabel[c.plan]} · ${c.seats} ${c.seats === 1 ? 'pessoa' : 'pessoas'} · ${durationLabel(c.days)}`;
  const shareText = (c: ActivationCode) =>
    `Seu código de ativação da agenda: ${formatCode(c.code)}\nPlano ${describe(c)}.\nNo app, crie sua conta e digite o código em "Crie a sua loja". Se já tem loja, use Configurações › Plano.`;
  const tenantName = (id?: string | null) => tenants.find((t) => t.id === id)?.name ?? 'Salão';
  const free = codes.filter((c) => !c.redeemedAt);
  const used = codes.filter((c) => c.redeemedAt);

  return (
    <Screen padBottom={48}>
      <ChipGroup
        wrap
        options={[
          { value: 'novo', label: 'Gerar código' },
          { value: 'codigos', label: `Códigos (${free.length})` },
          { value: 'saloes', label: `Salões (${tenants.length})` },
          { value: 'config', label: 'Configurações' },
          { value: 'seguranca', label: 'Segurança' },
        ]}
        value={tab}
        onChange={setTab}
      />
      {error ? <Banner title={error} /> : null}

      {tab === 'novo' ? (
        <>
          {created ? (
            <Card style={{ gap: 10, alignItems: 'center', backgroundColor: colors.sand, borderColor: colors.sand }}>
              <Text variant="caption">Código gerado</Text>
              <Text selectable style={{ fontFamily: fonts.sansSemibold, fontSize: fs(30), letterSpacing: 3, color: colors.brown }}>{formatCode(created.code)}</Text>
              <Text variant="small">{describe(created)}{created.note ? ` · ${created.note}` : ''}</Text>
              <Button label="Enviar pelo WhatsApp" icon="message-circle" onPress={() => Linking.openURL(`https://wa.me/?text=${encodeURIComponent(shareText(created))}`)} />
              <Button label="Gerar outro" variant="link" size="sm" onPress={() => setCreated(null)} />
            </Card>
          ) : null}
          <Text variant="small">Depois que a cliente pagar, gere o código e mande para ela. Cada código vale para um salão e só pode ser usado uma vez.</Text>
          <Field label="Plano">
            <PlanPicker
              plan={plan}
              seats={plan === 'individual' ? 1 : Math.max(2, seats)}
              onChange={(p, n) => {
                setPlan(p);
                setSeats(n);
              }}
            />
          </Field>
          <Field label="Validade" hint={days === '0' ? 'Para quem já tem plano e quer mais pessoas: muda as vagas e mantém a data.' : 'Se o salão ainda tem dias, a validade soma.'}>
            <ChipGroup wrap options={CODE_DURATIONS.map((d) => ({ value: String(d), label: durationLabel(d) }))} value={days} onChange={setDays} />
          </Field>
          <Field label="Para quem" optional hint="Só para você lembrar, por exemplo o nome da cliente.">
            <Input value={note} onChangeText={setNote} placeholder="Ex.: Studio da Ana" maxLength={120} />
          </Field>
          <Text variant="caption">Valor de referência: {money(planPrice(plan, plan === 'individual' ? 1 : seats, appConfig.prices))}/mês.</Text>
          <Button label={loading ? 'Gerando…' : 'Gerar código'} icon="key" size="lg" onPress={generate} loading={loading} />
        </>
      ) : null}

      {tab === 'codigos' ? (
        <>
          <Card style={{ gap: 10 }}>
            <CardHeader title="Ainda não usados" />
            {free.length === 0 ? <Text variant="small">Nenhum código esperando.</Text> : null}
            {free.map((c) => (
              <View key={c.code} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text selectable variant="label">{formatCode(c.code)}</Text>
                  <Text variant="caption">{describe(c)}{c.note ? ` · ${c.note}` : ''}</Text>
                </View>
                <IconButton name="message-circle" label={`Enviar ${formatCode(c.code)} pelo WhatsApp`} onPress={() => Linking.openURL(`https://wa.me/?text=${encodeURIComponent(shareText(c))}`)} />
                <IconButton name="x" label={`Cancelar ${formatCode(c.code)}`} onPress={() => setCancelling(c)} />
              </View>
            ))}
          </Card>
          <Card style={{ gap: 10 }}>
            <CardHeader title="Já usados" />
            {used.length === 0 ? <Text variant="small">Nenhum ainda.</Text> : null}
            {used.map((c) => (
              <View key={c.code}>
                <Text variant="label">{formatCode(c.code)} · {tenantName(c.tenantId)}</Text>
                <Text variant="caption">{describe(c)} · usado em {mediumDate(dateKeyOf(c.redeemedAt ?? c.createdAt))}</Text>
              </View>
            ))}
          </Card>
        </>
      ) : null}

      {tab === 'saloes' ? (
        <View style={{ gap: 10 }}>
          {tenants.length === 0 ? <Text variant="small">Nenhum salão ainda.</Text> : null}
          {tenants.map((t) => {
            const left = t.paidUntil ? Math.ceil((new Date(t.paidUntil).getTime() - now) / DAY) : -1;
            return (
              <Pressable key={t.id} onPress={() => openScreen(`/salao/${t.id}`)} accessibilityRole="button" accessibilityLabel={`Gerenciar ${t.name}`}>
                <Card style={{ gap: 4, padding: 14 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text variant="title" style={{ flex: 1 }} numberOfLines={1}>{t.name}</Text>
                    <Badge
                      tone={!t.active || left <= 0 ? 'clay' : left <= PLAN_WARNING_DAYS ? 'amber' : 'sage'}
                      label={!t.active ? 'Suspenso' : t.trial ? (left <= 0 ? 'Teste acabou' : `Teste · ${left} dias`) : left <= 0 ? (t.paidUntil ? 'Vencido' : 'Sem código') : `${left} dias`}
                    />
                    <Feather name="chevron-right" size={18} color={colors.muted} />
                  </View>
                  {t.ownerEmail ? <Text variant="small" selectable>{t.ownerEmail}</Text> : null}
                  <Text variant="caption">
                    {planLabel[t.plan]} · {t.used} de {t.seats} acessos{t.paidUntil ? ` · até ${mediumDate(dateKeyOf(t.paidUntil))}` : ''}
                  </Text>
                </Card>
              </Pressable>
            );
          })}
          <Text variant="caption">Toque num salão para renovar, mudar o plano e as vagas, ou suspender, sem precisar de código novo.</Text>
        </View>
      ) : null}

      {tab === 'config' ? <AdminConfig /> : null}
      {tab === 'seguranca' ? <AdminSecurity /> : null}

      {session.needsStore ? <Button label="Criar o meu salão" icon="plus" variant="secondary" onPress={() => openScreen('/criar-loja')} /> : null}
      <Button label="Sair" icon="log-out" variant="ghost" onPress={signOut} />

      <ConfirmDialog
        visible={cancelling !== null}
        title="Cancelar este código?"
        description={cancelling ? `${formatCode(cancelling.code)} deixa de funcionar. Use isso se mandou o código errado.` : ''}
        confirmLabel="Cancelar código"
        onCancel={() => setCancelling(null)}
        onConfirm={async () => {
          const c = cancelling;
          setCancelling(null);
          if (!c) return;
          try {
            await admin.cancelCode(c.code);
            load();
          } catch (err) {
            setError(friendlyError(err));
          }
        }}
      />
    </Screen>
  );
}
