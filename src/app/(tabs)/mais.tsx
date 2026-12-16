import { useState } from 'react';
import { View } from 'react-native';

import { TabScreen } from '@/components/shared';
import { Button, Card, ConfirmDialog, Icon, PageHeader, Text, type IconName } from '@/components/ui';
import { useDb } from '@/data/store';
import { colors } from '@/lib/theme';

const soon: { label: string; icon: IconName; description: string }[] = [
  { label: 'Financeiro', icon: 'dollar-sign', description: 'Entradas, sinais recebidos e formas de pagamento.' },
  { label: 'Relatórios', icon: 'bar-chart-2', description: 'Atendimentos por período, serviços mais pedidos e faltas.' },
  { label: 'Configurações', icon: 'settings', description: 'Horário do studio, profissionais e política de manutenção.' },
  { label: 'Bloquear horário', icon: 'slash', description: 'Fechar um período da agenda (folga, curso, imprevisto).' },
];

export default function MoreScreen() {
  const { session, scoped, signOut, resetDemo } = useDb();
  const [confirmReset, setConfirmReset] = useState(false);
  return (
    <TabScreen>
      <PageHeader title="Mais" />
      <Card style={{ gap: 4 }}>
        <Text variant="title">{session?.userName}</Text>
        <Text variant="small">{scoped.tenantName}</Text>
      </Card>

      <View style={{ gap: 10 }}>
        <Text variant="heading">Em breve</Text>
        {soon.map((s) => (
          <Card key={s.label} style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start', padding: 14, shadowOpacity: 0, elevation: 0 }}>
            <Icon name={s.icon} color={colors.muted} />
            <View style={{ flex: 1 }}>
              <Text variant="label" style={{ color: colors.muted }}>{s.label}</Text>
              <Text variant="caption">{s.description}</Text>
            </View>
            <View style={{ borderWidth: 1, borderColor: colors.sandStrong, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}>
              <Text variant="caption">Em breve</Text>
            </View>
          </Card>
        ))}
      </View>

      <View style={{ gap: 10 }}>
        <Text variant="heading">Demonstração</Text>
        <Text variant="small">Os dados ficam salvos neste aparelho. Você pode voltar aos dados fictícios de exemplo a qualquer momento.</Text>
        <Button label="Restaurar dados de exemplo" icon="rotate-ccw" variant="secondary" onPress={() => setConfirmReset(true)} />
        <Button label="Sair" icon="log-out" variant="ghost" onPress={signOut} />
      </View>

      <Text variant="script" style={{ fontSize: 24, textAlign: 'center', marginTop: 8, color: 'rgba(91,74,59,0.75)' }}>Voltado para a beleza na naturalidade.</Text>

      <ConfirmDialog
        visible={confirmReset}
        title="Restaurar dados de exemplo?"
        description="Todos os agendamentos, clientes e serviços que você criou neste aparelho serão apagados e substituídos pelos dados fictícios."
        confirmLabel="Restaurar"
        danger
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => {
          resetDemo();
          setConfirmReset(false);
        }}
      />
    </TabScreen>
  );
}
