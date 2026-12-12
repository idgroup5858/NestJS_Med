/**
 * Frontenddagi `@/i18n` o'rniga (sinxronlangan domen fayllari faqat `LText` tipini ishlatadi).
 * Bu fayl sinxronlanmaydi — backendning o'zi.
 */
export interface LText {
  uz: string;
  ru: string;
  /** kirillcha (bo'lmasa — `uz` dan avtomatik) */
  oz?: string;
}
