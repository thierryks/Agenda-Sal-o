import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { DuplicatePhoneError, useDb, type ClientInput } from '@/data/store';
import { formatPhone, maskPhone, normalizePhone } from '@/lib/format';
import { clientSourceLabel } from '@/lib/rules';
import { colors } from '@/lib/theme';
import type { Client, ClientSource } from '@/lib/types';
import { Banner, Button, Field, Icon, Input, Screen, Select, Text } from './ui';

const DATE_BR = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const IG = /^@?[A-Za-z0-9._]{1,30}$/;

function birthToIso(v: string): string | null | undefined {
  if (!v.trim()) return undefined;
  const m = DATE_BR.exec(v.trim());
  if (!m) return null;
  const [, d, mo, y] = m;
  const date = new Date(Number(y), Number(mo) - 1, Number(d));
  if (date.getMonth() !== Number(mo) - 1 || Number(y) < 1900 || date.getTime() > Date.now()) return null;
  return `${y}-${mo}-${d}`;
}

function isoToBirth(v?: string) {
  if (!v) return '';
  const [y, m, d] = v.split('-');
  return `${d}/${m}/${y}`;
}

function maskDate(v: string) {
  const d = v.replace(/\D/g, '').slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
}

export function ClientForm({ client }: { client?: Client }) {
  const { scoped, createClient, updateClient, findClientByPhone } = useDb();
  const [form, setForm] = useState({
    fullName: client?.fullName ?? '',
    phone: client ? formatPhone(client.phone) : '',
    birthDate: isoToBirth(client?.birthDate),
    instagram: client?.instagram ?? '',
    preferredService: client?.preferredService ?? '',
    emergencyContact: client?.emergencyContact ?? '',
    source: (client?.source ?? '') as ClientSource | '',
    notes: client?.notes ?? '',
    sensitivities: client?.sensitivities ?? '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [duplicate, setDuplicate] = useState<Client | null>(null);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));

  const normalized = normalizePhone(form.phone);
  const possibleDup = normalized ? findClientByPhone(normalized, client?.id) : undefined;
  const services = scoped.services.filter((s) => s.active || s.id === client?.preferredService);

  function save(allowDuplicatePhone = false) {
    const e: Record<string, string> = {};
    const name = form.fullName.trim().replace(/\s+/g, ' ');
    if (name.length < 3) e.fullName = 'Informe o nome completo da cliente.';
    if (!form.phone.trim()) e.phone = 'Informe o telefone da cliente.';
    else if (!normalized) e.phone = 'Telefone inválido. Use DDD + número, ex.: (21) 99999-0000.';
    const birth = birthToIso(form.birthDate);
    if (birth === null) e.birthDate = 'Informe uma data válida (dd/mm/aaaa).';
    const ig = form.instagram.trim();
    if (ig && !IG.test(ig)) e.instagram = 'Use apenas o @ do perfil, ex.: @perfil.';
    setErrors(e);
    if (Object.keys(e).length || !normalized) return;
    const opt = (v: string) => (v.trim() ? v.trim() : undefined);
    const input: ClientInput = {
      fullName: name,
      phone: normalized,
      birthDate: birth ?? undefined,
      instagram: ig ? `@${ig.replace(/^@/, '')}` : undefined,
      preferredService: opt(form.preferredService),
      emergencyContact: opt(form.emergencyContact),
      source: form.source || undefined,
      notes: opt(form.notes),
      sensitivities: opt(form.sensitivities),
    };
    try {
      if (client) {
        updateClient(client.id, input);
        router.back();
      } else {
        const saved = createClient(input, { allowDuplicatePhone });
        router.replace({ pathname: '/cliente/[id]', params: { id: saved.id } });
      }
    } catch (err) {
      if (err instanceof DuplicatePhoneError) setDuplicate(err.existing);
    }
  }

  return (
    <Screen padBottom={48}>
      {!client ? <Text variant="small">Só nome e telefone são obrigatórios. O resto pode ser completado depois.</Text> : null}

      {duplicate ? (
        <Banner tone="amber" title="Já existe uma cliente com este telefone">
          <Text variant="small" style={{ color: colors.ink }}>{duplicate.fullName} usa o mesmo número. Se for outra pessoa (ex.: telefone compartilhado), você pode salvar mesmo assim.</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
            <Button label="Salvar mesmo assim" size="sm" onPress={() => save(true)} />
            <Button label="Abrir cadastro existente" size="sm" variant="link" onPress={() => router.replace({ pathname: '/cliente/[id]', params: { id: duplicate.id } })} />
          </View>
        </Banner>
      ) : null}

      <Text variant="heading">Dados principais</Text>
      <Field label="Nome completo" error={errors.fullName}>
        <Input value={form.fullName} onChangeText={(v) => set('fullName', v)} autoCapitalize="words" maxLength={120} invalid={!!errors.fullName} />
      </Field>
      <Field
        label="Telefone (WhatsApp)"
        error={errors.phone}
        hint={possibleDup && !duplicate ? (
          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
            <Icon name="alert-triangle" size={13} color={colors.amber} />
            <Text variant="caption" style={{ color: colors.amber, flex: 1 }}>Possível duplicidade: {possibleDup.fullName} já usa este número.</Text>
          </View>
        ) : undefined}
      >
        <Input value={form.phone} onChangeText={(v) => set('phone', maskPhone(v))} keyboardType="phone-pad" placeholder="(21) 99999-0000" invalid={!!errors.phone} />
      </Field>
      <Field label="Data de nascimento" optional error={errors.birthDate}>
        <Input value={form.birthDate} onChangeText={(v) => set('birthDate', maskDate(v))} keyboardType="number-pad" placeholder="dd/mm/aaaa" invalid={!!errors.birthDate} />
      </Field>
      <Field label="Instagram" optional error={errors.instagram}>
        <Input value={form.instagram} onChangeText={(v) => set('instagram', v)} autoCapitalize="none" autoCorrect={false} placeholder="@perfil" invalid={!!errors.instagram} />
      </Field>

      <Text variant="heading" style={{ marginTop: 8 }}>Atendimento</Text>
      <Field label="Serviço preferido" optional>
        <Select title="Serviço preferido" placeholder="Sem preferência" value={form.preferredService} onChange={(v) => set('preferredService', v)} options={[{ value: '', label: 'Sem preferência' }, ...services.map((s) => ({ value: s.id, label: s.name }))]} />
      </Field>
      <Field label="Como conheceu o studio" optional>
        <Select title="Como conheceu o studio" placeholder="Não informado" value={form.source} onChange={(v) => set('source', v as ClientSource | '')} options={[{ value: '', label: 'Não informado' }, ...(Object.keys(clientSourceLabel) as ClientSource[]).map((k) => ({ value: k, label: clientSourceLabel[k] }))]} />
      </Field>
      <Field label="Contato de emergência" optional hint="Nome e telefone.">
        <Input value={form.emergencyContact} onChangeText={(v) => set('emergencyContact', v)} maxLength={120} />
      </Field>
      <Field label="Observações" optional>
        <Input value={form.notes} onChangeText={(v) => set('notes', v)} multiline maxLength={1000} placeholder="Preferências de horário, estilo de cílios, etc." />
      </Field>

      <View style={{ borderRadius: 14, borderWidth: 1, borderColor: 'rgba(108,76,103,0.3)', backgroundColor: 'rgba(239,229,237,0.5)', padding: 14, gap: 10 }}>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Icon name="shield" color={colors.mauve} />
          <View style={{ flex: 1 }}>
            <Text variant="label" style={{ color: colors.mauve }}>Alergias ou sensibilidades informadas</Text>
            <Text variant="caption">Só para cuidar do atendimento. Não aparece em relatórios nem em mensagens.</Text>
          </View>
        </View>
        <Input value={form.sensitivities} onChangeText={(v) => set('sensitivities', v)} multiline maxLength={500} placeholder="Ex.: sensibilidade a cola comum." />
      </View>

      <View style={{ gap: 10, marginTop: 6 }}>
        <Button label={client ? 'Salvar alterações' : 'Cadastrar cliente'} size="lg" onPress={() => save(false)} />
        <Button label="Cancelar" variant="secondary" onPress={() => router.back()} />
      </View>
    </Screen>
  );
}
