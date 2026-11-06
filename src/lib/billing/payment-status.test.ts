import { describe, expect, it } from 'vitest';
import { computePaymentColor, weekOfMonth, type PaymentColorInput, type StatusCharge } from './payment-status';

// "hoy" es el 12 de noviembre de 2026 al mediodia en Mexico (18:00 UTC)
const NOW = new Date(Date.UTC(2026, 10, 12, 18, 0, 0));
const TODAY = { year: 2026, month: 11, day: 12 };

// vencimiento guardado como medianoche UTC del dia limite
const due = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d));
const charge = (over: Partial<StatusCharge> = {}): StatusCharge => ({
  periodMonth: 11,
  periodYear: 2026,
  concept: null,
  dueDate: due(2026, 11, 6),
  ...over,
});

const color = (over: Partial<PaymentColorInput> = {}) =>
  computePaymentColor({
    today: TODAY,
    now: NOW,
    isOneTime: false,
    pendingCharges: [],
    currentCharge: null,
    ...over,
  });

// paidAt se entrega ya en hora de Mexico (como toMexicoTime): año, mes y dia locales
const paidOn = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12);

describe('weekOfMonth', () => {
  it('parte el mes en 1-7, 8-14, 15-21, 22-28 y 29 en adelante', () => {
    expect([1, 7, 8, 14, 15, 21, 22, 28, 29, 31].map(weekOfMonth)).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
  });
});

describe('pagado', () => {
  it('verde si pago en un mes anterior al actual', () => {
    expect(color({ currentCharge: { state: 'paid', paidAt: paidOn(2026, 10, 30) } })).toBe('green');
  });

  it('verde si pago en diciembre del año pasado y hoy es enero', () => {
    expect(
      color({ today: { year: 2027, month: 1, day: 5 }, currentCharge: { state: 'paid', paidAt: paidOn(2026, 12, 20) } })
    ).toBe('green');
  });

  it('amarillo, rosa, azul y morado segun la semana en que pago este mes', () => {
    const paid = (d: number) => color({ currentCharge: { state: 'paid', paidAt: paidOn(2026, 11, d) } });
    expect([paid(3), paid(10), paid(17), paid(25), paid(30)]).toEqual(['yellow', 'pink', 'blue', 'purple', 'purple']);
  });

  it('una mensualidad pagada sin pago registrado queda en gris', () => {
    expect(color({ currentCharge: { state: 'paid', paidAt: null } })).toBe('gray');
  });

  it('una mensualidad cancelada queda en gris', () => {
    expect(color({ currentCharge: { state: 'other', paidAt: null } })).toBe('gray');
  });
});

describe('atraso del mes actual', () => {
  const pending = (day: number) =>
    color({
      today: { ...TODAY, day },
      now: new Date(Date.UTC(2026, 10, day, 18, 0, 0)),
      pendingCharges: [charge()],
      currentCharge: { state: 'pending', paidAt: null },
    });

  it('cambia de color segun la semana del mes', () => {
    expect([pending(3), pending(12), pending(20), pending(24), pending(30)]).toEqual([
      'lateYellow',
      'latePink',
      'lateBlue',
      'latePurple',
      'lateOrange',
    ]);
  });

  it('un cargo que aun no vence tambien cuenta como atraso del mes', () => {
    expect(
      color({ pendingCharges: [charge({ dueDate: due(2026, 12, 7) })], currentCharge: { state: 'pending', paidAt: null } })
    ).toBe('latePink');
  });
});

describe('suspendido (adeudo)', () => {
  const oldDebt = (over: Partial<StatusCharge> = {}) =>
    charge({ periodMonth: 10, dueDate: due(2026, 10, 7), ...over });

  it('una mensualidad vencida de un mes anterior lo marca, sin importar el dia', () => {
    expect(
      color({ pendingCharges: [oldDebt(), charge()], currentCharge: { state: 'pending', paidAt: null } })
    ).toBe('suspended');
  });

  it('gana aunque la mensualidad de este mes ya este pagada', () => {
    expect(
      color({ pendingCharges: [oldDebt()], currentCharge: { state: 'paid', paidAt: paidOn(2026, 11, 3) } })
    ).toBe('suspended');
  });

  it('aplica tambien si el mes actual aun no tiene mensualidad', () => {
    expect(color({ pendingCharges: [oldDebt()] })).toBe('suspended');
  });

  it('un paciente nuevo cuya primera mensualidad vence el mes siguiente no queda suspendido', () => {
    // alta en octubre: su cargo de octubre vence el 6 de noviembre; el 5 de noviembre aun no vence
    const hoy = { year: 2026, month: 11, day: 5 };
    expect(
      color({
        today: hoy,
        now: new Date(Date.UTC(2026, 10, 5, 18, 0, 0)),
        pendingCharges: [oldDebt({ dueDate: due(2026, 11, 6) })],
        currentCharge: { state: 'pending', paidAt: null },
      })
    ).toBe('lateYellow');
  });

  it('el dia limite todavia no esta vencido; al dia siguiente si', () => {
    const cargo = oldDebt({ dueDate: due(2026, 11, 12) });
    expect(color({ pendingCharges: [cargo] })).not.toBe('suspended');
    expect(
      color({ today: { ...TODAY, day: 13 }, now: new Date(Date.UTC(2026, 10, 13, 18, 0, 0)), pendingCharges: [cargo] })
    ).toBe('suspended');
  });

  it('una inscripcion o un cargo extra de un mes anterior no lo suspenden', () => {
    expect(
      color({
        pendingCharges: [oldDebt({ concept: 'Inscripción Anual' })],
        currentCharge: { state: 'paid', paidAt: paidOn(2026, 11, 3) },
      })
    ).toBe('yellow');
    expect(color({ pendingCharges: [oldDebt({ concept: 'Cargo extra' })] })).toBe('latePink');
  });

  it('una mensualidad de diciembre pasado vencida cuenta en enero', () => {
    expect(
      color({
        today: { year: 2027, month: 1, day: 20 },
        now: new Date(Date.UTC(2027, 0, 20, 18, 0, 0)),
        pendingCharges: [charge({ periodMonth: 12, periodYear: 2026, dueDate: due(2026, 12, 7) })],
      })
    ).toBe('suspended');
  });
});

describe('sin mensualidad del mes', () => {
  it('sin pendientes: verde, o pago unico para servicios por paquete', () => {
    expect(color()).toBe('green');
    expect(color({ isOneTime: true })).toBe('oneTime');
  });

  it('un paquete o cargo extra pendiente se ve como atraso de la semana', () => {
    expect(color({ isOneTime: true, pendingCharges: [charge({ concept: 'Fisioterapia - 1 sesión(es)' })] })).toBe('latePink');
  });
});
