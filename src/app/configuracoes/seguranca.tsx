import { useState } from 'react';
import { View } from 'react-native';

import { Banner, Button, Card, ConfirmDialog, Field, Input, Screen, Text } from '@/components/ui';
import { DEMO_LOGIN, friendlyError, useDb, ValidationError } from '@/data/store';
import { formatPhone } from '@/lib/format';

export default function SecuritySettings() {
  const { changePassword, signOut, signOutEverywhere, cloud, session } = useDb();
  const [confirmAll, setConfirmAll] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [saving, setSaving] = useState(false);

  async function save() {
    setMsg(null);
    if (next !== repeat) return setMsg({ error: 'A confirmação não é igual à nova senha.' });
    setSaving(true);
    try {
      await changePassword(current, next);
      setCurrent('');
      setNext('');
      setRepeat('');
      setMsg({ ok: 'Senha alterada. Os outros aparelhos em que a conta estava aberta foram desconectados.' });
    } catch (err) {
      setMsg({ error: err instanceof ValidationError ? err.message : 'Não foi possível trocar a senha.' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen padBottom={48}>
      <Card style={{ gap: 4 }}>
        <Text variant="caption">{cloud ? 'E-mail da conta' : 'Telefone de acesso (demonstração)'}</Text>
        <Text variant="title">{cloud ? session?.email : formatPhone(DEMO_LOGIN.phone)}</Text>
      </Card>

      <Text variant="heading">Trocar senha</Text>
      {msg?.error ? <Banner title={msg.error} /> : null}
      {msg?.ok ? <Banner tone="sage" title={msg.ok} /> : null}
      <Field label="Senha atual">
        <Input value={current} onChangeText={setCurrent} secureTextEntry autoComplete="current-password" />
      </Field>
      <Field label="Nova senha" hint="Pelo menos 8 caracteres.">
        <Input value={next} onChangeText={setNext} secureTextEntry autoComplete="new-password" />
      </Field>
      <Field label="Repita a nova senha">
        <Input value={repeat} onChangeText={setRepeat} secureTextEntry autoComplete="new-password" onSubmitEditing={save} />
      </Field>
      <View style={{ gap: 10 }}>
        <Button label={saving ? 'Salvando…' : 'Salvar nova senha'} onPress={save} loading={saving} />
        <Text variant="caption">
          {cloud ? 'A senha vale em qualquer aparelho em que você entrar.' : 'Na demonstração não dá para trocar a senha.'}
        </Text>
        <Button label="Sair da conta" icon="log-out" variant="ghost" onPress={signOut} />
        {cloud ? (
          <>
            <Button label="Sair de todos os aparelhos" icon="smartphone" variant="ghost" onPress={() => setConfirmAll(true)} />
            <Text variant="caption">Use se perdeu o celular ou entrou num aparelho que não é seu. A conta é desconectada em todos, inclusive neste.</Text>
          </>
        ) : null}
      </View>
      <ConfirmDialog
        visible={confirmAll}
        title="Sair de todos os aparelhos?"
        description="A conta é desconectada no celular, no computador e em qualquer outro lugar em que estiver aberta. Depois é só entrar de novo com e-mail e senha."
        confirmLabel="Sair de todos"
        danger
        onCancel={() => setConfirmAll(false)}
        onConfirm={async () => {
          setConfirmAll(false);
          try {
            await signOutEverywhere();
          } catch (err) {
            setMsg({ error: friendlyError(err, 'Não foi possível desconectar agora. Tente de novo.') });
          }
        }}
      />
    </Screen>
  );
}
