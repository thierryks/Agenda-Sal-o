// Paleta e tipografia. A paleta pode ser trocada em Configurações > Aparência.
// `colors` é lido na hora de desenhar; ao trocar de paleta o app é redesenhado (ver _layout.tsx).

export interface Palette {
  background: string;
  surface: string;
  sand: string;
  sandStrong: string;
  line: string;
  /** Cor de destaque (detalhes, logo). */
  gold: string;
  /** Destaque escuro, legível sobre fundo claro (links, ícones). */
  goldInk: string;
  /** Cor principal (botões, títulos). */
  brown: string;
  brownDeep: string;
  ink: string;
  muted: string;
  /** Fundo do botão principal. Sem isto, o botão usa a cor principal. */
  action?: string;
  /** Texto e ícone do botão principal. */
  onAction?: string;
}

const lightStatus = {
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
};

export const palettes = {
  dourado: {
    // Cores oficiais do manual da marca: dourado #D4AF37, marrom #5A3A1E, bege #E8D9B5 e off-white #FAF7F0.
    label: 'Agenda Mágica',
    palette: { background: '#faf7f0', surface: '#fffdf9', sand: '#f1e7cf', sandStrong: '#e8d9b5', line: '#eee4cd', gold: '#d4af37', goldInk: '#7d5c0c', brown: '#5a3a1e', brownDeep: '#3d2612', ink: '#352213', muted: '#6f5b48', action: '#d4af37', onAction: '#3d2612' },
  },
  rose: {
    label: 'Rosé',
    palette: { background: '#fbf7f6', surface: '#fffdfc', sand: '#f2e3e1', sandStrong: '#e8d1ce', line: '#eedcd9', gold: '#c98b8b', goldInk: '#8f4c55', brown: '#6b3f4f', brownDeep: '#52303d', ink: '#2e2226', muted: '#7a6267' },
  },
  salvia: {
    label: 'Sálvia',
    palette: { background: '#f7f8f4', surface: '#fdfefb', sand: '#e4e9dc', sandStrong: '#d3dcc8', line: '#dfe5d7', gold: '#9fb38a', goldInk: '#4e6a3f', brown: '#3f5a48', brownDeep: '#2f4537', ink: '#232b25', muted: '#5f6b62' },
  },
  lavanda: {
    label: 'Lavanda',
    palette: { background: '#f8f7fb', surface: '#fefdff', sand: '#e7e3f1', sandStrong: '#d8d1ea', line: '#e3deee', gold: '#a594d1', goldInk: '#5d4b93', brown: '#4e4470', brownDeep: '#3b3356', ink: '#25222f', muted: '#67627a' },
  },
  noir: {
    label: 'Noir e champanhe',
    palette: { background: '#f7f6f4', surface: '#ffffff', sand: '#ebe7e0', sandStrong: '#ddd6ca', line: '#e5e0d8', gold: '#b8975a', goldInk: '#7a5f2c', brown: '#2b2b2b', brownDeep: '#1a1a1a', ink: '#1f1f1f', muted: '#6b6763' },
  },
} satisfies Record<string, { label: string; palette: Palette }>;

export type PaletteId = keyof typeof palettes;

const darkStatus: typeof lightStatus = {
  sage: '#9cc596',
  sageSoft: '#26331f',
  amber: '#e2b665',
  amberSoft: '#3a2c12',
  clay: '#ea9a8f',
  claySoft: '#3d211d',
  mauve: '#d3aacb',
  mauveSoft: '#35243a',
  slate: '#b2c1ca',
  slateSoft: '#26303a',
};

export const colors: Required<Palette> & typeof lightStatus & { isDark: boolean } = { ...palettes.dourado.palette, ...lightStatus, isDark: false };

/** Tamanho do texto: 1 = normal. Ver fs(). */
export const ui = { scale: 1 };

/** Tamanho de fonte ajustado à preferência de tamanho do texto. */
export function fs(size: number): number {
  return Math.round(size * ui.scale * 10) / 10;
}

const HEX = /^#([0-9a-f]{6})$/i;

export function isHexColor(v: string): boolean {
  return HEX.test(v.trim());
}

