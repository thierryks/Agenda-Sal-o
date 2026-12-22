import { LinearGradient } from 'expo-linear-gradient';
import type { ComponentRef, Ref } from 'react';
import { Image, Text as RNText, View, type TextStyle } from 'react-native';

import { POST_HEIGHT, POST_WIDTH, shortMoney, slotDayLabel, type PostDraft } from '@/lib/posts';
import { alpha, fonts, lightPalette, readableOn, type Palette } from '@/lib/theme';
import type { StoreSettings } from '@/lib/types';

type Store = Pick<StoreSettings, 'storeName' | 'tagline' | 'logoUri' | 'paletteId' | 'customPrimary' | 'customAccent' | 'customText'>;

interface Ctx {
  d: PostDraft;
  store: Store;
  p: Palette;
  /** Converte pixels da imagem final (1080 de largura) para o tamanho em que está sendo desenhado. */
  u: (px: number) => number;
  story: boolean;
}

/**
 * O post do jeito que vai sair. É usado nas miniaturas, na prévia e, em tamanho real,
 * para gerar a imagem. Na web, postImage.web.ts só entende os estilos usados aqui.
 */
export function PostCanvas({ draft, store, width, ref }: { draft: PostDraft; store: Store; width: number; ref?: Ref<ComponentRef<typeof View>> }) {
  const p = lightPalette(store);
  const c: Ctx = { d: draft, store, p, u: (px) => (px * width) / POST_WIDTH, story: draft.format === 'story' };
  const Layout = draft.template === 'elegante' ? Elegante : draft.template === 'minimalista' ? Minimalista : Colorido;
  return (
    <View ref={ref} collapsable={false} style={{ width, height: c.u(POST_HEIGHT[draft.format]), overflow: 'hidden', backgroundColor: p.background }}>
      <Layout c={c} />
    </View>
  );
}

// Peças -------------------------------------------------------------------

function T({ c, size, line = 1.35, font = fonts.sans, color, style, children }: { c: Ctx; size: number; line?: number; font?: string; color: string; style?: TextStyle; children: string }) {
  // O tamanho não acompanha o "letra maior" do celular: a imagem tem que sair igual para todo mundo.
  return <RNText allowFontScaling={false} style={[{ fontFamily: font, fontSize: c.u(size), lineHeight: c.u(size * line), color }, style]}>{children}</RNText>;
}

/** Título longo (ou com palavra comprida) diminui para caber. */
function titleSize(title: string, base: number, width: number, charWidth: number): number {
  const longest = Math.max(1, ...title.split(/\s+/).map((w) => w.length));
  const fit = width / (longest * charWidth);
  const byLength = title.length > 30 ? 0.68 : title.length > 20 ? 0.82 : 1;
  return Math.min(base * byLength, fit);
}

function initialsOf(name: string): string {
  const parts = name.trim().split(' ').filter((x) => x.length > 2);
  return (parts.slice(0, 2).map((x) => x[0]).join('') || name.trim().slice(0, 2)).toUpperCase();
}

function Mark({ c, size, color }: { c: Ctx; size: number; color: string }) {
  if (c.store.logoUri) return <Image source={{ uri: c.store.logoUri }} style={{ width: c.u(size), height: c.u(size), borderRadius: c.u(size * 0.22) }} />;
  return (
    <View style={{ minWidth: c.u(size), alignItems: 'center' }}>
      <T c={c} size={size * 0.56} line={1.2} font={fonts.display} color={color}>{initialsOf(c.store.storeName)}</T>
      <View style={{ width: c.u(size * 0.72), height: c.u(3), backgroundColor: color }} />
    </View>
  );
}

function BrandRow({ c, color, mark }: { c: Ctx; color: string; mark: string }) {
  const { storeName, tagline } = c.store;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: c.u(26) }}>
      <Mark c={c} size={92} color={mark} />
      <View style={{ flex: 1 }}>
        <T c={c} size={storeName.length > 26 ? 31 : 40} line={1.2} font={fonts.display} color={color} style={{ letterSpacing: c.u(3) }}>{storeName}</T>
        {tagline ? <T c={c} size={25} font={fonts.sansMedium} color={color}>{tagline}</T> : null}
      </View>
    </View>
  );
}

