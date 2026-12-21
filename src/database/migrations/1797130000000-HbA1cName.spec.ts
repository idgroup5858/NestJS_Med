import type { QueryRunner } from 'typeorm';
import { HbA1cName1797130000000 } from './1797130000000-HbA1cName';
import { SERVICES } from '../../seed/catalog';

/** Soxta QueryRunner: "services" va "orders" qatorlari xotirada, SQL so'rovlari qo'lda bajariladi. */
function fakeRunner(
  services: { id: string; name: { uz: string; ru: string } }[],
  orders: { serviceId: string; title: { uz: string; ru: string } }[],
) {
  let rev = 0;
  const rowsOf = (sql: string) =>
    sql.includes('"services"')
      ? services.map((s) => ({ key: s.id, text: s.name }))
      : orders.map((o) => ({ key: o.serviceId, text: o.title }));
  const query = jest.fn(async (sql: string, params: string[] = []) => {
    if (sql.includes('"counters"')) return void rev++;
    if (sql.startsWith('SELECT')) {
      const [id, uz] = params;
      return [{ n: String(rowsOf(sql).filter((r) => r.key === id && r.text.uz === uz).length) }];
    }
    const [to, id, from] = params;
    for (const r of rowsOf(sql)) if (r.key === id && r.text.uz === from) r.text.uz = to;
    return [];
  });
  return { runner: { query } as unknown as QueryRunner, rev: () => rev };
}

describe('HbA1cName migratsiyasi', () => {
  const OLD = 'Glikozillangan gemoglobin (HbA1c)';
  const NEW = 'Glikirlangan gemoglobin (HbA1c)';

  it('seed dagi nom bilan bir xil', () => {
    expect(SERVICES.find((s) => s.id === 'lab_hba1c')?.name.uz).toBe(NEW);
  });

  it('xizmat va buyurtmalardagi eski nomni almashtiradi, rev +1; qayta ishlaganda hech narsa qilmaydi', async () => {
    const services = [{ id: 'lab_hba1c', name: { uz: OLD, ru: 'Гликированный гемоглобин (HbA1c)' } }];
    const orders = [
      { serviceId: 'lab_hba1c', title: { uz: OLD, ru: 'Гликированный гемоглобин (HbA1c)' } },
      { serviceId: 'lab_glucose', title: { uz: OLD, ru: '—' } },
    ];
    const { runner, rev } = fakeRunner(services, orders);
    const migration = new HbA1cName1797130000000();
    await migration.up(runner);
    expect(services[0].name.uz).toBe(NEW);
    expect(orders.map((o) => o.title.uz)).toEqual([NEW, OLD]);
    expect(rev()).toBe(1);
    await migration.up(runner);
    expect(rev()).toBe(1);
  });

  it("admin o'zgartirgan nomga tegmaydi", async () => {
    const services = [{ id: 'lab_hba1c', name: { uz: 'HbA1c (admin nomi)', ru: 'HbA1c' } }];
    const { runner, rev } = fakeRunner(services, []);
    await new HbA1cName1797130000000().up(runner);
    expect(services[0].name.uz).toBe('HbA1c (admin nomi)');
    expect(rev()).toBe(0);
  });
});
