/* Frontend domen fayllarini backendga nusxalash: npm run sync:domain */
const fs = require('node:fs');
const path = require('node:path');
const { FILES, uiDomainDir, transform } = require('./domain-sync-lib.cjs');

const from = uiDomainDir();
const to = path.resolve(__dirname, '..', 'src', 'domain');
if (!fs.existsSync(from)) {
  console.error(`Frontend topilmadi: ${from} (MED_UI_DIR bilan ko'rsating)`);
  process.exit(1);
}
fs.mkdirSync(to, { recursive: true });
let changed = 0;
for (const file of FILES) {
  const next = transform(file, fs.readFileSync(path.join(from, file), 'utf8'));
  const target = path.join(to, file);
  const prev = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null;
  // qator oxiri (git autocrlf: Windows'da CRLF) solishtirilmaydi va saqlanadi
  if (prev === null || prev.replace(/\r\n/g, '\n') !== next) {
    fs.writeFileSync(target, prev?.includes('\r\n') ? next.replace(/\n/g, '\r\n') : next);
    changed += 1;
    console.log(`  yangilandi: src/domain/${file}`);
  }
}
console.log(changed ? `${changed} ta fayl yangilandi` : "Hammasi bir xil — o'zgarish yo'q");
