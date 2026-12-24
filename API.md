# XORAZM VITA MED API

Manzil: `http://<server>:3000/api`. JSON. Pul — butun so'm, vaqt — ISO satr, sana — `"YYYY-MM-DD"`, oy —
`"YYYY-MM"`. Turlar (`Patient`, `Visit`, `Order`…) — `src/domain/types.ts`, kirish ma'lumotlari —
`src/domain/inputs.ts`.

**Kirish.** `POST /auth/login` → `Authorization: Bearer <token>` (24 soat). Rollar: **A** — admin, **Q** —
qabulxona/kassa (`reception`), **V** — vrach (`doctor`), **H** — hamshira (`nurse`), **KH** — katta hamshira (`head_nurse`), **L** — laboratoriya (`lab`),
**D** — diagnostika (`diagnostics`), **F** — fizioterapiya/massaj (`physio`), **X** — istalgan xodim, **ochiq** —
tokensiz.

**O'zgartiruvchi amal javobi:** `{ result, patch }`. `patch` = `{ rev, upsert?: { <to'plam>: [...] }, remove?:
{ <to'plam>: [id] }, settings?, counters?, reload? }` — xuddi shu patch Socket.IO bilan boshqa xodimlarga ham ketadi
(yopiq to'plamlar — `stockMoves`, `expenses` — ko'rish huquqi yo'q rolga patchdan olib tashlanadi; javobdagi patch ham).
Pastdagi jadvalda "→" dan keyin `result` yozilgan (yozilmagan bo'lsa — `null`).

**Qisman yangilash:** `{ patch: {...}, unset?: ["maydon"] }` — `unset` dagi maydonlar bo'shatiladi (faqat ruxsat
etilganlari: bemorda `PATIENT_UNSET`, qabulda `VISIT_UNSET`, tayinlovda `PRESCRIPTION_UNSET`, sozlamalarda
`SETTINGS_UNSET`).

**Xato javobi:** `{ statusCode, code, message, text: { uz, ru }, detail? }`. `code` — mashina uchun, `text` —
foydalanuvchiga (tanlangan tilda), `message` — o'zbekcha. Validatsiya xatosi — `invalid_input` (`detail`:
`items.0.serviceId: ...`). Noma'lum maydonlar jimgina tashlanadi. Kodlar — `src/common/errors.ts`. Umumiy
qoidalar: pul — butun son, 0 … 1 000 000 000; sana — haqiqiy kalendar sanasi (1900–2100); qisman yangilashda
`null` yuborilmaydi (bo'shatish — `unset`); juda katta tana (masalan, rasm) — `too_large` (413); ekrandagi
ma'lumot eskirgan bo'lsa (boshqa xodim o'zgartirgan) — `stale` (409).

**Takroriy so'rovdan himoya.** O'zgartiruvchi so'rovga `Idempotency-Key: <16–100 belgi: A-Z a-z 0-9 _ ->` sarlavhasi
qo'shilsa, server amal javobini shu kalit bilan saqlaydi (xodim bo'yicha, 24 soat; amal bilan bitta tranzaksiyada).
Xuddi shu so'rov qayta kelsa (javob yo'lda yo'qolgan, tugma ikki marta bosilgan) amal qayta bajarilmaydi — saqlangan
`{ result, patch }` qaytadi. Kalit boshqa so'rov bilan (yo'li yoki tanasi boshqa) kelsa yoki shakli noto'g'ri bo'lsa —
`invalid_input`. Xato bilan tugagan amal saqlanmaydi (qayta yuborilsa — qayta bajariladi). `/auth/*`, `/demo/*`,
`/hr/*`, `/faceid/*` da kalit e'tiborga olinmaydi. Web ilova buni o'zi qiladi (`src/api/http.ts`): tarmoq uzilsa
so'rovni shu kalit bilan 2 martagacha qayta yuboradi; javobi kelmagan amalni foydalanuvchi qayta bossa ham (10 daqiqa
ichida) o'sha kalit ketadi. Server javob bergach (bajarildi yoki rad etildi) xuddi shu amal — yangi amal, yangi kalit.

