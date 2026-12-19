import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Card, Icon, Text } from './ui';
import { useDb } from '@/data/store';
import * as remote from '@/data/supabase/remote';
import { EMPTY_LEGAL_INFO, versionLabel, type LegalDoc, type LegalInfo } from '@/lib/legal';
import { colors } from '@/lib/theme';

/** Dados de quem responde pela privacidade. Logado vem do app; sem login, pergunta ao servidor. */
export function useLegalInfo(): LegalInfo {
  const { legal, session } = useDb();
  const [publicInfo, setPublicInfo] = useState<LegalInfo>(EMPTY_LEGAL_INFO);
  const hasInfo = !!(legal.info.legalName || legal.info.privacyEmail || legal.info.sellerWhatsapp);
  useEffect(() => {
    if (hasInfo) return;
    let alive = true;
    remote
      .publicLegalInfo()
      .then((i) => alive && i && setPublicInfo(i))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [hasInfo, session?.mode]);
  return hasInfo ? legal.info : publicInfo;
}

/** Texto completo de um documento (Termos ou Política). */
export function LegalDocView({ doc }: { doc: LegalDoc }) {
  return (
    <View style={{ gap: 16 }}>
      <View style={{ gap: 4 }}>
        <Text variant="display">{doc.title}</Text>
        <Text variant="caption">Versão de {versionLabel(doc.version)}</Text>
      </View>
      {doc.intro.map((p, i) => (
        <Text key={i} variant="body">
          {p}
        </Text>
      ))}
      {doc.sections.map((s) => (
        <View key={s.title} style={{ gap: 8 }}>
          <Text variant="heading">{s.title}</Text>
          {s.body.map((p, i) =>
            p.startsWith('• ') ? (
              <View key={i} style={{ flexDirection: 'row', gap: 8, paddingLeft: 4 }}>
                <Text variant="body" style={{ color: colors.goldInk }}>
                  •
                </Text>
                <Text variant="body" style={{ flex: 1 }}>
                  {p.slice(2)}
                </Text>
              </View>
            ) : (
              <Text key={i} variant="body">
                {p}
              </Text>
            ),
          )}
        </View>
      ))}
    </View>
  );
}

/** Atalhos para abrir os dois documentos. */
export function LegalLinks() {
  const items = [
    { href: '/legal/termos' as const, icon: 'file-text' as const, title: 'Termos de Uso', detail: 'Regras de uso, planos e responsabilidades' },
    { href: '/legal/privacidade' as const, icon: 'shield' as const, title: 'Política de Privacidade', detail: 'Quais dados guardamos, por quê e seus direitos' },
  ];
  return (
    <View style={{ gap: 10 }}>
      {items.map((it) => (
        <Pressable key={it.href} onPress={() => router.push(it.href)} accessibilityRole="link" accessibilityLabel={`Ler ${it.title}`} style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}>
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14 }}>
            <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.sand, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={it.icon} color={colors.goldInk} />
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="title">{it.title}</Text>
              <Text variant="small">{it.detail}</Text>
            </View>
            <Icon name="chevron-right" />
          </Card>
        </Pressable>
      ))}
    </View>
  );
}

/** Caixa de aceite: "Li e aceito os Termos de Uso e a Política de Privacidade". */
export function AcceptCheckbox({ checked, onChange, invalid, disabled }: { checked: boolean; onChange: (v: boolean) => void; invalid?: boolean; disabled?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
      <Pressable
        onPress={() => !disabled && onChange(!checked)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked, disabled }}
        accessibilityLabel="Li e aceito os Termos de Uso e a Política de Privacidade"
        hitSlop={8}
        style={{
          width: 24,
          height: 24,
          marginTop: 1,
          borderRadius: 6,
          borderWidth: 2,
          borderColor: invalid ? colors.clay : checked ? colors.brown : colors.line,
          backgroundColor: checked ? colors.brown : 'transparent',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {checked ? <Icon name="check" size={16} color={colors.background} /> : null}
      </Pressable>
      <Text variant="small" style={{ flex: 1 }}>
        <Text variant="small" onPress={() => !disabled && onChange(!checked)}>
          Li e aceito os{' '}
        </Text>
        <Text variant="small" style={{ color: colors.goldInk, textDecorationLine: 'underline' }} onPress={() => router.push('/legal/termos')} accessibilityRole="link">
          Termos de Uso
        </Text>
        <Text variant="small" onPress={() => !disabled && onChange(!checked)}>
          {' '}e a{' '}
        </Text>
        <Text variant="small" style={{ color: colors.goldInk, textDecorationLine: 'underline' }} onPress={() => router.push('/legal/privacidade')} accessibilityRole="link">
          Política de Privacidade
        </Text>
        <Text variant="small" onPress={() => !disabled && onChange(!checked)}>
          , e confirmo que tenho 18 anos ou mais.
        </Text>
      </Text>
    </View>
  );
}
