// Gera a imagem do post no aplicativo (iPhone e Android). Na web, ver postImage.web.ts.
import { Asset, requestPermissionsAsync } from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import type { ComponentRef, RefObject } from 'react';
import { PixelRatio, type View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

import { POST_WIDTH } from './posts';

export interface PostImage {
  uri: string;
  blob?: Blob;
}

/** Largura em que o post é desenhado para sair com 1080 pixels de verdade. */
export const CAPTURE_WIDTH = POST_WIDTH / PixelRatio.get();

export async function capturePost(ref: RefObject<ComponentRef<typeof View> | null>, height: number): Promise<PostImage> {
  const uri = await captureRef(ref, { format: 'png', quality: 1, result: 'tmpfile', width: CAPTURE_WIDTH, height: height / PixelRatio.get() });
  return { uri: uri.startsWith('file:') ? uri : `file://${uri}` };
}

export function canShare(): boolean {
  return true;
}

export async function sharePost(img: PostImage, _name: string): Promise<void> {
  await Sharing.shareAsync(img.uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: 'Compartilhar post' });
}

/** Guarda na galeria. Devolve a frase para mostrar. */
export async function savePost(img: PostImage, _name: string): Promise<string> {
  const { granted } = await requestPermissionsAsync(true, ['photo']);
  if (!granted) throw new Error('Sem permissão para salvar na galeria. Libere o acesso nas configurações do celular.');
  await Asset.create(img.uri);
  return 'Imagem salva na galeria.';
}
