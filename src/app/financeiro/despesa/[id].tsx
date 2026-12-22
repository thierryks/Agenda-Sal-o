import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { DateStrip } from '@/components/DateStrip';
import { MoneyInput } from '@/components/MoneyInput';
import { Banner, Button, ChipGroup, ConfirmDialog, EmptyState, Field, Input, Screen } from '@/components/ui';
import { useDb, ValidationError } from '@/data/store';
import { addDays, capitalize, longDate, todayKey } from '@/lib/format';
import { expenseCategoryLabel } from '@/lib/rules';
import { goBack } from '@/lib/nav';
import type { ExpenseCategory } from '@/lib/types';
import { restricted, financeAll } from '@/components/OwnerOnly';

function ExpenseForm() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { scoped, saveExpense, removeExpense, me } = useDb();
  const isNew = id === 'novo';
  const current = isNew ? undefined : scoped.expenses.find((e) => e.id === id);
  const today = todayKey();

  const [description, setDescription] = useState(current?.description ?? '');
  const [amount, setAmount] = useState(current?.amountInCents ?? 0);
  const [date, setDate] = useState(current?.date ?? today);
  const [category, setCategory] = useState<ExpenseCategory>(current?.category ?? 'material');
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!isNew && !current) {
    return (
      <Screen>
        <EmptyState icon="file-text" title="Despesa não encontrada" action={<Button label="Voltar" variant="secondary" onPress={() => goBack('/financeiro')} />} />
      </Screen>
    );
  }

  function save() {
    setError(null);
    try {
      saveExpense(isNew ? null : id, { description, amountInCents: amount, date, category });
      goBack('/financeiro');
    } catch (err) {
      setError(err instanceof ValidationError ? err.message : 'Não foi possível salvar a despesa.');
    }
  }

  return (
    <Screen padBottom={48}>
      {error ? <Banner title={error} /> : null}
      <Field label="Descrição">
        <Input value={description} onChangeText={setDescription} placeholder="Ex.: cola, fios, aluguel" maxLength={120} />
      </Field>
      <Field label="Valor">
        <MoneyInput value={amount} onChange={setAmount} />
      </Field>
      <Field label="Data" hint={capitalize(longDate(date))}>
        <DateStrip value={date} onChange={setDate} start={addDays(today, -45)} count={60} />
      </Field>
      <Field label="Categoria">
        <ChipGroup wrap options={(Object.keys(expenseCategoryLabel) as ExpenseCategory[]).map((k) => ({ value: k, label: expenseCategoryLabel[k] }))} value={category} onChange={setCategory} />
      </Field>
      <View style={{ gap: 10, marginTop: 6 }}>
        <Button label={isNew ? 'Salvar despesa' : 'Salvar alterações'} size="lg" onPress={save} />
        {/* O banco só deixa a dona apagar. */}
        {!isNew && me.isOwner ? <Button label="Excluir despesa" icon="trash-2" variant="ghost" onPress={() => setConfirmDelete(true)} /> : null}
        <Button label="Cancelar" variant="secondary" onPress={() => goBack('/financeiro')} />
      </View>
      <ConfirmDialog
        visible={confirmDelete}
        title="Excluir esta despesa?"
        description="Ela sai do financeiro e dos totais do período."
        confirmLabel="Excluir"
        danger
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => {
          removeExpense(id);
          setConfirmDelete(false);
          goBack('/financeiro');
        }}
      />
    </Screen>
  );
}

export default restricted(ExpenseForm, financeAll);
