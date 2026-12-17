import Feather from '@expo/vector-icons/Feather';
import { useState, type ComponentProps, type ReactNode } from 'react';
import {
  Switch,
  type SwitchProps,
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text as RNText,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDb } from '@/data/store';
import { statusMeta } from '@/lib/rules';
import { alpha, colors, fonts, fs, radius, shadow, toneColors, ui, type Tone } from '@/lib/theme';
import type { AppointmentStatus } from '@/lib/types';

export type IconName = ComponentProps<typeof Feather>['name'];

export function Icon({ name, size = 18, color = colors.muted }: { name: IconName; size?: number; color?: string }) {
  return <Feather name={name} size={size} color={color} />;
}

// Texto ------------------------------------------------------------------

type Variant = 'body' | 'small' | 'caption' | 'label' | 'title' | 'heading' | 'display' | 'script' | 'value';

const variantStyle: Record<Variant, TextStyle> = {
  body: { fontFamily: fonts.sans, fontSize: 15, lineHeight: 22, color: colors.ink },
  small: { fontFamily: fonts.sans, fontSize: 13, lineHeight: 19, color: colors.muted },
  caption: { fontFamily: fonts.sans, fontSize: 12, lineHeight: 16, color: colors.muted },
  label: { fontFamily: fonts.sansMedium, fontSize: 14, lineHeight: 20, color: colors.ink },
  title: { fontFamily: fonts.sansSemibold, fontSize: 16, lineHeight: 22, color: colors.ink },
  heading: { fontFamily: fonts.display, fontSize: 17, lineHeight: 24, color: colors.brown, letterSpacing: 0.3 },
  display: { fontFamily: fonts.display, fontSize: 25, lineHeight: 32, color: colors.brown, letterSpacing: 0.3 },
  script: { fontFamily: fonts.script, fontSize: 30, lineHeight: 38, color: colors.brown },
  value: { fontFamily: fonts.sansSemibold, fontSize: 24, lineHeight: 28, color: colors.brown, fontVariant: ['tabular-nums'] },
};

export function Text({ variant = 'body', style, ...rest }: TextProps & { variant?: Variant }) {
  const v = variantStyle[variant];
  const scaled: TextStyle = { ...v, color: variantColor(variant), fontSize: fs(v.fontSize ?? 15), lineHeight: v.lineHeight ? fs(v.lineHeight) : undefined };
  return <RNText {...rest} style={[scaled, style]} />;
}

// Cores lidas na hora (mudam com a paleta e o modo escuro).
function variantColor(v: Variant): string {
  if (v === 'small' || v === 'caption') return colors.muted;
  if (v === 'heading' || v === 'display' || v === 'script' || v === 'value') return colors.brown;
  return colors.ink;
}

// Marca ------------------------------------------------------------------

/** Marca do app (antes de entrar, ou quando o salão ainda não tem nome nem logo). */
export const APP_NAME = 'Agenda de Salão';

export function AppIcon({ size = 44 }: { size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.24, backgroundColor: '#5b4a3b', alignItems: 'center', justifyContent: 'center' }}>
      <Feather name="calendar" size={size * 0.52} color="#d4af37" />
    </View>
  );
}

export function AppBrand() {
  return (
    <View style={{ alignItems: 'center', gap: 10 }}>
      <AppIcon size={72} />
      <RNText style={{ fontFamily: fonts.display, fontSize: 20, letterSpacing: 2, color: colors.brown }}>{APP_NAME.toUpperCase()}</RNText>
    </View>
  );
}

function Monogram({ size }: { size: number }) {
  const initials = monogramOf(useDb().settings.storeName);
  if (!initials) return <AppIcon size={size} />;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <RNText style={{ fontFamily: fonts.display, fontSize: size * 0.55, color: colors.gold, letterSpacing: -2 }}>{initials}</RNText>
      <View style={{ position: 'absolute', bottom: size * 0.12, width: size * 0.7, height: 1.2, backgroundColor: colors.gold, borderRadius: 1, transform: [{ rotate: '-6deg' }] }} />
    </View>
  );
}

