import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { TabScreen } from '@/components/shared';
import { Badge, Button, Card, ChipGroup, EmptyState, Fab, Icon, PageHeader, SearchInput, Text } from '@/components/ui';
import { useDb } from '@/data/store';
import { duration, money, normalizeText } from '@/lib/format';
import { categoryLabel } from '@/lib/rules';
import { colors, fs } from '@/lib/theme';
import type { Service } from '@/lib/types';
import { openScreen } from '@/lib/nav';

type F = 'active' | 'inactive' | 'all';
const match = (s: Service, f: F) => f === 'all' || (f === 'active' ? s.active : !s.active);

export default function ServicesScreen() {
  const { scoped, me } = useDb();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<F>('active');
  // Preço e duração são decisão da dona: a equipe só consulta.
  const openItem = (id: string) => (me.isOwner ? openScreen({ pathname: '/servico/[id]', params: { id } }) : undefined);

  const nq = normalizeText(q);
  const searched = scoped.services.filter((s) => !nq || normalizeText(s.name).includes(nq) || normalizeText(categoryLabel[s.category]).includes(nq));
  const list = searched.filter((s) => match(s, filter));

  return (
    <TabScreen overlay={me.isOwner ? <Fab label="Novo serviço" onPress={() => openItem('novo')} /> : undefined}>
      <PageHeader title="Serviços" description="Preço, duração e tempo de preparo de cada técnica. O preparo também bloqueia a agenda." />
      <SearchInput value={q} onChangeText={setQ} placeholder="Buscar por nome ou categoria" />
      <ChipGroup
        options={(['active', 'inactive', 'all'] as F[]).map((v) => ({ value: v, label: v === 'active' ? 'Ativos' : v === 'inactive' ? 'Inativos' : 'Todos', count: searched.filter((s) => match(s, v)).length }))}
        value={filter}
        onChange={setFilter}
      />
      {list.length === 0 ? (
        <EmptyState icon="scissors" title={q ? 'Nenhum serviço encontrado' : 'Nenhum serviço neste filtro'} description={q ? 'Tente outro nome ou categoria.' : 'Cadastre um serviço para usar na agenda.'} action={me.isOwner ? <Button label="Novo serviço" icon="plus" variant="secondary" onPress={() => openItem('novo')} /> : undefined} />
      ) : (
        <View style={{ gap: 10 }}>
          {list.map((s) => (
            <Pressable key={s.id} onPress={() => openItem(s.id)} accessibilityLabel={`Editar ${s.name}`} style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}>
              <Card style={[{ gap: 8 }, !s.active && { borderStyle: 'dashed', borderColor: colors.sandStrong, shadowOpacity: 0, elevation: 0 }]}>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Text variant="caption" style={{ color: colors.goldInk }}>{categoryLabel[s.category]}</Text>
                    <Text variant="title">{s.name}</Text>
                  </View>
                  {me.isOwner ? <Icon name="edit-2" size={16} /> : null}
                </View>
                {s.description ? <Text variant="small">{s.description}</Text> : null}
                <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 10, marginTop: 4 }}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text variant="value" style={{ fontSize: fs(20) }}>{money(s.priceInCents)}</Text>
                    <View style={{ flexDirection: 'row', gap: 5, alignItems: 'center', marginTop: 2 }}>
                      <Icon name="clock" size={13} />
                      <Text variant="caption">{duration(s.durationMinutes)} + {s.preparationIntervalMinutes} min de preparo</Text>
                    </View>
                  </View>
                  {s.active ? <Badge tone="sage" label="Ativo" /> : <Badge tone="slate" label="Inativo" icon="pause-circle" />}
                </View>
              </Card>
            </Pressable>
          ))}
        </View>
      )}
      <Text variant="caption">Valores de demonstração. Ajuste para a tabela real do studio.</Text>
    </TabScreen>
  );
}
