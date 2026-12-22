import * as ImagePicker from 'expo-image-picker';

/** Escolhe a foto do post. Ela fica só no aparelho: não vai para o servidor. */
export async function pickPhoto(from: 'gallery' | 'camera'): Promise<{ uri?: string; error?: string }> {
  try {
    if (from === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return { error: 'Sem permissão para usar a câmera. Libere o acesso nas configurações do celular.' };
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: 'images', quality: 0.9 };
    const r = from === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (r.canceled) return {};
    const uri = r.assets[0]?.uri;
    return uri ? { uri } : { error: 'Não foi possível ler a foto. Tente outra.' };
  } catch {
    return { error: 'Não foi possível abrir a foto. Tente outra.' };
  }
}