function monogramOf(name: string) {
  const parts = name.trim().split(' ').filter((p) => p.length > 2);
  return (parts.slice(0, 2).map((p) => p[0]).join('') || name.trim().slice(0, 2)).toUpperCase();
}

/** Logo da loja: a imagem enviada em Configurações ou o monograma com as iniciais. */
export function Logo({ size = 44 }: { size?: number }) {
  const { logoUri } = useDb().settings;
  if (logoUri) return <Image source={{ uri: logoUri }} style={{ width: size, height: size, borderRadius: size * 0.22 }} accessibilityIgnoresInvertColors />;
  return <Monogram size={size} />;
}

export function Brand({ compact }: { compact?: boolean }) {
  const { storeName, tagline } = useDb().settings;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 }}>
      <Logo size={compact ? 38 : 48} />
      <View style={{ flexShrink: 1 }}>
        <RNText numberOfLines={1} style={{ fontFamily: fonts.display, fontSize: compact ? 14 : 16, letterSpacing: 2.4, color: colors.brown }}>{storeName}</RNText>
        {tagline ? <RNText numberOfLines={1} style={{ fontFamily: fonts.sansMedium, fontSize: fs(10), letterSpacing: 4.5, color: colors.goldInk, marginTop: 3 }}>{tagline.toUpperCase()}</RNText> : null}
      </View>
    </View>
  );
}

// Layout -----------------------------------------------------------------

export function Screen({ children, scroll = true, padBottom = 32, style }: { children: ReactNode; scroll?: boolean; padBottom?: number; style?: StyleProp<ViewStyle> }) {
  if (!scroll) return <View style={[{ flex: 1, backgroundColor: colors.background }, style]}>{children}</View>;
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={[{ padding: 16, paddingBottom: padBottom, gap: 18, width: '100%', maxWidth: 720, alignSelf: 'center' }, style]}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  );
}

export function PageHeader({ title, description, right }: { title: string; description?: ReactNode; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12 }}>
      <View style={{ flex: 1 }}>
        <Text variant="display">{title}</Text>
        {description ? (typeof description === 'string' ? <Text variant="small" style={{ marginTop: 4 }}>{description}</Text> : description) : null}
      </View>
      {right}
    </View>
  );
}

export function Card({ children, style, attention }: { children: ReactNode; style?: StyleProp<ViewStyle>; attention?: boolean }) {
  return <View style={[styles.card, attention && { borderColor: alpha(colors.gold, 0.6) }, style]}>{children}</View>;
}

export function CardHeader({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, gap: 8 }}>
      <Text variant="heading">{title}</Text>
      {right}
    </View>
  );
}

export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[{ height: StyleSheet.hairlineWidth * 2, backgroundColor: colors.line }, style]} />;
}

// Botões -----------------------------------------------------------------

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'link';

export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  disabled,
  loading,
  size = 'md',
  style,
  accessibilityLabel,
}: {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  size?: 'sm' | 'md' | 'lg';
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const palette: Record<ButtonVariant, { bg: string; fg: string; border: string }> = {
    primary: { bg: colors.brown, fg: colors.background, border: colors.brown },
    secondary: { bg: colors.surface, fg: colors.brown, border: colors.sandStrong },
    ghost: { bg: 'transparent', fg: colors.brown, border: 'transparent' },
    danger: { bg: colors.clay, fg: colors.isDark ? colors.background : '#fff', border: colors.clay },
    link: { bg: 'transparent', fg: colors.goldInk, border: 'transparent' },
  };
  const p = palette[variant];
  const height = Math.round((size === 'sm' ? 38 : size === 'lg' ? 52 : 46) * Math.max(1, ui.scale));
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      style={({ pressed }) => [
        {
          height,
          paddingHorizontal: variant === 'link' ? 4 : size === 'sm' ? 14 : 18,
          borderRadius: radius.pill,
          backgroundColor: p.bg,
          borderWidth: 1,
          borderColor: p.border,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          opacity: disabled ? 0.45 : pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      {loading ? <ActivityIndicator size="small" color={p.fg} /> : icon ? <Feather name={icon} size={size === 'sm' ? 15 : 17} color={p.fg} /> : null}
      <RNText style={{ color: p.fg, fontFamily: fonts.sansSemibold, fontSize: size === 'sm' ? 13 : 15 }}>{label}</RNText>
    </Pressable>
  );
}

export function IconButton({ name, onPress, label, color = colors.muted }: { name: IconName; onPress: () => void; label: string; color?: string }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? colors.sand : 'transparent' })}
    >
      <Feather name={name} size={20} color={color} />
    </Pressable>
  );
}

