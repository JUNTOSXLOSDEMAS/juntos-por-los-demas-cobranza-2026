import { describe, expect, it } from 'vitest';
import {
  calculateMonthlyDue,
  computeLateFee,
  getBusinessDays,
  isPastDueMexico,
  isPatientLateFeeExempt,
  mexicoMonthRange,
  mexicoYearMonth,
  toMexicoTime,
} from './financial-rules';

describe('getBusinessDays (quinto dia habil)', () => {
  it('octubre de 2026 empieza en jueves: el quinto dia habil es el miercoles 7', () => {
    const limit = getBusinessDays(new Date(2026, 9, 15));
    expect([limit.getFullYear(), limit.getMonth(), limit.getDate()]).toEqual([2026, 9, 7]);
  });

  it('salta sabados y domingos: noviembre de 2026 empieza en domingo y el quinto habil es el viernes 6', () => {
    const limit = getBusinessDays(new Date(2026, 10, 20));
    expect([limit.getMonth(), limit.getDate()]).toEqual([10, 6]);
  });

  it('un dia festivo no cuenta como habil', () => {
    // el viernes 2 de octubre es festivo: el conteo se recorre un dia
    const limit = getBusinessDays(new Date(2026, 9, 15), [new Date('2026-10-02T00:00:00.000Z')]);
    expect(limit.getDate()).toBe(8);
  });

  it('acepta otro numero de dias de gracia', () => {
    expect(getBusinessDays(new Date(2026, 9, 15), [], 1).getDate()).toBe(1);
    expect(getBusinessDays(new Date(2026, 9, 15), [], 3).getDate()).toBe(5);
  });
});

describe('computeLateFee (mora de un cargo)', () => {
  const now = new Date('2026-10-20T12:00:00Z');
  const overdue = { baseAmount: 1800, concept: null, dueDate: new Date('2026-10-07T00:00:00Z') };

  it('cobra el porcentaje de la mensualidad vencida', () => {
    expect(computeLateFee(overdue, now, 0.1, false)).toBeCloseTo(180);
    expect(computeLateFee(overdue, now, 0.2, false)).toBeCloseTo(360);
  });

  it('no cobra mora antes de la fecha limite ni el mismo instante', () => {
    expect(computeLateFee({ ...overdue, dueDate: new Date('2026-10-25T00:00:00Z') }, now, 0.1, false)).toBe(0);
    expect(computeLateFee({ ...overdue, dueDate: now }, now, 0.1, false)).toBe(0);
  });

  it('las inscripciones y los cargos con concepto nunca generan mora', () => {
    expect(computeLateFee({ ...overdue, concept: 'Inscripción Anual' }, now, 0.1, false)).toBe(0);
    expect(computeLateFee({ ...overdue, concept: 'FISIOTERAPIA - 5 sesión(es)' }, now, 0.1, false)).toBe(0);
  });

  it('un paciente exento no paga mora', () => {
    expect(computeLateFee(overdue, now, 0.1, true)).toBe(0);
  });
});

