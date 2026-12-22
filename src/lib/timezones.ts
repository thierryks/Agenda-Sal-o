// Fusos aceitos pelo banco (tenant_settings.timezone). Cidades com o mesmo horário entram na mesma opção.
export const DEFAULT_TIMEZONE = 'America/Sao_Paulo';

export const TIMEZONES = [
  { value: 'America/Sao_Paulo', label: 'Horário de Brasília', detail: 'Sul, Sudeste, Nordeste, GO, DF, TO, PA e AP' },
  { value: 'America/Manaus', label: 'Amazonas, Rondônia e Roraima', detail: '1 hora a menos que Brasília' },
  { value: 'America/Cuiaba', label: 'Mato Grosso e Mato Grosso do Sul', detail: '1 hora a menos que Brasília' },
  { value: 'America/Rio_Branco', label: 'Acre', detail: '2 horas a menos que Brasília' },
  { value: 'America/Noronha', label: 'Fernando de Noronha', detail: '1 hora a mais que Brasília' },
];

const SAME: Record<string, string> = {
  'America/Araguaina': 'America/Sao_Paulo',
  'America/Bahia': 'America/Sao_Paulo',
  'America/Belem': 'America/Sao_Paulo',
  'America/Fortaleza': 'America/Sao_Paulo',
  'America/Maceio': 'America/Sao_Paulo',
  'America/Recife': 'America/Sao_Paulo',
  'America/Santarem': 'America/Sao_Paulo',
  'America/Boa_Vista': 'America/Manaus',
  'America/Porto_Velho': 'America/Manaus',
  'America/Campo_Grande': 'America/Cuiaba',
  'America/Eirunepe': 'America/Rio_Branco',
};

/** Fuso do aparelho, se for um dos brasileiros. */
export function deviceTimezone(): string | undefined {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const known = SAME[zone] ?? zone;
    return TIMEZONES.some((t) => t.value === known) ? known : undefined;
  } catch {
    return undefined;
  }
}
