import { renameUnitLines } from './1797150000000-MassageUnitName';
import { orderQtySuffix } from '../../domain/clinic';

describe('MassageUnitName migratsiyasi', () => {
  it('eski "Ed" ni "birlik" ga almashtiradi, ruschasi va boshqa qatorlar o\'zgarmaydi', () => {
    const lines = [
      { kind: 'order', title: { uz: 'Massaj — 2 seans × 1 Ed', ru: 'Массаж — 2 сеанс. × 1 ед.' }, amount: 24000 },
      { kind: 'order', title: { uz: 'Massaj — 10 seans × 3 Ed', ru: 'Массаж — 10 сеанс. × 3 ед.' }, amount: 360000 },
      { kind: 'visit', title: { uz: 'Kardiolog qabuli', ru: 'Приём кардиолога' }, amount: 100000 },
      { kind: 'order', title: { uz: 'Edema tekshiruvi', ru: '—' }, amount: 1 },
    ];
    expect(renameUnitLines(lines)).toBe(true);
    expect(lines.map((l) => l.title.uz)).toEqual([
      'Massaj — 2 seans × 1 birlik',
      'Massaj — 10 seans × 3 birlik',
      'Kardiolog qabuli',
      'Edema tekshiruvi',
    ]);
    expect(lines[0].title.ru).toBe('Массаж — 2 сеанс. × 1 ед.');
    expect(lines[0].amount).toBe(24000);
    expect(renameUnitLines(lines)).toBe(false);
  });

  it('tuzatilgan nom yangi cheklar nomi bilan bir xil', () => {
    const order = { qty: 2, units: 1, category: 'massage' };
    const lines = [{ title: { uz: 'Massaj — 2 seans × 1 Ed' } }];
    renameUnitLines(lines);
    expect(lines[0].title.uz).toBe('Massaj' + orderQtySuffix(order, 'uz'));
    expect(orderQtySuffix(order, 'ru')).toBe(' — 2 сеанс. × 1 ед.');
  });
});
