import { describe, expect, it } from 'vitest';
import { buildCapacitacion, CAP_PREFIX, PRACTICE_NAME_PREFIX } from './capacitacion';
import type { MockCatalog } from './build';

// catalogo minimo con los servicios que usan los casos y precios redondos para revisar a mano
const svc = (id: string, name: string, monthlyPrice: number, extra: Partial<MockCatalog['services'][number]> = {}) => ({
  id, name, exemptFromLateFee: false, isOneTime: false,
  prices: [{ frequency: 1, scheduleType: 'A', monthlyPrice, label: null }],
  ...extra,
});

const catalog: MockCatalog = {
  services: [
    svc('s1', 'PSICOLOGÍA', 1000),
    svc('s2', 'EQUITACIÓN', 2000),
    svc('s3', 'HIDROTERAPIA', 1500),
    svc('s4', 'MONTA TERAPÉUTICA', 3000),
    svc('s5', 'NATACIÓN GRUPAL', 800),
    svc('s6', 'VAULTING', 1200),
    svc('s7', 'COGNICIÓN Y COMUNICACIÓN', 2500),
    svc('s8', 'PSICOMOTRICIDAD RECREATIVA', 1800),
    svc('s9', 'CONOCIENDO MI CABALLO', 2200),
    svc('s10', 'LOGOFONIATRÍA', 1600),
    svc('s11', 'FISIOTERAPIA', 525, {
      exemptFromLateFee: true, isOneTime: true,
      prices: [
        { frequency: 1, scheduleType: 'A', monthlyPrice: 525, label: '1 sesión' },
        { frequency: 5, scheduleType: 'A', monthlyPrice: 2625, label: 'Bloque 5' },
        { frequency: 5, scheduleType: 'A', monthlyPrice: 2400, label: 'Bloque 5 (convenio)' },
      ],
    }),
  ],
  holidays: [],
  daysBeforeLateFee: 5,
  lateFeePercentage: 0.1,
  quarterlyDiscount: 0.1,
  inscriptionFee: 1700,
};

// 15 de noviembre de 2026, mediodia en Mexico
const now = new Date('2026-11-15T18:00:00Z');
const { data, cases } = buildCapacitacion(now, catalog, 'Admin');
const expectedOf = (id: string) => cases.find(c => c.id === id)!.expected;

describe('casos de práctica', () => {
  it('todo lo cargado lleva el prefijo cap- y los pacientes empiezan con PRUEBA', () => {
    const ids = [
      ...data.patients.map(r => r.id), ...data.patientServices.map(r => r.id), ...data.charges.map(r => r.id),
      ...data.payments.map(r => r.id), ...data.paymentCharges.map(r => r.id), ...data.sessionMovements.map(r => r.id),
    ];
    expect(ids.every(id => typeof id === 'string' && id.startsWith(CAP_PREFIX))).toBe(true);
    expect(data.patients.every(p => p.fullName.startsWith(PRACTICE_NAME_PREFIX))).toBe(true);
  });

  it('cada paciente tiene a lo mas una mensualidad por mes (lo exige la base)', () => {
    const keys = data.charges.filter(c => c.concept == null).map(c => `${c.patientId}-${c.periodYear}-${c.periodMonth}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('los ids de los casos no se repiten', () => {
    expect(new Set(cases.map(c => c.id)).size).toBe(cases.length);
  });

  it('C01: mensualidad que vence el mes siguiente, sin mora', () => {
    expect(expectedOf('C01')).toContain('Total a cobrar $1,000.00, sin mora');
  });

  it('C02: mensualidad del mes anterior con 10% de mora', () => {
    expect(expectedOf('C02')).toBe('Mensualidad $2,000.00 + mora $200.00 = total $2,200.00.');
  });

  it('C03: tres mensualidades con mora y descuento trimestral', () => {
    // 3 x 1,500 = 4,500; mora 3 x 150 = 450; trimestral 10% de 4,500 = 450
    expect(expectedOf('C03')).toBe('Tres mensualidades $4,500.00 + mora $450.00 − descuento trimestral $450.00 = total $4,500.00.');
  });

  it('C06: descuento de hermanos del 10% y tope de recepcion del 50%', () => {
    expect(expectedOf('C06')).toContain('más de $500.00 de descuento');
    expect(expectedOf('C06')).toContain('Con $100.00 y motivo: total $900.00');
  });

  it('C07: el hermano con precio especial paga el 90% de la lista', () => {
    expect(expectedOf('C07')).toContain('$900.00');
    expect(expectedOf('C07')).toContain('$1,000.00');
  });

  it('C09: el bloque 5 sin convenio cuesta $2,625', () => {
    expect(expectedOf('C09')).toContain('$2,625.00');
  });

  it('A01: perdonar la mora deja solo la mensualidad', () => {
    expect(expectedOf('A01')).toBe('Sin perdonar: $2,750.00. Con la mora perdonada: $2,500.00 (se perdonan $250.00).');
  });

  it('las transferencias y pagos de los casos quedan en el estado que el caso necesita', () => {
    const elena = data.payments.find(p => p.patientId === 'cap-p-05');
    const luis = data.payments.find(p => p.patientId === 'cap-p-15');
    expect(elena).toMatchObject({ paymentMethod: 'TRANSFER', status: 'PENDING' });
    expect(luis).toMatchObject({ paymentMethod: 'CASH', status: 'COMPLETED' });
  });

  it('la beca y la fisioterapia empiezan sin cargos', () => {
    for (const id of ['cap-p-09', 'cap-p-10']) expect(data.charges.some(c => c.patientId === id)).toBe(false);
  });
});
