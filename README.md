# XORAZM VITA MED — backend

NestJS 11 + TypeORM + PostgreSQL + Socket.IO. Web ilova — `../ReactJS_Med` (React + Vite). Endpointlar ro'yxati —
[API.md](API.md).

Klinika bo'limlari: qabulxona, kassa, vrach qabuli, statsionar (palata, kundalik, tayinlovlar), hamshira
vazifalari, laboratoriya, UZI/EKG, fizioterapiya va massaj, admin bo'lgan qo'shimcha toifalar, oylik (ulushlar).

## Lokal ishga tushirish

1. PostgreSQL ishlab turgan bo'lsin (18 da sinalgan). Bazani qo'lda yaratish shart emas — server o'zi yaratadi.
2. `.env.example` dan `.env` nusxa oling va `DB_PASSWORD`, `JWT_SECRET` ni yozing.
3. Backend:

   ```bash
   npm install
   npm run start:dev        # http://localhost:3000/api/health → { ok: true, time, tz }
   ```

   Birinchi ishga tushishda: baza yaratiladi → migratsiyalar qo'llanadi → baza bo'sh bo'lsa demo ma'lumotlar
   yoziladi (`SEED_ON_EMPTY=1`).

4. Frontend (ishlab chiqish rejimi):

   ```bash
   cd ../ReactJS_Med
   npm install
   npm run dev              # http://localhost:5177 — /api va /socket.io ni 3000 ga uzatadi (vite.config.ts)
   ```

   Yoki bitta port bilan: frontendda `npm run build`, keyin backend `dist` papkasini o'zi beradi
   (`UI_DIST=../ReactJS_Med/dist`) — http://localhost:3000.

**Demo kirish** (parol hammasida `1234`, kirish sahifasida tezkor tugmalar ham bor — `DEMO=1`):

| Login | Rol |
| --- | --- |
| `admin` | administrator |
| `qabul`, `qabul2` | qabulxona va kassa |
| `terapevt`, `nevrolog`, `kardiolog`, `endokrinolog`, `ginekolog`, `urolog` | vrach |
| `hamshira1` … `hamshira4` | hamshira |
| `katta` | katta hamshira (hamshiralar nazorati) |
| `lab` | laboratoriya |
| `uzi` | diagnostika (UZI, EKG) |
| `fizio`, `massaj` | fizioterapiya, massaj |

Demo ma'lumotlarni boshidan tiklash: admin → Sozlamalar → "Demo ma'lumotlarni tiklash" (ochiq ekranlar o'zi
yangilanadi) yoki server to'xtagan holda `npm run seed`.

## Buyruqlar

