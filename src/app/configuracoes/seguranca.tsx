import { useState } from 'react';
import { View } from 'react-native';

import { Banner, Button, Card, Field, Input, Screen, Text } from '@/components/ui';
import { DEMO_LOGIN, useDb, ValidationError } from '@/data/store';
import { formatPhone } from '@/lib/format';

export default function SecuritySettings() {
  const { changePassword, signOut, cloud, session } = useDb();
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
      setMsg({ ok: 'Senha alterada. Use a nova senha no próximo acesso.' });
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
          {cloud ? 'A senha vale em qualquer aparelho em que você entrar.' : 'Na demonstração a senha fica guardada só neste aparelho.'}
        </Text>
        <Button label="Sair da conta" icon="log-out" variant="ghost" onPress={signOut} />
      </View>
    </Screen>
  );
}
