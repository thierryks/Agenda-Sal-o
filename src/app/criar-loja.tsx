import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner, Button, Field, Input, Logo, Text } from '@/components/ui';
import { friendlyError, useDb } from '@/data/store';
import { openScreen } from '@/lib/nav';
import { formatCode } from '@/lib/plans';
import { colors, fs } from '@/lib/theme';

/** Primeiro acesso da conta on-line: cria a loja (e a pessoa como dona e profissional). */
export default function CreateStoreScreen() {
  const { session, createMyStore, signOut } = useDb();
  const insets = useSafeAreaInsets();
  const [storeName, setStoreName] = useState('');
  const [ownerName, setOwnerName] = useState(session?.userName && !session.userName.includes('@') ? session.userName : '');
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit() {
    const e: Record<string, string> = {};
    if (storeName.trim().length < 2) e.storeName = 'Informe o nome da loja.';
    else if (storeName.trim().length > 40) e.storeName = 'Use até 40 letras.';
    if (ownerName.trim().length < 2) e.ownerName = 'Informe seu nome.';
    if (code.replace('-', '').length !== 8) e.code = 'Digite o código de 8 letras e números.';
    setErrors(e);
    setFormError(null);
    if (Object.keys(e).length) return;
    setLoading(true);
    try {
      await createMyStore(storeName, ownerName, code);
    } catch (err) {
      setFormError(friendlyError(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled">
        <View style={{ width: '100%', maxWidth: 400, alignSelf: 'center', gap: 18 }}>
          <View style={{ alignItems: 'center' }}>
            <Logo size={64} />
          </View>
          <View>
            <Text variant="display" style={{ fontSize: fs(22) }}>Crie a sua loja</Text>
            <Text variant="small" style={{ marginTop: 4 }}>
              Digite o código de ativação do seu plano e dê um nome para a loja. Depois vem um passo a passo rápido para deixar o app com a sua cara.
            </Text>
          </View>
          {session?.email ? <Text variant="caption">Conta: {session.email}</Text> : null}
          {formError ? <Banner title={formError} /> : null}
          <Field label="Código de ativação" error={errors.code} hint="Você recebe o código depois de fechar o plano. Ele já traz o plano, quantas pessoas e a validade.">
            <Input
              value={code}
              onChangeText={(v) => setCode(formatCode(v))}
              placeholder="ABCD-EFGH"
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={9}
              invalid={!!errors.code}
              editable={!loading}
            />
          </Field>
          <Field label="Nome da loja" error={errors.storeName}>
            <Input value={storeName} onChangeText={setStoreName} placeholder="Ex.: Studio Bella Cílios" maxLength={40} invalid={!!errors.storeName} editable={!loading} />
          </Field>
          <Field label="Seu nome" error={errors.ownerName}>
            <Input value={ownerName} onChangeText={setOwnerName} placeholder="Como aparece na agenda" maxLength={80} invalid={!!errors.ownerName} editable={!loading} onSubmitEditing={submit} />
          </Field>
          <Button label={loading ? 'Criando…' : 'Criar loja e continuar'} size="lg" onPress={submit} loading={loading} />
          <Text variant="caption">Foi convidada por um salão? Saia e entre com o e-mail que recebeu o convite.</Text>
          {session?.isAdmin ? <Button label="Abrir painel do administrador" icon="shield" variant="secondary" onPress={() => openScreen('/admin')} /> : null}
          <Button label="Sair" variant="ghost" onPress={signOut} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