## Kirish, holat

| Endpoint | Rol | Tana / izoh |
| --- | --- | --- |
| `GET /health` | ochiq | `{ ok, time, tz }` — web ilova kompyuter soatini shu bilan solishtiradi (farq katta bo'lsa server vaqtidan foydalanadi va ogohlantiradi) |
| `GET /auth/login-info` | ochiq | `{ clinic: { name, legalName, address, phone }, demo, staff? }` — `staff` (tezkor kirish) faqat `DEMO=1` da |
| `POST /auth/login` | ochiq | `{ login, password }` → `{ token, staff }` — `wrong_login` (nofaol xodim ham). To'g'ri kirishdan keyin brauzerga `med_device` cookie (HttpOnly, 180 kun, faqat `/api/auth`) beriladi — shu brauzer shu login uchun "ishonchli qurilma". Noto'g'ri urinishlar chegarasi (to'g'rilari sanalmaydi; oshsa — `too_many_attempts`): ishonchli qurilmadan — qurilma + login bo'yicha 15 daqiqada 10 ta; boshqa brauzerlardan — IP + login bo'yicha 10 ta va login bo'yicha jami 30 ta. Shuning uchun klinikadagi boshqa kompyuterdan (bir xil IP) parol terib ko'rish xodimning o'z kompyuterini bloklay olmaydi. FaceID belgilangan xodim (`Staff.faceId`, umumiy `faceIdRequired` yoqilgan) — parol to'g'ri, lekin terminal o'tishi yo'q → `faceid_checkin_required` (403; admin tekshirilmaydi) |
| `GET /auth/me` | X | joriy xodim |
| `PATCH /auth/profile` | X | `{ fullName, phone, photo? }` — o'z profili (rol, login, ulush — faqat admin orqali) |
| `POST /auth/password` | X | `{ current, next }` → `{ ok: true, token }` — xodimning barcha eski tokenlari bekor bo'ladi (boshqa tab/qurilmalar qayta kiradi), shu so'rov egasi yangi `token` bilan davom etadi. `wrong_password`, `weak_password` (< 4), `same_password`; noto'g'ri joriy parol 15 daqiqada 10 marta → `too_many_attempts` |
| `GET /snapshot` | X | `{ rev, db }` — butun holat (`Db`, parollarsiz). Rolga qarab yopiq to'plamlar bo'sh keladi: `stockMoves` — faqat A, KH; `expenses` — faqat A (`src/store/visibility.ts`). `equipment`, `stockItems` — hammaga |
| `POST /demo/reset` | A | faqat `DEMO=1` (`demo_disabled`): demo ma'lumotlarni qayta yaratish → `{ rev }`, socketga `patch { reload: true }` |

## Qabulxona va kassa

| Endpoint | Rol | Tana / izoh |
| --- | --- | --- |
| `POST /patients` | Q, A, V | `PatientInput` (`id`, `cardNo`, `createdAt`, `createdBy` — serverda) → `Patient` |
| `PATCH /patients/:id` | Q, A, V | `{ patch: Partial<PatientInput>, unset? }` |
| `POST /visits` | Q, A | `{ patientId, doctorId, intent? }` → `Visit` (navbat raqami, narx, qayta ko'rik bepulmi — serverda). Vrach faol bo'lmasa `not_found` |
| `POST /visits/:id/cancel` | Q, A | faqat kutayotgan va to'lanmagan qabul — `cannot_cancel` |
| `POST /orders` | Q, A, V | `{ patientId, items: [{ serviceId, qty?, units?, note? }], visitId?, stayId? }` → `Order[]` — `wrong_patient`; `stayId` — faol statsionar (darhol navbatga, chiqishda hisoblanadi). Yo'llanma ulushi — yo'llagan vrachga; statsionar yo'llanmasini vrach bo'lmagan xodim (qabulxona) kiritsa — davolovchi vrachga; ambulator bemorni qabulxona yo'llasa — hech kimga (`orderReferrer`) |
| `POST /orders/:id/cancel` | Q, A | to'lanmagan yo'llanma yoki seanssiz statsionar yo'llanmasi — `cannot_cancel` |
| `POST /payments` | Q, A | `{ patientId, visitIds, orderIds, checkout: { method, split?, discount? } }` → `Payment` — `nothing_to_pay`, `wrong_patient`, `payment_invalid` (`detail`: sabab — chegirma limiti, aralash to'lov yig'indisi…); tanlanganlardan biri shu orada to'langan / bekor qilingan bo'lsa yoki foizli chegirma serverdagi summadan boshqacha hisoblangan bo'lsa — `stale` (409, ekranni yangilab qayta urinish) |
| `POST /stays/:id/settle` | Q, A | `{ checkout }` → `Payment` — chiqarilgan bemorning yakuniy hisobi (palata kunlari + statsionar yo'llanmalari) — `not_discharged`, `already_settled` |

`checkout.method`: `cash` / `card` / `transfer` / `mixed` (`split: [{ method, amount }]`, yig'indisi to'lov
summasiga teng). `discount`: `{ amount, percent?, reason }` (sabab majburiy) — sozlamalardagi `maxDiscountPercent`
dan oshmaydi. To'lov qatorlari va summa serverda narxlardan qayta hisoblanadi (`src/domain/payments.ts`), brauzer
yuborgan summaga ishonilmaydi; xodimlar ulushi — oylik yopilganda (`payrollMonth`).

## Vrach

| Endpoint | Rol | Tana / izoh |
| --- | --- | --- |
| `POST /visits/:id/start` | V, A | `not_owner` (boshqa vrachniki, admin mumkin), `visit_unpaid`, `visit_cancelled` |
| `PATCH /visits/:id` | V, A | `{ patch: { complaints?, anamnesis?, examination?, vitals?, diagnoses?, recommendations?, nextVisitDate? }, unset? }` |
| `POST /visits/:id/finish` | V, A | qabulni yakunlash |
| `POST /stays` | V, A | `{ patientId, visitId?, roomId, bed, withCompanion, emergency, transport, diagnosis }` → `Stay` — `already_admitted`, `bed_taken`, `room_inactive` |
| `POST /stays/:id/move` | V, A | `{ roomId, bed, withCompanion? }` — boshqa palata/o'ringa o'tkazish — `bed_taken`, `stay_closed` |
| `POST /stays/:id/diary` | V, A | `{ text }` — kundalik yozuvi |
| `PATCH /stays/:id/diary/:noteId`, `DELETE ...` | V, A | `{ text }` — yozuvni tahrirlash (`editedAt`) / o'chirish: faqat yozgan vrach (`not_author`), faol statsionar (`stay_closed`) |
| `PATCH /stays/:id/exams/:noteId`, `DELETE ...` | V, A | `{ text }` — yozuvni tahrirlash (`editedAt`) / o'chirish: faqat yozgan vrach (`not_author`), faol statsionar (`stay_closed`) |
| `POST /stays/:id/exams` | V, A | `{ text }` — bo'lim shifokorlarining ko'rigi (tekshirish va davolash rejasi) |
| `POST /stays/:id/discharge` | V, A | `{ finalDiagnosis, outcome }` — faol tayinlovlar to'xtatiladi |
| `POST /prescriptions` | V, A | `{ patientId, stayId?, visitId?, drug, dose, route, times: ["08:00", "20:00"], startDate, days, note? }` → `Prescription` — statsionar bo'lsa faol va shu bemorniki (`stay_closed`, `wrong_patient`) |
| `PATCH /prescriptions/:id` | V, A | `{ patch: { drug?, dose?, route?, times?, startDate?, days?, note? }, unset?: ["note"] }` → `Prescription` — tayinlovni tahrirlash (qoida — `planRxEdit`, `src/domain/clinic.ts`). Odatda joyida o'zgaradi. Boshlangan tayinlovda dori, doza, usul, vaqt yoki boshlanish sanasi o'zgarsa (yoki tugagan kurs uzaytirilsa) — eskisi shu payt to'xtab, tarixda qoladi, `result` — qolgan kunlarga ochilgan yangisi (`replacesId` — eskisining `id` si; bugun belgilangan vaqt unda qayta chiqmaydi). Shuning uchun keyin doim `result` dagi `id` bilan ishlang. `stay_closed`, `rx_stopped`, `rx_days` (kunlar belgilangan yoki bugungi kungacha yetmaydi, `detail`: `days >= N`) |
| `POST /prescriptions/:id/stop` | V, A | tayinlovni to'xtatish. Orada tahrirlanib, o'rniga yangisi ochilgan bo'lsa — `rx_stopped` |
| `GET /icd10?q=&limit=` | X | MKB-10 (to'liq ro'yxat, nomlari rus tilida) bo'yicha qidiruv → `{ items: [{ code, name }] }`. `q` — 1…100 belgi (kod yoki so'z: `I10`, `i10`, `Ш10`, `гиперт`), `limit` — 1…50 (standart 20). Tartib: aynan kod, kod boshi, so'z boshlari, matn ichida. Bo'sh / uzun `q` — `invalid_input` |

## Ijrochilar (laboratoriya, UZI/EKG, fizio, massaj, qo'shimcha toifalar)

Yo'llanma toifasi ijrochi roliga mos bo'lishi kerak (`wrong_executor`); bekor qilingan yoki to'lanmagan yo'llanma —
`order_closed`.

| Endpoint | Rol | Tana / izoh |
| --- | --- | --- |
| `POST /orders/:id/start` | L, D, F, H, V, A | ishni boshlash |
| `PUT /orders/:id/lab` | L, A | `{ result: LabResult, done }` — `done: false` — qoralama, `true` — tayyor (blanka) |
| `PUT /orders/:id/protocol` | D, A | `{ result: ProtocolResult, done }` — UZI / EKG xulosasi |
| `POST /orders/:id/sessions` | L, D, F, H, V, A | `{ note? }` → `Order` — seans (fizio, massaj, qo'shimcha toifa); `qty` ga yetganda yo'llanma `done` |
| `DELETE /orders/:id/sessions/last?count=N` | L, D, F, H, V, A | oxirgi seansni bekor qilish. `count` — ekranda ko'rilgan seanslar soni: serverdagi bilan farq qilsa (orada boshqa xodim seans qo'shgan / bekor qilgan) — `stale`. Seans qolmasa yo'llanma "boshlanmagan" holatga qaytadi (ijrochi va boshlanish vaqti tozalanadi) |

## Hamshira

| Endpoint | Rol | Tana / izoh |
| --- | --- | --- |
| `POST /nurse/shift/open` | H | smenani ochish → `NurseShift` (ochiq bo'lsa — o'sha). Hamshiraga FaceID belgilangan bo'lsa — oxirgi o'tish «Kirish», 10 daqiqa ichida, aks holda `faceid_checkin_required` (403) |
| `POST /nurse/shift/close` | H | `{ note? }`. Hamshiraga FaceID belgilangan bo'lsa — oxirgi o'tish «Chiqish», 10 daqiqa ichida, aks holda `faceid_checkout_required` (403) |
| `POST /nurse/tasks` | H | `{ rxId, date, time, status, note? }` — tayinlov vaqtini belgilash. `shift_required`, `task_date` (faqat bugun), `task_marked` (allaqachon belgilangan), tayinlov topilmasa — `not_found` |
| `DELETE /nurse/tasks/:key` | H | belgini olib tashlash (`key` = `<rxId>\|<sana>\|<vaqt>`, URL-kodlangan) — `shift_required`, `not_own_mark` (boshqa hamshiraning belgisi), belgi topilmasa — `not_found` |

## Katta hamshira

Hamshiralar ishini nazorat qiladi: o'zi smena ochmaydi va vazifa belgilamaydi (`/nurse/*` — 403). Kim qilgani — tokendan.

| Endpoint | Rol | Tana / izoh |
| --- | --- | --- |
| `POST /head-nurse/shifts/:id/close` | KH, A | `{ note? }` → `NurseShift` — hamshira yopishni unutgan smenani yopish (FaceID so'ralmaydi): `closedAt`, `closedBy`, izoh berilsa — `note`. Yopilgan smena o'zgarmaydi; topilmasa — `not_found` |
| `PUT /head-nurse/marks/:key` | KH, A | `{ status, note }` → `TaskMark` — belgini tuzatish (istalgan kun): yangi holat, `editedBy`, `editedAt`, `editNote` (sababi majburiy). Hamshiraning izohi va vaqti qoladi |
| `DELETE /head-nurse/marks/:key` | KH, A | belgini o'chirish (istalgan kun) — vazifa yana belgilanmagan bo'ladi; topilmasa — `not_found` |

Hamshiralarni qo'shish, tahrirlash, nofaol qilish va parolini tiklash — `PUT /staff/:id` (pastda).

## Sklad

Sarf materiallari va apparatlar. Kim qilgani va vaqti — serverda. Qoldiq (`StockItem.qty`) faqat harakatlar bilan
o'zgaradi va minusga tushishi mumkin — material tugasa ham ish to'xtamaydi (web ilovada ogohlantirish). Avtomatik
sarf: xizmatda `consumption: [{ itemId, qty }]` (Preyskurant) bo'lsa, natija tayyor bo'lganda (`PUT /orders/:id/lab` /
`protocol` bilan `done: true`, seansli xizmatda — oxirgi seans) har me'yor uchun `qty × Order.qty` miqdorda
`use` harakati yoziladi — bir yo'llanmaga bir marta. Laborant va boshqalar materiallar va qoldiqni ko'radi,
harakatlar (narx, summa) — faqat A, KH.

| Endpoint | Rol | Tana / izoh |
| --- | --- | --- |
| `PUT /stock/equipment/:id` | A, KH | `EquipmentInput`: `{ id, name, serial?, purchaseDate?, status: working / repair / retired, note? }` → `Equipment` |
| `PUT /stock/items/:id` | A, KH | `StockItemInput`: `{ id, name, unit, equipmentId?, minQty?, active }` → `StockItem`. Qoldiq bu yerda o'zgarmaydi (yangi material — 0); apparat topilmasa — `invalid_input` |
| `DELETE /stock/items/:id` | A, KH | xato kiritilgan materialni o'chirish. Kirim-chiqimi (`detail: moves`) yoki xizmat sarf me'yori (`services`) bo'lsa — `stock_item_in_use` (409): xato kirimni avval bekor qilish, ishlatilganini — nofaol qilish; topilmasa — `not_found` |
| `DELETE /stock/equipment/:id` | A, KH | apparatni o'chirish; material bog'langan bo'lsa — `equipment_in_use` (409); topilmasa — `not_found` |
| `POST /stock/receipts` | A, KH | `{ itemId, qty, sum, note? }` → `StockMove` (`in`) — kirim: miqdor (> 0, 3 kasrgacha) va to'langan jami summa; material topilmasa — `not_found` |
| `POST /stock/write-offs` | A, KH | `{ itemId, qty, note }` → `StockMove` (`out`) — qo'lda hisobdan chiqarish, sababi majburiy |
| `DELETE /stock/moves/:id` | A, KH | kirim yoki qo'lda chiqarishni bekor qilish (qoldiq qayta hisoblanadi); avtomatik sarf (`use`) — `invalid_input`; topilmasa — `not_found` |

Hisobotdagi summalar — o'rtacha kirim narxida (oy oxirigacha bo'lgan kirimlar summasi / miqdori), web ilovada
hisoblanadi (`src/domain/stock.ts`). Tushum va foyda hisobotlariga kirmaydi.

## Xarajatlar

Klinika xarajatlari jurnali (oziq-ovqat, kommunal, ta'mirlash…), yirik yozuvlar. Faqat admin ko'radi va yozadi.

| Endpoint | Rol | Tana / izoh |
| --- | --- | --- |
| `PUT /expenses/:id` | A | `ExpenseInput`: `{ id, date, category, amount, note? }` → `Expense`. `category`: `food` / `utilities` / `repair` / `household` / `salary` / `tax` / `other`; `amount` ≥ 1; kelajak sana — `invalid_input`. Tahrirlashda kim va qachon yozgani qoladi |
| `DELETE /expenses/:id` | A | topilmasa — `not_found` |

## Admin: xodimlar, sozlamalar, toifalar

| Endpoint | Rol | Tana / izoh |
| --- | --- | --- |
| `PUT /staff/:id` | A, KH | `Staff` + `password?` (yangi xodimga majburiy, ≥ 4; bo'sh — o'zgarmaydi) → `Staff`. `employeeNo?` — tabel raqami (FaceID, 1 … 999 999 999, takrorlanmaydi — `employee_no_taken`); `faceId?: true` — FaceID bilan kirish (tabel raqamisiz yoki adminga — server tashlab yuboradi) — `login_taken`, `weak_password`, `self_action`, `last_admin`. Yangi parol yoki nofaol qilish — xodimning barcha tokenlari bekor bo'ladi (admin o'z parolini o'zgartirsa, web ilova yangi parol bilan qayta kiradi). Katta hamshira — faqat hamshirani (`role: nurse`; boshqa rol, rolni o'zgartirish yoki o'zini — `forbidden`); ulush, ko'rik narxi va mutaxassislik admin qo'ygani qoladi |
| `PUT /staff/:id/share-percent` | A | `{ percent: number \| null }` — ko'rik ulushi (null — standart) |
| `PUT /staff/:id/referral-percents` | A | `{ percents: { <toifa>: foiz } \| null }` — yo'llanma ulushlari toifa bo'yicha |
| `PATCH /settings` | A | `{ patch: Partial<ClinicSettings>, unset? }` — `faceIdRequired: true / false` — FaceID umumiy (avariya) tugmasi: o'chiq — hech kim tekshirilmaydi; `autoCashier: false` — qabulxonadan kassaga avtomatik o'tishni o'chirish (bo'lmasa — yoqiq; faqat web ilova uchun, server tekshirmaydi) |
| `PUT /specialties/:id`, `DELETE /specialties/:id` | A | `{ id, name: { uz, ru }, roles, active }` — nomi xodimlardagi nusxada ham yangilanadi; o'chirish — `specialty_in_use` |
| `PUT /categories/:id`, `DELETE /categories/:id` | A | qo'shimcha xizmat toifasi `ServiceCategoryDef` (o'rnatilganlarini o'zgartirib bo'lmaydi) — `category_has_services`, `category_has_orders` |

## HR tizimi va FaceID

Klinikada FaceID terminali ulangan kompyuterda **Vita Med HR** (`NestJS_MEDHR` + `ReactJS_MEDHR` + `ElectronJS_MEDHR`)
ishlaydi: terminalda **«Kirish» / «Chiqish»** bosib o'tilgan hodisalarni navbat orqali shu serverga yuboradi (server
yo'q bo'lsa — kutadi, keyin; 24 soatdan eskisi tashlanadi). HR so'rovlarida xodim tokeni emas, klinika kaliti:
`X-Hr-Key: med.<maxfiy qism>` (Sozlamalar → FaceID → «HR kaliti»); kalit noto'g'ri — `unauthorized` (401). Kalit va
o'tishlar snapshot'ga kirmaydi.

