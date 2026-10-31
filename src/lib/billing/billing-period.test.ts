import { describe, expect, it } from 'vitest';
import {
  billingPeriodLabel,
  billingYears,
  isValidBillingPeriod,
  maxBillingYear,
  paymentBillingPeriod,
} from './billing-period';

describe('isValidBillingPeriod', () => {
  it('acepta meses de 1 a 12 desde 2025 hasta el año siguiente al actual', () => {
    expect(isValidBillingPeriod(2026, 10, 2026)).toBe(true);
    expect(isValidBillingPeriod(2025, 1, 2026)).toBe(true);
    expect(isValidBillingPeriod(2027, 12, 2026)).toBe(true);
  });

  it('rechaza años fuera del rango', () => {
    expect(isValidBillingPeriod(2024, 12, 2026)).toBe(false);
    expect(isValidBillingPeriod(2028, 1, 2026)).toBe(false);
  });

  it('rechaza meses que no existen', () => {
    expect(isValidBillingPeriod(2026, 0, 2026)).toBe(false);
    expect(isValidBillingPeriod(2026, 13, 2026)).toBe(false);
  });

  it('rechaza lo que no es un entero', () => {
    expect(isValidBillingPeriod(2026.5, 10, 2026)).toBe(false);
    expect(isValidBillingPeriod(2026, 10.5, 2026)).toBe(false);
    expect(isValidBillingPeriod('2026', 10, 2026)).toBe(false);
    expect(isValidBillingPeriod(2026, '10', 2026)).toBe(false);
    expect(isValidBillingPeriod(Number.NaN, 10, 2026)).toBe(false);
    expect(isValidBillingPeriod(2026, Infinity, 2026)).toBe(false);
    expect(isValidBillingPeriod(null, null, 2026)).toBe(false);
    expect(isValidBillingPeriod(undefined, undefined, 2026)).toBe(false);
  });
});

describe('años que ofrece el selector', () => {
  it('va del año siguiente al actual hacia atras hasta 2025', () => {
    expect(maxBillingYear(2026)).toBe(2027);
    expect(billingYears(2026)).toEqual([2027, 2026, 2025]);
  });
});

describe('paymentBillingPeriod', () => {
  const paymentDate = new Date('2026-11-01T05:30:00Z'); // 31 de octubre, 23:30 en Mexico

  it('usa el mes guardado cuando existe, aunque la fecha de pago sea otra', () => {
    expect(paymentBillingPeriod({ billingMonth: 12, billingYear: 2026, paymentDate })).toEqual({ year: 2026, month: 12 });
  });

  it('sin mes guardado usa el mes de Mexico de la fecha de pago', () => {
    expect(paymentBillingPeriod({ billingMonth: null, billingYear: null, paymentDate })).toEqual({ year: 2026, month: 10 });
  });

  it('un par a medias se trata como sin mes', () => {
    expect(paymentBillingPeriod({ billingMonth: 5, billingYear: null, paymentDate })).toEqual({ year: 2026, month: 10 });
    expect(paymentBillingPeriod({ billingMonth: null, billingYear: 2025, paymentDate })).toEqual({ year: 2026, month: 10 });
  });
});

describe('billingPeriodLabel', () => {
  it('escribe el mes en español y deja vacio si no hay periodo', () => {
    expect(billingPeriodLabel({ year: 2026, month: 10 })).toBe('Octubre 2026');
    expect(billingPeriodLabel({ year: 2027, month: 1 })).toBe('Enero 2027');
    expect(billingPeriodLabel(null)).toBe('');
  });
});
