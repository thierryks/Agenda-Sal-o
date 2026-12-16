import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { ClientBadges } from '@/components/ClientBadges';
import { TabScreen } from '@/components/shared';
import { Button, Card, ChipGroup, EmptyState, Fab, Icon, PageHeader, SearchInput, Text } from '@/components/ui';
import { useDb, useNow } from '@/data/store';
import { formatPhone, normalizeText, shortDate, time } from '@/lib/format';
import { clientOverviews, matchesClientFilter, type ClientFilter } from '@/lib/rules';
import { colors } from '@/lib/theme';
import type { Client } from '@/lib/types';
import { openScreen } from '@/lib/nav';

const URL_FILTER: Record<string, ClientFilter> = { ativas: 'active', inativas: 'inactive', novas: 'new', manutencao: 'maintenance_due' };
const PAGE = 20;

function matchesSearch(c: Client, q: string) {
  const t = q.trim();
  if (!t) return true;
  const digits = t.replace(/\D/g, '');
  if (digits.length >= 3 && c.phone.includes(digits)) return true;
  return normalizeText(c.fullName).includes(normalizeText(t));
}

export default function ClientsScreen() {
  const params = useLocalSearchParams<{ filtro?: string; busca?: string }>();
  const { scoped } = useDb();
  const now = useNow();
  const [query, setQuery] = useState(params.busca ?? '');
  const [filter, setFilter] = useState<ClientFilter>(URL_FILTER[params.filtro ?? ''] ?? 'active');
  const [limit, setLimit] = useState(PAGE);

  // Quando outra tela abre a lista com ?filtro=..., aplica o filtro.
  const [lastParam, setLastParam] = useState(params.filtro);
  if (params.filtro !== lastParam) {
    setLastParam(params.filtro);
    if (params.filtro && URL_FILTER[params.filtro]) setFilter(URL_FILTER[params.filtro]);
  }

  const serviceName = useMemo(() => new Map(scoped.services.map((s) => [s.id, s.name])), [scoped.services]);
  const overviews = useMemo(() => clientOverviews(scoped.clients, scoped.appointments, scoped.services, now), [scoped, now]);
  const searched = overviews.filter((o) => matchesSearch(o.client, query));
  const list = searched.filter((o) => matchesClientFilter(o, filter));

  const filters: { value: ClientFilter; label: string }[] = [
    { value: 'active', label: 'Ativas' },
    { value: 'maintenance_due', label: 'Manutenção pendente' },
    { value: 'new', label: 'Novas' },
    { value: 'inactive', label: 'Inativas' },
    { value: 'all', label: 'Todas' },
  ];

  return (
    <TabScreen overlay={<Fab label="Nova cliente" onPress={() => openScreen('/cliente/novo')} />}>
      <PageHeader title="Clientes" description="Busque por nome ou telefone. Clientes desativadas continuam no histórico." />
      <SearchInput value={query} onChangeText={(v) => { setQuery(v); setLimit(PAGE); }} placeholder="Buscar por nome ou telefone" />
      <ChipGroup options={filters.map((f) => ({ ...f, count: searched.filter((o) => matchesClientFilter(o, f.value)).length }))} value={filter} onChange={(v) => { setFilter(v); setLimit(PAGE); }} />

      {list.length === 0 ? (
        <EmptyState
          icon="users"
          title={query ? 'Nenhuma cliente encontrada' : 'Nenhuma cliente neste filtro'}
          description={query ? `Não achamos “${query}”. Confira a grafia ou busque pelo telefone.` : 'Escolha outro filtro ou cadastre uma nova cliente.'}
          action={<Button label="Nova cliente" icon="user-plus" variant="secondary" onPress={() => openScreen('/cliente/novo')} />}
        />
      ) : (
        <View style={{ gap: 10 }}>
          {list.slice(0, limit).map((o) => (
            <Pressable key={o.client.id} onPress={() => openScreen({ pathname: '/cliente/[id]', params: { id: o.client.id } })} style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}>
              <Card style={{ padding: 14, gap: 10 }}>
                <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Text variant="title" numberOfLines={1}>{o.client.fullName}</Text>
                    <Text variant="small">{formatPhone(o.client.phone)}</Text>
                  </View>
                  <Icon name="chevron-right" />
                </View>
                <ClientBadges overview={o} />
                <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 10, gap: 12 }}>
                  <View style={{ flex: 1 }}>
                    <Text variant="caption">Último atendimento</Text>
                    <Text variant="small" style={{ color: colors.ink }}>{o.timeline.lastCompleted ? shortDate(o.timeline.lastCompleted.startAt) : '—'}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text variant="caption">Próximo</Text>
                    <Text variant="small" style={{ color: colors.ink }}>{o.timeline.nextActive ? `${shortDate(o.timeline.nextActive.startAt)} às ${time(o.timeline.nextActive.startAt)}` : '—'}</Text>
                  </View>
                </View>
                {o.client.preferredService ? <Text variant="caption">Preferido: {serviceName.get(o.client.preferredService) ?? '—'}</Text> : null}
              </Card>
            </Pressable>
          ))}
          <Text variant="small">{list.length} {list.length === 1 ? 'cliente' : 'clientes'}</Text>
          {list.length > limit ? <Button label="Mostrar mais" variant="secondary" onPress={() => setLimit((l) => l + PAGE)} /> : null}
        </View>
      )}
    </TabScreen>
  );
}
