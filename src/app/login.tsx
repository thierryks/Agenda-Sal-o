import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner, Brand, Button, Field, Icon, Input, Monogram, Text } from '@/components/ui';
import { DEMO_LOGIN, useDb, ValidationError } from '@/data/store';
import { formatPhone, maskPhone, normalizePhone } from '@/lib/format';
import { colors } from '@/lib/theme';

export default function LoginScreen() {
  const { signIn } = useDb();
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
            <Monogram size={84} />
            <Brand />
            <Text variant="script" style={{ marginTop: 10, textAlign: 'center' }}>Mais do que cílios, é autoestima.</Text>
          </View>

          <View>
            <Text variant="display" style={{ fontSize: 22 }}>Acesse sua conta</Text>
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
            <View style={{ backgroundColor: 'rgba(237,228,217,0.7)', borderRadius: 12, padding: 12 }}>
              <Text variant="small" style={{ color: colors.ink }}>A recuperação de acesso por código chega numa próxima etapa. Por enquanto, fale com o suporte do sistema.</Text>
            </View>
          ) : null}

          <Button label={loading ? 'Entrando…' : 'Entrar'} size="lg" onPress={submit} loading={loading} />

          <View style={{ borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 16, gap: 6 }}>
            <Text variant="caption">Ambiente de demonstração: todas as clientes e horários exibidos são fictícios.</Text>
            <Text variant="caption">
              Acesso demo: {formatPhone(DEMO_LOGIN.phone)} · senha {DEMO_LOGIN.password}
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
