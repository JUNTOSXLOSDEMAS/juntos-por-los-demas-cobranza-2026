import { describe, expect, it } from 'vitest';
import { validateSettings } from './settings-validation';

describe('validateSettings', () => {
  it('acepta valores normales y solo regresa los campos enviados', () => {
    const res = validateSettings({ lateFeePercentage: 0.1, daysBeforeLateFee: 5, quarterlyDiscount: 0.1 });
    expect(res).toEqual({ ok: true, value: { lateFeePercentage: 0.1, daysBeforeLateFee: 5, quarterlyDiscount: 0.1 } });
  });

  it('0% de mora y 0 dias de gracia son validos (no se vuelven 10% ni 5)', () => {
    const res = validateSettings({ lateFeePercentage: 0, daysBeforeLateFee: 0 });
    expect(res).toEqual({ ok: true, value: { lateFeePercentage: 0, daysBeforeLateFee: 0 } });
  });

  it('rechaza porcentajes fuera de 0 a 1, negativos y NaN', () => {
    for (const bad of [-0.1, 1.01, 10, NaN, Infinity]) {
      expect(validateSettings({ lateFeePercentage: bad }).ok).toBe(false);
      expect(validateSettings({ quarterlyDiscount: bad }).ok).toBe(false);
    }
  });

  it('dias de gracia: entero de 0 a 31; semanas para baja: entero de 1 a 52', () => {
    expect(validateSettings({ daysBeforeLateFee: 32 }).ok).toBe(false);
    expect(validateSettings({ daysBeforeLateFee: 2.5 }).ok).toBe(false);
    expect(validateSettings({ weeksBeforeSuspension: 0 }).ok).toBe(false);
    expect(validateSettings({ weeksBeforeSuspension: 53 }).ok).toBe(false);
    expect(validateSettings({ weeksBeforeSuspension: 4 }).ok).toBe(true);
  });

  it('la cuota de inscripcion puede ser 0 pero no negativa', () => {
    expect(validateSettings({ inscriptionFee: 0 }).ok).toBe(true);
    expect(validateSettings({ inscriptionFee: -1 }).ok).toBe(false);
  });

  it('valida los dias festivos', () => {
    expect(validateSettings({ holidays: [new Date('2026-11-02T00:00:00Z')] }).ok).toBe(true);
    expect(validateSettings({ holidays: [new Date('no es fecha')] }).ok).toBe(false);
    expect(validateSettings({ holidays: Array.from({ length: 401 }, () => new Date()) }).ok).toBe(false);
  });

  it('valida categorias y horarios: texto de 1 a 40 caracteres, maximo 30', () => {
    expect(validateSettings({ scheduleTypes: [' A ', 'B'] })).toEqual({ ok: true, value: { scheduleTypes: ['A', 'B'] } });
    expect(validateSettings({ scheduleTypes: [''] }).ok).toBe(false);
    expect(validateSettings({ patientCategories: ['x'.repeat(41)] }).ok).toBe(false);
    expect(validateSettings({ patientCategories: Array.from({ length: 31 }, () => 'A') }).ok).toBe(false);
    expect(validateSettings({ patientCategories: [1 as unknown as string] }).ok).toBe(false);
  });

  it('ignora campos que no son reglas (id, etc.)', () => {
    const res = validateSettings({ id: 99, lateFeePercentage: 0.2 } as never);
    expect(res).toEqual({ ok: true, value: { lateFeePercentage: 0.2 } });
  });
});
