import { Injectable } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { IcdIndex, type IcdEntry } from './icd10.search';

/**
 * MKB-10 to'liq ro'yxati (rus tilida, ~14 600 kod): `icd10.ru.json` — `[kod, nom]` lar, kod bo'yicha saralangan
 * (build'da `dist/icd10/` ga nusxalanadi — nest-cli.json `assets`). Birinchi so'rovda o'qiladi.
 */
@Injectable()
export class Icd10Service {
  private index?: IcdIndex;

  private load(): IcdIndex {
    if (!this.index) {
      const rows = JSON.parse(readFileSync(join(__dirname, 'icd10.ru.json'), 'utf8')) as [string, string][];
      this.index = new IcdIndex(rows.map(([code, name]) => ({ code, name })));
    }
    return this.index;
  }

  search(q: string, limit: number): IcdEntry[] {
    return this.load().search(q, limit);
  }
}