/** Botão flutuante de ação principal. */
export function Fab({ label, onPress }: { label: string; onPress: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', right: 16, bottom: Math.max(16, insets.bottom > 0 ? 8 : 16) }}>
      <Button label={label} icon="plus" size="lg" onPress={onPress} style={[shadow, { shadowOpacity: 0.3, elevation: 6 }]} />
    </View>
  );
}

// Selos ------------------------------------------------------------------

const toneIcon: Record<Tone, IconName> = { sage: 'check-circle', amber: 'clock', clay: 'x-circle', mauve: 'star', slate: 'check', gold: 'repeat' };

export function Badge({ tone, label, icon }: { tone: Tone; label: string; icon?: IconName }) {
  const t = toneColors(tone);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, height: 26, paddingHorizontal: 10, borderRadius: radius.pill, backgroundColor: t.bg, alignSelf: 'flex-start' }}>
      <Feather name={icon ?? toneIcon[tone]} size={12} color={t.fg} />
      <RNText style={{ color: t.fg, fontFamily: fonts.sansMedium, fontSize: fs(12) }} numberOfLines={1}>
        {label}
      </RNText>
    </View>
  );
}

export function StatusBadge({ status }: { status: AppointmentStatus }) {
  const m = statusMeta[status];
  return <Badge tone={m.tone} label={m.label} />;
}

// Avisos -----------------------------------------------------------------

export function Banner({ tone = 'clay', title, children }: { tone?: Tone; title: string; children?: ReactNode }) {
  const t = toneColors(tone);
  const icon: IconName = tone === 'sage' ? 'check-circle' : tone === 'clay' ? 'alert-circle' : 'alert-triangle';
  return (
    <View style={{ flexDirection: 'row', gap: 10, padding: 14, borderRadius: 12, backgroundColor: t.bg, borderWidth: 1, borderColor: t.bg }}>
      <Feather name={icon} size={17} color={t.fg} style={{ marginTop: 1 }} />
      <View style={{ flex: 1, gap: 4 }}>
        <RNText style={{ color: t.fg, fontFamily: fonts.sansSemibold, fontSize: fs(14) }}>{title}</RNText>
        {typeof children === 'string' ? <Text variant="small" style={{ color: colors.ink }}>{children}</Text> : children}
      </View>
    </View>
  );
}

export function EmptyState({ icon, title, description, action }: { icon: IconName; title: string; description?: string; action?: ReactNode }) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: 28, paddingHorizontal: 16, gap: 8, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.sandStrong, borderRadius: radius.card }}>
      <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.sand, alignItems: 'center', justifyContent: 'center' }}>
        <Feather name={icon} size={22} color={colors.goldInk} />
      </View>
      <Text variant="title" style={{ textAlign: 'center' }}>{title}</Text>
      {description ? <Text variant="small" style={{ textAlign: 'center' }}>{description}</Text> : null}
      {action ? <View style={{ marginTop: 6 }}>{action}</View> : null}
    </View>
  );
}

// Formulário -------------------------------------------------------------

export function Field({ label, optional, error, hint, children }: { label: string; optional?: boolean; error?: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <Text variant="label">
        {label}
        {optional ? <Text variant="caption"> (opcional)</Text> : null}
      </Text>
      {children}
      {error ? (
        <Text variant="small" style={{ color: colors.clay }}>
          {error}
        </Text>
      ) : hint ? (
        typeof hint === 'string' ? <Text variant="caption">{hint}</Text> : hint
      ) : null}
    </View>
  );
}