function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const mix = (c: number) => Math.round(amount < 0 ? c * (1 + amount) : c + (255 - c) * amount);
  const r = mix((n >> 16) & 255);
  const g = mix((n >> 8) & 255);
  const b = mix(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

function mix(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (shift: number) => Math.round(((pa >> shift) & 255) * (1 - t) + ((pb >> shift) & 255) * t);
  return `#${((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1)}`;
}

export interface ThemeOptions {
  paletteId: string;
  customPrimary?: string;
  customAccent?: string;
  customText?: string;
  dark: boolean;
  textScale: number;
}

type PaletteOptions = Pick<ThemeOptions, 'paletteId' | 'customPrimary' | 'customAccent' | 'customText'>;

/** As cores do salão no modo claro. Também é a paleta dos posts, que não mudam com o modo escuro. */
export function lightPalette(o: PaletteOptions): Required<Palette> {
  const base: Palette = (palettes[o.paletteId as PaletteId] ?? palettes.dourado).palette;
  const primary = o.customPrimary && isHexColor(o.customPrimary) ? o.customPrimary.toLowerCase() : base.brown;
  const accent = o.customAccent && isHexColor(o.customAccent) ? o.customAccent.toLowerCase() : base.gold;
  const ink = o.customText && isHexColor(o.customText) ? o.customText.toLowerCase() : base.ink;
  // Quem escolheu cores próprias continua com o botão na cor principal do salão.
  const ownColors = primary !== base.brown || accent !== base.gold;
  return {
    ...base,
    action: (!ownColors && base.action) || primary,
    onAction: (!ownColors && base.onAction) || base.background,
    brown: primary,
    brownDeep: shade(primary, -0.25),
    gold: accent,
    goldInk: o.customAccent && isHexColor(o.customAccent) ? shade(accent, -0.45) : base.goldInk,
    ink,
    muted: o.customText && isHexColor(o.customText) ? mix(ink, base.background, 0.4) : base.muted,
  };
}

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => {
    const x = c / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
}

/** Primeira cor da lista que dá para ler sobre o fundo; se nenhuma der, branco ou quase preto. */
export function readableOn(bg: string, preferred: string[], min = 3): string {
  const l = luminance(bg);
  const ratio = (c: string) => {
    const x = luminance(c);
    return (Math.max(l, x) + 0.05) / (Math.min(l, x) + 0.05);
  };
  return preferred.find((c) => ratio(c) >= min) ?? (ratio('#ffffff') >= ratio('#1f1a17') ? '#ffffff' : '#1f1a17');
}

/** Monta as cores do app a partir das preferências (paleta, cores próprias, modo escuro). */
export function applyTheme(o: ThemeOptions) {
  const base = (palettes[o.paletteId as PaletteId] ?? palettes.dourado).palette;
  const { brown: primary, gold: accent, action, onAction } = lightPalette(o);
  ui.scale = Math.min(1.25, Math.max(0.85, o.textScale || 1));
  if (!o.dark) {
    Object.assign(colors, lightPalette(o), lightStatus, { isDark: false });
    return;
  }
  // Modo escuro: fundo quase preto puxado para a cor da paleta; a cor principal fica clara.
  const bg = mix('#121010', base.brownDeep, 0.12);
  const ink = o.customText && isHexColor(o.customText) ? o.customText.toLowerCase() : '#f1ece6';
  const brown = mix(primary, '#ffffff', 0.62);
  Object.assign(colors, darkStatus, {
    isDark: true,
    action: action === primary ? brown : action,
    onAction: action === primary ? bg : onAction,
    background: bg,
    surface: mix(bg, '#ffffff', 0.06),
    sand: mix(bg, accent, 0.16),
    sandStrong: mix(bg, '#ffffff', 0.18),
    line: mix(bg, '#ffffff', 0.12),
    gold: accent,
    goldInk: mix(accent, '#ffffff', 0.25),
    brown,
    brownDeep: mix(primary, '#ffffff', 0.45),
    ink,
    muted: mix(ink, bg, 0.38),
  });
}

/** Cor com transparência a partir de #rrggbb. */
export function alpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

export const fonts = {
  sans: 'Montserrat_400Regular',
  sansMedium: 'Montserrat_500Medium',
  sansSemibold: 'Montserrat_600SemiBold',
  sansBold: 'Montserrat_700Bold',
  /** Poppins é a fonte da marca: títulos em Bold ou SemiBold, botões e navegação em Medium. */
  display: 'Poppins_700Bold',
  displaySemibold: 'Poppins_600SemiBold',
  button: 'Poppins_500Medium',
  /** Só nos posts do estilo elegante, que são do salão e não do app. */
  post: 'Cinzel_500Medium',
} as const;

export const radius = { card: 14, field: 10, pill: 999 } as const;

export type Tone = 'sage' | 'amber' | 'clay' | 'mauve' | 'slate' | 'gold';

export function toneColors(tone: Tone): { bg: string; fg: string } {
  switch (tone) {
    case 'sage':
      return { bg: colors.sageSoft, fg: colors.sage };
    case 'amber':
      return { bg: colors.amberSoft, fg: colors.amber };
    case 'clay':
      return { bg: colors.claySoft, fg: colors.clay };
    case 'mauve':
      return { bg: colors.mauveSoft, fg: colors.mauve };
    case 'slate':
      return { bg: colors.slateSoft, fg: colors.slate };
    case 'gold':
      return { bg: colors.sand, fg: colors.goldInk };
  }
}

export const shadow = {
  shadowColor: '#000',
  shadowOpacity: 0.06,
  shadowRadius: 12,
  shadowOffset: { width: 0, height: 4 },
  elevation: 1,
} as const;

/** Cores para identificar profissionais na agenda. */
export const professionalColors = ['#b8860b', '#7a5c8e', '#4f6e4b', '#a0524d', '#3f6c8a', '#8a6d3b', '#c2577a', '#2f7f7a'];
