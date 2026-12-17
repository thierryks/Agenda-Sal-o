import { Linking, Platform, Share } from 'react-native';

/** Texto que vai no WhatsApp junto com o link de agendamento. */
export function bookingLinkMessage(url: string, storeName: string, clientName?: string): string {
  const first = clientName?.trim().split(' ')[0];
  return `${first ? `Oi, ${first}!` : 'Oi!'} Para marcar seu horário${storeName ? ` no ${storeName}` : ''}, é só escolher o serviço, o dia e a hora aqui: ${url}`;
}

/** Abre o WhatsApp com o link pronto (para uma cliente ou para escolher o contato). */
export function sendBookingLink(url: string, storeName: string, client?: { name?: string; phone?: string }) {
  const text = encodeURIComponent(bookingLinkMessage(url, storeName, client?.name));
  const phone = client?.phone?.replace(/\D/g, '') ?? '';
  return Linking.openURL(`https://wa.me/${phone}?text=${text}`);
}

/** Copia o link (web) ou abre o compartilhar do celular. Devolve true se copiou. */
export async function copyOrShare(url: string): Promise<boolean> {
  if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
    await navigator.clipboard.writeText(url);
    return true;
  }
  await Share.share({ message: url });
  return false;
}
