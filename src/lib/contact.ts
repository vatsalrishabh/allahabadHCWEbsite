export const OFFICIAL_PHONE_NUMBER = '9935761632';
export const OFFICIAL_PHONE_E164 = '+919935761632';
export const OFFICIAL_PHONE_DISPLAY = '+91 9935761632';
export const OFFICIAL_TEL_HREF = 'tel:+919935761632';

const DEFAULT_WHATSAPP_MESSAGE =
  'Namaste Advocate Dinesh Chandra Dwivedi Ji, I would like legal assistance / certified copy information for an Allahabad High Court matter.';

export function getOfficialWhatsAppHref(customMessage?: string): string {
  const text = (customMessage ?? DEFAULT_WHATSAPP_MESSAGE).trim();
  return `https://wa.me/919935761632?text=${encodeURIComponent(text)}`;
}
