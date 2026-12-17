import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner, Brand, Button, ChipGroup, Field, Icon, Input, Logo, Text } from '@/components/ui';
import { DEMO_LOGIN, friendlyError, useDb, ValidationError } from '@/data/store';
import { formatPhone, maskPhone, normalizePhone } from '@/lib/format';
import { alpha, colors, fs } from '@/lib/theme';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function PasswordInput({ value, onChangeText, invalid, editable, onSubmitEditing, autoComplete = 'password' }: { value: string; onChangeText: (v: string) => void; invalid?: boolean; editable?: boolean; onSubmitEditing?: () => void; autoComplete?: 'password' | 'new-password' }) {
  const [show, setShow] = useState(false);
  return (
    <View style={{ justifyContent: 'center' }}>
      <Input value={value} onChangeText={onChangeText} secureTextEntry={!show} autoComplete={autoComplete} textContentType={autoComplete === 'new-password' ? 'newPassword' : 'password'} style={{ paddingRight: 48 }} invalid={invalid} editable={editable} onSubmitEditing={onSubmitEditing} />
      <Pressable onPress={() => setShow((s) => !s)} accessibilityLabel={show ? 'Ocultar senha' : 'Mostrar senha'} style={{ position: 'absolute', right: 6, width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={show ? 'eye-off' : 'eye'} />
      </Pressable>
    </View>
  );
}

type AccountStep = 'login' | 'signup' | 'forgot' | 'reset';

/** Conta de verdade (Supabase): entrar, criar conta e recuperar a senha por código no e-mail. */
function AccountLogin() {
  const { signInEmail, signUp, requestPasswordReset, confirmPasswordReset } = useDb();
  const [step, setStep] = useState<AccountStep>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const params = useLocalSearchParams<{ confirmado?: string }>();
  const [info, setInfo] = useState<string | null>(params.confirmado ? 'E-mail confirmado! Agora entre com o seu e-mail e a sua senha.' : null);
  const [loading, setLoading] = useState(false);
  // O link de confirmação traz a sessão depois do #; tira do endereço para não ficar à mostra.
  useEffect(() => {
    if (params.confirmado && Platform.OS === 'web' && typeof window !== 'undefined' && window.location.hash) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    }
  }, [params.confirmado]);

  const go = (s: AccountStep) => {
    setStep(s);
    setErrors({});
    setFormError(null);
    if (s !== 'reset') setInfo(null);
  };

  async function run(validate: () => Record<string, string>, action: () => Promise<void>) {
    const e = validate();
    setErrors(e);
    setFormError(null);
    if (Object.keys(e).length) return;
    setLoading(true);
    try {
      await action();
    } catch (err) {
      setFormError(friendlyError(err));
    } finally {
      setLoading(false);
    }
  }

  const checkEmail = (e: Record<string, string>) => {
    if (!email.trim()) e.email = 'Informe seu e-mail.';
    else if (!EMAIL_RE.test(email.trim())) e.email = 'E-mail inválido.';
    return e;
  };
  const checkPassword = (e: Record<string, string>, field = 'password') => {
    if (!password) e[field] = 'Informe a senha.';
    else if (password.length < 8) e[field] = 'A senha precisa ter pelo menos 8 caracteres.';
    return e;
  };

  const submitLogin = () => run(() => checkPassword(checkEmail({})), () => signInEmail(email, password));
  const submitSignup = () =>
    run(
      () => {
        const e = checkPassword(checkEmail({}));
        if (name.trim().length < 2) e.name = 'Informe seu nome.';
        return e;
      },
      async () => {
        const r = await signUp(name, email, password);
        if (r === 'confirm') {
          go('login');
          setInfo('Conta criada! Enviamos um link para o seu e-mail. Confirme por lá e depois entre aqui.');
        }
      },
    );
  const submitForgot = () =>
    run(
      () => checkEmail({}),
      async () => {
        await requestPasswordReset(email);
        setPassword('');
        go('login');
        setInfo('Enviamos um link para o seu e-mail. Abra o link neste aparelho para criar a nova senha. Se não chegar, veja o spam.');
      },
    );
  const submitReset = () =>
    run(
      () => {
        const e = checkPassword({});
        if (!/^\d{6,10}$/.test(code.trim())) e.code = 'Digite o código que chegou no e-mail.';
        return e;
      },
      () => confirmPasswordReset(email, code, password),
    );

  const title = { login: 'Entrar na sua conta', signup: 'Criar conta', forgot: 'Recuperar senha', reset: 'Nova senha' }[step];

  return (
    <View style={{ gap: 16 }}>
      <View>
        <Text variant="display" style={{ fontSize: fs(22) }}>{title}</Text>
        <Text variant="small" style={{ marginTop: 4 }}>
          {step === 'login'
            ? 'Seus dados ficam salvos no servidor e aparecem em qualquer aparelho.'
            : step === 'signup'
              ? 'Depois você cria a sua loja e já pode começar.'
              : step === 'forgot'
                ? 'Vamos mandar um link para o seu e-mail para você criar uma nova senha.'
                : `Digite o código enviado para ${email.trim()} e escolha a nova senha.`}
        </Text>
      </View>

      {info ? <Banner tone="sage" title={info} /> : null}
      {formError ? <Banner title={formError} /> : null}

      {step === 'signup' ? (
        <Field label="Seu nome" error={errors.name}>
          <Input value={name} onChangeText={setName} autoComplete="name" textContentType="name" placeholder="Como quer ser chamada" invalid={!!errors.name} editable={!loading} />
        </Field>
      ) : null}

      {step !== 'reset' ? (
        <Field label="E-mail" error={errors.email}>
          <Input value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="emailAddress" placeholder="voce@email.com" invalid={!!errors.email} editable={!loading} />
        </Field>
      ) : (
        <Field label="Código" error={errors.code}>
          <Input value={code} onChangeText={(t) => setCode(t.replace(/\D/g, ''))} keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" placeholder="123456" maxLength={10} invalid={!!errors.code} editable={!loading} />
        </Field>
      )}

      {step !== 'forgot' ? (
        <Field label={step === 'reset' ? 'Nova senha' : 'Senha'} error={errors.password} hint={step === 'login' ? undefined : 'Pelo menos 8 caracteres.'}>
          <PasswordInput
            value={password}
            onChangeText={setPassword}
            invalid={!!errors.password}
            editable={!loading}
            autoComplete={step === 'login' ? 'password' : 'new-password'}
            onSubmitEditing={step === 'login' ? submitLogin : step === 'signup' ? submitSignup : submitReset}
          />
        </Field>
      ) : null}

      {step === 'login' ? (
        <>
          <View style={{ alignItems: 'flex-end', marginTop: -8 }}>
            <Button label="Esqueci minha senha" variant="link" size="sm" onPress={() => go('forgot')} />
          </View>
          <Button label={loading ? 'Entrando…' : 'Entrar'} size="lg" onPress={submitLogin} loading={loading} />
          <Button label="Ainda não tenho conta" variant="secondary" onPress={() => go('signup')} />
        </>
      ) : step === 'signup' ? (
        <>
          <Button label={loading ? 'Criando…' : 'Criar conta'} size="lg" onPress={submitSignup} loading={loading} />
          <Button label="Já tenho conta" variant="secondary" onPress={() => go('login')} />
        </>
      ) : step === 'forgot' ? (
        <>
          <Button label={loading ? 'Enviando…' : 'Enviar link'} size="lg" onPress={submitForgot} loading={loading} />
          <Button label="Já tenho um código" variant="link" size="sm" onPress={() => go('reset')} />
          <Button label="Voltar" variant="secondary" onPress={() => go('login')} />
        </>
      ) : (
        <>
          <Button label={loading ? 'Salvando…' : 'Salvar nova senha e entrar'} size="lg" onPress={submitReset} loading={loading} />
          <Button label="Mandar outro código" variant="link" size="sm" onPress={() => go('forgot')} />
          <Button label="Voltar" variant="secondary" onPress={() => go('login')} />
        </>
      )}
    </View>
  );
}

/** Demonstração: dados fictícios, só neste aparelho. */
function DemoLogin() {
  const { signIn, resetPassword } = useDb();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ phone?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [forgot, setForgot] = useState(false);
  const [recover, setRecover] = useState<{ ok?: string; error?: string } | null>(null);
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
    <View style={{ gap: 16 }}>
      <View>
        <Text variant="display" style={{ fontSize: fs(22) }}>Demonstração</Text>
        <Text variant="small" style={{ marginTop: 4 }}>Clientes e horários fictícios, salvos só neste aparelho. Bom para testar à vontade.</Text>
      </View>

      {formError ? <Banner title={formError} /> : null}

      <Field label="Telefone" error={errors.phone}>
        <Input value={phone} onChangeText={(t) => setPhone(maskPhone(t))} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" placeholder="(21) 99999-0000" invalid={!!errors.phone} editable={!loading} />
      </Field>

      <Field label="Senha" error={errors.password}>
        <PasswordInput value={password} onChangeText={setPassword} invalid={!!errors.password} editable={!loading} onSubmitEditing={submit} />
      </Field>

      <View style={{ alignItems: 'flex-end', marginTop: -8 }}>
        <Button label="Esqueci a senha da demonstração" variant="link" size="sm" onPress={() => setForgot((f) => !f)} />
      </View>
      {forgot ? (
        <View style={{ backgroundColor: alpha(colors.sand, 0.7), borderRadius: 12, padding: 14, gap: 10 }}>
          <Text variant="small" style={{ color: colors.ink }}>Confirme o telefone da demonstração e a senha volta para a inicial.</Text>
          <Button
            label="Voltar para a senha inicial"
            variant="secondary"
            onPress={async () => {
              try {
                await resetPassword(DEMO_LOGIN.phone);
                setPhone(formatPhone(DEMO_LOGIN.phone));
                setPassword(DEMO_LOGIN.password);
                setRecover({ ok: 'Pronto! A senha voltou para a inicial e já está preenchida.' });
              } catch (err) {
                setRecover({ error: friendlyError(err) });
              }
            }}
          />
          {recover?.error ? <Text variant="small" style={{ color: colors.clay }}>{recover.error}</Text> : null}
          {recover?.ok ? <Text variant="small" style={{ color: colors.sage }}>{recover.ok}</Text> : null}
        </View>
      ) : null}

      <Button label={loading ? 'Entrando…' : 'Entrar na demonstração'} size="lg" onPress={submit} loading={loading} />
      <View style={{ gap: 6 }}>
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
  );
}

export default function LoginScreen() {
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<'account' | 'demo'>('account');

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled">
        <View style={{ width: '100%', maxWidth: 400, alignSelf: 'center', gap: 20 }}>
          <View style={{ alignItems: 'center', backgroundColor: colors.sand, borderRadius: 20, paddingVertical: 28, gap: 6 }}>
            <Logo size={84} />
            <Brand />
            <Text variant="script" style={{ marginTop: 10, textAlign: 'center' }}>Mais do que cílios, é autoestima.</Text>
          </View>

          <ChipGroup
            wrap
            options={[
              { value: 'account', label: 'Minha conta' },
              { value: 'demo', label: 'Demonstração' },
            ]}
            value={mode}
            onChange={setMode}
          />

          {mode === 'account' ? <AccountLogin /> : <DemoLogin />}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
