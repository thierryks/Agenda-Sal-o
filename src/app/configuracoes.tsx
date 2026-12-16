import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Banner, Brand, Button, Card, Field, Icon, Input, Logo, Screen, Text } from '@/components/ui';
import { useDb } from '@/data/store';
import { colors, fonts, isHexColor, palettes, type PaletteId } from '@/lib/theme';

// Logo maior que isso deixa o app lento para salvar (fica guardada no aparelho).
const MAX_LOGO_CHARS = 1_500_000;

export default function SettingsScreen() {
  const { settings, updateSettings } = useDb();
  const [ownerName, setOwnerName] = useState(settings.ownerName);
  const [storeName, setStoreName] = useState(settings.storeName);
  const [tagline, setTagline] = useState(settings.tagline);
  const [customHex, setCustomHex] = useState(settings.customPrimary ?? '');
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

  // Trocar a cor redesenha o app inteiro; depois volta para esta tela.
  function changeTheme(patch: { paletteId?: PaletteId; customPrimary?: string }) {
    updateSettings(patch);
    setTimeout(() => router.push('/configuracoes'), 60);
  }

  function applyCustom() {
    const v = customHex.trim();
    if (!isHexColor(v)) {
      setErrors((e) => ({ ...e, hex: 'Use o formato #RRGGBB, ex.: #7a4b5c.' }));
      return;
    }
    setErrors((e) => ({ ...e, hex: '' }));
    changeTheme({ customPrimary: v });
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

      <Text variant="heading" style={{ marginTop: 6 }}>Cores do app</Text>
      <View style={{ gap: 10 }}>
        {(Object.keys(palettes) as PaletteId[]).map((id) => {
          const p = palettes[id].palette;
          const active = settings.paletteId === id && !settings.customPrimary;
          return (
            <Pressable
              key={id}
              onPress={() => changeTheme({ paletteId: id, customPrimary: undefined })}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`Paleta ${palettes[id].label}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 14, borderWidth: active ? 2 : 1, borderColor: active ? colors.brown : colors.line, backgroundColor: p.background }}
            >
              <View style={{ flexDirection: 'row' }}>
                {[p.brown, p.gold, p.sand].map((c, i) => (
                  <View key={c + i} style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: c, marginLeft: i ? -8 : 0, borderWidth: 2, borderColor: p.surface }} />
                ))}
              </View>
              <Text style={{ flex: 1, fontFamily: fonts.sansMedium, fontSize: 15, color: p.ink }}>{palettes[id].label}</Text>
              {active ? <Icon name="check" color={p.brown} /> : null}
            </Pressable>
          );
        })}
      </View>

      <Field label="Cor principal personalizada" optional error={errors.hex || undefined} hint="Troca a cor dos botões e títulos. Formato #RRGGBB.">
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <View style={{ width: 46, height: 46, borderRadius: 10, borderWidth: 1, borderColor: colors.line, backgroundColor: isHexColor(customHex) ? customHex : colors.surface }} />
          <View style={{ flex: 1 }}>
            <Input value={customHex} onChangeText={(v) => setCustomHex(v.startsWith('#') || !v ? v : `#${v}`)} autoCapitalize="none" autoCorrect={false} maxLength={7} placeholder="#7a4b5c" invalid={!!errors.hex} />
          </View>
          <Button label="Aplicar" size="sm" onPress={applyCustom} />
        </View>
      </Field>
      {settings.customPrimary ? <Button label="Voltar para a cor da paleta" variant="link" size="sm" style={{ alignSelf: 'flex-start' }} onPress={() => { setCustomHex(''); changeTheme({ customPrimary: undefined }); }} /> : null}
    </Screen>
  );
}