export function Input({ invalid, style, multiline, ...rest }: TextInputProps & { invalid?: boolean }) {
  const [focused, setFocused] = useState(false);
  return (
    <TextInput
      placeholderTextColor={alpha(colors.muted, 0.7)}
      {...rest}
      multiline={multiline}
      onFocus={(e) => {
        setFocused(true);
        rest.onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocused(false);
        rest.onBlur?.(e);
      }}
      style={[
        styles.input,
        multiline && { minHeight: 96, paddingTop: 12, textAlignVertical: 'top' },
        focused && { borderColor: colors.goldInk },
        invalid && { borderColor: colors.clay },
        style,
      ]}
    />
  );
}

export function SearchInput({ value, onChangeText, placeholder }: { value: string; onChangeText: (v: string) => void; placeholder: string }) {
  return (
    <View style={{ justifyContent: 'center' }}>
      <View style={{ position: 'absolute', left: 14, zIndex: 1 }} pointerEvents="none">
        <Feather name="search" size={16} color={colors.muted} />
      </View>
      <Input value={value} onChangeText={onChangeText} placeholder={placeholder} style={{ paddingLeft: 40, paddingRight: 44 }} autoCorrect={false} accessibilityLabel={placeholder} />
      {value ? (
        <View style={{ position: 'absolute', right: 4 }}>
          <IconButton name="x" label="Limpar busca" onPress={() => onChangeText('')} />
        </View>
      ) : null}
    </View>
  );
}

export interface ChipOption<T extends string> {
  value: T;
  label: string;
  count?: number;
  disabled?: boolean;
}

export function ChipGroup<T extends string>({ options, value, onChange, wrap }: { options: ChipOption<T>[]; value: T; onChange: (v: T) => void; wrap?: boolean }) {
  const chips = options.map((o) => {
    const active = o.value === value;
    return (
      <Pressable
        key={o.value}
        onPress={() => onChange(o.value)}
        disabled={o.disabled}
        accessibilityRole="button"
        accessibilityState={{ selected: active, disabled: o.disabled }}
        style={{
          height: 36,
          paddingHorizontal: 14,
          borderRadius: radius.pill,
          borderWidth: 1,
          borderColor: active ? colors.brown : colors.sandStrong,
          backgroundColor: active ? colors.brown : colors.surface,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          opacity: o.disabled ? 0.4 : 1,
        }}
      >
        <RNText style={{ fontFamily: fonts.sansMedium, fontSize: fs(13), color: active ? colors.background : colors.brown }}>{o.label}</RNText>
        {o.count !== undefined ? <RNText style={{ fontFamily: fonts.sans, fontSize: fs(12), color: active ? alpha(colors.background, 0.8) : colors.muted }}>{o.count}</RNText> : null}
      </Pressable>
    );
  });
  if (wrap) return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{chips}</View>;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 16 }} style={{ marginHorizontal: -16, paddingLeft: 16, flexGrow: 0 }}>
      {chips}
    </ScrollView>
  );
}

export interface SelectOption {
  value: string;
  label: string;
  detail?: string;
}

