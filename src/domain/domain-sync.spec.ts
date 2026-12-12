import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { FILES, uiDomainDir, transform } = require('../../scripts/domain-sync-lib.cjs') as {
  FILES: string[];
  uiDomainDir: () => string;
  transform: (file: string, source: string) => string;
};

/**
 * Klinika qoidalari frontend va backendda BIR XIL bo'lishi shart (stayBill, payrollMonth, followUpInfo, ...).
 * Frontend o'zgarsa — `npm run sync:domain`.
 */
describe('domen fayllari frontend bilan bir xil', () => {
  const ui = uiDomainDir();
  const here = resolve(__dirname);
  const run = existsSync(ui) ? it : it.skip;

  run.each(FILES)('%s', (file) => {
    const expected = transform(file, readFileSync(join(ui, file), 'utf8'));
    const actual = readFileSync(join(here, file), 'utf8').replace(/\r\n/g, '\n');
    expect(actual).toBe(expected);
  });
});
