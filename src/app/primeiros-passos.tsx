import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Banner, Brand, Button, Card, ChipGroup, Field, Icon, Input, Logo, Screen, Select, Text } from '@/components/ui';
import { useDb, ValidationError } from '@/data/store';
import { pickLogo } from '@/lib/pickLogo';
import { specialtyLabel } from '@/lib/rules';
import { deviceTimezone } from '@/lib/timezones';
import { colors, palettes, type PaletteId } from '@/lib/theme';
import type { Specialty, ThemeMode } from '@/lib/types';

type Step = 'loja' | 'cores' | 'agenda' | 'equipe' | 'pronto';

// Trocar cores redesenha o app inteiro; o passo atual fica guardado aqui para não voltar ao começo.
let savedStep: Step = 'loja';

const DAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const HOURS = Array.from({ length: 34 }, (_, i) => {
  const m = 6 * 60 + i * 30;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
});
const SPECIALTIES = Object.keys(specialtyLabel) as Specialty[];

/** Passo a passo do primeiro acesso: deixa o salão pronto antes de abrir a agenda. */
export default function Onboarding() {
  const { settings, updateSettings, plan, scoped, saveProfessional, inviteMember } = useDb();
  const steps: Step[] = plan.plan === 'equipe' ? ['loja', 'cores', 'agenda', 'equipe', 'pronto'] : ['loja', 'cores', 'agenda', 'pronto'];
  const [step, setStepState] = useState<Step>(steps.includes(savedStep) ? savedStep : 'loja');
  const setStep = (s: Step) => {
    savedStep = s;
    setStepState(s);
  };
  const index = steps.indexOf(step);
  const next = () => setStep(steps[Math.min(index + 1, steps.length - 1)]);
  const back = () => setStep(steps[Math.max(index - 1, 0)]);

  // Loja
  const [storeName, setStoreName] = useState(settings.storeName);
  const [tagline, setTagline] = useState(settings.tagline);
  const [ownerName, setOwnerName] = useState(settings.ownerName);
  const [error, setError] = useState<string | null>(null);

  // Agenda
  const [opening, setOpening] = useState(settings.openingTime);
  const [closing, setClosing] = useState(settings.closingTime);
  const [days, setDays] = useState(settings.workingWeekdays);

  // Equipe
  const [proName, setProName] = useState('');
  const [proEmail, setProEmail] = useState('');
  const [proSpecialty, setProSpecialty] = useState<Specialty>('lash');

  function saveStore() {
    if (storeName.trim().length < 2) return setError('Informe o nome da loja.');
    if (ownerName.trim().length < 2) return setError('Informe seu nome.');
    if (tagline.length > 24) return setError('O complemento pode ter até 24 letras.');
    setError(null);
    updateSettings({ storeName: storeName.trim(), tagline: tagline.trim(), ownerName: ownerName.trim() });
    next();
  }

  function saveSchedule() {
    const [oh, om] = opening.split(':').map(Number);
    const [ch, cm] = closing.split(':').map(Number);
    if (ch * 60 + cm <= oh * 60 + om) return setError('O horário de fechar precisa ser depois do de abrir.');
    if (!days.length) return setError('Escolha pelo menos um dia de atendimento.');
    setError(null);
    const zone = deviceTimezone();
    updateSettings({ openingTime: opening, closingTime: closing, workingWeekdays: [...days].sort(), ...(zone ? { timezone: zone } : {}) });
    next();
  }

  function addPerson() {
    setError(null);
    try {
      const pro = saveProfessional(null, { name: proName, active: true, specialties: [proSpecialty], color: ['#7a5c8e', '#4f6e4b', '#a0524d', '#3f6c8a', '#8a6d3b'][scoped.professionals.length % 5] });
      if (proEmail.trim()) inviteMember({ email: proEmail, professionalId: pro.id, agendaAccess: 'view_team', financeAccess: 'own', clientsAccess: 'own' });
      setProName('');
      setProEmail('');
    } catch (err) {
      setError(err instanceof ValidationError ? err.message : 'Não foi possível adicionar.');
    }
  }

  const progress = (
    <View style={{ flexDirection: 'row', gap: 6 }}>
      {steps.map((s, i) => (
        <View key={s} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i <= index ? colors.gold : colors.sandStrong }} />
      ))}
    </View>
  );

  return (
    <Screen padBottom={48}>
      {progress}
      <Text variant="caption">
        Passo {index + 1} de {steps.length}
      </Text>
      {error ? <Banner title={error} /> : null}

      {step === 'loja' ? (
        <>
          <Text variant="display">Sua loja</Text>
          <Text variant="small">Como o salão aparece no topo do app e no login.</Text>
          <Card style={{ alignItems: 'center', gap: 8, backgroundColor: colors.sand, borderColor: colors.sand }}>
            <Logo size={72} />
            <Brand />
          </Card>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button
              label={settings.logoUri ? 'Trocar logo' : 'Escolher logo'}
              icon="image"
              variant="secondary"
              size="sm"
              onPress={async () => {
                const r = await pickLogo();
                if (r.error) setError(r.error);
                if (r.uri) updateSettings({ logoUri: r.uri });
              }}
            />
            {settings.logoUri ? <Button label="Remover" variant="ghost" size="sm" onPress={() => updateSettings({ logoUri: undefined })} /> : null}
          </View>
          <Field label="Nome da loja">
            <Input value={storeName} onChangeText={setStoreName} maxLength={40} />
          </Field>
          <Field label="Complemento" optional hint="Aparece pequeno embaixo do nome. Ex.: Beauty, Studio, Nails.">
            <Input value={tagline} onChangeText={setTagline} maxLength={24} />
          </Field>
          <Field label="Seu nome">
            <Input value={ownerName} onChangeText={setOwnerName} maxLength={80} />
          </Field>
          <Button label="Continuar" size="lg" onPress={saveStore} />
        </>
      ) : null}

      {step === 'cores' ? (
        <>
          <Text variant="display">Cores</Text>
          <Text variant="small">Escolha a paleta e o modo. Dá para criar cores próprias depois em Configurações › Aparência.</Text>
          <Field label="Modo">
            <ChipGroup
              wrap
              options={[
                { value: 'light', label: 'Claro' },
                { value: 'dark', label: 'Escuro' },
                { value: 'system', label: 'Automático' },
              ]}
              value={settings.themeMode}
              onChange={(v) => updateSettings({ themeMode: v as ThemeMode })}
            />
          </Field>
          <View style={{ gap: 10 }}>
            {(Object.keys(palettes) as PaletteId[]).map((id) => {
              const p = palettes[id].palette;
              const active = settings.paletteId === id && !settings.customPrimary;
              return (
                <Pressable
                  key={id}
                  onPress={() => updateSettings({ paletteId: id, customPrimary: undefined, customAccent: undefined, customText: undefined })}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`Paleta ${palettes[id].label}`}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 14, borderWidth: active ? 2 : 1, borderColor: active ? colors.brown : colors.line, backgroundColor: colors.surface }}
                >
                  <View style={{ flexDirection: 'row' }}>
                    {[p.brown, p.gold, p.sand].map((c, i) => (
                      <View key={c + i} style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: c, marginLeft: i ? -8 : 0, borderWidth: 2, borderColor: colors.surface }} />
                    ))}
                  </View>
                  <Text variant="label" style={{ flex: 1 }}>{palettes[id].label}</Text>
                  {active ? <Icon name="check" color={colors.goldInk} /> : null}
                </Pressable>
              );
            })}
          </View>
          <Button label="Continuar" size="lg" onPress={next} />
          <Button label="Voltar" variant="secondary" onPress={back} />
        </>
      ) : null}

      {step === 'agenda' ? (
        <>
          <Text variant="display">Agenda</Text>
          <Text variant="small">Quando o salão atende. Os horários livres da agenda seguem isso.</Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Field label="Abre às">
                <Select title="Abre às" placeholder="Abre" value={opening} onChange={setOpening} options={HOURS.map((h) => ({ value: h, label: h }))} />
              </Field>
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Fecha às">
                <Select title="Fecha às" placeholder="Fecha" value={closing} onChange={setClosing} options={HOURS.map((h) => ({ value: h, label: h }))} />
              </Field>
            </View>
          </View>
          <Field label="Dias de atendimento">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {DAYS.map((d, i) => {
                const on = days.includes(i);
                return (
                  <Pressable
                    key={d}
                    onPress={() => setDays(on ? days.filter((x) => x !== i) : [...days, i])}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={d}
                    style={{ width: 52, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: on ? colors.brown : colors.sandStrong, backgroundColor: on ? colors.brown : colors.surface }}
                  >
                    <Text variant="label" style={{ color: on ? colors.background : colors.brown }}>{d}</Text>
                  </Pressable>
                );
              })}
            </View>
          </Field>
          <Button label="Continuar" size="lg" onPress={saveSchedule} />
          <Button label="Voltar" variant="secondary" onPress={back} />
        </>
      ) : null}

      {step === 'equipe' ? (
        <>
          <Text variant="display">Equipe</Text>
          <Text variant="small">
            Seu plano tem {plan.seats} acessos ({plan.used} em uso). Adicione quem atende com você. Com o e-mail, a pessoa recebe acesso próprio: ela cria a conta no app com esse e-mail e entra direto na sua loja.
          </Text>
          <View style={{ gap: 8 }}>
            {scoped.professionals.map((p) => (
              <Card key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12 }}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: p.color }} />
                <Text variant="label" style={{ flex: 1 }}>{p.name}</Text>
                <Text variant="caption">{p.specialties.map((s) => specialtyLabel[s]).join(', ')}</Text>
              </Card>
            ))}
          </View>
          <Card style={{ gap: 10 }}>
            <Field label="Nome">
              <Input value={proName} onChangeText={setProName} placeholder="Ex.: Bruna" maxLength={80} />
            </Field>
            <Field label="O que ela faz">
              <ChipGroup wrap options={SPECIALTIES.map((s) => ({ value: s, label: specialtyLabel[s] }))} value={proSpecialty} onChange={setProSpecialty} />
            </Field>
            <Field label="E-mail para o acesso dela" optional hint="Sem e-mail, ela aparece só na agenda, sem login.">
              <Input value={proEmail} onChangeText={setProEmail} keyboardType="email-address" autoCapitalize="none" placeholder="bruna@email.com" />
            </Field>
            <Button label="Adicionar pessoa" icon="user-plus" variant="secondary" onPress={addPerson} />
          </Card>
          <Text variant="caption">O que cada pessoa pode ver (agenda das outras, financeiro) você ajusta em Configurações › Acessos e permissões.</Text>
          <Button label="Continuar" size="lg" onPress={next} />
          <Button label="Voltar" variant="secondary" onPress={back} />
        </>
      ) : null}

      {step === 'pronto' ? (
        <>
          <Text variant="display">Tudo pronto!</Text>
          <Card style={{ alignItems: 'center', gap: 8, backgroundColor: colors.sand, borderColor: colors.sand }}>
            <Logo size={72} />
            <Brand />
          </Card>
          <Text variant="small">
            Atendimento {settings.openingTime} às {settings.closingTime}, {settings.workingWeekdays.map((d) => DAYS[d].toLowerCase()).join(', ')}. Agora é só cadastrar seus serviços e começar a marcar.
          </Text>
          <Button
            label="Abrir a agenda"
            size="lg"
            onPress={() => {
              savedStep = 'loja';
              updateSettings({ onboardingDone: true });
            }}
          />
          <Button label="Voltar" variant="secondary" onPress={back} />
        </>
      ) : null}
    </Screen>
  );
}
