import { describe, expect, it } from 'vitest';
import { validateSponsorPayment } from './sponsor-payments';

const now = new Date('2026-10-31T12:00:00Z');
const valid = {
  sponsorId: 'sp-1',
  amount: 1500,
  commission: 45,
  paymentDate: new Date('2026-10-30T12:00:00Z'),
  paymentMethod: 'TRANSFER',
  receiptNumber: '  R-001  ',
  notes: 'Donativo de octubre',
};

const rejects = (data: unknown, message: RegExp) => {
  const result = validateSponsorPayment(data, now);
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error).toMatch(message);
};

describe('validateSponsorPayment', () => {
  it('acepta un donativo normal y recorta los textos', () => {
    const result = validateSponsorPayment(valid, now);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.receiptNumber).toBe('R-001');
      expect(result.value.amount).toBe(1500);
      expect(result.value.paymentMethod).toBe('TRANSFER');
    }
  });

  it('la comision es opcional y vale cero', () => {
    const result = validateSponsorPayment({ ...valid, commission: undefined }, now);
    expect(result.ok && result.value.commission).toBe(0);
  });

  it('acepta la fecha como texto ISO (asi llega a veces desde el navegador)', () => {
    expect(validateSponsorPayment({ ...valid, paymentDate: '2026-10-30T12:00:00Z' }, now).ok).toBe(true);
  });

  it('rechaza montos que no son un numero positivo', () => {
    for (const amount of [0, -5, Number.NaN, Infinity, '100', null]) rejects({ ...valid, amount }, /mayor a cero/);
  });

  it('un donativo grande legitimo pasa y uno absurdo se rechaza con su propio mensaje', () => {
    expect(validateSponsorPayment({ ...valid, amount: 1_500_000, commission: 0 }, now).ok).toBe(true);
    expect(validateSponsorPayment({ ...valid, amount: 10_000_000, commission: 0 }, now).ok).toBe(true);
    rejects({ ...valid, amount: 10_000_001 }, /excede el máximo/);
  });

  it('los montos se guardan a centavos', () => {
    const result = validateSponsorPayment({ ...valid, amount: 100.126, commission: 0.004 }, now);
    expect(result.ok && [result.value.amount, result.value.commission]).toEqual([100.13, 0]);
  });

  it('la comision no puede ser negativa ni mayor al monto', () => {
    rejects({ ...valid, commission: -1 }, /comisión/);
    rejects({ ...valid, commission: 2000 }, /comisión no puede ser mayor/);
    rejects({ ...valid, commission: Number.NaN }, /comisión/);
    rejects({ ...valid, commission: '5' }, /comisión/);
  });

  it('solo acepta los metodos de pago conocidos, con la escritura exacta', () => {
    for (const paymentMethod of ['especie', 'Especie', 'BITCOIN', '', 5, null]) rejects({ ...valid, paymentMethod }, /método/);
    for (const paymentMethod of ['CASH', 'CARD', 'TRANSFER', 'TC', 'DEPOSITO', 'ESPECIE']) {
      expect(validateSponsorPayment({ ...valid, paymentMethod }, now).ok).toBe(true);
    }
  });

  it('rechaza fechas invalidas, futuras o absurdas', () => {
    rejects({ ...valid, paymentDate: new Date('no es fecha') }, /fecha/);
    rejects({ ...valid, paymentDate: 'mañana' }, /fecha/);
    rejects({ ...valid, paymentDate: new Date('2027-01-01T00:00:00Z') }, /futura/);
    rejects({ ...valid, paymentDate: new Date('1970-01-01T00:00:00Z') }, /fecha/);
  });

  it('un dia de margen para la hora del navegador', () => {
    expect(validateSponsorPayment({ ...valid, paymentDate: new Date('2026-11-01T06:00:00Z') }, now).ok).toBe(true);
  });

  it('rechaza un padrino invalido y datos que no son un objeto', () => {
    rejects({ ...valid, sponsorId: '' }, /padrino/);
    rejects({ ...valid, sponsorId: 5 }, /padrino/);
    rejects(null, /datos/);
    rejects('texto', /datos/);
  });

  it('limita el largo de los textos', () => {
    rejects({ ...valid, receiptNumber: 'x'.repeat(201) }, /largo/);
    rejects({ ...valid, notes: 'x'.repeat(1001) }, /largo/);
    rejects({ ...valid, cfdiUse: 123 }, /largo/);
  });
});
