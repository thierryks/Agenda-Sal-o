import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { MoneyInput } from '@/components/MoneyInput';
import { Banner, Button, ChipGroup, EmptyState, Field, Input, Screen, Text, Toggle } from '@/components/ui';
import { useDb } from '@/data/store';
import { duration } from '@/lib/format';
import { categoryLabel } from '@/lib/rules';
import { colors } from '@/lib/theme';
import type { ServiceCategory } from '@/lib/types';
import { restricted } from '@/components/OwnerOnly';

function ServiceEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { scoped, saveService, me } = useDb();
  const isNew = id === 'novo';
  const service = isNew ? undefined : scoped.services.find((s) => s.id === id);

  const [name, setName] = useState(service?.name ?? '');
  const [category, setCategory] = useState<ServiceCategory>(service?.category ?? 'extensao');
  const [dur, setDur] = useState(String(service?.durationMinutes ?? 120));
  const [prep, setPrep] = useState(String(service?.preparationIntervalMinutes ?? 15));
  const [price, setPrice] = useState(service?.priceInCents ?? 0);
  const [description, setDescription] = useState(service?.description ?? '');
  const [active, setActive] = useState(service?.active ?? true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  if (!me.isOwner) {
    return (
      <Screen>
        <Banner tone="amber" title="Só a dona do salão cadastra e muda serviços." />
      </Screen>
    );
  }
  if (!isNew && !service) {
    return (
      <Screen>
        <EmptyState icon="scissors" title="Serviço não encontrado" />
      </Screen>
    );
  }

  const d = Number(dur);
  const p = Number(prep);
  const total = Number.isFinite(d) && Number.isFinite(p) ? d + p : null;

  function submit() {
    const e: Record<string, string> = {};
    if (name.trim().length < 2) e.name = 'Informe o nome do serviço.';
    if (!/^\d+$/.test(dur)) e.dur = 'Informe a duração em minutos.';
    else if (d < 5) e.dur = 'A duração mínima é de 5 minutos.';
    else if (d > 480) e.dur = 'A duração máxima é de 8 horas.';
    if (!/^\d+$/.test(prep)) e.prep = 'Informe o intervalo em minutos (pode ser 0).';
    else if (p > 120) e.prep = 'O intervalo máximo é de 2 horas.';
    if (price > 1e7) e.price = 'Confira o valor informado.';
    setErrors(e);
    setFormError(null);
    if (Object.keys(e).length) return;
    try {
      saveService(service?.id ?? null, { name: name.trim(), category, durationMinutes: d, preparationIntervalMinutes: p, priceInCents: price, description: description.trim() || undefined, active });
      router.back();
    } catch {
      setFormError('Não foi possível salvar o serviço. Confira os dados e tente de novo.');
    }
  }

  return (
    <Screen padBottom={48}>
      <Stack.Screen options={{ title: isNew ? 'Novo serviço' : 'Editar serviço' }} />
      {formError ? <Banner title={formError} /> : null}
      <Field label="Nome do serviço" error={errors.name}>
        <Input value={name} onChangeText={setName} maxLength={80} invalid={!!errors.name} />
      </Field>
      <Field label="Categoria">
        <ChipGroup wrap options={(Object.keys(categoryLabel) as ServiceCategory[]).map((k) => ({ value: k, label: categoryLabel[k] }))} value={category} onChange={setCategory} />
      </Field>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Field label="Duração (min)" error={errors.dur}>
            <Input value={dur} onChangeText={(v) => setDur(v.replace(/\D/g, ''))} keyboardType="number-pad" invalid={!!errors.dur} />
          </Field>
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Preparo (min)" error={errors.prep}>
            <Input value={prep} onChangeText={(v) => setPrep(v.replace(/\D/g, ''))} keyboardType="number-pad" invalid={!!errors.prep} />
          </Field>
        </View>
      </View>
      {total !== null && total > 0 ? <Text variant="small" style={{ marginTop: -8 }}>Ocupa {duration(total)} da agenda, contando o preparo.</Text> : null}
      <Field label="Preço" error={errors.price}>
        <MoneyInput value={price} onChange={setPrice} invalid={!!errors.price} />
      </Field>
      <Field label="Descrição" optional>
        <Input value={description} onChangeText={setDescription} multiline maxLength={300} placeholder="Como o serviço aparece para a cliente." />
      </Field>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, borderRadius: 12, padding: 14 }}>
        <View style={{ flex: 1 }}>
          <Text variant="label">Serviço ativo</Text>
          <Text variant="caption">Serviços inativos não aparecem em novos agendamentos.</Text>
        </View>
        <Toggle value={active} onValueChange={setActive} trackColor={{ true: colors.sage, false: colors.sandStrong }} accessibilityLabel="Serviço ativo" />
      </View>
      <View style={{ gap: 10, marginTop: 6 }}>
        <Button label={isNew ? 'Cadastrar serviço' : 'Salvar alterações'} size="lg" onPress={submit} />
        <Button label="Cancelar" variant="secondary" onPress={() => router.back()} />
      </View>
    </Screen>
  );
}

export default restricted(ServiceEditor);
