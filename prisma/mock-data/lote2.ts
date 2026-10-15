import { createMockBuilder, MockCatalog, MockData } from './build';

// Lote 2: un mes mas "lleno" para probar y capacitar.
//   - 10 bajas repartidas en los ultimos 4 meses, con distintos motivos
//   - 7 altas (pacientes nuevos) de este mes y del mes anterior
//   - 11 pacientes regulares con pagos, adeudos y descuentos variados
// Prefijo de id "mock2-" y folios MOCK2-xxx; se quita sin afectar al lote 1.

export const MOCK2_PREFIX = 'mock2-';

type Method = 'CASH' | 'CARD' | 'TRANSFER';
const METHODS: Method[] = ['CASH', 'CARD', 'TRANSFER'];
const method = (i: number): Method => METHODS[i % METHODS.length];

// motivos de baja que dejan la mensualidad del mes de la baja sin pagar
const MONEY_REASONS = new Set(['Falta de pago', 'Motivos económicos']);

export function buildMockData2(now: Date, catalog: MockCatalog, recordedBy: string): MockData {
  const b = createMockBuilder(now, catalog, recordedBy, { idPrefix: MOCK2_PREFIX, folioPrefix: 'MOCK2' });
  const { data, year, month, shift, at, notFuture, dueOf, dayOfWeek, addPatient, addMonthly, addConcept, addPackage, addSessionUse, addPayment, addPaidMonth, domicilioName } = b;

  const current = { year, month };
  const prev = shift(-1);
  const prev2 = shift(-2);
  const prev3 = shift(-3);
  // un dia del mes que no sea futuro (en el mes actual se recorta a hoy)
  const dayIn = (monthsAgo: number, day: number) => (monthsAgo === 0 ? Math.min(day, now.getDate()) : day);

  // ---------- A. Bajas ----------
  const addBaja = (
    n: number,
    name: string,
    service: string,
    freq: number,
    schedule: string,
    monthsAgo: number,
    day: number,
    reason: string,
    status: 'SUSPENDED' | 'INACTIVE' = 'SUSPENDED'
  ) => {
    const bajaMonth = shift(-monthsAgo);
    const bajaDay = dayIn(monthsAgo, day);
    const started = shift(-monthsAgo - 3);
    const p = addPatient(n, name, service, freq, schedule, {
      status,
      suspensionReason: reason,
      createdAt: at(started.year, started.month, 5),
      updatedAt: notFuture(at(bajaMonth.year, bajaMonth.month, bajaDay)),
    });
    // pagaba al corriente los dos meses anteriores a la baja
    addPaidMonth(p, shift(-monthsAgo - 2), 4, method(n));
    addPaidMonth(p, shift(-monthsAgo - 1), 4, method(n + 1));
    // el mes de la baja: sin pagar si fue por dinero; si no, ya habia pagado
    if (MONEY_REASONS.has(reason)) addMonthly(p, bajaMonth, 'PENDING');
    else addPaidMonth(p, bajaMonth, Math.min(4, bajaDay), method(n + 2));
    return p;
  };

  // este mes
  addBaja(1, 'Alejandra Montserrat Rivas Quiroz', 'NATACIÓN GRUPAL', 2, 'B', 0, 2, 'Horario incompatible');
  addBaja(2, 'Rodrigo Esteban Salazar Brito', 'PSICOLOGÍA', 1, 'A', 0, 3, 'Problemas de salud');
  // mes anterior
  addBaja(3, 'Paulina Ximena Ochoa Barrios', 'EQUITACIÓN', 1, 'A', 1, 8, 'Falta de pago');
  addBaja(4, 'Joaquín Ernesto Lara Villaseñor', 'HIDROTERAPIA', 2, 'C', 1, 12, 'Falta de pago');
  addBaja(5, 'Daniela Itzel Cabrera Montes', 'COGNICIÓN Y COMUNICACIÓN', 1, 'B', 1, 19, 'Cambio de ciudad o domicilio');
  addBaja(6, 'Sebastián Omar Fuentes Arce', 'MONTA TERAPÉUTICA', 1, 'A', 1, 26, 'Insatisfacción con el servicio');
  // hace dos meses
  addBaja(7, 'Marisol Jazmín Treviño Cano', 'LOGOFONIATRÍA', 1, 'B', 2, 10, 'Motivos económicos');
  addBaja(8, 'Gael Antonio Beltrán Mejía', 'PSICOMOTRICIDAD RECREATIVA', 1, 'A', 2, 15, 'Terminó tratamiento / alta médica', 'INACTIVE');
  addBaja(9, 'Renata Alejandra Zamora Pineda', 'NATACIÓN INDIVIDUAL', 1, 'A', 2, 22, 'Falta de pago');
  // hace tres meses, con motivo escrito a mano ("Otro")
  addBaja(10, 'Iker Damián Corona Sepúlveda', 'VAULTING', 2, 'A', 3, 14, 'Se mudó al extranjero');

  // ---------- B. Altas (pacientes nuevos) ----------
  // inscripcion y primera mensualidad; la mensualidad vence el mes siguiente (sin mora el primer mes)
  const addAlta = (
    n: number,
    name: string,
    service: string,
    freq: number,
    schedule: string,
    monthsAgo: number,
    day: number,
    paidMonthly: boolean,
    thenCurrent: 'PAID' | 'PENDING' | null = null
  ) => {
    const altaMonth = shift(-monthsAgo);
    const altaDate = notFuture(at(altaMonth.year, altaMonth.month, dayIn(monthsAgo, day)));
    const p = addPatient(n, name, service, freq, schedule, { createdAt: altaDate });
    const insc = addConcept(p, 'Inscripción Anual', catalog.inscriptionFee, altaDate, 'PAID', altaMonth, altaDate);
    const first = addMonthly(p, altaMonth, paidMonthly ? 'PAID' : 'PENDING');
    const nextOfAlta = shift(-monthsAgo + 1);
    data.charges.find(c => c.id === first.id)!.dueDate = dueOf(nextOfAlta.year, nextOfAlta.month);
    addPayment(p, altaDate, method(n), paidMonthly ? [insc, first] : [insc]);
    if (thenCurrent) {
      if (thenCurrent === 'PAID') addPaidMonth(p, current, dayIn(0, 6), method(n + 1));
      else addMonthly(p, current, 'PENDING');
    }
    return p;
  };

  // este mes
  addAlta(11, 'Valentina Sofía Arellano Duarte', 'EQUITACIÓN', 1, 'B', 0, 2, true);
  addAlta(12, 'Maximiliano José Echeverría Lugo', 'PSICOLOGÍA', 1, 'A', 0, 3, true);
  addAlta(13, 'Fátima Guadalupe Orozco Valdez', 'HIDROTERAPIA', 1, 'B', 0, 5, false);
  // mes anterior
  addAlta(14, 'Leonardo Isaac Mercado Rueda', 'NATACIÓN GRUPAL', 1, 'A', 1, 3, true, 'PAID');
  addAlta(15, 'Ximena Alondra Segura Ibáñez', 'MONTA TERAPÉUTICA', 1, 'C', 1, 9, true, 'PENDING');
  addAlta(16, 'Tadeo Benjamín Robles Aranda', 'NEURODESARROLLO Y CEMS', 1, 'A', 1, 14, true, 'PAID');
  addAlta(17, 'Miranda Camila Olvera Escobar', 'LOGOFONIATRÍA', 1, 'C', 1, 21, false, 'PENDING');

  // ---------- C. Pacientes regulares ----------
  // dos meses anteriores al corriente
  const withHistory = (
    n: number,
    name: string,
    service: string,
    freq: number,
    schedule: string,
    opts: { priceFactor?: number } = {}
  ) => {
    const p = addPatient(n, name, service, freq, schedule, opts);
    addPaidMonth(p, prev2, 4, method(n));
    addPaidMonth(p, prev, 4, method(n + 1));
    return p;
  };

  // 018 verde: pago este mes por adelantado
  const p18 = withHistory(18, 'Ángel Gabriel Montoya Salinas', 'NATACIÓN ESPECIAL', 1, 'A');
  addPayment(p18, at(prev.year, prev.month, 27), 'CARD', [addMonthly(p18, current, 'PAID')]);

  // 019 a 023: pagaron este mes en la semana 1, 2, 3 y 4 (amarillo, rosa, azul, morado)
  const weekly: [number, string, string, number, string, 1 | 2 | 3 | 4][] = [
    [19, 'Karla Beatriz Núñez Quintana', 'PSICOLOGÍA', 2, 'A', 1],
    [20, 'Bruno Alexander Cárdenas Vela', 'HIDROTERAPIA', 1, 'B', 1],
    [21, 'Jimena Lucía Paredes Solís', 'EQUITACIÓN', 2, 'A', 2],
    [22, 'Emiliano Rafael Ibarra Tapia', 'MONTA TERAPÉUTICA', 1, 'B', 3],
    [23, 'Regina Abigaíl Cisneros Ponce', 'LOGOFONIATRÍA', 1, 'C', 4],
  ];
  for (const [n, name, service, freq, schedule, week] of weekly) {
    const p = withHistory(n, name, service, freq, schedule);
    addPayment(p, at(year, month, dayOfWeek(week)), method(n), [addMonthly(p, current, 'PAID')]);
  }

  // 024 rojo: solo debe este mes
  const p24 = withHistory(24, 'Octavio Nicolás Velasco Rangel', 'COGNICIÓN Y COMUNICACIÓN', 2, 'A');
  addMonthly(p24, current, 'PENDING');

  // 025 naranja: debe el mes anterior y este
  const p25 = addPatient(25, 'Dulce María Escamilla Prieto', 'PSICOMOTRICIDAD RECREATIVA', 2, 'A');
  addPaidMonth(p25, prev2, 4, 'CASH');
  addMonthly(p25, prev, 'PENDING');
  addMonthly(p25, current, 'PENDING');

  // 026 adeudo grande: cuatro meses sin pagar, activo (aparece en Revisar Bajas)
  const p26 = addPatient(26, 'Hugo Armando Peralta Sandoval', 'NEUROFEEDBACK/EDUFEED.', 1, 'A');
  for (const period of [prev3, prev2, prev, current]) addMonthly(p26, period, 'PENDING');

  // 027 fisioterapia a domicilio: compro 4 sesiones el mes anterior (pagadas), tomo 1 y compro 2 mas este mes (pendientes);
  // con el catalogo anterior al bloque 2 sigue siendo mensual, exento de mora
  if (domicilioName === 'FISIOTERAPIA A DOMICILIO') {
    const boughtAt = at(prev.year, prev.month, 10);
    const p27 = addPatient(27, 'Estela Marina Gallegos Rosales', domicilioName, 1, 'A', { quantity: 4, createdAt: at(prev2.year, prev2.month, 5) });
    addPayment(p27, boughtAt, 'CASH', [addPackage(p27, 4, 'PAID', boughtAt)]);
    addPackage(p27, 2, 'PENDING', notFuture(at(year, month, dayIn(0, 3))));
    // ya tomo 1 de las 4 pagadas: quedan 3 disponibles y 2 por pagar
    addSessionUse(p27, notFuture(at(year, month, dayIn(0, 2))), 'Visita a domicilio');
  } else {
    const p27 = withHistory(27, 'Estela Marina Gallegos Rosales', domicilioName, 1, 'A');
    addMonthly(p27, current, 'PENDING');
  }

  // 028 descuento de direccion: trimestre pagado junto con 10% y este mes pendiente
  const p28 = addPatient(28, 'Cristóbal Ismael Maldonado Leal', 'CONOCIENDO MI CABALLO', 1, 'A', {
    priceFactor: 0.85,
    createdAt: at(prev3.year, prev3.month, 1),
  });
  addPayment(
    p28,
    at(prev3.year, prev3.month, 3),
    'TRANSFER',
    [addMonthly(p28, prev3, 'PAID'), addMonthly(p28, prev2, 'PAID'), addMonthly(p28, prev, 'PAID')],
    { quarterly: true }
  );
  addMonthly(p28, current, 'PENDING');

  return data;
}