describe('isPastDueMexico (el dia limite cuenta completo, en hora de Mexico)', () => {
  // noviembre de 2026: el quinto dia habil es el viernes 6; la fecha limite se guarda como medianoche UTC
  const due = new Date('2026-11-06T00:00:00Z');

  it('el dia limite no cobra mora, ni a las 23:59 de Mexico', () => {
    expect(isPastDueMexico(due, new Date('2026-11-06T15:00:00Z'))).toBe(false);
    expect(isPastDueMexico(due, new Date('2026-11-07T05:59:00Z'))).toBe(false); // 23:59 del viernes 6
  });

  it('antes no cobraba mora desde las 18:00 de Mexico del dia anterior al limite: ahora no', () => {
    expect(isPastDueMexico(due, new Date('2026-11-06T00:30:00Z'))).toBe(false); // 18:30 del jueves 5
    expect(isPastDueMexico(due, new Date('2026-11-07T00:00:00Z'))).toBe(false); // 18:00 del viernes 6
  });

  it('desde las 00:00 de Mexico del dia siguiente ya hay mora', () => {
    expect(isPastDueMexico(due, new Date('2026-11-07T06:00:00Z'))).toBe(true); // 00:00 del sabado 7
    expect(isPastDueMexico(due, new Date('2026-11-09T16:00:00Z'))).toBe(true);
  });

  it('una fecha limite guardada como medianoche local (UTC-7) cuenta como el mismo dia', () => {
    expect(isPastDueMexico(new Date('2026-11-06T07:00:00Z'), new Date('2026-11-07T05:59:00Z'))).toBe(false);
    expect(isPastDueMexico(new Date('2026-11-06T07:00:00Z'), new Date('2026-11-07T06:00:00Z'))).toBe(true);
  });

  it('cruza fin de mes y de año', () => {
    expect(isPastDueMexico(new Date('2026-10-30T00:00:00Z'), new Date('2026-11-01T05:59:00Z'))).toBe(true); // 31 oct 23:59
    expect(isPastDueMexico(new Date('2026-12-31T00:00:00Z'), new Date('2027-01-01T05:59:00Z'))).toBe(false); // 31 dic 23:59
    expect(isPastDueMexico(new Date('2026-12-31T00:00:00Z'), new Date('2027-01-01T06:00:00Z'))).toBe(true); // 1 ene 00:00
  });

  it('la mora se redondea a centavos', () => {
    const charge = { baseAmount: 1337, concept: null, dueDate: due };
    expect(computeLateFee(charge, new Date('2026-11-09T16:00:00Z'), 0.1, false)).toBe(133.7);
    expect(computeLateFee({ ...charge, baseAmount: 1234.55 }, new Date('2026-11-09T16:00:00Z'), 0.125, false)).toBe(154.32);
  });

  it('computeLateFee usa esta regla', () => {
    const charge = { baseAmount: 1800, concept: null, dueDate: due };
    expect(computeLateFee(charge, new Date('2026-11-07T05:59:00Z'), 0.1, false)).toBe(0);
    expect(computeLateFee(charge, new Date('2026-11-07T06:00:00Z'), 0.1, false)).toBeCloseTo(180);
  });
});

describe('isPatientLateFeeExempt', () => {
  const standard = [{ serviceId: 's1', frequency: 2, scheduleType: 'A', monthlyPrice: 1800 }];
  const patientService = (agreedPrice: number, exempt = false) => ({
    serviceId: 's1',
    frequency: 2,
    scheduleType: 'A',
    agreedPrice,
    service: { exemptFromLateFee: exempt },
  });

  it('sin servicio no hay exencion', () => {
    expect(isPatientLateFeeExempt([], standard, true)).toBe(false);
  });

  it('un servicio exento (domicilio) siempre esta exento, aunque la regla de descuentos este apagada', () => {
    expect(isPatientLateFeeExempt([patientService(1800, true)], standard, false)).toBe(true);
  });

  it('con precio pactado menor al del catalogo (descuento) y la regla activa, esta exento', () => {
    expect(isPatientLateFeeExempt([patientService(1500)], standard, true)).toBe(true);
  });

  it('con la regla de descuentos apagada, el descuento no exenta', () => {
    expect(isPatientLateFeeExempt([patientService(1500)], standard, false)).toBe(false);
  });

  it('al precio de lista o por encima no esta exento', () => {
    expect(isPatientLateFeeExempt([patientService(1800)], standard, true)).toBe(false);
    expect(isPatientLateFeeExempt([patientService(2000)], standard, true)).toBe(false);
  });

  it('con precio de lista guardado se compara contra ese, aunque el catalogo haya subido', () => {
    const raised = [{ serviceId: 's1', frequency: 2, scheduleType: 'A', monthlyPrice: 2200 }];
    // pacto 1800 cuando la lista era 1800: no es descuento, aunque hoy el catalogo diga 2200
    expect(isPatientLateFeeExempt([{ ...patientService(1800), listPrice: 1800 }], raised, true)).toBe(false);
    // pacto 1500 sobre una lista de 1800: sigue siendo descuento
    expect(isPatientLateFeeExempt([{ ...patientService(1500), listPrice: 1800 }], raised, true)).toBe(true);
    // sin listPrice (alta anterior) se usa el catalogo actual
    expect(isPatientLateFeeExempt([patientService(1800)], raised, true)).toBe(true);
  });

  it('sin una tarifa de catalogo que coincida no se puede deducir el descuento', () => {
    expect(isPatientLateFeeExempt([{ ...patientService(1000), frequency: 3 }], standard, true)).toBe(false);
  });
});

