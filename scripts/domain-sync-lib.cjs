/**
 * Umumiy domen fayllari: frontend (ReactJS_Med/src/domain) — asl nusxa, backend (src/domain) — avtomatik nusxa.
 * `npm run sync:domain` va `src/domain/domain-sync.spec.ts` shu ro'yxat va o'zgartirishdan foydalanadi.
 */
const path = require('node:path');

const FILES = ['types.ts', 'categories.ts', 'clinic.ts', 'dates.ts', 'labNorms.ts', 'protocols.ts', 'payments.ts', 'inputs.ts', 'api.ts'];

function uiDomainDir() {
  const ui = process.env.MED_UI_DIR || path.resolve(__dirname, '..', '..', 'ReactJS_Med');
  return path.join(ui, 'src', 'domain');
}

function header(file) {
  return `// AVTOMATIK NUSXA — ReactJS_Med/src/domain/${file}. O'sha yerda o'zgartiring, keyin: npm run sync:domain\n`;
}

/** Frontend importlari backendda ishlaydigan qilib almashtiriladi. */
function transform(file, source) {
  const body = source
    .replace(/\r\n/g, '\n')
    .replace(/from '@\/i18n'/g, "from './i18n'")
    .replace(/from '@\/domain\/([\w-]+)'/g, "from './$1'");
  return header(file) + body;
}

module.exports = { FILES, uiDomainDir, transform };
