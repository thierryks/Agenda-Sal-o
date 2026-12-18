import { Pressable, View } from 'react-native';

import { Badge, Button, Card, ChipGroup, Field, Icon, Screen, Text } from '@/components/ui';
import { useDb } from '@/data/store';
import { specialtyLabel } from '@/lib/rules';
import { colors } from '@/lib/theme';
import type { TeamMode } from '@/lib/types';
import { openScreen } from '@/lib/nav';
import { restricted } from '@/components/OwnerOnly';

function TeamSettings() {
  const { settings, updateSettings, scoped, bookableProfessionals } = useDb();
  const solo = settings.teamMode === 'solo';
  const main = bookableProfessionals[0];
  const openItem = (id: string) => openScreen({ pathname: '/configuracoes/profissional/[id]', params: { id } });

  return (
    <Screen padBottom={48}>
      <Field label="Como o salão funciona" hint={solo ? 'A agenda fica mais simples: não pede para escolher a profissional.' : 'Cada agendamento é de uma profissional. A agenda mostra os horários livres de cada uma.'}>
        <ChipGroup
          wrap
          options={[
            { value: 'solo', label: 'Só eu atendo' },
            { value: 'team', label: 'Tenho equipe' },
          ]}
          value={settings.teamMode}
          onChange={(v) => updateSettings({ teamMode: v as TeamMode, ...(v === 'solo' && !settings.mainProfessionalId && main ? { mainProfessionalId: main.id } : {}) })}
        />
      </Field>

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 }}>
        <Text variant="heading">{solo ? 'Quem atende' : 'Profissionais'}</Text>
        <Button label="Adicionar" icon="user-plus" size="sm" onPress={() => openItem('novo')} />
      </View>

      <View style={{ gap: 10 }}>
        {scoped.professionals.map((p) => {
          const isMain = solo && main?.id === p.id;
          return (
            <Pressable key={p.id} onPress={() => openItem(p.id)} accessibilityRole="button" accessibilityLabel={`Editar ${p.name}`} style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}>
              <Card style={[{ gap: 8, padding: 14 }, !p.active && { borderStyle: 'dashed', shadowOpacity: 0, elevation: 0 }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: p.color }} />
                  <Text variant="title" style={{ flex: 1 }} numberOfLines={1}>{p.name}</Text>
                  {isMain ? <Badge tone="gold" label="Atende" icon="star" /> : null}
                  {!p.active ? <Badge tone="slate" label="Inativa" icon="pause-circle" /> : null}
                  <Icon name="chevron-right" />
                </View>
                <Text variant="small">{p.specialties.length ? p.specialties.map((s) => specialtyLabel[s]).join(' · ') : 'Sem especialidade'}</Text>
                {solo && p.active && !isMain ? <Button label="Usar como quem atende" size="sm" variant="link" style={{ alignSelf: 'flex-start' }} onPress={() => updateSettings({ mainProfessionalId: p.id })} /> : null}
              </Card>
            </Pressable>
          );
        })}
      </View>
      {solo && scoped.professionals.filter((p) => p.active).length > 1 ? (
        <Text variant="caption">No modo “Só eu atendo”, os horários das outras profissionais continuam salvos, mas a agenda mostra só quem atende.</Text>
      ) : null}
      <Pressable onPress={() => openScreen('/configuracoes/acessos')} accessibilityRole="button" style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <Icon name="shield" size={15} color={colors.goldInk} />
        <Text variant="small" style={{ flex: 1, color: colors.goldInk }}>Login próprio e permissões de cada pessoa: Acessos e permissões</Text>
        <Icon name="chevron-right" size={15} />
      </Pressable>
    </Screen>
  );
}

export default restricted(TeamSettings);
