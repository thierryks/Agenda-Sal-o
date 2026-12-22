import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner, Button, Field, Input, Logo, Text } from '@/components/ui';
import { friendlyError, useDb } from '@/data/store';
import { colors, fs } from '@/lib/theme';

/** Aberta pelo link do e-mail "Esqueci minha senha": a pessoa escolhe a nova senha aqui. */
export default function NewPasswordScreen() {
  const { startRecoveryFromUrl, finishRecovery, cancelRecovery } = useDb();
  const insets = useSafeAreaInsets();
  const linkUrl = Linking.useLinkingURL();
  const [state, setState] = useState<{ status: 'checking' | 'ready' | 'error'; email?: string; message?: string }>({ status: 'checking' });
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const url = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.href : linkUrl;
    if (!url) return;
    let alive = true;
    startRecoveryFromUrl(url)
      .then((email) => {
        if (!alive) return;
        setState({ status: 'ready', email });
        // Tira os dados do link da barra de endereço.
        if (Platform.OS === 'web' && typeof window !== 'undefined') window.history.replaceState(null, '', '/nova-senha');
      })
      .catch((err) => alive && setState({ status: 'error', message: friendlyError(err) }));
    return () => {
      alive = false;
    };
  }, [linkUrl, startRecoveryFromUrl]);

  async function save() {
    setFormError(null);
    if (password.length < 8) return setFormError('A nova senha precisa ter pelo menos 8 caracteres.');
    if (password !== repeat) return setFormError('A confirmação não é igual à nova senha.');
    setSaving(true);
    try {
      await finishRecovery(password);
      router.replace('/');
    } catch (err) {
      setFormError(friendlyError(err));
    } finally {
      setSaving(false);
    }
  }

  // Volta para a conta que já estava aberta neste aparelho, ou para o login.
  const giveUp = () => cancelRecovery().finally(() => router.replace('/'));

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled">
        <View style={{ width: '100%', maxWidth: 400, alignSelf: 'center', gap: 18 }}>
          <View style={{ alignItems: 'center' }}>
            <Logo size={64} />
          </View>
          <Text variant="display" style={{ fontSize: fs(22) }}>Criar nova senha</Text>
          {state.status === 'checking' ? <Text variant="small">Conferindo o link…</Text> : null}
          {state.status === 'error' ? (
            <>
              <Banner title={state.message ?? 'Link inválido.'} />
              <Button label="Voltar" variant="secondary" onPress={giveUp} />
            </>
          ) : null}
          {state.status === 'ready' ? (
            <>
              {state.email ? <Text variant="small">Conta: {state.email}</Text> : null}
              {formError ? <Banner title={formError} /> : null}
              <Field label="Nova senha" hint="Pelo menos 8 caracteres.">
                <Input value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" />
              </Field>
              <Field label="Repita a nova senha">
                <Input value={repeat} onChangeText={setRepeat} secureTextEntry autoComplete="new-password" onSubmitEditing={save} />
              </Field>
              <Button label={saving ? 'Salvando…' : 'Salvar e entrar'} size="lg" onPress={save} loading={saving} />
              <Button label="Cancelar" variant="ghost" onPress={giveUp} disabled={saving} />
            </>
          ) : null}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
