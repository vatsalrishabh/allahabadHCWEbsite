import { ADVOCATE_PROFILE } from './chamberConfig';

export const OFFICIAL_PHONE_NUMBER = ADVOCATE_PROFILE.officialPhone;
export const OFFICIAL_PHONE_E164 = ADVOCATE_PROFILE.officialPhoneE164;
export const OFFICIAL_PHONE_DISPLAY = ADVOCATE_PROFILE.officialPhoneDisplay;
export const OFFICIAL_TEL_HREF = `tel:${ADVOCATE_PROFILE.officialPhoneE164}`;

const DEFAULT_WHATSAPP_MESSAGE =
  'Namaste Advocate Dinesh Chandra Dwivedi Ji, I would like legal assistance / certified copy information for an Allahabad High Court matter.';

export function getOfficialWhatsAppHref(customMessage?: string): string {
  const text = (customMessage ?? DEFAULT_WHATSAPP_MESSAGE).trim();
  return `https://wa.me/91${ADVOCATE_PROFILE.officialPhone}?text=${encodeURIComponent(text)}`;
}
