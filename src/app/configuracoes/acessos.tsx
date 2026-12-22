import { useState } from 'react';
import { View } from 'react-native';

import { Badge, Banner, Button, Card, ConfirmDialog, Divider, Field, IconButton, Input, Screen, Select, Text } from '@/components/ui';
import { useDb, ValidationError } from '@/data/store';
import { money } from '@/lib/format';
import { openScreen } from '@/lib/nav';
import { agendaAccessLabel, clientsAccessLabel, financeAccessLabel, planLabel, planPrice } from '@/lib/plans';
import type { AgendaAccess, ClientsAccess, FinanceAccess, Member } from '@/lib/types';
import { restricted } from '@/components/OwnerOnly';

const agendaOptions = (Object.keys(agendaAccessLabel) as AgendaAccess[]).map((k) => ({ value: k, label: agendaAccessLabel[k].label, detail: agendaAccessLabel[k].detail }));
const financeOptions = (Object.keys(financeAccessLabel) as FinanceAccess[]).map((k) => ({ value: k, label: financeAccessLabel[k].label, detail: financeAccessLabel[k].detail }));
const clientsOptions = (Object.keys(clientsAccessLabel) as ClientsAccess[]).map((k) => ({ value: k, label: clientsAccessLabel[k].label, detail: clientsAccessLabel[k].detail }));

/** Quem marca para a equipe inteira precisa escolher qualquer cliente. */
function ClientsField({ name, agenda, value, onChange }: { name?: string; agenda: AgendaAccess; value: ClientsAccess; onChange: (v: ClientsAccess) => void }) {
  return (
    <Field label="Clientes" hint={agenda === 'edit_team' ? 'Quem marca para a equipe vê todas as clientes.' : undefined}>
      {agenda === 'edit_team' ? (
        <Text variant="small">{clientsAccessLabel.all.label}</Text>
      ) : (
        <Select title={name ? `Clientes de ${name}` : 'Clientes'} placeholder="Clientes" value={value} options={clientsOptions} onChange={(v) => onChange(v as ClientsAccess)} />
      )}
    </Field>
  );
}

