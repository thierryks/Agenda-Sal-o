import { useState } from 'react';
import { View } from 'react-native';

import { Banner, Button, Card, ChipGroup, Field, Input, Screen, Text } from '@/components/ui';
import { useDb } from '@/data/store';
import { addDays, todayKey, toIso } from '@/lib/format';
import { DEFAULT_TEMPLATES, fillTemplate, MESSAGE_KINDS, messageMeta, TEMPLATE_VARIABLES, type MessageKind } from '@/lib/messages';
import { goBack } from '@/lib/nav';
import { colors } from '@/lib/theme';
import type { Appointment } from '@/lib/types';
import { restricted } from '@/components/OwnerOnly';

/** Horário de exemplo para mostrar como a mensagem vai ficar. */
function sampleAppointment(professionalName: string): Appointment {
  const day = addDays(todayKey(), 1);
  const now = new Date().toISOString();
  return {
    id: 'exemplo',
    tenantId: '',
    clientId: '',
    clientName: 'Ana Souza',
    serviceId: '',
    serviceName: 'Volume brasileiro',
    professionalId: '',
    professionalName: professionalName || 'Bruna',
    startAt: toIso(day, '14:00'),
    endAt: toIso(day, '16:00'),
    status: 'confirmed',
    priceInCents: 18000,
    signalInCents: 5000,
    paidInCents: 18000,
    source: 'whatsapp',
    history: [],
    createdAt: now,
    updatedAt: now,
  };
}

function MessageSettings() {
  const { settings, updateSettings } = useDb();
  const [kind, setKind] = useState<MessageKind>('reminder');
  const [texts, setTexts] = useState<Record<MessageKind, string>>(() => {
    const out = {} as Record<MessageKind, string>;
    for (const k of MESSAGE_KINDS) out[k] = settings.messageTemplates?.[k]?.trim() ? settings.messageTemplates[k]! : DEFAULT_TEMPLATES[k];
    return out;
  });
  const [pix, setPix] = useState(settings.pixKey ?? '');
  const [error, setError] = useState<string | null>(null);

  const sample = sampleAppointment(settings.ownerName.split(' ')[0] ?? '');
  const preview = fillTemplate(texts[kind], sample, { storeName: settings.storeName, pixKey: pix });

  function save() {
    for (const k of MESSAGE_KINDS) {
      if (!texts[k].trim()) return setError(`A mensagem "${messageMeta[k].label}" está vazia. Escreva um texto ou volte ao padrão.`);
      if (texts[k].length > 1000) return setError(`A mensagem "${messageMeta[k].label}" passou de 1000 letras.`);
    }
    setError(null);
    // Guarda só o que mudou; o resto segue o texto padrão (e melhora junto com o app).
    const changed: Partial<Record<MessageKind, string>> = {};
    for (const k of MESSAGE_KINDS) if (texts[k].trim() !== DEFAULT_TEMPLATES[k]) changed[k] = texts[k].trim();
    updateSettings({ messageTemplates: changed, pixKey: pix.trim() });
    goBack('/configuracoes');
  }

  return (
    <Screen padBottom={48}>
      <Text variant="small">
        Estas mensagens abrem no WhatsApp com o texto pronto para a cliente. Você só confere e toca em enviar. Use as palavras entre chaves para o app trocar pelos dados do horário.
      </Text>
      {error ? <Banner title={error} /> : null}

      <Field label="Sua chave Pix" optional hint="Vai na mensagem de pedir sinal. Pode ser celular, e-mail, CPF ou chave aleatória.">
        <Input value={pix} onChangeText={setPix} placeholder="Ex.: (21) 90000-0000" maxLength={140} autoCapitalize="none" />
      </Field>

      <ChipGroup wrap options={MESSAGE_KINDS.map((k) => ({ value: k, label: messageMeta[k].label }))} value={kind} onChange={setKind} />
      <Text variant="caption">{messageMeta[kind].description}</Text>
      <Field label={`Texto: ${messageMeta[kind].label}`}>
        <Input value={texts[kind]} onChangeText={(v) => setTexts((t) => ({ ...t, [kind]: v }))} multiline maxLength={1000} style={{ minHeight: 120 }} />
      </Field>
      {texts[kind] !== DEFAULT_TEMPLATES[kind] ? (
        <Button label="Voltar ao texto padrão" variant="link" size="sm" style={{ alignSelf: 'flex-start' }} onPress={() => setTexts((t) => ({ ...t, [kind]: DEFAULT_TEMPLATES[kind] }))} />
      ) : null}

      <Card style={{ gap: 6, backgroundColor: colors.sageSoft, borderColor: colors.sageSoft }}>
        <Text variant="caption">Como a cliente vai receber (exemplo)</Text>
        <Text variant="small" style={{ color: colors.ink }}>{preview}</Text>
      </Card>

      <View style={{ gap: 4 }}>
        <Text variant="label">Palavras que o app troca</Text>
        {TEMPLATE_VARIABLES.map((v) => (
          <Text key={v.key} variant="caption">
            <Text variant="caption" style={{ color: colors.goldInk }}>{`{${v.key}}`}</Text> {v.label}
          </Text>
        ))}
      </View>

      <Button label="Salvar mensagens" size="lg" onPress={save} />
    </Screen>
  );
}

export default restricted(MessageSettings);
