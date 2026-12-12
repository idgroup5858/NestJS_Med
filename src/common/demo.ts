/**
 * Demo rejimi (`.env: DEMO=1`): kirish sahifasida xodimlar ro'yxati (tezkor kirish), "Demo ma'lumotlarni tiklash"
 * tugmasi; bo'sh bazada — demo ma'lumotlar (barcha xodimlar paroli `1234`). O'chiq bo'lsa, bo'sh bazaga faqat katalog
 * va bitta administrator (`ADMIN_PASSWORD`) yoziladi.
 */
export const isDemo = (): boolean => process.env.DEMO === '1' || process.env.DEMO === 'true';