Faqat FaceID belgilangan xodim tekshiriladi (`Staff.faceId: true` — Xodimlar → xodim oynasi; tabel raqami bilan,
admin emas) va Sozlamalardagi umumiy tugma `faceIdRequired` yoqilgan bo'lsa. Terminal yoki HR ishlamay qolsa — admin
umumiy tugmani o'chiradi, hech kim tekshirilmaydi. Tekshiruv xodimning **oxirgi** o'tishiga qarab:

- **tizimga kirish** — «Kirish» 16 soat ichida yoki «Chiqish» 10 daqiqa ichida (`faceid_checkin_required`);
- **hamshira smenasini ochish** — «Kirish» 10 daqiqa ichida (`faceid_checkin_required`);
- **smenani yopish** — «Chiqish» 10 daqiqa ichida (`faceid_checkout_required`).

Xodim o'tishi tabel raqami (`Staff.employeeNo`) bo'yicha topiladi — terminal / HR'dagi raqam bilan bir xil bo'lishi kerak.

| Endpoint | Rol | Tana / izoh |
| --- | --- | --- |
| `GET /hr/ping` | HR kaliti | → `{ clinic: { name } }` — HR "Sinov" va har 5 daqiqadagi "tirikman" (`hrSeenAt` yangilanadi) |
| `POST /hr/events` | HR kaliti | `{ events: [{ employeeNo, occurredAt, status, device? }] }` (≤ 200) → `{ saved, ignored }` (200). Faqat `checkIn` / `checkOut` va tabel raqami faol xodimnikiga mos kelganlari saqlanadi (boshqasi — `ignored`, xato emas); takrori (xodim + vaqt) tashlanadi; kelajakdagi vaqt — qabul qilingan vaqt bilan. Shakli noto'g'ri — `invalid_input` |
| `GET /faceid` | A | `FaceIdState`: `{ keyHint, hrSeenAt, recent }` — kalit ko'rinishi (`med.…a1b2`), HR oxirgi bog'langan vaqt, oxirgi 10 ta o'tish |
| `GET /faceid/hr-key` | A | `{ key }` — to'liq kalit (yo'q bo'lsa yaratiladi) |
| `POST /faceid/hr-key` | A | `{ key }` — yangi kalit (200); eskisi bilan HR endi ulana olmaydi |

