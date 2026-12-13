import type { DeviceCookie } from './device-cookie';
import { LoginAttempts, loginKeys } from './login-attempts';

describe('LoginAttempts', () => {
  const saved = process.env.THROTTLE;
  beforeEach(() => delete process.env.THROTTLE);
  afterAll(() => {
    if (saved === undefined) delete process.env.THROTTLE;
    else process.env.THROTTLE = saved;
  });

  it('blocks a key after 10 failures within the window, other keys are not affected', () => {
    const a = new LoginAttempts();
    const now = 1_000_000;
    for (let i = 0; i < LoginAttempts.LIMIT - 1; i++) a.failed('ip|admin', now + i);
    expect(a.blocked('ip|admin', now + 100)).toBe(false);
    a.failed('ip|admin', now + 200);
    expect(a.blocked('ip|admin', now + 300)).toBe(true);
    // the same IP, another login; another IP, the same login
    expect(a.blocked('ip|qabul', now + 300)).toBe(false);
    expect(a.blocked('ip2|admin', now + 300)).toBe(false);
  });

  it('old failures leave the window', () => {
    const a = new LoginAttempts();
    for (let i = 0; i < LoginAttempts.LIMIT; i++) a.failed('k', i);
    expect(a.blocked('k', LoginAttempts.WINDOW_MS - 1)).toBe(true);
    expect(a.blocked('k', LoginAttempts.WINDOW_MS + LoginAttempts.LIMIT)).toBe(false);
  });

  it('parallel attempts are reserved before their result: no more than LIMIT can be in flight', () => {
    const a = new LoginAttempts();
    const now = 5_000_000;
    const settles = [];
    for (let i = 0; i < LoginAttempts.LIMIT + 5; i++) settles.push(a.begin('ip|admin', now));
    const started = settles.filter((s) => s !== null);
    expect(started).toHaveLength(LoginAttempts.LIMIT);
    // successes free their slots and are not counted; failures are
    started.slice(0, 3).forEach((s) => s!(true));
    expect(a.blocked('ip|admin', now)).toBe(false);
    started.slice(3).forEach((s) => s!(false));
    started[3]!(false); // settling twice is ignored
    expect(a.blocked('ip|admin', now)).toBe(false); // 7 failures
    for (let i = 0; i < 3; i++) a.begin('ip|admin', now)!(false);
    expect(a.begin('ip|admin', now)).toBeNull();
  });

  it('THROTTLE=off: never blocks', () => {
    process.env.THROTTLE = 'off';
    const a = new LoginAttempts();
    for (let i = 0; i < 50; i++) a.failed('k', i);
    expect(a.blocked('k', 60)).toBe(false);
    expect(a.begin(['k', { key: 'k2', limit: 1 }], 60)).not.toBeNull();
  });

  describe('several keys at once', () => {
    const now = 9_000_000;

    it('reserves all keys or none: if one is blocked, the others are not touched', () => {
      const a = new LoginAttempts();
      for (let i = 0; i < 3; i++) a.failed('any', now);
      // 'any' has room for exactly one more (limit 4)
      const first = a.begin(['ip', { key: 'any', limit: 4 }], now);
      expect(first).not.toBeNull();
      expect(a.blocked('any', now, 4)).toBe(true); // in flight counts
      // the second attempt: 'any' is full -> nothing reserved, 'ip' keeps a single pending attempt
      expect(a.begin(['ip2', { key: 'any', limit: 4 }], now)).toBeNull();
      expect(a.begin(Array(LoginAttempts.LIMIT - 1).fill('ip2'), now)).not.toBeNull(); // duplicates count once
      first!(false);
      // a failure is written to every key of the attempt
      expect(a.blocked('any', now, 4)).toBe(true);
      expect(a.blocked('any', now, 5)).toBe(false);
      for (let i = 0; i < LoginAttempts.LIMIT - 2; i++) a.begin('ip', now)!(false);
      expect(a.blocked('ip', now)).toBe(false); // 9 failures
      a.begin('ip', now)!(false);
      expect(a.blocked('ip', now)).toBe(true);
    });

    it('a success frees every key and is not counted', () => {
      const a = new LoginAttempts();
      const settles = Array.from({ length: LoginAttempts.LIMIT }, () => a.begin(['x', 'y'], now));
      expect(settles.every((s) => s !== null)).toBe(true);
      expect(a.begin(['z', 'y'], now)).toBeNull();
      expect(a.begin('z', now)).not.toBeNull(); // 'z' was not reserved by the refused attempt
      settles.forEach((s) => s!(true));
      expect(a.blocked('x', now)).toBe(false);
      expect(a.blocked('y', now)).toBe(false);
    });

    it('the same key twice: the smaller limit applies', () => {
      const a = new LoginAttempts();
      a.failed('k', now);
      expect(a.begin(['k', { key: 'k', limit: 1 }], now)).toBeNull();
      expect(a.begin([{ key: 'k', limit: 2 }, { key: 'k', limit: 30 }], now)).not.toBeNull();
    });
  });

  describe('loginKeys (who is counted where)', () => {
    const device: DeviceCookie = { v: 1, d: 'dev12345678901234567', l: ['kassa', 'admin'], t: 0 };

    it('untrusted client: IP + login (10) and the login for all untrusted clients (30)', () => {
      expect(loginKeys('admin', '1.2.3.4', null)).toEqual([
        { key: 'login|1.2.3.4|admin' },
        { key: 'login-any|admin', limit: LoginAttempts.LIMIT_UNTRUSTED },
      ]);
      // a valid device cookie without this login is untrusted for it
      expect(loginKeys('terapevt', '1.2.3.4', device)).toEqual(loginKeys('terapevt', '1.2.3.4', null));
    });

    it('trusted device (the login is in its cookie): only device + login', () => {
      expect(loginKeys('admin', '1.2.3.4', device)).toEqual([{ key: `login-dev|${device.d}|admin` }]);
    });

    it('a colleague on the same IP blocks only untrusted clients; a distributed guesser is slowed by login-any', () => {
      const a = new LoginAttempts();
      const now = 20_000_000;
      // 10 wrong passwords from the clinic IP (no cookie)
      for (let i = 0; i < LoginAttempts.LIMIT; i++) a.begin(loginKeys('admin', 'clinic', null), now)!(false);
      expect(a.begin(loginKeys('admin', 'clinic', null), now)).toBeNull();
      // the staff member's own browser still gets in (this attempt stays in flight)
      expect(a.begin(loginKeys('admin', 'clinic', device), now)).not.toBeNull();
      // 10 more from each of two other IPs -> 30 for login-any: a new IP is refused, the trusted device is not
      for (const ip of ['ip2', 'ip3']) for (let i = 0; i < LoginAttempts.LIMIT; i++) a.begin(loginKeys('admin', ip, null), now)!(false);
      expect(a.begin(loginKeys('admin', 'ip4', null), now)).toBeNull();
      expect(a.begin(loginKeys('admin', 'ip4', device), now)).not.toBeNull(); // the second one in flight on this device
      // other logins are not affected
      expect(a.begin(loginKeys('kassa', 'clinic', null), now)).not.toBeNull();
      // wrong passwords on the trusted device are limited per device: 8 failures + 2 still in flight (above) = 10
      for (let i = 0; i < LoginAttempts.LIMIT - 2; i++) a.begin(loginKeys('admin', 'clinic', device), now)!(false);
      expect(a.begin(loginKeys('admin', 'clinic', device), now)).toBeNull();
      const other: DeviceCookie = { ...device, d: 'other678901234567890' };
      expect(a.begin(loginKeys('admin', 'clinic', other), now)).not.toBeNull();
    });
  });
});
