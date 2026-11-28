import { describe, expect, it } from 'vitest';
import { cashTotalsByDay, mexicoDayKey } from './cash';

const dayKey = (d: Date) => d.toISOString().slice(0, 10);
const pago = (iso: string, monto: number) => ({ paymentDate: new Date(iso), finalAmountPaid: monto });

describe('cashTotalsByDay (Cobranza en Efectivo)', () => {
  it('suma los cobros de cada dia y cuenta cuantos fueron', () => {
    const dias = cashTotalsByDay([
      pago('2026-11-02T15:00:00Z', 1500),
      pago('2026-11-02T18:30:00Z', 700),
      pago('2026-11-03T16:00:00Z', 935),
    ], dayKey);
    expect(dias).toEqual([
      { day: '2026-11-03', count: 1, total: 935 },
      { day: '2026-11-02', count: 2, total: 2200 },
    ]);
  });

  it('redondea a centavos para que los totales cuadren con la caja', () => {
    const [dia] = cashTotalsByDay([pago('2026-11-02T15:00:00Z', 0.1), pago('2026-11-02T16:00:00Z', 0.2)], dayKey);
    expect(dia.total).toBe(0.3);
  });

  it('usa el dia que le da la funcion (la pagina le pasa el dia en hora de Mexico)', () => {
    // 01:30 UTC del 3 de noviembre es todavia 2 de noviembre en Mexico
    const mexico = (d: Date) => new Date(d.getTime() - 6 * 3600 * 1000).toISOString().slice(0, 10);
    expect(cashTotalsByDay([pago('2026-11-03T01:30:00Z', 500)], mexico)[0].day).toBe('2026-11-02');
  });

  it('mexicoDayKey: un cobro entre las 00:00 y las 06:00 UTC es del dia anterior en Mexico', () => {
    expect(mexicoDayKey(new Date('2026-11-03T01:30:00Z'))).toBe('2026-11-02');
    expect(mexicoDayKey(new Date('2026-11-01T05:59:00Z'))).toBe('2026-10-31');
    expect(mexicoDayKey(new Date('2026-11-01T06:00:00Z'))).toBe('2026-11-01');
    expect(cashTotalsByDay([pago('2026-11-03T01:30:00Z', 500)], mexicoDayKey)[0].day).toBe('2026-11-02');
  });

  it('sin cobros regresa una lista vacia', () => {
    expect(cashTotalsByDay([], dayKey)).toEqual([]);
  });
});