## Admin: katalog

| Endpoint | Rol | Tana / izoh |
| --- | --- | --- |
| `PUT /catalog/services/:id` | A | `Service` (toifa mavjud bo'lishi kerak). `consumption?: [{ itemId, qty }]` — sklad sarfi me'yori (≤ 50 ta, material mavjud va takrorlanmaydi, `qty` 0,001 … 100 000; bo'sh ro'yxat — o'chiriladi) |
| `PUT /catalog/labTests/:id` | A | `LabTest` (ko'rsatkichlar va me'yorlar). `nameUz?` — tahlil va ko'rsatkichning o'zbekcha nomi (≤ 300; bo'lmasa ekranda rus tilidagi `name`; blanka doim rus tilida) |
| `PUT /catalog/protocols/:id` | A | `ProtocolTemplate`. Shablon va maydon `id` lari — `A-Z a-z 0-9 _ -` (nuqtasiz: natija kalitlari `<shablon>.<maydon>`), maydon `id` lari shablon ichida takrorlanmaydi; nom, bo'lim va maydon nomlari bo'sh emas; tanlov maydonida kamida bitta, takrorlanmaydigan variant, `normal` — variantlardan biri. Aks holda `invalid_input` |
| `PUT /catalog/floors/:id`, `/roomTypes/:id`, `/rooms/:id` | A | qavat, palata turi, palata (qavat va tur mavjud bo'lishi kerak). Bemor yotgan palatani nofaol qilish yoki o'rinlar sonini band o'rindan kam qilish — `room_occupied` (`detail`: `active` / `capacity`) |
| `DELETE /catalog/:key/:id` | A | `key`: yuqoridagilardan biri — ishlatilayotgan bo'lsa (palata — statsionar tarixida, xizmat — yo'llanmalarda, tahlil shabloni — xizmatda, UZI/EKG shabloni — xizmatda yoki saqlangan natijada) `in_use` (`detail`: `services` / `orders` / `rooms` / `stays`; o'rniga nofaol qiling) |

Tanadagi `id` yo'ldagi `:id` bilan bir xil bo'lishi kerak (`invalid_input`).

## Oylik

| Endpoint | Rol | Tana / izoh |
| --- | --- | --- |
| `POST /payroll/close` | A | `{ month: "2026-11", staffIds? }` → yopilgan yozuvlar soni (`number`) — oyni yopish (ulushlar serverda hisoblanadi); kelajakdagi oy — `invalid_input` |
| `POST /payroll/:id/paid` | A | `{ paid }` |
| `POST /payroll/:id/reopen` | A | qayta ochish — `payroll_paid` |

## Ochiq natija (blankadagi QR)

| Endpoint | Rol | Tana / izoh |
| --- | --- | --- |
| `GET /public/results/:ids` | ochiq | `ids` — vergul bilan, 50 tagacha → `{ settings, db: { orders, patients, services, labTests, protocols, staff, categories } }`. Bemor: familiya + ismning bosh harfi, jinsi, tug'ilgan sanasi (telefon, manzil, karta raqami yo'q); bekor qilinganlar, hali tayyor bo'lmagan (qoralama) natijalar va boshqa bemorning yo'llanmalari chiqmaydi. IP dan daqiqasiga 60 ta |

## Socket.IO

Shu portda (`/socket.io`). Ulanish: `io(url, { auth: { token } })`.

| Voqea | Ma'lumot |
| --- | --- |
| `ready` | `{ rev }` — ulangandan keyin serverdagi joriy `rev` (oraliq yo'qolganini bilish uchun) |
| `patch` | `Patch` — har bir o'zgartiruvchi amaldan keyin (amalni bajargan xodimga ham). Yopiq to'plamlar (`stockMoves`, `expenses`) bo'lsa — har rolga o'z nusxasi (ko'rmaydigan rolga — ularsiz, `upsert: {}` bilan; `rev` baribir oshadi). Xodimning roli o'zgarsa yoki nofaol qilinsa — ulanish uziladi |
| `auth_error` | `{ code: "unauthorized" }` — token yaroqsiz yoki bekor qilingan (parol o'zgardi, xodim nofaol qilindi), ulanish uziladi |

## Frontend → endpointlar

Frontendda barcha amallar — `src/data/actions.ts` (HTTP — `src/api/http.ts`, socket — `src/api/realtime.ts`,
holat — `src/data/db.ts`).

| Frontend | Endpoint |
| --- | --- |
| `LoginPage`, `app/session.ts` | `GET /auth/login-info`, `POST /auth/login` |
| `components/layout/DataGate` | `GET /snapshot`, socket |
| `ReceptionPage`, `PatientFormModal` | `/patients`, `/visits`, `/orders` |
| `CashierPage`, `InpatientsPage` | `POST /payments`, `POST /stays/:id/settle` |
| `VisitPage`, `DoctorQueuePage`, `AdmitModal`, `PrescriptionForm` | `/visits/:id/*`, `/stays`, `/prescriptions`, `/prescriptions/:id` |
| `IcdPicker` (tashxis tanlash) | `GET /icd10` |
| `components/layout/DataGate` (`app/clock.ts`) | `GET /health` — kompyuter soati tekshiruvi |
| `StayPage` | `/stays/:id/*`, `/prescriptions/:id`, `/prescriptions/:id/stop` |
| `NurseTasksPage`, `ShiftCard`, `TaskCard` | `/nurse/*` |
| `NurseControlPage` (katta hamshira) | `/head-nurse/*`, `PUT /staff/:id` |
| `StockPage` (Sklad), `ServiceModal` (sarf me'yori) | `/stock/*`, `PUT /catalog/services/:id` |
| `ExpensesPage` | `/expenses/:id` |
| `ExecutorQueue`, `LabResultPage`, `ProtocolPage`, `PhysioPage`, `ProceduresPage` | `/orders/:id/*` |
| `ServicesPage`, `CategoriesModal`, `LabCatalogPage` (tahlillar, UZI/EKG shablonlari muharriri), `FloorsTab`, `RoomTypesTab`, `RoomsTab` | `/catalog/*`, `/categories/:id` |
| `StaffPage`, `StaffModal`, `SpecialtiesModal` | `/staff/:id*`, `/specialties/:id` |
| `SettingsPage`, `FaceIdCard` | `PATCH /settings`, `POST /demo/reset`, `/faceid*` |
| `PayrollPage` | `/payroll/*` |
| `ProfileModal` | `PATCH /auth/profile`, `POST /auth/password` |
| `ResultPage` (`/r/:ids`) | `GET /public/results/:ids` |