function Photo({ c, uri, label, labelBottom }: { c: Ctx; uri?: string; label?: string; labelBottom?: boolean }) {
  return (
    <View style={{ flex: 1, overflow: 'hidden', backgroundColor: c.p.sandStrong, alignItems: 'center', justifyContent: 'center' }}>
      {uri ? <Image source={{ uri }} resizeMode="cover" style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%' }} /> : <Mark c={c} size={label ? 180 : 260} color={readableOn(c.p.sandStrong, [c.p.goldInk, c.p.brown], 2.5)} />}
      {label ? (
        <View style={{ position: 'absolute', left: c.u(36), ...(labelBottom ? { bottom: c.u(36) } : { top: c.u(36) }), backgroundColor: c.p.brown, borderRadius: c.u(40), paddingHorizontal: c.u(30), paddingVertical: c.u(10) }}>
          <T c={c} size={30} font={fonts.sansSemibold} color={readableOn(c.p.brown, ['#ffffff'])}>{label}</T>
        </View>
      ) : null}
    </View>
  );
}

/** Uma foto, ou as duas do antes e depois. */
function Photos({ c, column }: { c: Ctx; column?: boolean }) {
  const [a, b] = c.d.photos;
  if (c.d.type !== 'antes_depois') return <Photo c={c} uri={a} />;
  return (
    <View style={{ flex: 1, flexDirection: column ? 'column' : 'row', gap: c.u(10) }}>
      <Photo c={c} uri={a} label="Antes" labelBottom={column} />
      <Photo c={c} uri={b} label="Depois" labelBottom={column} />
    </View>
  );
}

function Price({ c, color, size = 92, column }: { c: Ctx; color: string; size?: number; column?: boolean }) {
  const { price, oldPrice } = c.d;
  if (!price) return null;
  return (
    <View style={{ flexDirection: column ? 'column' : 'row', alignItems: column ? 'flex-start' : 'baseline', columnGap: c.u(26), flexWrap: 'wrap' }}>
      {oldPrice > price ? <T c={c} size={size * 0.46} color={color} style={{ textDecorationLine: 'line-through' }}>{shortMoney(oldPrice)}</T> : null}
      <T c={c} size={size} line={1.2} font={fonts.sansSemibold} color={color}>{shortMoney(price)}</T>
    </View>
  );
}

function Slots({ c, color, chip, chipText, row }: { c: Ctx; color: string; chip: string; chipText: string; row?: boolean }) {
  return (
    <View style={{ gap: c.u(row ? 18 : 34) }}>
      {c.d.slots.map((s) => (
        <View key={s.dateKey} style={row ? { flexDirection: 'row', alignItems: 'center' } : { gap: c.u(14) }}>
          <T c={c} size={36} font={fonts.sansSemibold} color={color} style={row ? { width: c.u(270) } : undefined}>{slotDayLabel(s.dateKey)}</T>
          <View style={{ flexDirection: 'row', gap: c.u(14) }}>
            {s.times.map((t) => (
              <View key={t} style={{ backgroundColor: chip, borderRadius: c.u(16), paddingHorizontal: c.u(20), paddingVertical: c.u(10) }}>
                <T c={c} size={34} font={fonts.sansMedium} color={chipText}>{t}</T>
              </View>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

// Modelos -----------------------------------------------------------------
// A foto ocupa o espaço que sobra do texto, então texto comprido nunca fica cortado.

function Elegante({ c }: { c: Ctx }) {
  const { d, p, u } = c;
  const bg = p.brownDeep;
  const fg = readableOn(bg, ['#ffffff'], 4.5);
  const accent = readableOn(bg, [p.gold, p.sand]);
  return (
    <View style={{ flex: 1, backgroundColor: bg }}>
      <View style={{ flex: 1 }}>
        <Photos c={c} />
        <LinearGradient colors={[alpha(bg, 0), bg]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: u(240) }} />
      </View>
      <View style={{ paddingHorizontal: u(80), gap: u(22), marginTop: u(-50) }}>
        <T c={c} size={titleSize(d.title, 104, 920, 0.82)} line={1.12} font={fonts.display} color={accent}>{d.title}</T>
        {d.text ? <T c={c} size={40} line={1.42} color={fg}>{d.text}</T> : null}
        {d.type === 'horarios' ? <Slots c={c} color={fg} chip={alpha(accent, 0.2)} chipText={fg} row /> : <Price c={c} color={fg} />}
        {d.cta ? <T c={c} size={34} font={fonts.sansMedium} color={fg}>{d.cta}</T> : null}
      </View>
      {/* No story, o Instagram cobre a parte de baixo com a caixa de resposta. */}
      <View style={{ paddingHorizontal: u(80), paddingTop: u(56), paddingBottom: u(c.story ? 200 : 64) }}>
        <BrandRow c={c} color={fg} mark={accent} />
      </View>
    </View>
  );
}

function Minimalista({ c }: { c: Ctx }) {
  const { d, p, u } = c;
  const title = readableOn(p.background, [p.brown, p.brownDeep]);
  const accent = readableOn(p.background, [p.goldInk, p.brown], 4.5);
  const ink = readableOn(p.background, [p.ink], 4.5);
  return (
    <View style={{ flex: 1, backgroundColor: p.background }}>
      <View style={{ paddingHorizontal: u(80), paddingTop: u(c.story ? 220 : 64), paddingBottom: u(56) }}>
        <BrandRow c={c} color={title} mark={accent} />
      </View>
      <View style={{ flex: 1, flexDirection: 'row' }}>
        <View style={{ width: u(600), paddingLeft: u(80), paddingRight: u(36), paddingTop: u(c.story ? 130 : 70), gap: u(40) }}>
          <T c={c} size={titleSize(d.title, 78, 484, 0.84)} line={1.15} font={fonts.display} color={title}>{d.title}</T>
          {d.text ? <T c={c} size={38} line={1.42} color={ink}>{d.text}</T> : null}
          {d.type === 'horarios' ? <Slots c={c} color={ink} chip={p.sand} chipText={readableOn(p.sand, [p.ink], 4.5)} /> : <Price c={c} color={ink} size={84} column />}
          {d.cta ? <T c={c} size={32} font={fonts.sansSemibold} color={accent}>{d.cta}</T> : null}
        </View>
        <View style={{ flex: 1, overflow: 'hidden', borderTopLeftRadius: u(220) }}>
          <Photos c={c} column />
        </View>
      </View>
    </View>
  );
}

function Colorido({ c }: { c: Ctx }) {
  const { d, p, u } = c;
  const fg = readableOn(p.gold, [p.brownDeep, '#ffffff'], 4);
  const box = p.brown;
  const boxFg = readableOn(box, ['#ffffff'], 4.5);
  const hasBox = !!d.price || !!d.cta;
  return (
    <View style={{ flex: 1, backgroundColor: p.gold }}>
      <View style={{ paddingHorizontal: u(80), paddingTop: u(c.story ? 230 : 84), paddingBottom: u(44), gap: u(26) }}>
        <T c={c} size={titleSize(d.title, 116, 920, 0.72)} line={1.06} font={fonts.sansBold} color={fg} style={{ letterSpacing: u(-3) }}>{d.title}</T>
        {d.text ? <T c={c} size={42} line={1.38} font={fonts.sansMedium} color={fg}>{d.text}</T> : null}
        {d.type === 'horarios' ? <Slots c={c} color={fg} chip={p.background} chipText={readableOn(p.background, [p.ink], 4.5)} row /> : null}
      </View>
      <View style={{ flex: 1, marginHorizontal: u(80), borderRadius: u(d.type === 'antes_depois' ? 80 : 220), overflow: 'hidden' }}>
        <Photos c={c} />
      </View>
      <View style={{ height: u(hasBox ? 0 : 44) }} />
      {hasBox ? (
        <View style={{ alignSelf: 'flex-end', marginRight: u(80), marginTop: u(-110), marginBottom: u(40), backgroundColor: box, borderRadius: u(52), paddingHorizontal: u(46), paddingVertical: u(28) }}>
          <Price c={c} color={boxFg} size={84} />
          {d.cta ? <T c={c} size={32} font={fonts.sansMedium} color={boxFg}>{d.cta}</T> : null}
        </View>
      ) : null}
      <View style={{ backgroundColor: p.background, paddingHorizontal: u(80), paddingTop: u(48), paddingBottom: u(c.story ? 200 : 48) }}>
        <BrandRow c={c} color={readableOn(p.background, [p.brown])} mark={readableOn(p.background, [p.goldInk, p.brown])} />
      </View>
    </View>
  );
}
