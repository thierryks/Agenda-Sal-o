import { useLocalSearchParams } from 'expo-router';

import { ClientForm } from '@/components/ClientForm';
import { EmptyState, Screen } from '@/components/ui';
import { useDb } from '@/data/store';

export default function EditClient() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const client = useDb().scoped.clients.find((c) => c.id === id);
  if (!client) {
    return (
      <Screen>
        <EmptyState icon="user-x" title="Cliente não encontrada" />
      </Screen>
    );
  }
  return <ClientForm client={client} />;
}
