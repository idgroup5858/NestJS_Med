import { Controller, Get, Query } from '@nestjs/common';
import { ICD_LIMIT_DEFAULT, Icd10QueryDto } from './icd10.dto';
import type { IcdEntry } from './icd10.search';
import { Icd10Service } from './icd10.service';

@Controller('icd10')
export class Icd10Controller {
  constructor(private readonly icd: Icd10Service) {}

  /** MKB-10 bo'yicha qidiruv (istalgan xodim): aynan kod → kod boshi → so'z boshlari → matn ichida. */
  @Get()
  search(@Query() query: Icd10QueryDto): { items: IcdEntry[] } {
    return { items: this.icd.search(query.q, query.limit ?? ICD_LIMIT_DEFAULT) };
  }
}