/** Dona: quem tem login na loja, convites e o que cada pessoa pode ver. */
function AccessSettings() {
  const { cloud, appConfig, plan, members, invites, scoped, inviteMember, cancelInvite, setMemberAccess, removeMember } = useDb();
  const [email, setEmail] = useState('');
  const [professionalId, setProfessionalId] = useState('');
  const [agenda, setAgenda] = useState<AgendaAccess>('view_team');
  const [finance, setFinance] = useState<FinanceAccess>('own');
  const [clients, setClients] = useState<ClientsAccess>('own');
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [removing, setRemoving] = useState<Member | null>(null);

  const linked = new Set([...members.map((m) => m.professionalId), ...invites.map((i) => i.professionalId)].filter(Boolean));
  const freeProfessionals = scoped.professionals.filter((p) => p.active && !linked.has(p.id));
  const proName = (id?: string) => scoped.professionals.find((p) => p.id === id)?.name;
  const full = plan.used >= plan.seats;

  function invite() {
    setMsg(null);
    try {
      inviteMember({ email, professionalId: professionalId || undefined, agendaAccess: agenda, financeAccess: finance, clientsAccess: clients });
      setMsg({ ok: `Convite criado. Peça para ${email.trim()} criar a conta no app (Minha conta › Ainda não tenho conta) com este e-mail.` });
      setEmail('');
      setProfessionalId('');
    } catch (err) {
      setMsg({ error: err instanceof ValidationError ? err.message : 'Não foi possível convidar.' });
    }
  }

  return (
    <Screen padBottom={48}>
      <Card style={{ gap: 6 }}>
        <Text variant="caption">Plano</Text>
        <Text variant="title">
          {planLabel[plan.plan]} · {money(planPrice(plan.plan, plan.seats, appConfig.prices))}/mês
        </Text>
        <Text variant="small">
          {plan.used} de {plan.seats} {plan.seats === 1 ? 'acesso usado' : 'acessos usados'} (contando convites que ainda não foram aceitos).
        </Text>
        <Button label="Ver plano ou ativar código" variant="link" size="sm" style={{ alignSelf: 'flex-start' }} onPress={() => openScreen('/configuracoes/plano')} />
      </Card>

      {!cloud ? <Banner tone="amber" title="Logins da equipe funcionam na conta on-line (Minha conta). Na demonstração você pode ver como fica." /> : null}

      <Text variant="heading">Quem tem acesso</Text>
      <View style={{ gap: 10 }}>
        {members.length === 0 ? <Text variant="small">Só você, por enquanto.</Text> : null}
        {members.map((m) => (
          <Card key={m.userId} style={{ gap: 10, padding: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text variant="title" style={{ flex: 1 }} numberOfLines={1}>{m.name}</Text>
              {m.role === 'owner' ? <Badge tone="gold" label="Dona" icon="star" /> : <IconButton name="user-x" label={`Tirar o acesso de ${m.name}`} onPress={() => setRemoving(m)} />}
            </View>
            {m.role === 'owner' ? (
              <Text variant="small">Vê e muda tudo.</Text>
            ) : (
              <>
                <Field label="Agenda">
                  <Select title={`Agenda de ${m.name}`} placeholder="Agenda" value={m.agendaAccess} options={agendaOptions} onChange={(v) => setMemberAccess(m.userId, { ...m, agendaAccess: v as AgendaAccess })} />
                </Field>
                <Field label="Financeiro">
                  <Select title={`Financeiro de ${m.name}`} placeholder="Financeiro" value={m.financeAccess} options={financeOptions} onChange={(v) => setMemberAccess(m.userId, { ...m, financeAccess: v as FinanceAccess })} />
                </Field>
                <ClientsField name={m.name} agenda={m.agendaAccess} value={m.clientsAccess} onChange={(v) => setMemberAccess(m.userId, { ...m, clientsAccess: v })} />
              </>
            )}
          </Card>
        ))}
      </View>

      {invites.length > 0 ? (
        <>
          <Text variant="heading">Convites esperando</Text>
          <Card style={{ padding: 14 }}>
            {invites.map((i, idx) => (
              <View key={i.id}>
                {idx > 0 ? <Divider /> : null}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Text variant="label">{i.email}</Text>
                    <Text variant="caption">
                      {proName(i.professionalId) ? `${proName(i.professionalId)} · ` : ''}
                      {agendaAccessLabel[i.agendaAccess].label} · {financeAccessLabel[i.financeAccess].label} · {clientsAccessLabel[i.agendaAccess === 'edit_team' ? 'all' : i.clientsAccess].label}
                    </Text>
                  </View>
                  <IconButton name="x" label={`Cancelar convite de ${i.email}`} onPress={() => cancelInvite(i.id)} />
                </View>
              </View>
            ))}
          </Card>
        </>
      ) : null}

      <Text variant="heading">Convidar pessoa</Text>
      {full ? (
        <Banner tone="amber" title="Todos os acessos do plano estão em uso">
          {plan.plan === 'individual' ? 'O plano Individual tem um acesso só. Para dar login a outras pessoas, ative um código do plano Equipe em Configurações › Plano.' : 'Todas as vagas do plano estão em uso. Para convidar mais alguém, ative um código com mais pessoas em Configurações › Plano.'}
        </Banner>
      ) : (
        <Card style={{ gap: 12 }}>
          {msg?.error ? <Banner title={msg.error} /> : null}
          {msg?.ok ? <Banner tone="sage" title={msg.ok} /> : null}
          <Field label="E-mail da pessoa">
            <Input value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" placeholder="nome@email.com" />
          </Field>
          <Field label="Na agenda ela é" hint="As profissionais aparecem em Configurações › Equipe.">
            <Select
              title="Profissional"
              placeholder="Escolha (ou deixe sem)"
              value={professionalId}
              onChange={setProfessionalId}
              options={[{ value: '', label: 'Não atende (ex.: recepção)' }, ...freeProfessionals.map((p) => ({ value: p.id, label: p.name }))]}
            />
          </Field>
          <Field label="Agenda">
            <Select title="Agenda" placeholder="Agenda" value={agenda} onChange={(v) => setAgenda(v as AgendaAccess)} options={agendaOptions} />
          </Field>
          <Field label="Financeiro">
            <Select title="Financeiro" placeholder="Financeiro" value={finance} onChange={(v) => setFinance(v as FinanceAccess)} options={financeOptions} />
          </Field>
          <ClientsField agenda={agenda} value={clients} onChange={setClients} />
          <Button label="Criar convite" icon="send" onPress={invite} />
          <Text variant="caption">A pessoa cria a conta no app com este e-mail e entra direto na sua loja, já com as permissões acima.</Text>
        </Card>
      )}

      <ConfirmDialog
        visible={removing !== null}
        title={removing ? `Tirar o acesso de ${removing.name}?` : ''}
        description="Ela não consegue mais entrar na loja. Os atendimentos e o cadastro dela na agenda continuam."
        confirmLabel="Tirar acesso"
        danger
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          if (removing) removeMember(removing.userId);
          setRemoving(null);
        }}
      />
    </Screen>
  );
}

export default restricted(AccessSettings);
