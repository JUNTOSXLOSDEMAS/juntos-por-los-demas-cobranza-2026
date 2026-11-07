import type { Prisma } from '@prisma/client';
import { getBusinessDays } from '../../src/lib/utils/financial-rules';
import { buildPackageConcept, packageTotal } from '../../src/lib/billing/packages';

// Genera los datos de prueba (pacientes ficticios con cargos y pagos) sin tocar la base.
// Cada lote lleva su propio prefijo en el id para poder quitarlo sin afectar a los demas.

export const MOCK_PREFIX = 'mock-'; // lote 1
// todos los prefijos de prueba; sirve para distinguir un dato de prueba de uno real
export const MOCK_PREFIXES = ['mock-', 'mock2-', 'cap-'];

export type MockCatalog = {
  services: {
    id: string;
    name: string;
    exemptFromLateFee: boolean;
    isOneTime: boolean;
    inscriptionFee?: number | null; // inscripcion propia del servicio; nula usa la cuota general
    prices: { frequency: number; scheduleType: string; monthlyPrice: number; label: string | null }[];
  }[];
  holidays: Date[];
  daysBeforeLateFee: number;
  lateFeePercentage: number;
  quarterlyDiscount: number;
  inscriptionFee: number;
  exemptDiscountedFromLateFees?: boolean; // regla de Configuracion; sin dato se asume activa
};

export type MockData = {
  patients: Prisma.PatientCreateManyInput[];
  patientServices: Prisma.PatientServiceCreateManyInput[];
  charges: Prisma.ChargeCreateManyInput[];
  payments: Prisma.PaymentCreateManyInput[];
  paymentCharges: Prisma.PaymentChargeCreateManyInput[];
  sessionMovements: Prisma.SessionMovementCreateManyInput[];
};

export type PayCharge = { id: string; base: number; lateFee: number };

type Method = 'CASH' | 'CARD' | 'TRANSFER';

