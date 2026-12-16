import * as ImagePicker from 'expo-image-picker';

// Logo maior que isso deixa o app lento para salvar.
const MAX_LOGO_CHARS = 1_500_000;

/** Abre a galeria e devolve a logo em data URI, ou uma mensagem de erro. */
export async function pickLogo(): Promise<{ uri?: string; error?: string }> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) return { error: 'Sem permissão para abrir as fotos. Libere o acesso nas configurações do celular.' };
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: 'images', allowsEditing: true, aspect: [1, 1], quality: 0.5, base64: true });
  if (result.canceled) return {};
  const asset = result.assets[0];
  if (!asset?.base64) return { error: 'Não foi possível ler a imagem. Tente outra.' };
  if (asset.base64.length > MAX_LOGO_CHARS) return { error: 'Imagem muito grande. Use uma logo menor (até cerca de 1 MB).' };
  return { uri: `data:${asset.mimeType ?? 'image/jpeg'};base64,${asset.base64}` };
}
