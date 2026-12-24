import { HttpException, HttpStatus } from '@nestjs/common';
import type { ApiErrorBody, ErrorCode } from '../domain/api';
import type { LText } from '../domain/i18n';

export type { ErrorCode };

/**
 * Xato kodlari va matnlari (uz / ru). Javob: `{ statusCode, code, message, text, detail? }` — frontend `text` ni
 * joriy tilda ko'rsatadi (kirillchasi lotindan avtomatik), ba'zi kodlarni o'zi tutadi (masalan, `wrong_password`).
 */

const STATUS: Partial<Record<ErrorCode, HttpStatus>> = {
  not_found: HttpStatus.NOT_FOUND,
  unauthorized: HttpStatus.UNAUTHORIZED,
  wrong_login: HttpStatus.UNAUTHORIZED,
  forbidden: HttpStatus.FORBIDDEN,
  not_owner: HttpStatus.FORBIDDEN,
  not_author: HttpStatus.FORBIDDEN,
  wrong_executor: HttpStatus.FORBIDDEN,
  self_action: HttpStatus.FORBIDDEN,
  demo_disabled: HttpStatus.FORBIDDEN,
  too_many_attempts: HttpStatus.TOO_MANY_REQUESTS,
  internal: HttpStatus.INTERNAL_SERVER_ERROR,
  too_large: HttpStatus.PAYLOAD_TOO_LARGE,
  stale: HttpStatus.CONFLICT,
  login_taken: HttpStatus.CONFLICT,
  last_admin: HttpStatus.CONFLICT,
  employee_no_taken: HttpStatus.CONFLICT,
  faceid_checkin_required: HttpStatus.FORBIDDEN,
  faceid_checkout_required: HttpStatus.FORBIDDEN,
  visit_unpaid: HttpStatus.CONFLICT,
  visit_cancelled: HttpStatus.CONFLICT,
  cannot_cancel: HttpStatus.CONFLICT,
  order_closed: HttpStatus.CONFLICT,
  nothing_to_pay: HttpStatus.CONFLICT,
  already_settled: HttpStatus.CONFLICT,
  not_discharged: HttpStatus.CONFLICT,
  bed_taken: HttpStatus.CONFLICT,
  already_admitted: HttpStatus.CONFLICT,
  stay_closed: HttpStatus.CONFLICT,
  room_inactive: HttpStatus.CONFLICT,
  room_occupied: HttpStatus.CONFLICT,
  rx_stopped: HttpStatus.CONFLICT,
  rx_days: HttpStatus.CONFLICT,
  shift_required: HttpStatus.CONFLICT,
  task_date: HttpStatus.CONFLICT,
  task_marked: HttpStatus.CONFLICT,
  not_own_mark: HttpStatus.FORBIDDEN,
  specialty_in_use: HttpStatus.CONFLICT,
  category_has_services: HttpStatus.CONFLICT,
  category_has_orders: HttpStatus.CONFLICT,
  in_use: HttpStatus.CONFLICT,
  stock_item_in_use: HttpStatus.CONFLICT,
  equipment_in_use: HttpStatus.CONFLICT,
  payroll_paid: HttpStatus.CONFLICT,
};

