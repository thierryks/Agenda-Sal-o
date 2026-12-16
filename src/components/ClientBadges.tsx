import { View } from 'react-native';

import type { ClientOverview } from '@/lib/rules';
import { Badge } from './ui';

export function ClientBadges({ overview }: { overview: ClientOverview }) {
  const { client, maintenance, isNew } = overview;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {client.active ? <Badge tone="sage" label="Ativa" icon="user-check" /> : <Badge tone="slate" label="Inativa" icon="user-x" />}
      {client.active && isNew ? <Badge tone="gold" label="Nova" icon="star" /> : null}
      {client.active && maintenance.kind === 'due' ? <Badge tone="amber" label="Manutenção no prazo" icon="refresh-cw" /> : null}
      {client.active && maintenance.kind === 'overdue' ? <Badge tone="clay" label="Manutenção atrasada" icon="refresh-cw" /> : null}
    </View>
  );
}
