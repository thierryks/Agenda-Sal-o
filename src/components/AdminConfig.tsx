import { useState } from 'react';
import { View } from 'react-native';

import { PlanPicker } from './PlanPicker';
import { MoneyInput } from './MoneyInput';
import { Banner, Button, Card, CardHeader, ChipGroup, Field, Input, Text, Toggle } from './ui';
import { friendlyError, useDb } from '@/data/store';
import { formatPhone, maskPhone, money, normalizePhone } from '@/lib/format';
import { planPrice } from '@/lib/plans';
import { colors } from '@/lib/theme';
import type { AppConfig } from '@/lib/types';

const TRIAL_DAYS = [3, 7, 14, 30];

/** Aba Configurações do painel: preços, contato de quem vende e o teste grátis. */
export function AdminConfig() {
  const { appConfig, admin, openDemo, legal } = useDb();
  const [legalForm, setLegalForm] = useState({ legalName: legal.info.legalName, legalDocument: legal.info.legalDocument, privacyEmail: legal.info.privacyEmail });
  const setLegal = (patch: Partial<typeof legalForm>) => {
    setSaved(false);
    setLegalForm((x) => ({ ...x, ...patch }));
  };
  const [c, setC] = useState<AppConfig>(appConfig);
  const [phone, setPhone] = useState(appConfig.sellerWhatsapp ? formatPhone(appConfig.sellerWhatsapp) : '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const set = (patch: Partial<AppConfig>) => {
    setSaved(false);
    setC((x) => ({ ...x, ...patch }));
  };
  const setPrice = (k: keyof AppConfig['prices'], v: number) => set({ prices: { ...c.prices, [k]: v } });

  async function save() {
    setError(null);
    const digits = phone.replace(/\D/g, '');
    const whatsapp = digits ? normalizePhone(digits) : '';
    if (whatsapp === null) {
      setError('Confira o WhatsApp: DDD e número, por exemplo (21) 99999-8888.');
      return;
    }
    const privacyEmail = legalForm.privacyEmail.trim();
    if (privacyEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(privacyEmail)) {
      setError('Confira o e-mail para pedidos de privacidade.');
      return;
    }
    setSaving(true);
    try {
      await legal.saveInfo(legalForm);
      await admin.saveConfig({ ...c, sellerWhatsapp: whatsapp, sellerName: c.sellerName.trim(), paymentInfo: c.paymentInfo.trim() });
      setSaved(true);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Card style={{ gap: 12 }}>
        <CardHeader title="Preços dos planos" />
        <Text variant="small">Aparecem para as clientes na escolha do plano e na tela de renovação. A cobrança continua por fora, com o código.</Text>
        <Field label="Individual (por mês)">
          <MoneyInput value={c.prices.individual} onChange={(v) => setPrice('individual', v)} />
        </Field>
        <Field label="Equipe com 2 pessoas (por mês)">
          <MoneyInput value={c.prices.equipeBase} onChange={(v) => setPrice('equipeBase', v)} />
        </Field>
        <Field label="Cada pessoa a mais na equipe">
          <MoneyInput value={c.prices.equipeExtraPerson} onChange={(v) => setPrice('equipeExtraPerson', v)} />
        </Field>
        <Text variant="caption">Exemplo: equipe com 4 pessoas fica {money(planPrice('equipe', 4, c.prices))}/mês.</Text>
      </Card>

      <Card style={{ gap: 12 }}>
        <CardHeader title="Teste grátis" />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Text variant="small" style={{ flex: 1 }}>
            Quem cria a conta pode abrir o salão sem código e testar. Ao assinar, digita o código e continua com tudo o que cadastrou.
          </Text>
          <Toggle
            value={c.trialEnabled}
            onValueChange={(v) => set({ trialEnabled: v })}
            accessibilityLabel="Teste grátis ligado"
            trackColor={{ true: colors.brown, false: colors.line }}
          />
        </View>
        {c.trialEnabled ? (
          <>
            <Field label="Duração do teste">
              <ChipGroup wrap options={TRIAL_DAYS.map((d) => ({ value: String(d), label: `${d} dias` }))} value={String(c.trialDays)} onChange={(v) => set({ trialDays: Number(v) })} />
            </Field>
            <Field label="Plano liberado no teste">
              <PlanPicker
                plan={c.trialPlan}
                seats={c.trialPlan === 'individual' ? 1 : Math.max(2, c.trialSeats)}
                onChange={(p, n) => set({ trialPlan: p, trialSeats: n })}
              />
            </Field>
            <Text variant="caption">Cada e-mail só ganha um teste. Os salões em teste aparecem na aba Salões com a marca Teste.</Text>
          </>
        ) : null}
      </Card>

      <Card style={{ gap: 12 }}>
        <CardHeader title="Seu contato" />
        <Text variant="small">Aparece para a dona quando o plano ou o teste está acabando, e quando o acesso está suspenso.</Text>
        <Field label="Seu nome ou da sua empresa" optional>
          <Input value={c.sellerName} onChangeText={(v) => set({ sellerName: v })} placeholder="Ex.: Thierry" maxLength={80} />
        </Field>
        <Field label="WhatsApp para assinar e renovar" optional>
          <Input value={phone} onChangeText={(v) => { setSaved(false); setPhone(maskPhone(v)); }} placeholder="(21) 99999-8888" keyboardType="phone-pad" />
        </Field>
        <Field label="Como pagar" optional hint="Ex.: chave Pix, valores e o que mandar depois de pagar.">
          <Input value={c.paymentInfo} onChangeText={(v) => set({ paymentInfo: v })} multiline maxLength={600} style={{ minHeight: 96 }} placeholder="Pix: seuemail@exemplo.com. Mande o comprovante no WhatsApp que eu envio o código." />
        </Field>
      </Card>

      <Card style={{ gap: 12 }}>
        <CardHeader title="Privacidade (LGPD)" />
        <Text variant="small">Aparecem nos Termos de Uso e na Política de Privacidade como responsável pelos dados e canal do encarregado. O WhatsApp acima também aparece como contato.</Text>
        <Field label="Nome ou razão social" optional>
          <Input value={legalForm.legalName} onChangeText={(v) => setLegal({ legalName: v })} placeholder="Ex.: Thierry Silva ou Empresa LTDA" maxLength={120} />
        </Field>
        <Field label="CPF ou CNPJ" optional>
          <Input value={legalForm.legalDocument} onChangeText={(v) => setLegal({ legalDocument: v })} placeholder="00.000.000/0001-00" maxLength={20} keyboardType="numbers-and-punctuation" />
        </Field>
        <Field label="E-mail para pedidos de privacidade" optional hint="Quem quiser acessar, corrigir ou excluir dados escreve para cá.">
          <Input value={legalForm.privacyEmail} onChangeText={(v) => setLegal({ privacyEmail: v })} placeholder="privacidade@seudominio.com" keyboardType="email-address" autoCapitalize="none" maxLength={120} />
        </Field>
      </Card>

      {error ? <Banner title={error} /> : null}
      {saved ? <Banner tone="sage" title="Configurações salvas." /> : null}
      <Button label={saving ? 'Salvando…' : 'Salvar configurações'} icon="check" size="lg" onPress={save} loading={saving} />

      <Card style={{ gap: 10 }}>
        <CardHeader title="Demonstração" />
        <Text variant="small">Abre o app com um salão de exemplo (agenda, clientes, financeiro) para mostrar a quem tem interesse. Nada é salvo e sua conta não muda.</Text>
        <Button label="Abrir demonstração" icon="eye" variant="secondary" onPress={openDemo} />
      </Card>
    </>
  );
}
