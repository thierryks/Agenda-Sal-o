import { useState } from 'react';
import { View } from 'react-native';

import { PlanPicker } from './PlanPicker';
import { MoneyInput } from './MoneyInput';
import { Banner, Button, Card, CardHeader, ChipGroup, Field, Input, Text, Toggle } from './ui';
import { friendlyError, useDb } from '@/data/store';
import { formatPhone, maskPhone, money, normalizePhone } from '@/lib/format';
import { cycleLabel, cycleMonths, cyclePrice, CYCLES, fullCyclePrices, listPrice } from '@/lib/plans';
import { colors } from '@/lib/theme';
import type { AppConfig, PlanCycle } from '@/lib/types';

const TRIAL_DAYS = [3, 7, 14, 30];
const MAX_DISCOUNT = 90;

function SwitchRow({ label, detail, value, onChange }: { label: string; detail: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="label">{label}</Text>
        <Text variant="small">{detail}</Text>
      </View>
      <Toggle value={value} onValueChange={onChange} accessibilityLabel={label} trackColor={{ true: colors.brown, false: colors.line }} />
    </View>
  );
}

/** Aba Configurações do painel: preços, pagamento pelo app, contato de quem vende e o teste grátis. */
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
  // Período que está sendo editado no cartão de preços.
  const [cycle, setCycle] = useState<PlanCycle>('month');
  const shown = cycle === 'month' ? c.prices : c.cyclePrices[cycle];
  const setPrice = (k: keyof AppConfig['prices'], v: number) =>
    set(cycle === 'month' ? { prices: { ...c.prices, [k]: v } } : { cyclePrices: { ...c.cyclePrices, [cycle]: { ...shown, [k]: v } } });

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
    if (c.payEnabled && !c.payPix && !c.payCard) {
      setError('Deixe pelo menos uma forma de pagamento ligada: Pix ou cartão.');
      return;
    }
    const tooCheap = CYCLES.find((k) => cyclePrice('individual', 1, k, c) < 100 || cyclePrice('equipe', 2, k, c) < 100);
    if (c.payEnabled && tooCheap) {
      setCycle(tooCheap);
      setError(`Para receber pelo app, cada plano precisa custar pelo menos R$ 1,00. Confira o período de ${cycleLabel[tooCheap]}.`);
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
        <CardHeader title="Preços e descontos" />
        <Text variant="small">Escolha um período para mudar o valor e o desconto. As mudanças valem para os próximos pagamentos: assinaturas no cartão já feitas continuam com o preço antigo.</Text>
        <Field label="Período">
          <ChipGroup wrap options={CYCLES.map((k) => ({ value: k, label: c.discounts[k] > 0 ? `${cycleLabel[k]} (−${c.discounts[k]}%)` : cycleLabel[k] }))} value={cycle} onChange={setCycle} />
        </Field>
        <Field label={`Individual (${cycleLabel[cycle]})`}>
          <MoneyInput key={`i-${cycle}`} value={shown.individual} onChange={(v) => setPrice('individual', v)} />
        </Field>
        <Field label={`Equipe com 2 pessoas (${cycleLabel[cycle]})`}>
          <MoneyInput key={`b-${cycle}`} value={shown.equipeBase} onChange={(v) => setPrice('equipeBase', v)} />
        </Field>
        <Field label={`Cada pessoa a mais na equipe (${cycleLabel[cycle]})`}>
          <MoneyInput key={`e-${cycle}`} value={shown.equipeExtraPerson} onChange={(v) => setPrice('equipeExtraPerson', v)} />
        </Field>
        {cycle !== 'month' ? (
          <Button label={`Usar ${cycleMonths[cycle]} vezes o preço do mês`} icon="refresh-cw" variant="link" size="sm" onPress={() => set({ cyclePrices: { ...c.cyclePrices, [cycle]: fullCyclePrices(c.prices, cycle) } })} />
        ) : null}
        <Field label={`Desconto em ${cycleLabel[cycle]} (%)`} hint={cycle === 'month' ? 'De 0 a 90. No cartão, quem assinar com desconto paga esse valor até cancelar.' : 'De 0 a 90. Vale até você voltar para 0.'}>
          <Input
            value={c.discounts[cycle] ? String(c.discounts[cycle]) : ''}
            onChangeText={(v) => set({ discounts: { ...c.discounts, [cycle]: Math.min(MAX_DISCOUNT, Number(v.replace(/\D/g, '')) || 0) } })}
            placeholder="0"
            keyboardType="number-pad"
            maxLength={2}
          />
        </Field>
        <View style={{ gap: 4 }}>
          <Text variant="label">O que a dona paga por {cycleLabel[cycle]}</Text>
          {([['individual', 1, 'Individual'], ['equipe', 2, 'Equipe com 2 pessoas'], ['equipe', 4, 'Equipe com 4 pessoas']] as const).map(([p, n, label]) => (
            <Text key={label} variant="small">
              {label}: {money(cyclePrice(p, n, cycle, c))}
              {c.discounts[cycle] > 0 ? ` (sem desconto: ${money(listPrice(p, n, cycle, c))})` : ''}
            </Text>
          ))}
        </View>
      </Card>

      <Card style={{ gap: 12 }}>
        <CardHeader title="Pagamento pelo app" />
        <SwitchRow
          label="Receber pelo Mercado Pago"
          detail="A dona paga no cadastro ou na tela do plano, e o plano abre sozinho. Ligue só depois de configurar as chaves no Supabase (docs/PAGAMENTOS.md)."
          value={c.payEnabled}
          onChange={(v) => set({ payEnabled: v })}
        />
        {c.payEnabled ? (
          <>
            <SwitchRow label="Pix" detail="Pagamento único, em qualquer período." value={c.payPix} onChange={(v) => set({ payPix: v })} />
            <SwitchRow label="Cartão de crédito" detail="1 mês renova sozinho. 3 meses, 6 meses e 1 ano são pagamento único." value={c.payCard} onChange={(v) => set({ payCard: v })} />
          </>
        ) : null}
        <Text variant="caption">As chaves do Mercado Pago nunca ficam aqui: só nos segredos do Supabase.</Text>
      </Card>

      <Card style={{ gap: 12 }}>
        <CardHeader title="Teste grátis" />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Text variant="small" style={{ flex: 1 }}>
            Quem cria a conta pode abrir o salão sem código e testar. Ao assinar, continua com tudo o que cadastrou.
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
