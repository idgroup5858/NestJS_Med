import { DataSource, EntityManager, QueryFailedError } from 'typeorm';
import type { IsolationLevel } from 'typeorm/driver/types/IsolationLevel';

/** Postgres: deadlock_detected va serialization_failure — tranzaksiyani qaytadan bajarish xavfsiz. */
const RETRYABLE = new Set(['40P01', '40001']);

/**
 * Tranzaksiya (3 martagacha qayta urinish bilan). [work] faqat bazaga yozsin — socket xabari tranzaksiyadan keyin.
 */
export async function transaction<T>(
  dataSource: DataSource,
  work: (em: EntityManager) => Promise<T>,
  isolation?: IsolationLevel,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return isolation ? await dataSource.transaction(isolation, work) : await dataSource.transaction(work);
    } catch (error) {
      const code = error instanceof QueryFailedError ? (error.driverError as { code?: string }).code : undefined;
      if (!code || !RETRYABLE.has(code) || attempt >= 3) throw error;
    }
  }
}
