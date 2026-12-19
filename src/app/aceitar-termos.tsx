import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AcceptCheckbox, LegalLinks } from '@/components/Legal';
import { Banner, Button, Card, Logo, Text } from '@/components/ui';
import { friendlyError, useDb } from '@/data/store';
import { versionLabel, TERMS_VERSION } from '@/lib/legal';
import { colors, fs } from '@/lib/theme';

/** Aparece no próximo acesso de quem ainda não aceitou a versão atual dos Termos e da Política. */
export default function AcceptTermsScreen() {
  const { legal, signOut } = useDb();
  const insets = useSafeAreaInsets();
  const [checked, setChecked] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const firstTime = !legal.accepted;

  async function accept() {
    if (!checked) {
      setInvalid(true);
      setError('Marque a caixa para continuar.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await legal.accept();
    } catch (err) {
      setError(friendlyError(err));
      setSaving(false);
    }
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }}>
      <View style={{ width: '100%', maxWidth: 440, alignSelf: 'center', gap: 18 }}>
        <View style={{ alignItems: 'center' }}>
          <Logo size={64} />
        </View>
        <View style={{ gap: 6 }}>
          <Text variant="display" style={{ fontSize: fs(22) }}>
            {firstTime ? 'Termos de Uso e Privacidade' : 'Atualizamos nossos termos'}
          </Text>
          <Text variant="small">
            {firstTime
              ? 'Para seguir a Lei Geral de Proteção de Dados (LGPD), agora o app tem Termos de Uso e uma Política de Privacidade. Leia e aceite para continuar usando a sua conta.'
              : `Os Termos de Uso e a Política de Privacidade mudaram (versão de ${versionLabel(TERMS_VERSION)}). Leia e aceite para continuar.`}
          </Text>
        </View>

        <Card style={{ gap: 8, backgroundColor: colors.sand, borderColor: colors.sand }}>
          <Text variant="label">Em resumo</Text>
          <Text variant="small">• Seus dados e os das suas clientes são usados só para o app funcionar. Não vendemos e não usamos para publicidade.</Text>
          <Text variant="small">• Os dados das clientes são do salão: o salão decide o que cadastrar e responde a elas.</Text>
          <Text variant="small">• Alergias e cuidados são dados de saúde: registre só o necessário.</Text>
          <Text variant="small">• Você pode baixar seus dados ou pedir a exclusão quando quiser, em Configurações › Privacidade e termos.</Text>
        </Card>

        <LegalLinks />

        <AcceptCheckbox
          checked={checked}
          invalid={invalid && !checked}
          disabled={saving}
          onChange={(v) => {
            setChecked(v);
            if (v) {
              setInvalid(false);
              setError(null);
            }
          }}
        />
        {error ? <Banner title={error} /> : null}
        <Button label={saving ? 'Salvando…' : 'Aceitar e continuar'} size="lg" icon="check" onPress={accept} loading={saving} />
        <Button label="Não aceito, sair" variant="ghost" onPress={signOut} disabled={saving} />
        <Text variant="caption" style={{ textAlign: 'center' }}>
          Se não concordar, você pode sair. Seus dados continuam guardados e você pode pedir a exclusão pelos contatos da Política de Privacidade.
        </Text>
      </View>
    </ScrollView>
  );
}
