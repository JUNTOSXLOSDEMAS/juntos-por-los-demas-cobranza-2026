import { describe, expect, it } from 'vitest';
import {
  allocationDiscount,
  computePaymentTotals,
  maxCustomDiscount,
  validateCustomDiscount,
  type TotalsCharge,
} from './payment-totals';

const month = (id: string, base: number, lateFee = 0): TotalsCharge => ({ id, baseAmount: base, concept: null, lateFee });
const extra = (id: string, base: number): TotalsCharge => ({ id, baseAmount: base, concept: 'Material', lateFee: 0 });

describe('computePaymentTotals', () => {
  it('una mensualidad al corriente: total = precio', () => {
    const t = computePaymentTotals({ charges: [month('a', 1800)], quarterlyPct: 0.1 });
    expect(t).toMatchObject({ totalBaseAmount: 1800, totalLateFee: 0, quarterlyDiscount: 0, finalAmountPaid: 1800 });
  });

  it('suma la mora de cada cargo', () => {
    const t = computePaymentTotals({ charges: [month('a', 1800, 180), month('b', 1800, 180)], quarterlyPct: 0.1 });
    expect(t.totalLateFee).toBe(360);
    expect(t.finalAmountPaid).toBe(3960);
  });

  it('tres mensualidades llevan descuento trimestral sobre la base, sin tocar la mora', () => {
    const t = computePaymentTotals({
      charges: [month('a', 1210), month('b', 1210), month('c', 1210, 121)],
      quarterlyPct: 0.1,
    });
    expect(t.quarterlyDiscount).toBe(363);
    expect(t.subtotal).toBe(3267);
    expect(t.finalAmountPaid).toBe(3388);
  });

  it('dos mensualidades y un cargo extra no llegan al descuento trimestral', () => {
    const t = computePaymentTotals({ charges: [month('a', 1000), month('b', 1000), extra('c', 500)], quarterlyPct: 0.1 });
    expect(t.quarterlyDiscount).toBe(0);
  });

  it('los cargos con concepto no cuentan para el descuento trimestral', () => {
    const t = computePaymentTotals({
      charges: [month('a', 1000), month('b', 1000), month('c', 1000), extra('d', 500)],
      quarterlyPct: 0.1,
    });
    expect(t.quarterlyDiscount).toBe(300);
    expect(t.finalAmountPaid).toBe(3200);
  });

  it('la mora perdonada no se cobra y se registra aparte', () => {
    const t = computePaymentTotals({ charges: [month('a', 1800, 180), month('b', 1800, 180)], waivedIds: ['a'], quarterlyPct: 0.1 });
    expect(t.totalLateFee).toBe(180);
    expect(t.lateFeeWaived).toBe(180);
    expect(t.finalAmountPaid).toBe(3780);
  });

  it('redondea a centavos en cada paso', () => {
    const t = computePaymentTotals({
      charges: [month('a', 1337, 133.70000000000002), month('b', 1337), month('c', 1337)],
      quarterlyPct: 0.1,
    });
    expect(t.totalLateFee).toBe(133.7);
    expect(t.quarterlyDiscount).toBe(401.1);
    expect(t.finalAmountPaid).toBe(3743.6);
  });

  it('el descuento extra se resta al final y el total nunca es negativo', () => {
    expect(computePaymentTotals({ charges: [month('a', 1000)], quarterlyPct: 0.1, customDiscount: 250 }).finalAmountPaid).toBe(750);
    expect(computePaymentTotals({ charges: [month('a', 1000)], quarterlyPct: 0.1, customDiscount: 5000 }).finalAmountPaid).toBe(0);
  });
});

describe('descuento extra', () => {
  const totals = computePaymentTotals({ charges: [month('a', 1000, 100)], quarterlyPct: 0.1 }); // subtotal 1000, mora 100

  it('recepcion puede hasta el 50% de lo que se cobra sin la mora', () => {
    expect(maxCustomDiscount(false, totals)).toBe(500);
  });

  it('Direccion puede hasta todo lo que se cobra sin la mora, nunca la mora', () => {
    expect(maxCustomDiscount(true, totals)).toBe(1000);
  });

  it('sin descuento no se pide motivo', () => {
    expect(validateCustomDiscount({ customDiscount: 0, reason: undefined, uncapped: false, totals })).toBeNull();
  });

  it('con descuento se exige un motivo de 3 a 200 caracteres', () => {
    for (const reason of [undefined, '', '  ', 'ab', 'x'.repeat(201)]) {
      expect(validateCustomDiscount({ customDiscount: 100, reason, uncapped: true, totals })).toMatch(/motivo/);
    }
    expect(validateCustomDiscount({ customDiscount: 100, reason: 'Beca autorizada', uncapped: false, totals })).toBeNull();
  });

  it('sin permiso no pasa del 50%; Direccion si', () => {
    expect(validateCustomDiscount({ customDiscount: 500, reason: 'Convenio', uncapped: false, totals })).toBeNull();
    expect(validateCustomDiscount({ customDiscount: 500.01, reason: 'Convenio', uncapped: false, totals })).toMatch(/Dirección/);
    expect(validateCustomDiscount({ customDiscount: 900, reason: 'Convenio', uncapped: true, totals })).toBeNull();
  });

  it('nadie descuenta mas de lo que se cobra sin la mora: la mora no se cubre con descuento', () => {
    expect(validateCustomDiscount({ customDiscount: 1000, reason: 'Convenio', uncapped: true, totals })).toBeNull();
    expect(validateCustomDiscount({ customDiscount: 1000.01, reason: 'Convenio', uncapped: true, totals })).toMatch(/sin la mora/);
  });

  it('rechaza negativos y valores que no son numero', () => {
    for (const bad of [-1, NaN, Infinity]) {
      expect(validateCustomDiscount({ customDiscount: bad, reason: 'Convenio', uncapped: true, totals })).toBe('El descuento es inválido.');
    }
  });
});

describe('allocationDiscount (descuento por cargo en Auditoria)', () => {
  // 3 mensualidades de 1210 con 10% trimestral (363) y un descuento extra de 100
  const payment = { totalBaseAmount: 3630, totalLateFee: 0, quarterlyDiscount: 363, customDiscount: 100 };

  it('reparte el descuento del pago en proporcion a cada cargo', () => {
    expect(allocationDiscount(1210, payment)).toBe(154.33);
    // lo cobrado por los tres cargos suma lo que se pago de verdad
    const net = 3 * (1210 - allocationDiscount(1210, payment));
    expect(Math.abs(net - (3630 - 463))).toBeLessThan(0.02);
  });

  it('un pago sin descuento no resta nada', () => {
    expect(allocationDiscount(1800, { totalBaseAmount: 1800, totalLateFee: 0, quarterlyDiscount: 0, customDiscount: 0 })).toBe(0);
  });

  it('considera la mora cobrada en el total del pago', () => {
    const withFee = { totalBaseAmount: 1000, totalLateFee: 100, quarterlyDiscount: 0, customDiscount: 110 };
    expect(allocationDiscount(1100, withFee)).toBe(110);
  });

  it('un pago en cero no divide entre cero', () => {
    expect(allocationDiscount(0, { totalBaseAmount: 0, totalLateFee: 0, quarterlyDiscount: 0, customDiscount: 50 })).toBe(0);
  });
});