| Buyruq | Nima qiladi |
| --- | --- |
| `npm run start:dev` | kuzatuv rejimida ishga tushirish (fayl o'zgarsa qayta yuklanadi) |
| `npm run build`, `npm run start:prod` | `dist` ga yig'ish va undan ishga tushirish |
| `npm run seed` | bazani demo ma'lumotlar bilan qayta yaratish (eski ma'lumotlar o'chadi; faqat `DEMO=1` da ishlaydi) |
| `npm run sync:domain` | frontenddagi `src/domain/*` ni backendga nusxalash (pastga qarang) |
| `npm test` | tezkor testlar (domen nusxasi frontend bilan bir xilligi) |
| `npm run test:db` | API testlari alohida `med_test` bazasida (haqiqiy ma'lumotga tegmaydi) |
| `npm run migration:generate -- src/database/migrations/<Nom>` | entity o'zgarganda yangi migratsiya |

## `.env`

| O'zgaruvchi | Standart | Izoh |
| --- | --- | --- |
| `PORT` | `3000` | |
| `TZ` | `Asia/Tashkent` | server jarayoni zonasi (loglar). "Bugun", kun va oy chegaralari, qayta ko'rik muddati, hamshira vazifalari domen kodida doim klinika zonasida (`CLINIC_TZ = 'Asia/Tashkent'`, `src/domain/dates.ts`) hisoblanadi — server yoki kompyuter zonasidan qat'i nazar |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | `localhost`, `5432`, `postgres`, —, `med` | |
| `JWT_SECRET` | — | bo'lmasa vaqtinchalik kalit: server qayta ishga tushganda hamma qayta kiradi |
| `DEMO` | `1` | kirish sahifasida demo xodimlar ro'yxati va `POST /api/demo/reset`. Haqiqiy ishda — `0` |
| `SEED_ON_EMPTY` | `1` | baza bo'sh bo'lsa: `DEMO=1` — demo ma'lumotlar; `DEMO=0` — faqat katalog va bitta admin (`admin`, parol `ADMIN_PASSWORD` dan). `0` — hech narsa yozmaydi |
| `ADMIN_PASSWORD` | — | `DEMO=0` da bo'sh bazaga yoziladigan admin paroli (kamida 8 belgi; bo'lmasa server ishga tushmaydi) |
| `UI_DIST` | `../ReactJS_Med/dist` | tayyor web ilova papkasi (`/api` va `/socket.io` dan boshqa hamma yo'l) |
| `CORS_ORIGIN` | bo'sh | frontend boshqa domendan ochilsa (vergul bilan) |
| `TRUST_PROXY` | `0` | nginx orqasida — `1` (urinishlar chegarasi haqiqiy IP bo'yicha) |
| `THROTTLE` | yoqiq | `off` — so'rovlar chegarasi o'chiriladi (testlar uchun) |

## Qanday ishlaydi

**Snapshot + patch.** Brauzer kirgandan keyin `GET /api/snapshot` bilan butun holatni oladi: `{ rev, db }` (`db` —
frontenddagi `Db` turi, parollarsiz). Har bir o'zgartiruvchi amal (`POST/PUT/PATCH/DELETE`) javobi —
`{ result, patch }`: `patch` da faqat o'zgargan yozuvlar va yangi `rev`. Xuddi shu patch Socket.IO orqali boshqa
hamma xodimlarga ketadi (`patch` voqeasi), shuning uchun qabulxonada to'lov qilinsa, vrach navbati o'sha zahoti
yangilanadi. Frontend patchlarni `rev` tartibida qo'llaydi; oraliq yo'qolsa (internet uzilib qolsa) snapshotni
qaytadan oladi. Ba'zi to'plamlar rolga qarab yopiq (`src/store/visibility.ts`): sklad harakatlari — admin va katta
hamshiraga, xarajatlar — faqat adminga; boshqalarga snapshotda bo'sh, patchda — ularsiz keladi.

**Amal ichida nima bo'ladi** (`StoreService.run`):

1. tranzaksiya ochiladi va advisory lock olinadi — amallar navbat bilan, poyga holati bo'lmaydi;
2. katalog (xodimlar, xizmatlar, palatalar, sozlamalar…) va amalga kerakli operatsion yozuvlar (masalan, shu
   bemorning qabullari, shu kunning navbati) bazadan o'qiladi;
3. qoida tekshiriladi va o'zgarish `Db` ko'rinishidagi obyektda qilinadi — hisob-kitob funksiyalari
   (`src/domain`) frontend bilan bir xil;
4. o'zgargan yozuvlar id bo'yicha solishtiriladi va bazaga yoziladi, `rev` +1, patch yuboriladi.

Amalni KIM bajargani (kassir, vrach, ijrochi, hamshira) so'rovdan emas, tokendan olinadi.

**Takroriy so'rov.** Web ilova har bir o'zgartiruvchi so'rovga `Idempotency-Key` qo'shadi. `run` lock olingandan
keyin shu xodim + kalit bo'yicha saqlangan javobni qidiradi: bor bo'lsa — amal bajarilmaydi, o'sha javob qaytadi;
yo'q bo'lsa — amal bajariladi va javob shu tranzaksiyada `idempotency_keys` jadvaliga yoziladi. Shuning uchun javob
yo'lda yo'qolib, brauzer so'rovni qayta yuborsa (yoki tugma ikki marta bosilsa) qabul, yo'llanma, to'lov ikki marta
yozilmaydi. Yozuvlar 24 soatdan keyin o'chiriladi (demo qayta yaratilganda — hammasi).

**Vaqt.** Sana va vaqt hisobi (bugun, kun chegarasi, soat) doim klinika zonasida (`Asia/Tashkent`) — brauzer yoki
server qaysi zonada bo'lishidan qat'i nazar. Kompyuter soati server soatidan 30 soniyadan ko'p farq qilsa, web ilova
server vaqtidan foydalanadi (`GET /api/health`), 5 daqiqadan ko'p bo'lsa — ogohlantiradi.

**Umumiy domen.** `src/domain/*` — frontenddagi `ReactJS_Med/src/domain/*` ning nusxasi (turlar, narx, chegirma,
to'lov, ulush, me'yorlar). O'zgartirish faqat frontendda, keyin `npm run sync:domain`. `npm test` ikkala nusxa bir
xilligini tekshiradi.

**Validatsiya.** Har bir tana DTO bilan tekshiriladi (`class-validator`), DTO maydonlari domen turi bilan
kompilyatsiyada solishtiriladi (`keysMatch`). Noma'lum maydonlar jimgina tashlanadi. Qisman yangilash —
`{ patch, unset? }`: JSON da `undefined` yo'qoladi, shuning uchun bo'shatiladigan maydonlar `unset` da alohida.

**Xatolar.** `{ statusCode, code, message, text: { uz, ru }, detail? }` — frontend `text` ni tanlangan tilda
ko'rsatadi. Kodlar va matnlar — `src/common/errors.ts`.

**Kirish.** Login + parol (bcrypt xeshi; brauzerga hech qachon yuborilmaydi) → JWT, 24 soat. Tokenda xodimning
`tokenVersion` i bor (bazada yashirin ustun): parol o'zgarsa (o'zi — `POST /api/auth/password`, yoki admin
"Xodimlar"da yangi parol yozsa) yoki xodim nofaol qilinsa, versiya +1 — xodimning barcha eski tokenlari HTTP da
ham, socket'da ham (1.5 s ichida) ishlamay qoladi. O'z parolini almashtirgan tab yangi token oladi va ishlashda
davom etadi. Noto'g'ri kirishlar chegarasi (to'g'ri kirishlar sanalmaydi): xodim avval muvaffaqiyatli kirgan
brauzer ("ishonchli qurilma", imzolangan HttpOnly `med_device` cookie, 180 kun) — qurilma + login bo'yicha 15
daqiqada 10 ta xato; boshqa brauzerlar — IP + login bo'yicha 10 ta va login bo'yicha jami 30 ta. Server VPS da
turganda klinikadagi hamma kompyuter bitta IP dan chiqadi — shunda ham birov parol terib, hamkasbining o'z
kompyuteridan kirishini bloklay olmaydi. Parol almashtirishda — xodim bo'yicha; ochiq natija sahifasida — IP bo'yicha.

**FaceID.** Klinikadagi HR tizimi (Vita Med HR, FaceID terminal ulangan kompyuterda) terminalda «Kirish» / «Chiqish»
bosilgan o'tishlarni `POST /api/hr/events` ga yuboradi (klinika kaliti `X-Hr-Key`, Sozlamalar → FaceID → «HR kaliti»).
Sozlamalarda FaceID yoqilsa — xodim (admindan tashqari) tizimga terminaldan o'tib kiradi, hamshira smenani «Kirish»,
yopishni «Chiqish» dan keyin 10 daqiqa ichida qiladi. Xodim tabel raqami bo'yicha topiladi (Xodimlar → "Tabel raqami").
Terminal yoki HR ishlamay qolsa — admin Sozlamalarda o'chiradi. Qoidalar — `src/faceid/faceid.rules.ts`, API — `API.md`.

**Sklad va xarajatlar.** Sarf materiallari (`stockItems`), apparatlar (`equipment`), kirim/sarf/hisobdan chiqarish
(`stockMoves`). Preyskurantda xizmatga sarf me'yori belgilansa, natija tayyor bo'lganda material avtomatik
kamayadi (bir yo'llanmaga bir marta; `src/clinic/stock.rules.ts`). Qoldiq minusga tushsa ham ish to'xtamaydi.
Xarajatlar jurnali (`expenses`) — faqat admin. Ikkalasi ham tushum/foyda hisobotlariga kirmaydi.

**Ochiq natija.** Blankadagi QR kod `/r/<id lar>` sahifasini ochadi: `GET /api/public/results/:ids` tokensiz,
faqat natija va bemorning ismi (familiyasi va ismining bosh harfi), jinsi, tug'ilgan sanasi — telefon va manzil
yuborilmaydi.

## Papkalar

```
src/
  main.ts, app.setup.ts, app.module.ts   ishga tushirish, global pipe/filter, statik UI
  env.ts                                 .env va TZ — birinchi import
  auth/                                  login, JWT guard, rollar, urinishlar chegarasi
  store/                                 StoreService (run/snapshot), Db ↔ jadval xaritasi, patch shinasi
  realtime/                              Socket.IO: ready / patch / auth_error
  faceid/                                FaceID: HR tizimidan o'tishlar (/hr/*), HR kaliti, kirish va smena tekshiruvi
  icd10/                                 MKB-10 to'liq ro'yxati (rus tilida) va qidiruv (GET /api/icd10)
  clinic/                                amallar: reception, doctor, executor, nurse, head-nurse, stock, admin, payroll, public
    dto/                                 kirish ma'lumotlari tekshiruvi
    rules.ts                             umumiy qoidalar (kim bajara oladi, o'rin bandmi…)
  database/                              entity lar, migratsiyalar, ulanish
  seed/                                  demo ma'lumotlar (npm run seed, /api/demo/reset)
  domain/                                frontenddan nusxa — qo'lda o'zgartirmang
  common/                                xatolar, filtr, id generatori
test/                                    API testlari (npm run test:db)
```

## Baza

Har bir `Db` to'plami — alohida jadval (`patients`, `visits`, `orders`, `payments`, `stays`, `prescriptions`,
`task_marks`, `nurse_shifts`, `payrolls`, `stock_moves`, `expenses`, katalog jadvallari (shu jumladan `equipment`, `stock_items`), `settings`, `counters`). Ichki tuzilmalar (tashxislar, vital ko'rsatkichlar,
laboratoriya natijasi, to'lov qatorlari, palata tarixi) — `jsonb`. Sxema faqat migratsiyalar bilan o'zgaradi
(`synchronize: false`), server ishga tushganda yangi migratsiyalar o'zi qo'llanadi.

Entity o'zgarsa:

```bash
npm run migration:generate -- src/database/migrations/AddSomething
# yangi faylni src/database/migrations/index.ts dagi ro'yxatga qo'shing
```

## VPS ga joylashtirish (qisqacha)

1. Node.js 22+ va PostgreSQL o'rnating, ikkala loyihani yonma-yon qo'ying (`NestJS_Med`, `ReactJS_Med`).
2. Backend `.env`: kuchli `JWT_SECRET`, `DB_*`, `DEMO=0`, nginx orqasida `TRUST_PROXY=1`.
3. Frontend: `npm ci && npm run build` (`dist` — backend o'zi beradi; boshqa domen bo'lsa `VITE_API_URL` va
   backendda `CORS_ORIGIN`).
4. Backend: `npm ci && npm run build && pm2 start dist/main.js --name med`.
5. nginx: hamma so'rovni `127.0.0.1:3000` ga, `/socket.io/` uchun `Upgrade`/`Connection` sarlavhalari bilan.
6. `DEMO=0` va `ADMIN_PASSWORD=<kuchli parol>` bilan birinchi ishga tushishda bo'sh bazaga katalog va bitta
   `admin` yoziladi (demo bemorlarsiz). Kirgach, xodimlarni qo'shing va kerak bo'lsa admin parolini almashtiring
   (Profil → Parol); `ADMIN_PASSWORD` ni `.env` dan o'chirib qo'yish mumkin.

## Hozircha soddalashtirilgan joylar

- Snapshot butun bazani beradi (~1 MB, gzip bilan siqiladi). Ma'lumot ko'paygach — eski yozuvlarni sana oralig'i
  bilan cheklash kerak bo'ladi.
- Hisobotlar (kassa, ulushlar, statistika) frontendda snapshotdan hisoblanadi; oylik yopilganda summalar
  serverda qayta hisoblanib saqlanadi.
- Xodim va bemor rasmlari bazada data URL ko'rinishida.
- MKB-10: ~170 ta ko'p uchraydigan tashxisning o'zbekcha nomi bor (frontend `data/icd10.ts`); qolgan kodlar
  (to'liq ro'yxat, `GET /api/icd10`) — rus tilida.
- Tahlil va UZI/EKG natija blankalari (chop etish) — klinika blankasidek rus tilida; ekranda tahlil va ko'rsatkich
  nomlari tanlangan tilda (`nameUz` bo'lsa). Tanlov variantlari, me'yor matnlari — rus tilida.