// ayudantes para armar pacientes, cargos y pagos con las mismas reglas que usa la app
export function createMockBuilder(
  now: Date,
  catalog: MockCatalog,
  recordedBy: string,
  { idPrefix, folioPrefix }: { idPrefix: string; folioPrefix: string }
) {
  const data: MockData = { patients: [], patientServices: [], charges: [], payments: [], paymentCharges: [], sessionMovements: [] };
  const year = now.getFullYear();
  const month = now.getMonth() + 1;

  const shift = (delta: number) => {
    const d = new Date(year, month - 1 + delta, 1);
    return { year: d.getFullYear(), month: d.getMonth() + 1 };
  };
  const pad = (n: number) => String(n).padStart(2, '0');
  const at = (y: number, m: number, d: number, hour = 11) => new Date(y, m - 1, d, hour);
  const notFuture = (d: Date) => (d.getTime() > now.getTime() ? new Date(now) : d);
  const dueOf = (y: number, m: number) =>
    getBusinessDays(new Date(y, m - 1, 1), catalog.holidays, catalog.daysBeforeLateFee);
  const lateFeeOf = (base: number) => Math.round(base * catalog.lateFeePercentage * 100) / 100;

  // dia de pago de cada semana del mes actual; no puede ser futuro, asi que
  // al inicio del mes las semanas posteriores se recortan a hoy
  const dayOfWeek = (week: 1 | 2 | 3 | 4) => Math.min([3, 10, 17, 24][week - 1], now.getDate());

  const priceOf = (serviceName: string, frequency: number, scheduleType: string) => {
    const service = catalog.services.find(s => s.name === serviceName);
    if (!service) throw new Error(`No existe el servicio "${serviceName}" en el catalogo.`);
    const price = service.prices.find(p => p.frequency === frequency && p.scheduleType === scheduleType) ?? service.prices[0];
    if (!price) throw new Error(`El servicio "${serviceName}" no tiene tarifas.`);
    return { service, price };
  };

  let paymentCount = 0;
  let allocationCount = 0;
  let chargeExtraCount = 0;
  let sessionMovementCount = 0;

  const addPatient = (
    n: number,
    fullName: string,
    serviceName: string,
    frequency: number,
    scheduleType: string,
    opts: {
      priceFactor?: number;
      status?: 'ACTIVE' | 'SUSPENDED' | 'INACTIVE';
      suspensionReason?: string;
      createdAt?: Date;
      updatedAt?: Date;
      quantity?: number;
    } = {}
  ) => {
    const { service, price } = priceOf(serviceName, frequency, scheduleType);
    const id = `${idPrefix}p-${pad(n)}`;
    const agreedPrice = Math.round(price.monthlyPrice * (opts.priceFactor ?? 1));
    const createdAt = opts.createdAt ?? at(shift(-3).year, shift(-3).month, 5);
    const status = opts.status ?? 'ACTIVE';
    data.patients.push({
      id,
      folio: `${folioPrefix}-${String(n).padStart(3, '0')}`,
      fullName,
      status,
      suspensionReason: opts.suspensionReason ?? null,
      notes: 'MOCK: paciente de prueba',
      createdAt,
      updatedAt: opts.updatedAt ?? createdAt,
      // la fecha de baja se toma igual que la app: el momento en que dejo de estar activo
      deactivatedAt: status === 'ACTIVE' ? null : opts.updatedAt ?? createdAt,
    });
    data.patientServices.push({
      id: `${idPrefix}ps-${pad(n)}`,
      patientId: id,
      serviceId: service.id,
      frequency: price.frequency,
      scheduleType: price.scheduleType,
      agreedPrice,
      quantity: opts.quantity ?? 1,
      startDate: createdAt,
    });
    return { id, n, agreedPrice, exempt: service.exemptFromLateFee, isOneTime: service.isOneTime, serviceName: service.name, price };
  };

  type P = ReturnType<typeof addPatient>;

  // mensualidad de un periodo; regresa el cargo para poder cobrarlo despues
  const addMonthly = (
    p: P,
    period: { year: number; month: number },
    status: 'PENDING' | 'PAID',
    lateFee = 0
  ): PayCharge => {
    const id = `${idPrefix}ch-${pad(p.n)}-${period.year}${pad(period.month)}`;
    data.charges.push({
      id,
      patientId: p.id,
      periodMonth: period.month,
      periodYear: period.year,
      concept: null,
      baseAmount: p.agreedPrice,
      lateFee,
      dueDate: dueOf(period.year, period.month),
      status,
      createdAt: at(period.year, period.month, 1, 6),
      updatedAt: at(period.year, period.month, 1, 6),
    });
    return { id, base: p.agreedPrice, lateFee };
  };

  // cargo con concepto (inscripcion o extra); se crea ya vencido, como en la app
  const addConcept = (
    p: P,
    concept: string,
    base: number,
    dueDate: Date,
    status: 'PENDING' | 'PAID',
    period: { year: number; month: number } = { year, month },
    createdAt: Date = now
  ): PayCharge => {
    chargeExtraCount += 1;
    const id = `${idPrefix}ch-${pad(p.n)}-x${chargeExtraCount}`;
    data.charges.push({
      id,
      patientId: p.id,
      periodMonth: period.month,
      periodYear: period.year,
      concept,
      baseAmount: base,
      lateFee: 0,
      dueDate,
      status,
      createdAt,
      updatedAt: createdAt,
    });
    return { id, base, lateFee: 0 };
  };

  // cargo de un paquete de pago unico, con el mismo concepto y monto que arma la app
  const addPackage = (p: P, quantity: number, status: 'PENDING' | 'PAID', date: Date = now): PayCharge => {
    const charge = addConcept(
      p,
      buildPackageConcept(p.serviceName, p.price, quantity),
      packageTotal(p.agreedPrice, quantity),
      date,
      status,
      { year: date.getFullYear(), month: date.getMonth() + 1 },
      date
    );
    // las sesiones de la compra quedan ligadas a su cargo: cuentan al saldo cuando esta pagado
    sessionMovementCount += 1;
    data.sessionMovements.push({
      id: `${idPrefix}sm-${pad(p.n)}-${sessionMovementCount}`,
      patientId: p.id,
      type: 'PURCHASE',
      sessions: p.price.frequency * quantity,
      chargeId: charge.id,
      recordedBy,
      createdAt: date,
    });
    return charge;
  };

  // sesion tomada: resta una del saldo
  const addSessionUse = (p: P, date: Date = now, notes: string | null = null) => {
    sessionMovementCount += 1;
    data.sessionMovements.push({
      id: `${idPrefix}sm-${pad(p.n)}-${sessionMovementCount}`,
      patientId: p.id,
      type: 'USE',
      sessions: -1,
      notes,
      recordedBy,
      createdAt: date,
    });
  };

  // nombre del servicio a domicilio antes y despues del bloque 2 de prisma/sql/002
  const domicilioName = catalog.services.some(s => s.name === 'FISIOTERAPIA A DOMICILIO')
    ? 'FISIOTERAPIA A DOMICILIO'
    : 'DOMICILIO';

  // pago con la misma formula que registerPayment: final = base + mora - trimestral - descuento
  const addPayment = (
    p: P,
    date: Date,
    method: Method,
    charges: PayCharge[],
    opts: { status?: 'PENDING' | 'COMPLETED'; waived?: number; quarterly?: boolean; custom?: number; customReason?: string } = {}
  ) => {
    paymentCount += 1;
    const id = `${idPrefix}pay-${pad(paymentCount)}`;
    const totalBase = charges.reduce((a, c) => a + c.base, 0);
    const totalLateFee = charges.reduce((a, c) => a + c.lateFee, 0);
    const quarterlyDiscount = opts.quarterly ? Math.round(totalBase * catalog.quarterlyDiscount * 100) / 100 : 0;
    const customDiscount = opts.custom ?? 0;
    data.payments.push({
      id,
      patientId: p.id,
      totalBaseAmount: totalBase,
      totalLateFee,
      quarterlyDiscount,
      customDiscount,
      customDiscountReason: opts.customReason ?? null,
      lateFeeWaived: opts.waived ?? 0,
      finalAmountPaid: Math.max(totalBase + totalLateFee - quarterlyDiscount - customDiscount, 0),
      paymentMethod: method,
      status: opts.status ?? 'COMPLETED',
      paymentDate: notFuture(date),
      recordedBy,
      receiptNumber: `${folioPrefix}-${pad(paymentCount).padStart(4, '0')}`,
      createdAt: notFuture(date),
    });
    for (const c of charges) {
      allocationCount += 1;
      data.paymentCharges.push({
        id: `${idPrefix}pc-${pad(allocationCount)}`,
        paymentId: id,
        chargeId: c.id,
        amountAllocated: c.base + c.lateFee,
        createdAt: notFuture(date),
      });
    }
  };

  // atajo: una mensualidad pagada completa en un dia de su mes
  const addPaidMonth = (p: P, period: { year: number; month: number }, day: number, method: Method, lateFee = 0) => {
    const charge = addMonthly(p, period, 'PAID', lateFee);
    addPayment(p, at(period.year, period.month, day), method, [charge]);
    return charge;
  };

  return {
    data,
    now,
    year,
    month,
    shift,
    at,
    notFuture,
    dueOf,
    lateFeeOf,
    dayOfWeek,
    addPatient,
    addMonthly,
    addConcept,
    addPackage,
    addSessionUse,
    addPayment,
    addPaidMonth,
    domicilioName,
  };
}

