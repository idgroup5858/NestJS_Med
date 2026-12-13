import * as vm from 'node:vm';
import { monthOf, monthRange, rxDates } from '../domain/clinic';
import {
  addDays,
  ageYears,
  atTime,
  clinicParts,
  dateOf,
  daysInMonth,
  diffDays,
  forceIntlZone,
  isSameDay,
  nowHM,
  nowISO,
  nowMs,
  parseISODate,
  setClockOffset,
  timeOf,
  todayISO,
  toISODate,
  weekdayOf,
} from '../domain/dates';
import type { Prescription } from '../domain/types';

/**
 * Clinic time (`src/domain/dates.ts`): "today", day boundaries and clock times are always Tashkent (UTC+5), whatever
 * zone the server process (or the browser — the same file runs there) is in. Every check runs under several process
 * zones, including ones with daylight saving time and far east / west of UTC.
 *
 * Jest runs a spec in a vm sandbox with its own `process.env`: the zone of `Date` changes only through the real
 * process (`vm.runInThisContext('process')`).
 */
const realProcess = vm.runInThisContext('process') as NodeJS.Process;
const ORIGINAL_TZ = realProcess.env.TZ ?? Intl.DateTimeFormat().resolvedOptions().timeZone;

const ZONES: [string, number][] = [
  // [zone, its getTimezoneOffset() on 2026-01-15 — proves the process zone really changed]
  ['Asia/Tashkent', -300],
  ['UTC', 0],
  ['America/New_York', 300],
  ['America/Los_Angeles', 480],
  ['Pacific/Kiritimati', -840],
  ['Pacific/Pago_Pago', 660],
  ['Asia/Kolkata', -330],
  ['Australia/Lord_Howe', -660],
  ['Europe/Moscow', -180],
];

describe.each(ZONES)('clinic time, process TZ=%s', (zone, offset) => {
  beforeAll(() => {
    realProcess.env.TZ = zone;
  });
  afterAll(() => {
    realProcess.env.TZ = ORIGINAL_TZ;
  });
  afterEach(() => {
    setClockOffset(0);
    forceIntlZone(false);
    jest.useRealTimers();
  });

  it('the process zone is really changed', () => {
    expect(new Date(Date.UTC(2026, 0, 15, 12)).getTimezoneOffset()).toBe(offset);
  });

  for (const intl of [false, true]) {
    describe(intl ? 'Intl path' : 'fixed UTC+5 path', () => {
      beforeEach(() => forceIntlZone(intl));

      it('instant → clinic date, time, weekday', () => {
        // 2026-12-12 19:30 UTC = 2026-12-13 00:30 in Tashkent (Sunday)
        expect(dateOf('2026-12-12T19:30:00.000Z')).toBe('2026-12-13');
        expect(timeOf('2026-12-12T19:30:00.000Z')).toBe('00:30');
        expect(clinicParts('2026-12-12T19:30:00.000Z')).toEqual({ y: 2026, m: 12, d: 13, hh: 0, mm: 30, wd: 0 });
        // a millisecond before clinic midnight
        expect(toISODate(new Date('2026-12-12T18:59:59.999Z'))).toBe('2026-12-12');
        expect(toISODate(new Date('2026-12-12T19:00:00.000Z'))).toBe('2026-12-13');
        expect(timeOf(Date.UTC(2026, 11, 31, 18, 59))).toBe('23:59');
        expect(isSameDay('2026-12-31T19:00:00.000Z', '2027-01-01')).toBe(true);
        // a date in the US / EU daylight saving period
        expect(clinicParts('2026-07-01T00:15:00.000Z')).toEqual({ y: 2026, m: 7, d: 1, hh: 5, mm: 15, wd: 3 });
      });

      it('clinic wall time → instant', () => {
        expect(atTime('2026-12-13', '00:30').toISOString()).toBe('2026-12-12T19:30:00.000Z');
        expect(atTime('2026-03-29', '02:30').toISOString()).toBe('2026-03-28T21:30:00.000Z');
        expect(atTime('2026-03-08', '23:59').toISOString()).toBe('2026-03-08T18:59:00.000Z');
        expect(parseISODate('2026-11-01').toISOString()).toBe('2026-10-31T19:00:00.000Z');
        // round trip for every half hour of a day
        for (let m = 0; m < 24 * 60; m += 30) {
          const hm = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
          const at = atTime('2026-03-29', hm);
          expect([toISODate(at), timeOf(at)]).toEqual(['2026-03-29', hm]);
        }
      });
    });
  }

  it('calendar arithmetic does not depend on any zone (DST change days included)', () => {
    expect(addDays('2026-03-08', 1)).toBe('2026-03-09'); // US DST start
    expect(addDays('2026-03-29', 1)).toBe('2026-03-30'); // EU DST start
    expect(addDays('2026-11-01', 1)).toBe('2026-11-02'); // US DST end
    expect(addDays('2026-10-25', -1)).toBe('2026-10-24'); // EU DST end
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2024-03-01', -1)).toBe('2024-02-29');
    expect(addDays('2026-01-31', 30)).toBe('2026-03-02');
    expect(diffDays('2026-03-01', '2026-04-01')).toBe(31);
    expect(diffDays('2026-10-20', '2026-11-05')).toBe(16);
    expect(diffDays('2027-01-01', '2026-12-31')).toBe(-1);
    expect(weekdayOf('2026-12-13')).toBe(0);
    expect(weekdayOf('2026-12-12')).toBe(6);
    expect(weekdayOf('2026-03-29')).toBe(0);
    expect(daysInMonth(2024, 2)).toBe(29);
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(2026, 12)).toBe(31);
    expect(ageYears('2000-02-29', '2026-02-28')).toBe(25);
    expect(ageYears('2000-02-29', '2026-03-01')).toBe(26);
    expect(ageYears('1990-12-13', '2026-12-13')).toBe(36);
    expect(monthRange('2026-02')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(monthOf('2026-12-13')).toBe('2026-12');
  });

  it('a prescription course: consecutive calendar days across DST changes', () => {
    const rx = { startDate: '2026-03-07', days: 4, times: ['08:00'] } as unknown as Prescription;
    expect(rxDates(rx)).toEqual(['2026-03-07', '2026-03-08', '2026-03-09', '2026-03-10']);
  });

  it('"now" and "today" follow the clinic clock, corrected by the server offset', () => {
    jest.useFakeTimers({ now: new Date('2026-12-12T19:30:00.000Z') });
    expect(todayISO()).toBe('2026-12-13');
    expect(nowHM()).toBe('00:30');
    // the computer clock is an hour ahead of the server: the server time is used
    setClockOffset(-3_600_000);
    expect(nowMs()).toBe(Date.UTC(2026, 11, 12, 18, 30));
    expect(todayISO()).toBe('2026-12-12');
    expect(nowHM()).toBe('23:30');
    expect(nowISO()).toBe('2026-12-12T18:30:00.000Z');
    setClockOffset(Number.NaN);
    expect(nowISO()).toBe('2026-12-12T19:30:00.000Z');
  });
});
