import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Banner, Button, Card, ChipGroup, Field, Icon, Input, Screen, StatusBadge, Text } from '@/components/ui';
import { useDb, type SettingsInput } from '@/data/store';
import { reopenSettings } from '@/lib/nav';
import { colors, fonts, fs, isHexColor, palettes, type PaletteId } from '@/lib/theme';
import type { ThemeMode } from '@/lib/types';
import { restricted } from '@/components/OwnerOnly';

const SCALES = [
  { value: '0.9', label: 'Menor' },
  { value: '1', label: 'Normal' },
  { value: '1.1', label: 'Maior' },
  { value: '1.2', label: 'Muito maior' },
];

const TEXT_PRESETS = ['#2f261f', '#1f1f1f', '#3b2f4a', '#2b3a2f', '#4a2f35'];
const ACCENT_PRESETS = ['#d4af37', '#c98b8b', '#9fb38a', '#a594d1', '#b8975a', '#e08e6d'];

function ColorField({ label, hint, value, presets, onApply, onClear }: { label: string; hint: string; value?: string; presets: string[]; onApply: (hex: string) => void; onClear: () => void }) {
  const [hex, setHex] = useState(value ?? '');
  const [error, setError] = useState<string | null>(null);
  return (
    <Field label={label} optional error={error ?? undefined} hint={hint}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {presets.map((c) => (
          <Pressable key={c} onPress={() => onApply(c)} accessibilityLabel={`Usar ${c}`} style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: c, borderWidth: value === c ? 3 : 1, borderColor: value === c ? colors.ink : colors.line }} />
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <View style={{ width: 46, height: 46, borderRadius: 10, borderWidth: 1, borderColor: colors.line, backgroundColor: isHexColor(hex) ? hex : colors.surface }} />
        <View style={{ flex: 1 }}>
          <Input value={hex} onChangeText={(v) => setHex(v.startsWith('#') || !v ? v : `#${v}`)} autoCapitalize="none" autoCorrect={false} maxLength={7} placeholder="#RRGGBB" invalid={!!error} />
        </View>
        <Button
          label="Aplicar"
          size="sm"
          onPress={() => {
            if (!isHexColor(hex)) return setError('Use o formato #RRGGBB, ex.: #7a4b5c.');
            setError(null);
            onApply(hex.trim().toLowerCase());
          }}
        />
      </View>
      {value ? <Button label="Usar a cor da paleta" variant="link" size="sm" style={{ alignSelf: 'flex-start' }} onPress={onClear} /> : null}
    </Field>
  );
}

function AppearanceSettings() {
  const { settings, updateSettings } = useDb();
  const change = (patch: SettingsInput) => {
    updateSettings(patch);
    reopenSettings('aparencia');
  };

  return (
    <Screen padBottom={48}>
      <Card style={{ gap: 10 }}>
        <Text variant="caption">Prévia</Text>
        <Text variant="heading">Agenda de hoje</Text>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <Text style={{ fontFamily: fonts.sansSemibold, fontSize: fs(17), color: colors.brown }}>14:30</Text>
          <View style={{ flex: 1 }}>
            <Text variant="label">Juliana Prado Lima</Text>
            <Text variant="small">Extensão fio a fio · R$ 180,00</Text>
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <StatusBadge status="confirmed" />
          <StatusBadge status="signal_pending" />
        </View>
        <Button label="Botão principal" size="sm" style={{ alignSelf: 'flex-start' }} />
      </Card>

      <Field label="Modo">
        <ChipGroup
          wrap
          options={[
            { value: 'light', label: 'Claro' },
            { value: 'dark', label: 'Escuro' },
            { value: 'system', label: 'Automático (do celular)' },
          ]}
          value={settings.themeMode}
          onChange={(v) => change({ themeMode: v as ThemeMode })}
        />
      </Field>

      <Field label="Tamanho do texto e dos botões">
        <ChipGroup wrap options={SCALES} value={String(settings.textScale)} onChange={(v) => change({ textScale: Number(v) })} />
      </Field>

      <Text variant="heading" style={{ marginTop: 6 }}>Paleta</Text>
      <View style={{ gap: 10 }}>
        {(Object.keys(palettes) as PaletteId[]).map((id) => {
          const p = palettes[id].palette;
          const active = settings.paletteId === id;
          return (
            <Pressable
              key={id}
              onPress={() => change({ paletteId: id })}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`Paleta ${palettes[id].label}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 14, borderWidth: active ? 2 : 1, borderColor: active ? colors.brown : colors.line, backgroundColor: colors.surface }}
            >
              <View style={{ flexDirection: 'row' }}>
                {[p.brown, p.gold, p.sand].map((c, i) => (
                  <View key={c + i} style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: c, marginLeft: i ? -8 : 0, borderWidth: 2, borderColor: colors.surface }} />
                ))}
              </View>
              <Text variant="label" style={{ flex: 1 }}>{palettes[id].label}</Text>
              {active ? <Icon name="check" color={colors.brown} /> : null}
            </Pressable>
          );
        })}
      </View>

      <Text variant="heading" style={{ marginTop: 6 }}>Cores próprias</Text>
      <ColorField label="Cor principal" hint="Botões, títulos e itens escolhidos." value={settings.customPrimary} presets={Object.values(palettes).map((p) => p.palette.brown)} onApply={(c) => change({ customPrimary: c })} onClear={() => change({ customPrimary: undefined })} />
      <ColorField label="Cor de destaque" hint="Logo, ícones e detalhes." value={settings.customAccent} presets={ACCENT_PRESETS} onApply={(c) => change({ customAccent: c })} onClear={() => change({ customAccent: undefined })} />
      <ColorField label="Cor das letras" hint="Texto principal. No modo escuro, use uma cor clara." value={settings.customText} presets={TEXT_PRESETS} onApply={(c) => change({ customText: c })} onClear={() => change({ customText: undefined })} />
      {settings.themeMode !== 'light' && settings.customText ? <Banner tone="amber" title="Confira a leitura no modo escuro">Uma cor de letra escura fica difícil de ler com o fundo escuro.</Banner> : null}

      <Button
        label="Voltar para o visual padrão"
        icon="rotate-ccw"
        variant="secondary"
        onPress={() => change({ paletteId: 'dourado', customPrimary: undefined, customAccent: undefined, customText: undefined, themeMode: 'light', textScale: 1 })}
      />
    </Screen>
  );
}

export default restricted(AppearanceSettings);