describe('hora de Mexico (UTC-6)', () => {
  it('toMexicoTime: 05:30 UTC del 1 de noviembre es todavia el 31 de octubre a las 23:30', () => {
    const local = toMexicoTime(new Date('2026-11-01T05:30:00Z'));
    expect([local.getMonth(), local.getDate(), local.getHours(), local.getMinutes()]).toEqual([9, 31, 23, 30]);
  });

  it('mexicoMonthRange: el mes empieza a las 06:00 UTC del dia 1 y termina (exclusivo) en el mes siguiente', () => {
    const october = mexicoMonthRange(2026, 10);
    expect(october.start.toISOString()).toBe('2026-10-01T06:00:00.000Z');
    expect(october.end.toISOString()).toBe('2026-11-01T06:00:00.000Z');
  });

  it('mexicoMonthRange: diciembre termina el 1 de enero del año siguiente', () => {
    expect(mexicoMonthRange(2026, 12).end.toISOString()).toBe('2027-01-01T06:00:00.000Z');
  });

  it('mexicoYearMonth: respeta el borde exacto del mes', () => {
    expect(mexicoYearMonth(new Date('2026-11-01T05:59:59.999Z'))).toEqual({ year: 2026, month: 10 });
    expect(mexicoYearMonth(new Date('2026-11-01T06:00:00.000Z'))).toEqual({ year: 2026, month: 11 });
  });

  it('mexicoYearMonth: la noche del 31 de diciembre sigue siendo del año que termina', () => {
    expect(mexicoYearMonth(new Date('2027-01-01T05:59:59.000Z'))).toEqual({ year: 2026, month: 12 });
    expect(mexicoYearMonth(new Date('2027-01-01T06:00:00.000Z'))).toEqual({ year: 2027, month: 1 });
  });

  it('todo instante dentro de un mes cae en ese mes y ninguno se pierde ni se repite', () => {
    for (let month = 1; month <= 12; month++) {
      const { start, end } = mexicoMonthRange(2026, month);
      expect(mexicoYearMonth(start)).toEqual({ year: 2026, month });
      expect(mexicoYearMonth(new Date(end.getTime() - 1))).toEqual({ year: 2026, month });
      // el final de un mes es el inicio del siguiente
      const next = mexicoMonthRange(month === 12 ? 2027 : 2026, month === 12 ? 1 : month + 1);
      expect(end.getTime()).toBe(next.start.getTime());
    }
  });
});

describe('calculateMonthlyDue (desglose del cobro)', () => {
  const targetMonth = new Date(2026, 9, 1); // octubre; limite: miercoles 7

  it('a tiempo no lleva mora', () => {
    const due = calculateMonthlyDue({ baseAmount: 1000, currentDate: new Date(2026, 9, 6), targetMonth });
    expect(due).toMatchObject({ subtotal: 1000, lateFeeApplied: 0, finalAmountPaid: 1000 });
  });

  it('despues del limite suma el 10% de mora', () => {
    const due = calculateMonthlyDue({ baseAmount: 1000, currentDate: new Date(2026, 9, 20), targetMonth });
    expect(due.lateFeeApplied).toBeCloseTo(100);
    expect(due.finalAmountPaid).toBeCloseTo(1100);
  });

  it('el trimestre adelantado cobra 3 meses con 10% de descuento y sin mora', () => {
    const due = calculateMonthlyDue({ baseAmount: 1000, currentDate: new Date(2026, 9, 20), targetMonth, isQuarterlyAdvance: true });
    expect(due.subtotal).toBe(3000);
    expect(due.quarterlyDiscountAmount).toBeCloseTo(300);
    expect(due.lateFeeApplied).toBe(0);
    expect(due.finalAmountPaid).toBeCloseTo(2700);
  });

  it('con un descuento especial no se cobra mora', () => {
    const due = calculateMonthlyDue({ baseAmount: 1000, currentDate: new Date(2026, 9, 20), targetMonth, customDiscount: 200 });
    expect(due.lateFeeApplied).toBe(0);
    expect(due.finalAmountPaid).toBe(800);
  });

  it('el total nunca baja de cero', () => {
    const due = calculateMonthlyDue({ baseAmount: 1000, currentDate: new Date(2026, 9, 6), targetMonth, customDiscount: 5000 });
    expect(due.finalAmountPaid).toBe(0);
  });
});