export type MockBuilder = ReturnType<typeof createMockBuilder>;
export type MockPatient = ReturnType<MockBuilder['addPatient']>;

// ---------- Lote 1: un caso de cada tipo ----------
export function buildMockData(now: Date, catalog: MockCatalog, recordedBy: string): MockData {
  const b = createMockBuilder(now, catalog, recordedBy, { idPrefix: MOCK_PREFIX, folioPrefix: 'MOCK' });
  const { data, year, month, shift, at, dueOf, lateFeeOf, dayOfWeek, addPatient, addMonthly, addConcept, addPackage, addPayment, domicilioName } = b;

  const prev = shift(-1);
  const prev2 = shift(-2);
  const prev3 = shift(-3);
  const current = { year, month };
  const next = shift(1);

  // 001 verde: la mensualidad de este mes se pago el mes anterior
  const p1 = addPatient(1, 'María Fernanda López Ruiz', 'EQUITACIÓN', 1, 'A');
  addPayment(p1, at(prev.year, prev.month, 4), 'CASH', [addMonthly(p1, prev, 'PAID')]);
  addPayment(p1, at(prev.year, prev.month, 25), 'CARD', [addMonthly(p1, current, 'PAID')]);

  // 002 a 005: pagaron este mes en la semana 1, 2, 3 y 4 (amarillo, rosa, azul, morado)
  const weekly: [number, string, string, number, string, 1 | 2 | 3 | 4, 'CASH' | 'CARD' | 'TRANSFER'][] = [
    [2, 'José Luis Ramírez Soto', 'NATACIÓN GRUPAL', 1, 'A', 1, 'CASH'],
    [3, 'Ana Sofía Torres Medina', 'PSICOLOGÍA', 1, 'B', 2, 'CARD'],
    [4, 'Carlos Eduardo Vega Núñez', 'MONTA TERAPÉUTICA', 2, 'A', 3, 'TRANSFER'],
    [5, 'Valeria Guadalupe Cruz Ortega', 'HIDROTERAPIA', 1, 'C', 4, 'CASH'],
  ];
  for (const [n, name, service, freq, schedule, week, method] of weekly) {
    const p = addPatient(n, name, service, freq, schedule);
    addPayment(p, at(prev.year, prev.month, 4), method === 'TRANSFER' ? 'CASH' : method, [addMonthly(p, prev, 'PAID')]);
    addPayment(p, at(year, month, dayOfWeek(week)), method, [addMonthly(p, current, 'PAID')]);
  }

  // 006 rojo: solo debe este mes; el mes anterior pago con la mora perdonada
  const p6 = addPatient(6, 'Diego Alejandro Salas Ibarra', 'COGNICIÓN Y COMUNICACIÓN', 1, 'A');
  addPayment(p6, at(prev.year, prev.month, 16), 'CARD', [addMonthly(p6, prev, 'PAID')], {
    waived: lateFeeOf(p6.agreedPrice),
  });
  addMonthly(p6, current, 'PENDING');

  // 007 naranja: debe el mes anterior (mora del 10%) y este mes
  const p7 = addPatient(7, 'Lucía Beatriz Herrera Mora', 'LOGOFONIATRÍA', 2, 'B');
  addMonthly(p7, prev, 'PENDING');
  addMonthly(p7, current, 'PENDING');

  // 008 debe mas de 4 semanas: aparece en "Revisar Bajas"
  const p8 = addPatient(8, 'Mateo Santiago Ríos Palacios', 'PSICOMOTRICIDAD RECREATIVA', 1, 'A');
  addMonthly(p8, prev2, 'PENDING');
  addMonthly(p8, prev, 'PENDING');
  addMonthly(p8, current, 'PENDING');

  // 009 fisioterapia a domicilio: pago unico de 3 sesiones pendiente (sin mora ni mensualidad);
  // con el catalogo anterior al bloque 2 sigue siendo mensual y exento de mora
  const p9 = addPatient(9, 'Elena Patricia Domínguez León', domicilioName, 1, 'A', { quantity: 3 });
  if (p9.isOneTime) {
    addPackage(p9, 3, 'PENDING', new Date(now.getTime() - 2 * 24 * 3600 * 1000));
  } else {
    addMonthly(p9, prev, 'PENDING');
    addMonthly(p9, current, 'PENDING');
  }

  // 010 descuento de direccion: precio pactado menor a la lista, exento de mora
  const p10 = addPatient(10, 'Andrés Gael Castillo Rojas', 'CONOCIENDO MI CABALLO', 2, 'A', { priceFactor: 0.8 });
  addMonthly(p10, prev, 'PENDING');
  addMonthly(p10, current, 'PENDING');

  // 011 cargo extra pendiente (sin mora); el mes anterior pago tarde con mora
  const p11 = addPatient(11, 'Camila Renata Pérez Aguilar', 'VAULTING', 1, 'A');
  const late = addMonthly(p11, prev, 'PAID', lateFeeOf(p11.agreedPrice));
  addPayment(p11, at(prev.year, prev.month, 15), 'CASH', [late]);
  addMonthly(p11, current, 'PENDING');
  addConcept(p11, 'Material especial', 350, new Date(now.getTime() - 3 * 24 * 3600 * 1000), 'PENDING');

  // 012 alta reciente: inscripcion y primera mensualidad que vence el mes siguiente (sin mora)
  const p12 = addPatient(12, 'Santiago Iván Moreno Cervantes', 'NEURODESARROLLO Y CEMS', 1, 'B', {
    createdAt: new Date(now.getTime() - 3600 * 1000),
  });
  addConcept(p12, 'Inscripción Anual', catalog.inscriptionFee, now, 'PENDING');
  const firstMonth = addMonthly(p12, current, 'PENDING');
  const firstMonthRow = data.charges.find(c => c.id === firstMonth.id)!;
  firstMonthRow.dueDate = dueOf(next.year, next.month);

  // 013 y 014 suspendidos con motivo; 015 baja definitiva
  const p13 = addPatient(13, 'Isabela Daniela Flores Campos', 'NATACIÓN INDIVIDUAL', 1, 'A', {
    status: 'SUSPENDED',
    suspensionReason: 'Precios altos',
    updatedAt: at(prev.year, prev.month, 20),
  });
  addMonthly(p13, prev2, 'PENDING');
  addMonthly(p13, prev, 'PENDING');

  const p14 = addPatient(14, 'Emilio Fernando Guerrero Luna', 'PSICOTERAPIA ASISTIDA INDIVIDUAL', 1, 'A', {
    status: 'SUSPENDED',
    suspensionReason: 'Complicación por distancia',
    updatedAt: new Date(now.getTime() - 3 * 24 * 3600 * 1000),
  });
  addMonthly(p14, prev, 'PENDING');

  const p15 = addPatient(15, 'Regina Paola Navarro Sandoval', 'PSICOLOGÍA', 1, 'A', {
    status: 'INACTIVE',
    suspensionReason: 'Terminó su bloque',
    updatedAt: at(prev2.year, prev2.month, 28),
  });
  addPayment(p15, at(prev2.year, prev2.month, 4), 'CASH', [addMonthly(p15, prev2, 'PAID')]);

  // 016 transferencia pendiente de validar (aparece en Conciliacion)
  const p16 = addPatient(16, 'Fernando Javier Acosta Peña', 'HIDROTERAPIA', 2, 'A');
  addPayment(p16, at(year, month, dayOfWeek(1)), 'TRANSFER', [addMonthly(p16, current, 'PAID')], { status: 'PENDING' });

  // 017 historial: tres meses pagados juntos con descuento trimestral y descuento de direccion
  const p17 = addPatient(17, 'Natalia Montserrat Vargas Delgado', 'EQUITACIÓN', 1, 'B');
  addPayment(
    p17,
    at(prev3.year, prev3.month, 3),
    'CARD',
    [addMonthly(p17, prev3, 'PAID'), addMonthly(p17, prev2, 'PAID'), addMonthly(p17, prev, 'PAID')],
    { quarterly: true, custom: 200, customReason: 'Convenio con dirección' }
  );
  addMonthly(p17, current, 'PENDING');

  // cobros de valoracion sueltos (reporte de valoraciones), sin paciente
  const valuations: [string, string, number, 'CASH' | 'CARD' | 'TRANSFER', number][] = [
    ['Ana Torres', 'Valoración médica', 500, 'CASH', 1],
    ['Luis Mendoza', 'Valoración médica', 500, 'CARD', 2],
    ['Sofía Barrera', 'Valoración psicológica', 600, 'TRANSFER', 3],
  ];
  valuations.forEach(([name, notes, amount, method, daysAgo], i) => {
    const date = new Date(now.getTime() - daysAgo * 24 * 3600 * 1000);
    data.payments.push({
      id: `${MOCK_PREFIX}pay-v${i + 1}`,
      patientId: null,
      totalBaseAmount: amount,
      finalAmountPaid: amount,
      paymentMethod: method,
      status: 'COMPLETED',
      paymentDate: date,
      recordedBy,
      receiptNumber: `MOCK-V${String(i + 1).padStart(3, '0')}`,
      isQuickPayment: true,
      quickPaymentName: name,
      quickPaymentNotes: notes,
      createdAt: date,
    });
  });

  return data;
}
