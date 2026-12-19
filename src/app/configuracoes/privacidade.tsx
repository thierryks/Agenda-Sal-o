import * as Linking from 'expo-linking';
import { useState } from 'react';
import { Platform, Share, View } from 'react-native';

import { LegalLinks, useLegalInfo } from '@/components/Legal';
import { Banner, Button, Card, CardHeader, InfoRow, Screen, Text } from '@/components/ui';
import { useDb } from '@/data/store';
import { versionLabel } from '@/lib/legal';

function dateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso));
  } catch {
    return iso.slice(0, 16).replace('T', ' ');
  }
}

/** Privacidade e termos: aceite registrado, documentos, cópia dos dados e pedido de exclusão (LGPD art. 18). */
export default function PrivacySettings() {
  const { legal, session, me, settings, scoped, members, invites } = useDb();
  const info = useLegalInfo();
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const cloud = session?.mode === 'cloud';

  async function exportData() {
    setMsg(null);
    const account = { nome: session?.userName ?? '', email: session?.email ?? '', aceite: legal.accepted ?? null };
    const payload = me.isOwner
      ? {
          exportadoEm: new Date().toISOString(),
          conta: account,
          salao: { ...settings, logoUri: settings.logoUri ? '(imagem)' : '' },
          profissionais: scoped.professionals,
          servicos: scoped.services,
          clientes: scoped.clients,
          agendamentos: scoped.appointments,
          bloqueios: scoped.blocks,
          horariosFixos: scoped.recurringBlocks,
          despesas: scoped.expenses,
          equipe: members.map((m) => ({ nome: m.name, funcao: m.role === 'owner' ? 'dona' : 'equipe', agenda: m.agendaAccess, financeiro: m.financeAccess })),
          convites: invites.map((i) => ({ email: i.email, criadoEm: i.createdAt })),
        }
      : { exportadoEm: new Date().toISOString(), conta: account, salao: settings.storeName };
    const json = JSON.stringify(payload, null, 2);
    const fileName = `agenda-de-salao-dados-${new Date().toISOString().slice(0, 10)}.json`;
    try {
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setMsg({ ok: `Arquivo ${fileName} baixado.` });
      } else {
        await Share.share({ title: fileName, message: json });
      }
    } catch {
      setMsg({ error: 'Não foi possível gerar a cópia agora. Tente de novo.' });
    }
  }

  const requestText = [
    'Olá! Quero exercer meus direitos de titular de dados (LGPD, art. 18).',
    `Conta: ${session?.email ?? ''}`,
    `Salão: ${settings.storeName}`,
    'Pedido: [ex.: excluir minha conta e meus dados / corrigir dados / saber com quem os dados são compartilhados]',
  ].join('\n');
  const canEmail = !!info.privacyEmail;
  const canWhatsapp = !!info.sellerWhatsapp;

  return (
    <Screen padBottom={48}>
      <Card style={{ gap: 4 }}>
        <CardHeader title="Seu aceite" />
        {legal.accepted ? (
          <>
            <InfoRow label="Aceito em" value={dateTime(legal.accepted.acceptedAt)} />
            <InfoRow label="Termos de Uso" value={`versão de ${versionLabel(legal.accepted.termsVersion)}`} />
            <InfoRow label="Política de Privacidade" value={`versão de ${versionLabel(legal.accepted.privacyVersion)}`} />
          </>
        ) : (
          <Text variant="small">{cloud ? 'Ainda não há aceite registrado para esta conta.' : 'Na demonstração não há aceite registrado.'}</Text>
        )}
      </Card>

      <View style={{ gap: 10 }}>
        <Text variant="heading">Documentos</Text>
        <LegalLinks />
      </View>

      <Card style={{ gap: 10 }}>
        <CardHeader title="Seus dados" />
        <Text variant="small">
          {me.isOwner
            ? 'Baixe uma cópia de tudo o que o salão guarda no app (clientes, agenda, serviços, financeiro e equipe), num arquivo que pode ser aberto em outros sistemas.'
            : 'Baixe uma cópia dos dados da sua conta. Os dados do salão ficam com a dona da conta.'}
        </Text>
        {msg?.error ? <Banner title={msg.error} /> : null}
        {msg?.ok ? <Banner tone="sage" title={msg.ok} /> : null}
        <Button label="Baixar meus dados" icon="download" variant="secondary" onPress={exportData} />
      </Card>

      <Card style={{ gap: 10 }}>
        <CardHeader title="Pedir exclusão / exercer direitos" />
        <Text variant="small">
          Você pode pedir a exclusão da conta e dos dados, correção, informações sobre o uso ou revogar o consentimento. Respondemos em até 15 dias.
          {me.isOwner ? ' Se uma cliente pedir para apagar os dados dela, você mesma pode desativar ou editar o cadastro na tela da cliente.' : ''}
        </Text>
        {canEmail ? (
          <Button
            label="Enviar pedido por e-mail"
            icon="mail"
            variant="secondary"
            onPress={() => Linking.openURL(`mailto:${info.privacyEmail}?subject=${encodeURIComponent('Pedido LGPD - Agenda de Salão')}&body=${encodeURIComponent(requestText)}`)}
          />
        ) : null}
        {canWhatsapp ? (
          <Button label="Enviar pedido pelo WhatsApp" icon="message-circle" variant="secondary" onPress={() => Linking.openURL(`https://wa.me/${info.sellerWhatsapp}?text=${encodeURIComponent(requestText)}`)} />
        ) : null}
        {!canEmail && !canWhatsapp ? <Text variant="caption">Os contatos para pedidos ainda não foram informados. Veja a Política de Privacidade.</Text> : null}
      </Card>
    </Screen>
  );
}
