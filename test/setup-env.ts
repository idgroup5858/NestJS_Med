/**
 * E2E test environment — runs before every test file, i.e. before AppModule is imported.
 * Connection settings (host, user, password) come from `.env` via `src/env`; the database is always the separate
 * `med_test` (the development database `med` is never touched).
 */
import '../src/env';

process.env.DB_NAME = 'med_test';
// login / password / public results limits would interfere with many requests from one IP
process.env.THROTTLE = 'off';
// login-info returns the staff list (tests take logins from it); demo reset is allowed
process.env.DEMO = '1';
// every test file seeds the demo data itself (helpers.createTestApp)
process.env.SEED_ON_EMPTY = '0';
// device receivers (FTP 21, DICOM 11112) must not start in tests — they would clash with a running dev server
process.env.DEVICES = 'off';
