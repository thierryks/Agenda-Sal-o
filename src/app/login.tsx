import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner, Brand, Button, Field, Icon, Input, Logo, Text } from '@/components/ui';
import { DEMO_LOGIN, useDb, ValidationError } from '@/data/store';
import { formatPhone, maskPhone, normalizePhone } from '@/lib/format';
import { alpha, colors, fs } from '@/lib/theme';

export default function LoginScreen() {
  const { signIn, resetPassword } = useDb();
  const [recoverPhone, setRecoverPhone] = useState('');
  const [recover, setRecover] = useState<{ ok?: string; error?: string } | null>(null);
  const insets = useSafeAreaInsets();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<{ phone?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [forgot, setForgot] = useState(false);
  const [loading, setLoading] = useState(false);

  async function submit() {
    const e: typeof errors = {};
    const normalized = normalizePhone(phone);
    if (!phone.trim()) e.phone = 'Informe seu telefone.';
    else if (!normalized) e.phone = 'Telefone inválido. Use DDD + número, ex.: (21) 99999-0000.';
    if (!password) e.password = 'Informe sua senha.';
    else if (password.length < 8) e.password = 'A senha precisa ter pelo menos 8 caracteres.';
    setErrors(e);
    setFormError(null);
    if (Object.keys(e).length || !normalized) return;
    setLoading(true);
    try {
      await signIn(normalized, password);
    } catch (err) {
      setFormError(err instanceof ValidationError ? err.message : 'Não foi possível entrar agora. Tente de novo.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled">
        <View style={{ width: '100%', maxWidth: 400, alignSelf: 'center', gap: 20 }}>
          <View style={{ alignItems: 'center', backgroundColor: colors.sand, borderRadius: 20, paddingVertical: 28, gap: 6 }}>
            <Logo size={84} />
            <Brand />
            <Text variant="script" style={{ marginTop: 10, textAlign: 'center' }}>Mais do que cílios, é autoestima.</Text>
          </View>

          <View>
            <Text variant="display" style={{ fontSize: fs(22) }}>Acesse sua conta</Text>
            <Text variant="small" style={{ marginTop: 4 }}>Entre com o telefone e a senha cadastrados.</Text>
          </View>

          {formError ? <Banner title={formError} /> : null}

          <Field label="Telefone" error={errors.phone}>
            <Input value={phone} onChangeText={(t) => setPhone(maskPhone(t))} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" placeholder="(21) 99999-0000" invalid={!!errors.phone} editable={!loading} />
          </Field>

          <Field label="Senha" error={errors.password}>
            <View style={{ justifyContent: 'center' }}>
              <Input value={password} onChangeText={setPassword} secureTextEntry={!showPassword} autoComplete="password" textContentType="password" style={{ paddingRight: 48 }} invalid={!!errors.password} editable={!loading} onSubmitEditing={submit} />
              <Pressable onPress={() => setShowPassword((s) => !s)} accessibilityLabel={showPassword ? 'Ocultar senha' : 'Mostrar senha'} style={{ position: 'absolute', right: 6, width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={showPassword ? 'eye-off' : 'eye'} />
              </Pressable>
            </View>
          </Field>

          <View style={{ alignItems: 'flex-end', marginTop: -8 }}>
            <Button label="Esqueci minha senha" variant="link" size="sm" onPress={() => setForgot((f) => !f)} />
          </View>
          {forgot ? (
            <View style={{ backgroundColor: alpha(colors.sand, 0.7), borderRadius: 12, padding: 14, gap: 10 }}>
              <Text variant="label">Recuperar acesso</Text>
              <Text variant="small" style={{ color: colors.ink }}>
                Informe o telefone da conta. Nesta versão a senha fica guardada no aparelho: confirmando o telefone, ela volta para a senha inicial da demonstração. Com o banco on-line, chegará um código por SMS ou WhatsApp.
              </Text>
              <Input value={recoverPhone} onChangeText={(t) => setRecoverPhone(maskPhone(t))} keyboardType="phone-pad" placeholder="(21) 99999-0000" />
              {recover?.error ? <Text variant="small" style={{ color: colors.clay }}>{recover.error}</Text> : null}
              {recover?.ok ? <Text variant="small" style={{ color: colors.sage }}>{recover.ok}</Text> : null}
              <Button
                label="Redefinir senha"
                variant="secondary"
                onPress={async () => {
                  const n = normalizePhone(recoverPhone);
                  if (!n) return setRecover({ error: 'Telefone inválido. Use DDD + número.' });
                  try {
                    await resetPassword(n);
                    setPhone(formatPhone(n));
                    setPassword('');
                    setRecover({ ok: 'Pronto! A senha voltou para a senha inicial da demonstração. Use “Preencher acesso demo” abaixo e troque a senha em Configurações > Conta e segurança.' });
                  } catch (err) {
                    setRecover({ error: err instanceof ValidationError ? err.message : 'Não foi possível redefinir agora.' });
                  }
                }}
              />
            </View>
          ) : null}

          <Button label={loading ? 'Entrando…' : 'Entrar'} size="lg" onPress={submit} loading={loading} />

          <View style={{ borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 16, gap: 6 }}>
            <Text variant="caption">Ambiente de demonstração: todas as clientes e horários exibidos são fictícios.</Text>
            <Text variant="caption">
              Acesso demo: {formatPhone(DEMO_LOGIN.phone)} · senha inicial {DEMO_LOGIN.password}
            </Text>
            <Button
              label="Preencher acesso demo"
              variant="secondary"
              size="sm"
              onPress={() => {
                setPhone(formatPhone(DEMO_LOGIN.phone));
                setPassword(DEMO_LOGIN.password);
              }}
            />
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
