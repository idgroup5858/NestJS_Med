import { createHmac } from 'node:crypto';
import {
  cookieValues,
  DEVICE_COOKIE,
  DEVICE_MAX_LOGINS,
  DEVICE_TTL_MS,
  deviceKey,
  readDevice,
  rememberLogin,
  signDevice,
  verifyDevice,
  type DeviceCookie,
} from './device-cookie';

describe('device cookie', () => {
  const key = deviceKey('test-secret');
  const now = 1_800_000_000_000;
  const device: DeviceCookie = { v: 1, d: 'AbCdEfGhIjKlMnOpQrStUv', l: ['admin', 'kassa'], t: now - 1000 };

  /** base64url(JSON) of a payload (to forge cookies) */
  const encode = (data: unknown) => Buffer.from(JSON.stringify(data)).toString('base64url');

  it('signs and verifies: the payload comes back as it was', () => {
    const value = signDevice(device, key);
    expect(value).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/);
    expect(verifyDevice(value, key, now)).toEqual(device);
  });

  it('is derived from the JWT secret: another secret does not accept it', () => {
    expect(deviceKey('test-secret').equals(key)).toBe(true);
    expect(verifyDevice(signDevice(device, key), deviceKey('other-secret'), now)).toBeNull();
  });

  it('tampered payload or signature, garbage -> null', () => {
    const value = signDevice(device, key);
    const [body, sig] = value.split('.');
    // another device id / another login list with the old signature
    expect(verifyDevice(`${encode({ ...device, d: 'XXXXXXXXXXXXXXXXXXXXXX' })}.${sig}`, key, now)).toBeNull();
    expect(verifyDevice(`${encode({ ...device, l: ['admin', 'boss'] })}.${sig}`, key, now)).toBeNull();
    // one character of the signature changed, the signature cut / extended / missing
    const flipped = sig.slice(0, 5) + (sig[5] === 'A' ? 'B' : 'A') + sig.slice(6);
    expect(verifyDevice(`${body}.${flipped}`, key, now)).toBeNull();
    expect(verifyDevice(`${body}.${sig.slice(0, -1)}`, key, now)).toBeNull();
    expect(verifyDevice(`${body}.${sig}A`, key, now)).toBeNull();
    expect(verifyDevice(`${body}.`, key, now)).toBeNull();
    expect(verifyDevice(body, key, now)).toBeNull();
    expect(verifyDevice(`${value}.${sig}`, key, now)).toBeNull();
    for (const bad of ['', '.', 'garbage', 'a.b', `${body}.${sig}=`, `${body}+.${sig}`, 'x'.repeat(5000) + '.' + sig]) expect(verifyDevice(bad, key, now)).toBeNull();
  });

  it('correctly signed but malformed payloads -> null', () => {
    const sign = (body: string) => `${body}.${createHmac('sha256', key).update(body).digest('base64url')}`;
    const signed = (data: unknown) => sign(encode(data));
    expect(signed(device)).toBe(signDevice(device, key)); // the helper signs like signDevice
    for (const bad of [
      null,
      [],
      'text',
      { ...device, v: 2 },
      { ...device, d: 'short' },
      { ...device, d: 'has spaces in it xxxxxxxx' },
      { ...device, d: 42 },
      { ...device, l: 'admin' },
      { ...device, l: ['admin', 7] },
      { ...device, l: [''] },
      { ...device, l: ['x'.repeat(65)] },
      { ...device, t: 'yesterday' },
      { ...device, t: null },
      { v: 1, d: device.d, l: device.l },
    ])
      expect(verifyDevice(signed(bad), key, now)).toBeNull();
    // not JSON at all
    expect(verifyDevice(sign(Buffer.from('{not json').toString('base64url')), key, now)).toBeNull();
  });

  it('expires 180 days after it was issued; a time far in the future is rejected', () => {
    const issued = { ...device, t: now };
    const value = signDevice(issued, key);
    expect(verifyDevice(value, key, now + DEVICE_TTL_MS - 1)).toEqual(issued);
    expect(verifyDevice(value, key, now + DEVICE_TTL_MS)).toBeNull();
    // the server clock went back a little — still fine; two days — not
    expect(verifyDevice(value, key, now - 3600_000)).toEqual(issued);
    expect(verifyDevice(value, key, now - 2 * 24 * 3600_000)).toBeNull();
  });

  it('rememberLogin: keeps the device id, puts the login first without duplicates, keeps at most 20 (newest)', () => {
    const fresh = rememberLogin(null, 'admin', now);
    expect(fresh).toEqual({ v: 1, d: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/), l: ['admin'], t: now });
    expect(rememberLogin(null, 'admin', now).d).not.toBe(fresh.d);

    const again = rememberLogin({ ...device, t: now - 5000 }, 'kassa', now);
    expect(again).toEqual({ v: 1, d: device.d, l: ['kassa', 'admin'], t: now });

    let cur: DeviceCookie | null = null;
    for (let i = 1; i <= 25; i++) cur = rememberLogin(cur, `user${i}`, now);
    expect(cur!.l).toHaveLength(DEVICE_MAX_LOGINS);
    expect(cur!.l[0]).toBe('user25');
    expect(cur!.l).not.toContain('user5');
    expect(cur!.l).toContain('user6');
    // a 20-login cookie of maximal logins still fits a browser cookie and verifies
    let big: DeviceCookie | null = null;
    for (let i = 0; i < 25; i++) big = rememberLogin(big, `${i}`.padStart(64, 'x'), now);
    const value = signDevice(big!, key);
    expect(value.length).toBeLessThan(4000);
    expect(verifyDevice(value, key, now)?.l).toHaveLength(DEVICE_MAX_LOGINS);
  });

  it('cookie header: finds the cookie among others, tries every copy, ignores lookalike names', () => {
    const value = signDevice(device, key);
    expect(cookieValues(undefined, DEVICE_COOKIE)).toEqual([]);
    expect(cookieValues(`a=1; ${DEVICE_COOKIE}=${value}; b=2`, DEVICE_COOKIE)).toEqual([value]);
    expect(cookieValues(`x${DEVICE_COOKIE}=1;${DEVICE_COOKIE}x=2; ${DEVICE_COOKIE}="${value}"`, DEVICE_COOKIE)).toEqual([value]);
    expect(readDevice(`${DEVICE_COOKIE}=forged.value; ${DEVICE_COOKIE}=${value}`, key, now)).toEqual(device);
    expect(readDevice([`a=1`, `${DEVICE_COOKIE}=${value}`], key, now)).toEqual(device);
    expect(readDevice(`${DEVICE_COOKIE}=%E0%A4%A`, key, now)).toBeNull();
    expect(readDevice('', key, now)).toBeNull();
  });
});
