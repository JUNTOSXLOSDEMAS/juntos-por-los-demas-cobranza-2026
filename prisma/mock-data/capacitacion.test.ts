import { describe, expect, it } from 'vitest';
import {
  buildCapacitacion,
  CAP_PREFIX,
  isPracticeConsultationConcept,
  PRACTICE_CONSULTATION_PREFIX,
  PRACTICE_NAME_PREFIX,
  PRACTICE_SERVICE_PREFIX,
  PRACTICE_USERNAME_PREFIX,
} from './capacitacion';
import type { MockCatalog } from './build';
import { buildConsultationConcept } from '../../src/lib/billing/consultation';
import { paymentStatusLabel } from '../../src/components/cobranza/PaymentStatusBadge';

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
    svc('s12-domicilio', 'FISIOTERAPIA A DOMICILIO', 500, { exemptFromLateFee: true, isOneTime: true }),
    svc('svc-consulta-medica', 'CONSULTA MÉDICA', 700, { exemptFromLateFee: true, isOneTime: true }),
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
    expect(expectedOf('C02')).toContain('Mensualidad $2,000.00 + mora $200.00 = total $2,200.00.');
  });

  it('C02: el método de pago de los casos es uno de los vigentes, nunca Tarjeta', () => {
    expect(expectedOf('C02')).toContain('sin Tarjeta');
    const steps = cases.map(c => c.steps).join(' ');
    expect(steps).toContain('Débito');
    expect(steps).toContain('Crédito');
    expect(steps).toContain('American Express');
    expect(steps).not.toMatch(/→ Tarjeta/);
  });

  it('C17: la consulta médica se cobra al precio del catálogo y pide un nombre que empiece con PRUEBA', () => {
    const c = cases.find(x => x.id === 'C17')!;
    expect(c.expected).toContain('Total $700.00');
    expect(c.steps).toContain('PRUEBA Rosa Medina');
    // el nombre que se pide a quien practica produce justo el concepto que el borrado reconoce
    expect(isPracticeConsultationConcept(buildConsultationConcept('PRUEBA Rosa Medina'))).toBe(true);
    // este script no crea consultas: el paciente fijo lo crea el SQL 011
    expect(data.patients.some(p => p.id === 'pac-juntos-por-un-caminar')).toBe(false);
    expect(data.charges.some(ch => ch.concept != null)).toBe(false);
  });

  it('C18 y C20: los pacientes nuevos son de práctica y tienen la mensualidad o el servicio que piden', () => {
    const rosa = data.patients.find(p => p.fullName === 'PRUEBA Rosa Núñez')!;
    expect(rosa.id).toBe('cap-p-16');
    expect(data.charges.some(ch => ch.patientId === rosa.id && ch.concept == null && ch.status === 'PENDING')).toBe(true);
    const tomas = data.patients.find(p => p.fullName === 'PRUEBA Tomás Ruiz')!;
    const ps = data.patientServices.find(s => s.patientId === tomas.id)!;
    expect(ps.serviceId).toBe('s12-domicilio');
  });

  it('C19: dice el atraso que toca hoy, con el mismo texto que la insignia de Cobranza', () => {
    const c = cases.find(x => x.id === 'C19')!;
    // 15 de noviembre: tercera semana
    expect(c.expected).toContain('día 15');
    expect(c.expected).toContain(paymentStatusLabel({ status: 'ACTIVE', hasPendingTransfer: false, hasLateFee: false, isSuspended: false, paymentColor: 'lateBlue' }));
    // el texto fijo de cada semana coincide con la insignia real
    const week = (iso: string) => buildCapacitacion(new Date(iso), catalog, 'Admin').cases.find(x => x.id === 'C19')!.expected;
    const byColor = [
      ['2026-12-03T18:00:00Z', 'lateYellow'], ['2026-12-10T18:00:00Z', 'latePink'], ['2026-12-17T18:00:00Z', 'lateBlue'],
      ['2026-12-24T18:00:00Z', 'latePurple'], ['2026-12-30T18:00:00Z', 'lateOrange'],
    ] as const;
    for (const [iso, color] of byColor) {
      const label = paymentStatusLabel({ status: 'ACTIVE', hasPendingTransfer: false, hasLateFee: false, isSuspended: false, paymentColor: color });
      expect(week(iso), iso).toContain(label);
    }
  });

  it('C20: la fisioterapia a domicilio y la normal se comparan', () => {
    const c = cases.find(x => x.id === 'C20')!;
    expect(c.expected).toContain('Imposibilidad de Pago');
    expect(c.expected).toContain('Sesión tomada');
  });

  it('Elena Soto trae transferencia pendiente y Bruno Díaz un mes anterior vencido, para leer los estados de C19', () => {
    expect(data.payments.some(p => p.patientId === 'cap-p-05' && p.status === 'PENDING')).toBe(true);
    const bruno = data.charges.find(ch => ch.patientId === 'cap-p-02' && ch.concept == null)!;
    expect(new Date(bruno.dueDate).getTime()).toBeLessThan(now.getTime());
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

  it('los prefijos de borrado no coinciden con nombres que podria tener algo real', () => {
    // el borrado usa startsWith sin distinguir mayusculas: "practicante" o "Pruebas de lenguaje" no deben entrar
    expect(PRACTICE_USERNAME_PREFIX).toBe('practica-');
    expect(PRACTICE_SERVICE_PREFIX).toBe('PRUEBA ');
    for (const real of ['practicante', 'practicas', 'Practica.admin']) expect(real.toLowerCase().startsWith(PRACTICE_USERNAME_PREFIX)).toBe(false);
    for (const real of ['PRUEBAS PSICOLÓGICAS', 'Pruebas de lenguaje']) expect(real.toLowerCase().startsWith(PRACTICE_SERVICE_PREFIX.toLowerCase())).toBe(false);
  });

  it('los pacientes llevan el precio de lista con el que se darian de alta', () => {
    expect(data.patientServices.every(ps => typeof ps.listPrice === 'number' && ps.listPrice > 0)).toBe(true);
  });

  it('C05 y A02 no vencen este mes: al rechazar o anular no reaparecen con mora', () => {
    for (const id of ['cap-p-05', 'cap-p-15']) {
      const charge = data.charges.find(c => c.patientId === id && c.concept == null && c.periodMonth === 11)!;
      expect(new Date(charge.dueDate).getTime()).toBeGreaterThan(Date.UTC(2026, 11, 1));
    }
  });

  it('la cuota de inscripcion del caso C14 sale del servicio o de la cuota general', () => {
    const conPropia = buildCapacitacion(now, {
      ...catalog,
      services: [...catalog.services, svc('s12', 'NATACIÓN INDIVIDUAL', 1000, { inscriptionFee: 400 })],
    }, 'Admin').cases.find(c => c.id === 'C14')!;
    expect(conPropia.expected).toContain('$400.00');
    const general = buildCapacitacion(now, catalog, 'Admin').cases.find(c => c.id === 'C14')!;
    expect(general.expected).toContain('$1,700.00');
  });

  it('con la regla de exentar descuentos apagada, C07 avisa que si se cobra mora', () => {
    const apagada = buildCapacitacion(now, { ...catalog, exemptDiscountedFromLateFees: false }, 'Admin').cases.find(c => c.id === 'C07')!;
    expect(apagada.expected).toContain('sí se le cobra mora');
    expect(expectedOf('C07')).toContain('no se le cobra mora');
  });

  it('la beca y la fisioterapia empiezan sin cargos', () => {
    for (const id of ['cap-p-09', 'cap-p-10']) expect(data.charges.some(c => c.patientId === id)).toBe(false);
  });
});