export const MESSAGES: Record<ErrorCode, LText> = {
  not_found: { uz: 'Topilmadi', ru: 'Не найдено' },
  unauthorized: { uz: 'Avval tizimga kiring', ru: 'Сначала войдите в систему' },
  forbidden: { uz: 'Bu amal sizning rolingiz uchun emas', ru: 'Это действие недоступно для вашей роли' },
  invalid_input: { uz: "So'rov ma'lumotlari noto'g'ri", ru: 'Неверные данные запроса' },
  too_many_attempts: {
    uz: "Ko'p marta urinildi — birozdan keyin qayta urinib ko'ring",
    ru: 'Слишком много попыток — попробуйте чуть позже',
  },
  internal: { uz: 'Serverda xatolik yuz berdi', ru: 'Ошибка на сервере' },
  demo_disabled: { uz: "Demo rejimi o'chiq (.env: DEMO=1)", ru: 'Демо-режим выключен (.env: DEMO=1)' },
  too_large: {
    uz: "Yuborilgan ma'lumot juda katta (masalan, rasm) — kichikroq fayl tanlang",
    ru: 'Слишком большой объём данных (например, фото) — выберите файл поменьше',
  },
  stale: {
    uz: "Ma'lumot boshqa xodim tomonidan o'zgartirilgan — ekrandagini tekshirib, qaytadan urinib ko'ring",
    ru: 'Данные изменены другим сотрудником — проверьте экран и повторите',
  },
  wrong_login: { uz: "Login yoki parol noto'g'ri", ru: 'Неверный логин или пароль' },
  wrong_password: { uz: "Joriy parol noto'g'ri", ru: 'Неверный текущий пароль' },
  weak_password: { uz: 'Parol kamida 4 belgidan iborat bo‘lsin', ru: 'Пароль — минимум 4 символа' },
  same_password: { uz: 'Yangi parol eskisidan farq qilsin', ru: 'Новый пароль должен отличаться от старого' },
  login_taken: { uz: 'Bu login band', ru: 'Логин занят' },
  self_action: {
    uz: "O'zingizni nofaol qila yoki admin rolidan olib tashlay olmaysiz",
    ru: 'Нельзя деактивировать себя или снять с себя роль администратора',
  },
  last_admin: { uz: 'Kamida bitta faol administrator qolishi kerak', ru: 'Должен остаться хотя бы один активный администратор' },
  employee_no_taken: { uz: 'Bu tabel raqami boshqa xodimda', ru: 'Этот табельный номер у другого сотрудника' },
  faceid_checkin_required: {
    uz: "Avval FaceID terminalida «Kirish» tugmasini bosib, yuzingizni ko'rsating (o'tgan bo'lsangiz — administrator tabel raqamingizni terminaldagi bilan solishtirsin)",
    ru: 'Сначала нажмите «Вход» на терминале FaceID и покажите лицо (если уже прошли — администратор пусть сверит ваш табельный номер с терминалом)',
  },
  faceid_checkout_required: {
    uz: "Avval FaceID terminalida «Chiqish» tugmasini bosib, yuzingizni ko'rsating — keyin 10 daqiqa ichida smenani yoping",
    ru: 'Сначала нажмите «Выход» на терминале FaceID и покажите лицо — затем закройте смену в течение 10 минут',
  },
  not_author: { uz: "Bu yozuvni faqat uni kiritgan vrach o'zgartira oladi", ru: 'Эту запись может изменить только её автор' },
  not_owner: { uz: "Bu qabul boshqa vrachga yozilgan", ru: 'Этот приём записан к другому врачу' },
  visit_unpaid: { uz: "Qabul kassada to'lanmagan", ru: 'Приём не оплачен в кассе' },
  visit_cancelled: { uz: 'Qabul bekor qilingan', ru: 'Приём отменён' },
  cannot_cancel: {
    uz: "To'langan yoki boshlangan yozuvni bekor qilib bo'lmaydi",
    ru: 'Нельзя отменить оплаченную или начатую запись',
  },
  order_closed: { uz: "Yo'llanma bekor qilingan yoki to'lanmagan", ru: 'Направление отменено или не оплачено' },
  wrong_executor: {
    uz: "Bu xizmat sizning bo'limingizga tegishli emas",
    ru: 'Эта услуга не относится к вашему отделению',
  },
  nothing_to_pay: { uz: "To'lanadigan narsa qolmadi (allaqachon to'langan)", ru: 'Нечего оплачивать (уже оплачено)' },
  wrong_patient: { uz: 'Tanlangan yozuvlar boshqa bemorga tegishli', ru: 'Выбранные записи относятся к другому пациенту' },
  payment_invalid: { uz: "To'lov ma'lumotlari noto'g'ri", ru: 'Неверные данные оплаты' },
  already_settled: { uz: 'Hisob-kitob allaqachon qilingan', ru: 'Расчёт уже произведён' },
  not_discharged: { uz: 'Bemor hali chiqarilmagan', ru: 'Пациент ещё не выписан' },
  bed_taken: { uz: "Bu o'rin band", ru: 'Эта койка занята' },
  already_admitted: { uz: 'Bemor allaqachon statsionarda', ru: 'Пациент уже в стационаре' },
  stay_closed: { uz: 'Bemor statsionardan chiqarilgan', ru: 'Пациент выписан из стационара' },
  room_inactive: { uz: 'Palata nofaol yoki o‘rin raqami noto‘g‘ri', ru: 'Палата неактивна или неверный номер койки' },
  room_occupied: {
    uz: "Palatada bemor yotibdi — nofaol qilish yoki o'rinlar sonini kamaytirishdan oldin uni boshqa o'ringa o'tkazing yoki chiqaring",
    ru: 'В палате лежит пациент — переведите или выпишите его, прежде чем деактивировать палату или уменьшать число коек',
  },
  rx_stopped: {
    uz: "Bu tayinlov to'xtatilgan yoki boshqa xodim uni o'zgartirgan — ro'yxatni tekshiring",
    ru: 'Это назначение отменено или уже изменено другим сотрудником — проверьте список',
  },
  rx_days: {
    uz: "Tanlangan kunlar o'tib ketgan yoki hamshira ularni belgilab bo'lgan — kunlar sonini ko'paytiring (hozir tugatish uchun — «To'xtatish»)",
    ru: 'Выбранные дни уже прошли или отмечены медсестрой — увеличьте число дней (чтобы закончить сейчас — «Отменить»)',
  },
  shift_required: { uz: 'Avval smenani oching', ru: 'Сначала откройте смену' },
  task_date: { uz: 'Faqat bugungi vazifalarni belgilash mumkin', ru: 'Отмечать можно только сегодняшние задачи' },
  task_marked: { uz: 'Bu vazifa allaqachon belgilangan', ru: 'Эта задача уже отмечена' },
  not_own_mark: {
    uz: "Bu belgini boshqa hamshira qo'ygan — faqat o'zi bekor qila oladi",
    ru: 'Эту отметку поставила другая медсестра — отменить может только она',
  },
  specialty_in_use: { uz: 'Bu mutaxassislik xodimlarga biriktirilgan', ru: 'Эта специальность назначена сотрудникам' },
  category_has_services: {
    uz: "Bu toifada xizmatlar bor — avval ularni o'chiring yoki toifani nofaol qiling",
    ru: 'В этой категории есть услуги — сначала удалите их или деактивируйте категорию',
  },
  category_has_orders: {
    uz: "Bu toifa bo'yicha yo'llanmalar yozilgan — o'chirib bo'lmaydi, nofaol qiling",
    ru: 'По этой категории есть направления — удалить нельзя, деактивируйте',
  },
  in_use: {
    uz: "Bu yozuv ishlatilmoqda (yo'llanmalar, palatalar, statsionar tarixi yoki xizmatlarda) — o'chirib bo'lmaydi, nofaol qiling",
    ru: 'Запись используется (направления, палаты, истории болезни или услуги) — удалить нельзя, деактивируйте',
  },
  stock_item_in_use: {
    uz: "Bu materialni o'chirib bo'lmaydi: kirim-chiqimi yoki xizmat sarf me'yori bor. Xato kirim bo'lsa — «Kirim-chiqim» jurnalida bekor qiling, me'yorni Preyskurantdan olib tashlang. Xizmatga sarflangan bo'lsa — nofaol qiling",
    ru: 'Материал удалить нельзя: есть движения или норма расхода в услуге. Ошибочный приход отмените в журнале «Приход-расход», норму уберите в прейскуранте. Если уже расходовался на услуги — деактивируйте',
  },
  equipment_in_use: {
    uz: "Bu apparatga materiallar bog'langan — avval materiallarni boshqa apparatga o'tkazing yoki o'chiring. Yoki apparat holatini «Hisobdan chiqarilgan» qiling",
    ru: 'К аппарату привязаны материалы — сначала перенесите или удалите их. Либо поставьте аппарату состояние «Списано»',
  },
  payroll_paid: { uz: "To'langan oylikni qayta ochib bo'lmaydi", ru: 'Оплаченную зарплату нельзя переоткрыть' },
};

export function errorBody(code: ErrorCode, detail?: string): ApiErrorBody {
  const statusCode = STATUS[code] ?? HttpStatus.BAD_REQUEST;
  const text = MESSAGES[code];
  return { statusCode, code, message: text.uz, text, ...(detail ? { detail } : {}) };
}

export function appError(code: ErrorCode, detail?: string): HttpException {
  const body = errorBody(code, detail);
  return new HttpException(body, body.statusCode);
}

export function fail(code: ErrorCode, detail?: string): never {
  throw appError(code, detail);
}
