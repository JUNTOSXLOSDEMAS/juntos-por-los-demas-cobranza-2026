import { describe, expect, it } from 'vitest';
import { planMonthlyCharges } from './monthly-plan';

const patient = (id: string, agreedPrice: number, isOneTime = false) => ({
  id,
  services: [{ agreedPrice, service: { isOneTime } }],
});

describe('planMonthlyCharges', () => {
  it('genera la mensualidad con el precio acordado de cada paciente', () => {
    const plan = planMonthlyCharges([patient('a', 1800), patient('b', 2400)], new Set());
    expect(plan).toEqual([
      { patientId: 'a', baseAmount: 1800 },
      { patientId: 'b', baseAmount: 2400 },
    ]);
  });

  it('omite a quien ya tiene la mensualidad de este mes', () => {
    const plan = planMonthlyCharges([patient('a', 1800), patient('b', 2400)], new Set(['a']));
    expect(plan.map(p => p.patientId)).toEqual(['b']);
  });

  it('correrlo dos veces con lo ya creado no genera nada nuevo', () => {
    const patients = [patient('a', 1800), patient('b', 2400)];
    const first = planMonthlyCharges(patients, new Set());
    const second = planMonthlyCharges(patients, new Set(first.map(p => p.patientId)));
    expect(second).toEqual([]);
  });

  it('omite becas completas, servicios de pago unico y pacientes sin servicio', () => {
    const plan = planMonthlyCharges(
      [patient('beca', 0), patient('paquete', 935, true), { id: 'sin-servicio', services: [] }, patient('normal', 1500)],
      new Set()
    );
    expect(plan.map(p => p.patientId)).toEqual(['normal']);
  });
});
