import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Banner, Button, EmptyState, Field, Icon, Input, Screen, Text, Toggle } from '@/components/ui';
import { useDb, ValidationError } from '@/data/store';
import { specialtyLabel } from '@/lib/rules';
import { colors, fonts, fs, professionalColors, radius } from '@/lib/theme';
import type { Specialty } from '@/lib/types';
import { restricted } from '@/components/OwnerOnly';

function ProfessionalEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { scoped, saveProfessional } = useDb();
  const isNew = id === 'novo';
  const pro = isNew ? undefined : scoped.professionals.find((p) => p.id === id);
  const [name, setName] = useState(pro?.name ?? '');
  const [specialties, setSpecialties] = useState<Specialty[]>(pro?.specialties ?? []);
  const [color, setColor] = useState(pro?.color ?? professionalColors[scoped.professionals.length % professionalColors.length]);
  const [active, setActive] = useState(pro?.active ?? true);
  const [error, setError] = useState<string | null>(null);

  if (!isNew && !pro) {
    return (
      <Screen>
        <EmptyState icon="user-x" title="Profissional não encontrada" />
      </Screen>
    );
  }

  const toggle = (s: Specialty) => setSpecialties((list) => (list.includes(s) ? list.filter((x) => x !== s) : [...list, s]));

  function save() {
    try {
      saveProfessional(pro?.id ?? null, { name, specialties, color, active });
      router.back();
    } catch (e) {
      setError(e instanceof ValidationError ? e.message : 'Não foi possível salvar.');
    }
  }

  return (
    <Screen padBottom={48}>
      <Stack.Screen options={{ title: isNew ? 'Nova profissional' : 'Editar profissional' }} />
      {error ? <Banner title={error} /> : null}
      <Field label="Nome">
        <Input value={name} onChangeText={setName} autoCapitalize="words" maxLength={80} invalid={!!error} />
      </Field>

      <Field label="O que ela faz" hint="Pode escolher mais de uma.">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {(Object.keys(specialtyLabel) as Specialty[]).map((s) => {
            const on = specialties.includes(s);
            return (
              <Pressable
                key={s}
                onPress={() => toggle(s)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                style={{ height: 36, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1, borderColor: on ? colors.brown : colors.sandStrong, backgroundColor: on ? colors.brown : colors.surface, flexDirection: 'row', alignItems: 'center', gap: 6 }}
              >
                {on ? <Icon name="check" size={14} color={colors.background} /> : null}
                <Text style={{ fontFamily: fonts.sansMedium, fontSize: fs(13), color: on ? colors.background : colors.brown }}>{specialtyLabel[s]}</Text>
              </Pressable>
            );
          })}
        </View>
      </Field>

      <Field label="Cor na agenda">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {professionalColors.map((c) => (
            <Pressable key={c} onPress={() => setColor(c)} accessibilityLabel={`Cor ${c}`} accessibilityState={{ selected: c === color }} style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c, borderWidth: c === color ? 3 : 0, borderColor: colors.ink }} />
          ))}
        </View>
      </Field>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, borderRadius: 12, padding: 14 }}>
        <View style={{ flex: 1 }}>
          <Text variant="label">Ativa</Text>
          <Text variant="caption">Inativas não aparecem em novos agendamentos. Os atendimentos antigos continuam no histórico.</Text>
        </View>
        <Toggle value={active} onValueChange={setActive} trackColor={{ true: colors.sage, false: colors.sandStrong }} accessibilityLabel="Profissional ativa" />
      </View>

      <View style={{ gap: 10, marginTop: 6 }}>
        <Button label={isNew ? 'Adicionar profissional' : 'Salvar alterações'} size="lg" onPress={save} />
        <Button label="Cancelar" variant="secondary" onPress={() => router.back()} />
      </View>
    </Screen>
  );
}

export default restricted(ProfessionalEditor);
