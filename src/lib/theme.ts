// Paleta e tipografia herdadas da etapa 1 (artifact "Letícia Mariana Beauty").
export const colors = {
  background: '#f9f8f4',
  surface: '#fffefb',
  sand: '#ede4d9',
  sandStrong: '#e2d5c4',
  line: '#e7ddd0',
  gold: '#d4af37',
  goldInk: '#85650f',
  brown: '#5b4a3b',
  brownDeep: '#44372b',
  ink: '#2f261f',
  muted: '#74655a',
  sage: '#4f6e4b',
  sageSoft: '#e6eee1',
  amber: '#85560a',
  amberSoft: '#f6ead0',
  clay: '#983b31',
  claySoft: '#f5e2dc',
  mauve: '#6c4c67',
  mauveSoft: '#efe5ed',
  slate: '#48565f',
  slateSoft: '#e5e9eb',
} as const;

export const fonts = {
  sans: 'Montserrat_400Regular',
  sansMedium: 'Montserrat_500Medium',
  sansSemibold: 'Montserrat_600SemiBold',
  sansBold: 'Montserrat_700Bold',
  display: 'Cinzel_500Medium',
  displaySemibold: 'Cinzel_600SemiBold',
  script: 'Allura_400Regular',
} as const;

export const radius = { card: 14, field: 10, pill: 999 } as const;

export type Tone = 'sage' | 'amber' | 'clay' | 'mauve' | 'slate' | 'gold';

export const toneColors: Record<Tone, { bg: string; fg: string }> = {
  sage: { bg: colors.sageSoft, fg: colors.sage },
  amber: { bg: colors.amberSoft, fg: colors.amber },
  clay: { bg: colors.claySoft, fg: colors.clay },
  mauve: { bg: colors.mauveSoft, fg: colors.mauve },
  slate: { bg: colors.slateSoft, fg: colors.slate },
  gold: { bg: colors.sand, fg: colors.goldInk },
};

export const shadow = {
  shadowColor: '#5b4a3b',
  shadowOpacity: 0.08,
  shadowRadius: 14,
  shadowOffset: { width: 0, height: 6 },
  elevation: 2,
} as const;
