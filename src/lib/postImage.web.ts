// Gera a imagem do post no navegador: lê o que está desenhado na tela (posição de cada letra,
// cor, foto) e repete num canvas. Copiar o HTML para dentro de uma imagem falha no Safari.
// Só entende o que o PostCanvas usa: fundo, degradê, cantos, borda, foto e texto.
import type { ComponentRef, RefObject } from 'react';
import type { View } from 'react-native';

import { POST_WIDTH } from './posts';

export interface PostImage {
  uri: string;
  blob?: Blob;
}

export const CAPTURE_WIDTH = POST_WIDTH;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Não deu para carregar uma das imagens do post.'));
    img.src = src;
  });
}

/** Baixa a logo como arquivo local: imagem de outro endereço travaria o canvas. */
async function localImage(src: string): Promise<HTMLImageElement> {
  if (/^(data|blob):/.test(src)) return loadImage(src);
  const res = await fetch(src);
  if (!res.ok) throw new Error('Não deu para carregar a logo.');
  const url = URL.createObjectURL(await res.blob());
  try {
    return await loadImage(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function graphemes(text: string): { start: number; end: number }[] {
  const Segmenter = (Intl as unknown as { Segmenter?: new (l: string, o: object) => { segment(s: string): Iterable<{ index: number; segment: string }> } }).Segmenter;
  if (Segmenter) return [...new Segmenter('pt-BR', { granularity: 'grapheme' }).segment(text)].map((s) => ({ start: s.index, end: s.index + s.segment.length }));
  let i = 0;
  return Array.from(text).map((c) => ({ start: i, end: (i += c.length) }));
}

function roundedPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radii: number[]) {
  const max = Math.min(w, h) / 2;
  const [tl, tr, br, bl] = radii.map((r) => Math.min(r, Math.max(max, 0)));
  ctx.beginPath();
  ctx.moveTo(x + tl!, y);
  ctx.arcTo(x + w, y, x + w, y + h, tr!);
  ctx.arcTo(x + w, y + h, x, y + h, br!);
  ctx.arcTo(x, y + h, x, y, bl!);
  ctx.arcTo(x, y, x + w, y, tl!);
  ctx.closePath();
}

const visible = (c: string) => c !== 'transparent' && !/^rgba\(.*,\s*0\)$/.test(c);

async function draw(ctx: CanvasRenderingContext2D, el: Element, ox: number, oy: number): Promise<void> {
  const cs = getComputedStyle(el);
  const r = el.getBoundingClientRect();
  const x = r.left - ox;
  const y = r.top - oy;
  const radii = [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius].map((v) => parseFloat(v) || 0);
  ctx.save();
  ctx.globalAlpha *= Number(cs.opacity);
  roundedPath(ctx, x, y, r.width, r.height, radii);
  if (visible(cs.backgroundColor)) {
    ctx.fillStyle = cs.backgroundColor;
    ctx.fill();
  }
  const bg = cs.backgroundImage;
  if (bg.startsWith('linear-gradient')) {
    // O PostCanvas só usa degradê de cima para baixo.
    const stops = bg.match(/rgba?\([^)]*\)/g) ?? [];
    const g = ctx.createLinearGradient(0, y, 0, y + r.height);
    stops.forEach((c, i) => g.addColorStop(stops.length > 1 ? i / (stops.length - 1) : 0, c));
    ctx.fillStyle = g;
    ctx.fill();
  } else if (bg.startsWith('url(')) {
    const img = await localImage(bg.slice(4, -1).replace(/^["']|["']$/g, ''));
    const k = (cs.backgroundSize === 'contain' ? Math.min : Math.max)(r.width / img.naturalWidth, r.height / img.naturalHeight);
    const w = img.naturalWidth * k;
    const h = img.naturalHeight * k;
    ctx.save();
    ctx.clip();
    ctx.drawImage(img, x + (r.width - w) / 2, y + (r.height - h) / 2, w, h);
    ctx.restore();
  }
  if (cs.overflowX !== 'visible') ctx.clip();
  for (const node of Array.from(el.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) drawText(ctx, node as Text, cs, ox, oy);
    // O <img> que o react-native-web esconde dentro de cada Image já foi desenhado como fundo.
    else if (node instanceof HTMLElement && node.tagName !== 'IMG') await draw(ctx, node, ox, oy);
  }
  ctx.restore();
}

function drawText(ctx: CanvasRenderingContext2D, node: Text, cs: CSSStyleDeclaration, ox: number, oy: number) {
  const text = node.data;
  ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  ctx.fillStyle = cs.color;
  ctx.textBaseline = 'alphabetic';
  const ascent = ctx.measureText('A').fontBoundingBoxAscent;
  const strike = cs.textDecorationLine.includes('line-through');
  const range = document.createRange();
  // Letra por letra, na posição que o navegador calculou: mantém quebra de linha e espaçamento.
  for (const g of graphemes(text)) {
    range.setStart(node, g.start);
    range.setEnd(node, g.end);
    const rect = range.getClientRects()[0];
    if (!rect || !rect.width) continue;
    const x = rect.left - ox;
    const base = rect.top - oy + ascent;
    ctx.fillText(text.slice(g.start, g.end), x, base);
    if (strike) {
      const size = parseFloat(cs.fontSize);
      ctx.fillRect(x, base - size * 0.3, rect.width + 0.5, Math.max(1, size * 0.06));
    }
  }
}

export async function capturePost(ref: RefObject<ComponentRef<typeof View> | null>, height: number): Promise<PostImage> {
  const el = ref.current as unknown as HTMLElement | null;
  if (!el) throw new Error('O post ainda não terminou de abrir.');
  await document.fonts.ready;
  const box = el.getBoundingClientRect();
  const canvas = document.createElement('canvas');
  canvas.width = POST_WIDTH;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Este navegador não consegue gerar a imagem.');
  ctx.scale(POST_WIDTH / box.width, height / box.height);
  await draw(ctx, el, box.left, box.top);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Não deu para gerar a imagem. Tente uma foto menor.');
  return { uri: URL.createObjectURL(blob), blob };
}

const fileOf = (img: PostImage, name: string) => new File([img.blob!], `${name}.png`, { type: 'image/png' });

/** Computadores e alguns navegadores não compartilham arquivos: lá fica só o botão de baixar. */
export function canShare(): boolean {
  try {
    return !!navigator.canShare?.({ files: [new File([''], 'post.png', { type: 'image/png' })] });
  } catch {
    return false;
  }
}

export async function sharePost(img: PostImage, name: string): Promise<void> {
  try {
    await navigator.share({ files: [fileOf(img, name)] });
  } catch (err) {
    // Fechou a janela de compartilhar: não é erro.
    if (err instanceof DOMException && err.name === 'AbortError') return;
    throw err;
  }
}

export async function savePost(img: PostImage, name: string): Promise<string> {
  const a = document.createElement('a');
  a.href = img.uri;
  a.download = `${name}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  return 'Imagem baixada.';
}
