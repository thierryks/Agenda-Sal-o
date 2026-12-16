import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { View } from 'react-native';

import { Banner, Brand, Button, Card, Field, Input, Logo, Screen, Text } from '@/components/ui';
import { useDb } from '@/data/store';
import { colors } from '@/lib/theme';

// Logo maior que isso deixa o app lento para salvar (fica guardada no aparelho).
const MAX_LOGO_CHARS = 1_500_000;

export default function ProfileSettings() {
  const { settings, updateSettings } = useDb();
  const [ownerName, setOwnerName] = useState(settings.ownerName);
  const [storeName, setStoreName] = useState(settings.storeName);
  const [tagline, setTagline] = useState(settings.tagline);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);

  const dirty = ownerName !== settings.ownerName || storeName !== settings.storeName || tagline !== settings.tagline;

  function saveTexts() {
    const e: Record<string, string> = {};
    if (ownerName.trim().length < 2) e.ownerName = 'Informe seu nome.';
    if (storeName.trim().length < 2) e.storeName = 'Informe o nome da loja.';
    if (tagline.length > 24) e.tagline = 'Use no máximo 24 caracteres.';
    setErrors(e);
    if (Object.keys(e).length) return;
    updateSettings({ ownerName: ownerName.trim(), storeName: storeName.trim(), tagline: tagline.trim() });
    setSaved(true);
  }

  async function pickLogo() {
    setLogoError(null);
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setLogoError('Sem permissão para abrir as fotos. Libere o acesso nas configurações do celular.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: 'images', allowsEditing: true, aspect: [1, 1], quality: 0.5, base64: true });
    if (result.canceled) return;
    const asset = result.assets[0];
    if (!asset?.base64) {
      setLogoError('Não foi possível ler a imagem. Tente outra.');
      return;
    }
    if (asset.base64.length > MAX_LOGO_CHARS) {
      setLogoError('Imagem muito grande. Use uma logo menor (até cerca de 1 MB).');
      return;
    }
    updateSettings({ logoUri: `data:${asset.mimeType ?? 'image/jpeg'};base64,${asset.base64}` });
  }

  return (
    <Screen padBottom={48}>
      <Card style={{ gap: 8, backgroundColor: colors.sand, borderColor: colors.sand }}>
        <Text variant="caption">Como aparece no app</Text>
        <Brand />
      </Card>

      <Text variant="heading">Perfil</Text>
      <Field label="Seu nome" error={errors.ownerName} hint="Aparece na saudação da tela inicial.">
        <Input value={ownerName} onChangeText={(v) => { setOwnerName(v); setSaved(false); }} autoCapitalize="words" maxLength={60} invalid={!!errors.ownerName} />
      </Field>

      <Text variant="heading" style={{ marginTop: 6 }}>Loja</Text>
      <Field label="Nome da loja" error={errors.storeName}>
        <Input value={storeName} onChangeText={(v) => { setStoreName(v); setSaved(false); }} maxLength={40} invalid={!!errors.storeName} />
      </Field>
      <Field label="Complemento" optional error={errors.tagline} hint="Linha pequena abaixo do nome, ex.: Beauty, Studio, Cílios.">
        <Input value={tagline} onChangeText={(v) => { setTagline(v); setSaved(false); }} maxLength={24} invalid={!!errors.tagline} />
      </Field>
      {saved && !dirty ? <Banner tone="sage" title="Alterações salvas." /> : null}
      <Button label="Salvar perfil e loja" onPress={saveTexts} disabled={!dirty} />

      <Text variant="heading" style={{ marginTop: 6 }}>Logo</Text>
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Logo size={72} />
        <View style={{ flex: 1, gap: 8 }}>
          <Text variant="small">{settings.logoUri ? 'Logo personalizada.' : 'Sem logo: o app usa as iniciais da loja.'}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Button label={settings.logoUri ? 'Trocar' : 'Escolher imagem'} icon="image" size="sm" onPress={pickLogo} />
            {settings.logoUri ? <Button label="Remover" size="sm" variant="ghost" onPress={() => updateSettings({ logoUri: undefined })} /> : null}
          </View>
        </View>
      </Card>
      {logoError ? <Banner title={logoError} /> : null}

    </Screen>
  );
}