/** Campo de escolha que abre uma lista de opções por baixo (bottom sheet). */
export function Select({ value, options, placeholder, onChange, title, invalid, disabled }: { value: string; options: SelectOption[]; placeholder: string; onChange: (v: string) => void; title: string; invalid?: boolean; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={`${title}: ${selected?.label ?? placeholder}`}
        style={[styles.input, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', opacity: disabled ? 0.5 : 1 }, invalid && { borderColor: colors.clay }]}
      >
        <RNText numberOfLines={1} style={{ flex: 1, fontFamily: fonts.sans, fontSize: fs(15), color: selected ? colors.ink : alpha(colors.muted, 0.8) }}>
          {selected?.label ?? placeholder}
        </RNText>
        <Feather name="chevron-down" size={18} color={colors.muted} />
      </Pressable>
      <Sheet visible={open} onClose={() => setOpen(false)} title={title}>
        {options.map((o) => {
          const active = o.value === value;
          return (
            <Pressable
              key={o.value}
              onPress={() => {
                onChange(o.value);
                setOpen(false);
              }}
              style={({ pressed }) => ({ paddingVertical: 13, paddingHorizontal: 14, borderRadius: 12, backgroundColor: active ? colors.sand : pressed ? alpha(colors.sand, 0.6) : 'transparent', flexDirection: 'row', alignItems: 'center', gap: 10 })}
            >
              <View style={{ flex: 1 }}>
                <Text variant="label">{o.label}</Text>
                {o.detail ? <Text variant="caption">{o.detail}</Text> : null}
              </View>
              {active ? <Feather name="check" size={18} color={colors.goldInk} /> : null}
            </Pressable>
          );
        })}
      </Sheet>
    </>
  );
}

export function Sheet({ visible, onClose, title, children, footer }: { visible: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: (colors.isDark ? 'rgba(0,0,0,0.6)' : alpha(colors.brownDeep, 0.35)) }]} onPress={onClose} accessibilityLabel="Fechar" />
        <View style={{ maxHeight: '85%', backgroundColor: colors.background, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingBottom: Math.max(insets.bottom, 12), width: '100%', maxWidth: 720, alignSelf: 'center' }}>
          <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.sandStrong, marginTop: 10 }} />
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 10, paddingBottom: 8 }}>
            <Text variant="heading" style={{ flex: 1 }}>
              {title}
            </Text>
            <IconButton name="x" label="Fechar" onPress={onClose} />
          </View>
          <ScrollView contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 12 }} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
          {footer ? <View style={{ paddingHorizontal: 16, paddingTop: 8, gap: 8 }}>{footer}</View> : null}
        </View>
      </View>
    </Modal>
  );
}

export function ConfirmDialog({ visible, title, description, confirmLabel, onConfirm, onCancel, danger }: { visible: boolean; title: string; description: string; confirmLabel: string; onConfirm: () => void; onCancel: () => void; danger?: boolean }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20, backgroundColor: (colors.isDark ? 'rgba(0,0,0,0.6)' : alpha(colors.brownDeep, 0.35)) }}>
        <View style={{ width: '100%', maxWidth: 420, backgroundColor: colors.background, borderRadius: 18, padding: 22, gap: 10 }}>
          <Text variant="heading">{title}</Text>
          <Text variant="small">{description}</Text>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 12, justifyContent: 'flex-end' }}>
            <Button label="Voltar" variant="secondary" onPress={onCancel} />
            <Button label={confirmLabel} variant={danger ? 'danger' : 'primary'} onPress={onConfirm} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

export function InfoRow({ label, value }: { label: string; value?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', gap: 12, paddingVertical: 10 }}>
      <Text variant="small" style={{ width: 130 }}>
        {label}
      </Text>
      <View style={{ flex: 1 }}>{typeof value === 'string' || value === undefined || value === '' ? <Text variant="body" style={{ fontSize: fs(14) }}>{value || '—'}</Text> : value}</View>
    </View>
  );
}

// Estilos calculados na hora, para acompanhar a paleta escolhida.
const styles = {
  get card(): ViewStyle {
    return { backgroundColor: colors.surface, borderRadius: radius.card, borderWidth: 1, borderColor: colors.line, padding: 16, ...shadow };
  },
  get input(): TextStyle {
    return { minHeight: Math.round(46 * Math.max(1, ui.scale)), borderRadius: radius.field, borderWidth: 1, borderColor: colors.sandStrong, backgroundColor: colors.surface, paddingHorizontal: 14, fontFamily: fonts.sans, fontSize: fs(15), color: colors.ink };
  },
};

/** Chave liga/desliga com as cores do app (na web o botão vinha verde-água e, no modo escuro, a trilha sumia). */
export function Toggle({ trackColor, ...rest }: SwitchProps) {
  const on = (trackColor as { true?: string } | undefined)?.true ?? colors.sage;
  return (
    <Switch
      {...rest}
      trackColor={{ true: on, false: colors.sandStrong }}
      thumbColor={colors.surface}
      {...({ activeThumbColor: colors.surface, activeTrackColor: on } as object)}
    />
  );
}