describe('consultas médicas de práctica', () => {
  it('el prefijo lleva el espacio final, igual que el de los nombres', () => {
    expect(PRACTICE_CONSULTATION_PREFIX).toBe('Consulta médica - PRUEBA ');
  });

  it('reconoce solo conceptos de consulta con un nombre de práctica', () => {
    for (const ok of ['Consulta médica - PRUEBA Rosa Medina', 'consulta médica - prueba x', 'CONSULTA MÉDICA - PRUEBA Ana']) {
      expect(isPracticeConsultationConcept(ok), ok).toBe(true);
    }
    for (const real of [
      'Consulta médica',
      'Consulta médica - María López',
      'Consulta médica - Pruebas de lenguaje',
      'Consulta médica - PRUEBA',
      'Consulta médica -PRUEBA Ana',
      'Material didáctico - PRUEBA Ana',
      '',
      null,
      undefined,
    ]) {
      expect(isPracticeConsultationConcept(real), String(real)).toBe(false);
    }
  });
});

describe('casos de práctica en distintas fechas del mes', () => {
  const fechas = ['2026-12-01T18:00:00Z', '2026-12-05T18:00:00Z', '2026-12-08T18:00:00Z', '2026-12-31T18:00:00Z', '2027-01-31T18:00:00Z', '2027-03-01T18:00:00Z'];

  it.each(fechas)('se arma sin repetir mensualidades y con las moras esperadas (%s)', (iso) => {
    const { data: d, cases: cs } = buildCapacitacion(new Date(iso), catalog, 'Admin');
    const keys = d.charges.filter(c => c.concept == null).map(c => `${c.patientId}-${c.periodYear}-${c.periodMonth}`);
    expect(new Set(keys).size).toBe(keys.length);
    const get = (id: string) => cs.find(c => c.id === id)!.expected;
    // meses anteriores: siempre tienen mora, cualquier dia del mes
    expect(get('C02')).toContain('mora $200.00');
    expect(get('C03')).toContain('mora $450.00');
    expect(get('A01')).toContain('Sin perdonar: $2,750.00');
    // mensualidad del mes en curso con vencimiento del mes siguiente: nunca tiene mora
    expect(get('C01')).toContain('sin mora');
    // el rechazo o la anulacion no la deja vencida
    for (const id of ['cap-p-05', 'cap-p-15']) {
      const charge = d.charges.find(c => c.patientId === id && c.concept == null && new Date(c.dueDate).getTime() > new Date(iso).getTime());
      expect(charge, `${id} en ${iso}`).toBeTruthy();
    }
  });
});
