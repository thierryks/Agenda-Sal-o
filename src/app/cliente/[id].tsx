import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';

import { ClientBadges } from '@/components/ClientBadges';
import { AppointmentList } from '@/components/shared';
import { Banner, Button, Card, ChipGroup, ConfirmDialog, Divider, EmptyState, Icon, InfoRow, Screen, Text } from '@/components/ui';
import { friendlyError, useDb, useNow } from '@/data/store';
import { sendBookingLink } from '@/lib/bookingLink';
import { dayMonth, formatPhone, shortDate, whatsappUrl } from '@/lib/format';
import { clientOverviews, clientSourceLabel, occupiesSchedule, studioSettings } from '@/lib/rules';
import { alpha, colors, fs } from '@/lib/theme';
import { goTab, openScreen } from '@/lib/nav';

type Tab = 'geral' | 'agendamentos' | 'historico' | 'observacoes';

export default function ClientProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { scoped, setClientActive, settings, bookingUrl, me, cloud, anonymizeClient } = useDb();
  const [confirmErase, setConfirmErase] = useState(false);
  const [erasing, setErasing] = useState(false);
  const [eraseError, setEraseError] = useState<string | null>(null);
  const now = useNow();
  const [tab, setTab] = useState<Tab>('geral');
  const [confirm, setConfirm] = useState(false);
  const [showRestricted, setShowRestricted] = useState(false);

  const client = scoped.clients.find((c) => c.id === id);
  const overview = useMemo(() => (client ? clientOverviews([client], scoped.appointments, scoped.services, now)[0] : null), [client, scoped, now]);

  if (!client || !overview) {
    return (
      <Screen>
        <EmptyState icon="user-x" title="Cliente não encontrada" description="Ela pode ter sido cadastrada em outra empresa ou o endereço está incorreto." action={<Button label="Voltar para clientes" variant="secondary" onPress={() => goTab('/clientes')} />} />
      </Screen>
    );
  }

  const apts = scoped.appointments.filter((a) => a.clientId === client.id);
  const upcoming = apts.filter((a) => occupiesSchedule(a.status) && a.status !== 'completed' && new Date(a.endAt).getTime() >= now);
  const history = apts.filter((a) => !upcoming.includes(a)).reverse();
  const completed = history.filter((a) => a.status === 'completed');
  const preferred = scoped.services.find((s) => s.id === client.preferredService)?.name;
  const m = overview.maintenance;
  const w = studioSettings.maintenanceWindowDays;
  const maintenanceText = (() => {
    switch (m.kind) {
      case 'scheduled':
        return `Próximo horário já marcado para ${shortDate(m.appointment.startAt)}.`;
      case 'upcoming':
        return `Ideal entre ${dayMonth(m.dueFrom)} e ${dayMonth(m.dueTo)} (${w.from} a ${w.to} dias após o último atendimento).`;
      case 'due':
        return `No prazo agora: até ${dayMonth(m.dueTo)}. Vale chamar a cliente para marcar.`;
      case 'overdue':
        return `Passou do prazo há ${m.daysLate} ${m.daysLate === 1 ? 'dia' : 'dias'} (limite era ${dayMonth(m.dueTo)}). Pela política do studio, pode ser cobrada como nova aplicação.`;
      case 'none':
        return 'Ainda sem atendimento concluído para calcular.';
    }
  })();

  return (
    <Screen padBottom={48}>
      <Stack.Screen options={{ title: client.fullName.split(' ')[0] }} />
      <View style={{ gap: 8 }}>
        <Text variant="display" style={{ fontSize: fs(24) }}>{client.fullName}</Text>
        {client.anonymizedAt ? null : <Pressable onPress={() => Linking.openURL(whatsappUrl(client.phone))} accessibilityLabel={`Abrir WhatsApp de ${client.fullName}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name="message-circle" size={16} color={colors.goldInk} />
          <Text variant="label" style={{ color: colors.goldInk, textDecorationLine: 'underline' }}>{formatPhone(client.phone)}</Text>
          {client.instagram ? <Text variant="small"> · {client.instagram}</Text> : null}
        </Pressable>}
        <ClientBadges overview={overview} />
      </View>

      {client.anonymizedAt ? (
        <Banner tone="sage" title="Dados pessoais apagados">
          <Text variant="small">Apagados em {shortDate(client.anonymizedAt)} a pedido da cliente. Os atendimentos continuam no financeiro, sem nome nem telefone.</Text>
        </Banner>
      ) : null}
      {eraseError ? <Banner title={eraseError} /> : null}

      {client.anonymizedAt ? null : <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {client.active ? <Button label="Novo agendamento" icon="calendar" onPress={() => openScreen({ pathname: '/agendamento/novo', params: { cliente: client.id } })} /> : null}
        {client.active && settings.bookingEnabled && bookingUrl ? (
          <Button label="Enviar link de agendamento" icon="link" variant="secondary" onPress={() => sendBookingLink(bookingUrl, settings.storeName, { name: client.fullName, phone: client.phone })} />
        ) : null}
        <Button label="Editar" icon="edit-2" variant="secondary" onPress={() => openScreen({ pathname: '/cliente/editar/[id]', params: { id: client.id } })} />
        <Button label={client.active ? 'Desativar' : 'Reativar'} icon={client.active ? 'user-x' : 'user-check'} variant="ghost" onPress={() => setConfirm(true)} />
      </View>}

      <ChipGroup
        options={[
          { value: 'geral', label: 'Visão geral' },
          { value: 'agendamentos', label: `Agendamentos (${upcoming.length})` },
          { value: 'historico', label: `Histórico (${history.length})` },
          { value: 'observacoes', label: 'Observações' },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'geral' ? (
        <View style={{ gap: 16 }}>
          <Card attention={m.kind === 'due' || m.kind === 'overdue'} style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text variant="heading">Manutenção sugerida</Text>
              <Icon name="refresh-cw" color={colors.goldInk} />
            </View>
            <Text variant="small" style={{ color: colors.ink }}>{maintenanceText}</Text>
          </Card>

          <View style={{ flexDirection: 'row', gap: 10 }}>
            {[
              ['Concluídos', completed.length],
              ['Cancelamentos', overview.timeline.cancellations],
              ['Faltas', overview.timeline.noShows],
            ].map(([label, n]) => (
              <View key={label} style={{ flex: 1, backgroundColor: alpha(colors.sand, 0.5), borderRadius: 12, paddingVertical: 12, alignItems: 'center' }}>
                <Text variant="value" style={{ fontSize: fs(20) }}>{n}</Text>
                <Text variant="caption">{label}</Text>
              </View>
            ))}
          </View>

          {client.sensitivities ? (
            <Pressable onPress={() => setTab('observacoes')} style={{ flexDirection: 'row', gap: 8, alignItems: 'center', borderRadius: 12, borderWidth: 1, borderColor: 'rgba(108,76,103,0.3)', backgroundColor: 'rgba(239,229,237,0.5)', padding: 12 }}>
              <Icon name="shield" color={colors.mauve} />
              <Text variant="small" style={{ color: colors.mauve, flex: 1 }}>Há alergias ou sensibilidades registradas. Veja na aba Observações.</Text>
            </Pressable>
          ) : null}

          <Card>
            <Text variant="heading" style={{ marginBottom: 4 }}>Dados cadastrais</Text>
            <InfoRow label="Telefone" value={formatPhone(client.phone)} />
            <Divider />
            <InfoRow label="Nascimento" value={client.birthDate ? client.birthDate.split('-').reverse().join('/') : ''} />
            <Divider />
            <InfoRow label="Instagram" value={client.instagram} />
            <Divider />
            <InfoRow label="Serviço preferido" value={preferred} />
            <Divider />
            <InfoRow label="Contato de emergência" value={client.emergencyContact} />
            <Divider />
            <InfoRow label="Como conheceu" value={client.source ? clientSourceLabel[client.source] : ''} />
            <Divider />
            <InfoRow label="Cliente desde" value={shortDate(client.createdAt)} />
          </Card>

          <Text variant="label">Próximos horários</Text>
          <AppointmentList items={upcoming.slice(0, 3)} empty="Nenhum horário marcado." showDate />
          <Text variant="label">Últimos atendimentos</Text>
          <AppointmentList items={completed.slice(0, 3)} empty="Nenhum atendimento concluído ainda." showDate />
        </View>
      ) : null}

      {tab === 'agendamentos' ? <AppointmentList items={upcoming} empty="Nenhum horário marcado." showDate /> : null}
      {tab === 'historico' ? <AppointmentList items={history} empty="Sem histórico ainda. Atendimentos, cancelamentos e faltas aparecem aqui." showDate /> : null}

      {tab === 'observacoes' ? (
        <View style={{ gap: 16 }}>
          <Card style={{ gap: 6 }}>
            <Text variant="heading">Observações</Text>
            <Text variant="small" style={{ color: colors.ink }}>{client.notes ?? 'Nenhuma observação registrada.'}</Text>
          </Card>
          <View style={{ borderRadius: 14, borderWidth: 1, borderColor: 'rgba(108,76,103,0.3)', backgroundColor: 'rgba(239,229,237,0.5)', padding: 14, gap: 10 }}>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Icon name="shield" color={colors.mauve} />
              <View style={{ flex: 1 }}>
                <Text variant="label" style={{ color: colors.mauve }}>Alergias ou sensibilidades informadas</Text>
                <Text variant="caption">Só para cuidar do atendimento. Não aparece em relatórios nem em mensagens.</Text>
              </View>
            </View>
            {client.sensitivities ? (
              showRestricted ? (
                <>
                  <View style={{ backgroundColor: colors.surface, borderRadius: 10, padding: 12 }}>
                    <Text variant="body" style={{ fontSize: fs(14) }}>{client.sensitivities}</Text>
                  </View>
                  <Button label="Ocultar" icon="eye-off" size="sm" variant="secondary" style={{ alignSelf: 'flex-start' }} onPress={() => setShowRestricted(false)} />
                </>
              ) : (
                <Button label="Mostrar informação restrita" icon="eye" size="sm" variant="secondary" style={{ alignSelf: 'flex-start' }} onPress={() => setShowRestricted(true)} />
              )
            ) : (
              <Text variant="small">Nada informado.</Text>
            )}
          </View>
          <Text variant="caption">Fotos e fichas de anamnese entram em etapa futura, junto com o termo de consentimento.</Text>
          {cloud && me.isOwner && !client.anonymizedAt ? (
            <Card style={{ gap: 8 }}>
              <Text variant="label">Apagar dados pessoais</Text>
              <Text variant="caption">Quando a cliente pedir (direito garantido pela LGPD), apague nome, telefone, nascimento, Instagram, observações e alergias. Os atendimentos continuam no financeiro, sem identificar a cliente. Não dá para desfazer.</Text>
              <Button label={erasing ? 'Apagando…' : 'Apagar dados da cliente'} icon="trash-2" variant="ghost" size="sm" loading={erasing} style={{ alignSelf: 'flex-start' }} onPress={() => setConfirmErase(true)} />
            </Card>
          ) : null}
        </View>
      ) : null}

      <ConfirmDialog
        visible={confirmErase}
        title="Apagar dados da cliente?"
        description={`Nome, telefone, nascimento, Instagram, observações e alergias de ${client.fullName} serão apagados para sempre. Os valores dos atendimentos continuam no financeiro.`}
        confirmLabel="Apagar para sempre"
        danger
        onCancel={() => setConfirmErase(false)}
        onConfirm={async () => {
          setConfirmErase(false);
          setErasing(true);
          setEraseError(null);
          try {
            await anonymizeClient(client.id);
          } catch (err) {
            setEraseError(friendlyError(err, 'Não foi possível apagar os dados agora. Tente de novo.'));
          } finally {
            setErasing(false);
          }
        }}
      />

      <ConfirmDialog
        visible={confirm}
        title={client.active ? 'Desativar cliente?' : 'Reativar cliente?'}
        description={client.active ? `${client.fullName} deixa de aparecer na agenda e nas buscas de clientes ativas. O histórico é mantido e você pode reativar quando quiser.` : `${client.fullName} volta a aparecer na agenda e nas buscas.`}
        confirmLabel={client.active ? 'Desativar' : 'Reativar'}
        danger={client.active}
        onCancel={() => setConfirm(false)}
        onConfirm={() => {
          setClientActive(client.id, !client.active);
          setConfirm(false);
        }}
      />
    </Screen>
  );
}
