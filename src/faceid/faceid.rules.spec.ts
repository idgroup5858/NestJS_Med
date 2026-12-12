import { FACEID_PRESENCE_MS, FACEID_WINDOW_MS, faceIdAllows, HR_KEY_PATTERN, hrKeyHint, isFaceIdStatus, parseEmployeeNo } from './faceid.rules';

describe('FaceID qoidalari', () => {
  const now = new Date('2026-12-12T10:00:00Z');
  const ago = (ms: number) => new Date(now.getTime() - ms);
  const checkIn = (ms: number) => ({ status: 'checkIn' as const, occurredAt: ago(ms) });
  const checkOut = (ms: number) => ({ status: 'checkOut' as const, occurredAt: ago(ms) });
  const MIN = 60_000;

  it("o'tish yo'q — hech narsa mumkin emas", () => {
    for (const need of ['login', 'open', 'close'] as const) expect(faceIdAllows(need, null, now)).toBe(false);
  });

  it('kirish: «Kirish» 16 soat ichida yoki «Chiqish» 10 daqiqa ichida', () => {
    expect(faceIdAllows('login', checkIn(0), now)).toBe(true);
    expect(faceIdAllows('login', checkIn(FACEID_PRESENCE_MS), now)).toBe(true);
    expect(faceIdAllows('login', checkIn(FACEID_PRESENCE_MS + 1), now)).toBe(false);
    expect(faceIdAllows('login', checkOut(5 * MIN), now)).toBe(true);
    expect(faceIdAllows('login', checkOut(FACEID_WINDOW_MS + 1), now)).toBe(false);
  });

  it('smena ochish: faqat «Kirish» 10 daqiqa ichida', () => {
    expect(faceIdAllows('open', checkIn(FACEID_WINDOW_MS), now)).toBe(true);
    expect(faceIdAllows('open', checkIn(FACEID_WINDOW_MS + 1), now)).toBe(false);
    expect(faceIdAllows('open', checkOut(MIN), now)).toBe(false);
  });

  it('smena yopish: faqat «Chiqish» 10 daqiqa ichida', () => {
    expect(faceIdAllows('close', checkOut(FACEID_WINDOW_MS), now)).toBe(true);
    expect(faceIdAllows('close', checkOut(FACEID_WINDOW_MS + 1), now)).toBe(false);
    expect(faceIdAllows('close', checkIn(MIN), now)).toBe(false);
  });

  it('kelajakdagi vaqt (soat noto\'g\'ri) — hisobga olinmaydi', () => {
    expect(faceIdAllows('login', checkIn(-MIN), now)).toBe(false);
  });

  it('tabel raqami: musbat butun son, 9 xonagacha', () => {
    expect(parseEmployeeNo('17')).toBe(17);
    expect(parseEmployeeNo(' 0017 ')).toBe(17);
    expect(parseEmployeeNo(42)).toBe(42);
    for (const bad of ['0', '-3', '1.5', 'abc', '', '1234567890', null, undefined, {}]) expect(parseEmployeeNo(bad)).toBeNull();
  });

  it('tugma turi va HR kaliti', () => {
    expect(isFaceIdStatus('checkIn')).toBe(true);
    expect(isFaceIdStatus('breakOut')).toBe(false);
    expect(HR_KEY_PATTERN.test('med.AbCdEfGhIjKlMnOp_-12')).toBe(true);
    expect(HR_KEY_PATTERN.test('br_1.AbCdEfGhIjKlMnOp')).toBe(false);
    expect(hrKeyHint('med.AbCdEfGhIjKlMnOpa1b2')).toBe('med.…a1b2');
  });
});
