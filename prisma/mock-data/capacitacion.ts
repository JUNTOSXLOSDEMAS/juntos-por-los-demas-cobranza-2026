import { createMockBuilder, type MockCatalog, type MockData, type MockPatient } from './build';
import { computeLateFee } from '../../src/lib/utils/financial-rules';
import { computePaymentTotals, maxCustomDiscount } from '../../src/lib/billing/payment-totals';
import { roundMoney } from '../../src/lib/billing/packages';
import { buildConsultationConcept } from '../../src/lib/billing/consultation';
import { weekOfMonth } from '../../src/lib/billing/payment-status';

// Casos de practica para la capacitacion: pacientes ficticios cuyo nombre empieza con "PRUEBA" y el
// resultado que el personal debe ver en cada caso. Sin dependencias de base de datos: lo usan el
// script prisma/capacitacion.ts (carga, resumen y borrado) y sus pruebas.

export const CAP_PREFIX = 'cap-';
// todo lo que el personal cree en la practica tambien empieza asi; el borrado lo usa para encontrarlo
export const PRACTICE_NAME_PREFIX = 'PRUEBA ';
// una consulta medica de practica es un cargo al paciente fijo real cuyo concepto lleva el nombre que anoto
// quien practica: "Consulta médica - PRUEBA ...". Con espacio al final, igual que el nombre de los pacientes
export const PRACTICE_CONSULTATION_PREFIX = `${buildConsultationConcept(PRACTICE_NAME_PREFIX.trim())} `;

// ¿el concepto de un cargo es de una consulta de practica? Sin distinguir mayusculas, como el filtro de la base
export function isPracticeConsultationConcept(concept: string | null | undefined): boolean {
  return typeof concept === 'string' && concept.toLowerCase().startsWith(PRACTICE_CONSULTATION_PREFIX.toLowerCase());
}
// con guion y con espacio: "practicante" o "Pruebas de lenguaje" (nombres que podria tener algo real) no coinciden
export const PRACTICE_USERNAME_PREFIX = 'practica-';
export const PRACTICE_SERVICE_PREFIX = 'PRUEBA ';
// mes de la hoja del CRM para practicar: muy anterior a que existiera la hoja, nadie lo usa de verdad
export const PRACTICE_SHEET = { year: 2025, month: 1 };

export type PracticeCase = {
  id: string;
  role: 'Staff' | 'Administrador' | 'Contabilidad';
  situation: string;
  patient: string | null;
  steps: string;
  expected: string;
};

export type PracticeBuild = { data: MockData; cases: PracticeCase[] };

// color y texto del atraso del mes segun la semana; los mismos de PaymentStatusBadge (una prueba lo comprueba)
const LATE_BY_WEEK = {
  1: { color: 'amarillo', text: 'Atraso (1ra Sem)' },
  2: { color: 'rosa', text: 'Atraso (2da Sem)' },
  3: { color: 'azul', text: 'Atraso (3ra Sem)' },
  4: { color: 'morado', text: 'Atraso (4ta Sem)' },
  5: { color: 'naranja', text: 'Atraso (>4 Semanas)' },
} as const;

const money = (n: number) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(n);

export function buildCapacitacion(now: Date, catalog: MockCatalog, recordedBy: string): PracticeBuild {
  const b = createMockBuilder(now, catalog, recordedBy, { idPrefix: CAP_PREFIX, folioPrefix: 'CAP' });
  const { data, year, month, shift, at, dueOf, addPatient, addMonthly, addPayment } = b;
  const cases: PracticeCase[] = [];

  const prev = shift(-1);
  const prev2 = shift(-2);
  const prev3 = shift(-3);
  const current = { year, month };
  const next = shift(1);
  const yesterday = new Date(now.getTime() - 24 * 3600 * 1000);

  // los pacientes de practica se ven como tales tambien en las notas de la auditoria; llevan el precio de lista
  // con el que se dieron de alta, igual que un alta hecha en la app (la exencion de mora lo compara con el pactado)
  const practicePatient = (...args: Parameters<typeof addPatient>) => {
    const p = addPatient(...args);
    data.patients[data.patients.length - 1].notes = 'Paciente de práctica de la capacitación';
    data.patientServices[data.patientServices.length - 1].listPrice = p.price.monthlyPrice;
    return p;
  };

  // mismo criterio que isPatientLateFeeExempt: servicio exento, o precio pactado menor al de lista con la regla activa
  const lateFeeExempt = (p: MockPatient) =>
    p.exempt || (catalog.exemptDiscountedFromLateFees !== false && p.agreedPrice < p.price.monthlyPrice);

  const rowOf = (id: string) => {
    const row = data.charges.find(c => c.id === id);
    if (!row) throw new Error(`No existe el cargo ${id}`);
    return row;
  };

  // mensualidad del mes en curso que vence hasta el mes siguiente (alta reciente): no tiene mora
  // en ningun dia del mes, asi el caso da lo mismo se practique el dia que se practique
  const currentNotDue = (p: MockPatient) => {
    const charge = addMonthly(p, current, 'PENDING');
    rowOf(charge.id).dueDate = dueOf(next.year, next.month);
    return charge;
  };

  // lo que debe mostrar la ventana de cobro, con el mismo calculo que usa la app
  const expectedTotals = (p: MockPatient, chargeIds: string[], opts: { waive?: boolean; customDiscount?: number } = {}) => {
    const charges = chargeIds.map(id => {
      const row = rowOf(id);
      return {
        id,
        baseAmount: row.baseAmount,
        concept: row.concept ?? null,
        lateFee: computeLateFee({ baseAmount: row.baseAmount, concept: row.concept ?? null, dueDate: new Date(row.dueDate) }, now, catalog.lateFeePercentage, lateFeeExempt(p)),
      };
    });
    return computePaymentTotals({
      charges,
      waivedIds: opts.waive ? chargeIds : [],
      quarterlyPct: catalog.quarterlyDiscount,
      customDiscount: opts.customDiscount,
    });
  };

  // ---------- Recepcion ----------

  const ana = practicePatient(1, 'PRUEBA Ana Torres', 'PSICOLOGÍA', 1, 'A');
  const anaCharge = currentNotDue(ana);
  const anaTotals = expectedTotals(ana, [anaCharge.id]);
  cases.push({
    id: 'C01', role: 'Staff', situation: 'Cobrar una mensualidad sin mora (efectivo)', patient: 'PRUEBA Ana Torres',
    steps: 'Cobranza → Cobrar → marcar la mensualidad → Efectivo → Guardar Pago → Imprimir Ticket.',
    expected: `Total a cobrar ${money(anaTotals.finalAmountPaid)}, sin mora. Después de cobrar, el estado cambia a Pagado y se abre el recibo.`,
  });

  const bruno = practicePatient(2, 'PRUEBA Bruno Díaz', 'EQUITACIÓN', 1, 'A');
  const brunoCharge = addMonthly(bruno, prev, 'PENDING');
  const brunoTotals = expectedTotals(bruno, [brunoCharge.id]);
  cases.push({
    id: 'C02', role: 'Staff', situation: 'Cobrar una mensualidad vencida con mora', patient: 'PRUEBA Bruno Díaz',
    steps: 'Cobranza → Cobrar → marcar la mensualidad del mes anterior → abrir el método de pago → Débito → Guardar Pago.',
    expected: `Mensualidad ${money(brunoTotals.totalBaseAmount)} + mora ${money(brunoTotals.totalLateFee)} = total ${money(brunoTotals.finalAmountPaid)}. ` +
      'El método de pago ofrece Efectivo, Débito, Crédito, American Express y Transferencia, sin Tarjeta; el recibo dice Débito.',
  });

  const carla = practicePatient(3, 'PRUEBA Carla Ruiz', 'HIDROTERAPIA', 1, 'A');
  const carlaCharges = [addMonthly(carla, prev3, 'PENDING'), addMonthly(carla, prev2, 'PENDING'), addMonthly(carla, prev, 'PENDING')];
  const carlaTotals = expectedTotals(carla, carlaCharges.map(c => c.id));
  cases.push({
    id: 'C03', role: 'Staff', situation: 'Cobrar tres mensualidades juntas (descuento trimestral)', patient: 'PRUEBA Carla Ruiz',
    steps: 'Cobranza → Cobrar → marcar las tres mensualidades → Crédito → Guardar Pago.',
    expected: `Tres mensualidades ${money(carlaTotals.totalBaseAmount)} + mora ${money(carlaTotals.totalLateFee)} − descuento trimestral ${money(carlaTotals.quarterlyDiscount)} = total ${money(carlaTotals.finalAmountPaid)}.`,
  });

  const diego = practicePatient(4, 'PRUEBA Diego Luna', 'MONTA TERAPÉUTICA', 1, 'A');
  const diegoCharge = currentNotDue(diego);
  const diegoTotals = expectedTotals(diego, [diegoCharge.id]);
  cases.push({
    id: 'C04', role: 'Staff', situation: 'Cobro por transferencia y aprobarlo', patient: 'PRUEBA Diego Luna',
    steps: 'Cobrar con método Transferencia → Conciliación → Aprobar en su fila → Sí, ya llegó.',
    expected: `Total ${money(diegoTotals.finalAmountPaid)}. Antes de aprobar, el estado dice Pendiente Validar; al aprobar, desaparece de Conciliación y queda Pagado.`,
  });

  const elena = practicePatient(5, 'PRUEBA Elena Soto', 'NATACIÓN GRUPAL', 1, 'A');
  const elenaCharge = addMonthly(elena, current, 'PAID');
  rowOf(elenaCharge.id).dueDate = dueOf(next.year, next.month);
  addPayment(elena, yesterday, 'TRANSFER', [elenaCharge], { status: 'PENDING' });
  cases.push({
    id: 'C05', role: 'Staff', situation: 'Rechazar una transferencia que no llegó', patient: 'PRUEBA Elena Soto',
    steps: 'Conciliación → Transferencias pendientes → buscar a PRUEBA Elena Soto → Rechazar → confirmar.',
    expected: `La transferencia desaparece de la lista y la mensualidad de ${money(elena.agreedPrice)} vuelve a quedar pendiente en Cobranza.`,
  });

  const fernanda = practicePatient(6, 'PRUEBA Fernanda Gil', 'PSICOLOGÍA', 1, 'A');
  const fernandaCharge = currentNotDue(fernanda);
  const fernandaBase = expectedTotals(fernanda, [fernandaCharge.id]);
  const discount = roundMoney(fernandaBase.subtotal * 0.1);
  const fernandaTotals = expectedTotals(fernanda, [fernandaCharge.id], { customDiscount: discount });
  const staffMax = maxCustomDiscount(false, fernandaBase);
  cases.push({
    id: 'C06', role: 'Staff', situation: 'Descuento extra de hermanos (con motivo y tope)', patient: 'PRUEBA Fernanda Gil',
    steps: `Cobrar → Descuento Extra ${money(discount)} con motivo "Descuento de hermanos autorizado por dirección" → Guardar Pago. Antes, probar un descuento de ${money(roundMoney(staffMax + 1))} sin motivo.`,
    expected: `Sin motivo, o con más de ${money(staffMax)} de descuento, el sistema no deja guardar y explica por qué. Con ${money(discount)} y motivo: total ${money(fernandaTotals.finalAmountPaid)}.`,
  });

  const gerardo = practicePatient(7, 'PRUEBA Gerardo Gil', 'PSICOLOGÍA', 1, 'A', { priceFactor: 0.9 });
  currentNotDue(gerardo);
  cases.push({
    id: 'C07', role: 'Staff', situation: 'Hermano con precio especial ya pactado', patient: 'PRUEBA Gerardo Gil',
    steps: 'Cobranza → lápiz de PRUEBA Gerardo Gil → ver el precio especial → cerrar sin guardar.',
    expected: `Su mensualidad es de ${money(gerardo.agreedPrice)}, menor a la de lista de ${money(gerardo.price.monthlyPrice)}.` +
      (lateFeeExempt(gerardo)
        ? ' Por tener precio especial no se le cobra mora.'
        : ' La regla que exenta de mora a quien tiene precio especial está apagada: sí se le cobra mora al vencer.'),
  });

  const hugo = practicePatient(8, 'PRUEBA Hugo Mora', 'VAULTING', 1, 'A');
  const hugoCharge = currentNotDue(hugo);
  cases.push({
    id: 'C08', role: 'Staff', situation: 'Cargo extra y borrar uno capturado por error', patient: 'PRUEBA Hugo Mora',
    steps: 'Botón + → "Material didáctico" $350 → Generar Cargo. Repetir con un cargo equivocado de $100 y borrarlo con la basura en la ventana de cobro. Volver a Cobrar y cobrar la mensualidad y el material con American Express.',
    expected: `El cargo de $100 desaparece. Total a cobrar: mensualidad ${money(hugoCharge.base)} + material $350.00 = ${money(roundMoney(hugoCharge.base + 350))}.`,
  });

  const fisio = catalog.services.find(s => s.name === 'FISIOTERAPIA');
  practicePatient(9, 'PRUEBA Irene Vega', 'FISIOTERAPIA', 1, 'A');
  const block5 = fisio?.prices.find(p => p.frequency === 5 && !(p.label ?? '').toLowerCase().includes('convenio'));
  cases.push({
    id: 'C09', role: 'Staff', situation: 'Fisioterapia: comprar un paquete y registrar una sesión', patient: 'PRUEBA Irene Vega',
    steps: 'Pacientes → botón azul de sesiones → Comprar sesiones: Bloque 5, cantidad 1 → Comprar y cobrar → Efectivo → Guardar Pago. Luego botón azul → Registrar sesión → Confirmar.',
    expected: block5
      ? `Se cobra ${money(block5.monthlyPrice)} y el saldo sube a 5 sesiones; al registrar una sesión queda en 4.`
      : 'El saldo sube con las sesiones del paquete y baja en 1 al registrar una sesión.',
  });

  practicePatient(10, 'PRUEBA Javier Ríos', 'COGNICIÓN Y COMUNICACIÓN', 1, 'A');
  cases.push({
    id: 'C10', role: 'Staff', situation: 'Beca al 100%: recepción no puede ponerla', patient: 'PRUEBA Javier Ríos',
    steps: 'Cobranza → lápiz de PRUEBA Javier Ríos → Precio Especial Pactado 0 → Guardar Cambios.',
    expected: 'El sistema no lo guarda y avisa que un precio menor a $1 solo lo pone un administrador (ver caso A04).',
  });

  const karla = practicePatient(11, 'PRUEBA Karla Núñez', 'PSICOMOTRICIDAD RECREATIVA', 1, 'A');
  addMonthly(karla, prev2, 'PENDING');
  addMonthly(karla, prev, 'PENDING');
  cases.push({
    id: 'C11', role: 'Staff', situation: 'Baja por falta de pago, cobrarle y reactivarla', patient: 'PRUEBA Karla Núñez',
    steps: 'Cobranza → Revisar Bajas → marcar SOLO a PRUEBA Karla Núñez → motivo Falta de pago → Suspender. Luego Cobrar su adeudo. Al final, lápiz → Estado del Paciente Activo → Guardar Cambios.',
    expected: 'Antes de suspenderla ya dice Suspendido (Adeudo): es un cálculo por sus mensualidades vencidas y sigue activa. Al suspenderla, su Estado del Paciente pasa a Suspendido; aun suspendida se le puede cobrar; al reactivarla vuelve a Activo y ya no aparece en Revisar Bajas.',
  });

  const nicolas = practicePatient(12, 'PRUEBA Nicolás Paz', 'CONOCIENDO MI CABALLO', 1, 'A');
  addPayment(nicolas, at(prev.year, prev.month, 25), 'CASH', [addMonthly(nicolas, current, 'PAID')]);
  cases.push({
    id: 'C12', role: 'Staff', situation: 'Baja definitiva con motivo y reactivación', patient: 'PRUEBA Nicolás Paz',
    steps: 'Pacientes → basura de PRUEBA Nicolás Paz → motivo Vacaciones → Dar de baja. Luego, en Cobranza: lápiz → Estado del Paciente Activo → Guardar Cambios.',
    expected: 'Sin motivo no deja dar la baja. Con motivo, desaparece de los activos y aparece en el Reporte de Bajas; al reactivarlo regresa.',
  });

  const pablo = practicePatient(13, 'PRUEBA Pablo Ibarra', 'EQUITACIÓN', 1, 'A');
  const pabloCharge = currentNotDue(pablo);
  cases.push({
    id: 'C13', role: 'Staff', situation: 'Buscar y cobrar desde el celular o la tablet', patient: 'PRUEBA Pablo Ibarra',
    steps: 'En el teléfono: buscar "pablo" → Cobrar → Efectivo → Guardar Pago.',
    expected: `Total ${money(pabloCharge.base)}; el botón Cobrar se alcanza sin salir de la pantalla.`,
  });

  const natacion = catalog.services.find(s => s.name === 'NATACIÓN INDIVIDUAL');
  const inscripcion = natacion?.inscriptionFee ?? catalog.inscriptionFee;
  cases.push({
    id: 'C14', role: 'Staff', situation: 'Dar de alta un paciente de natación con inscripción', patient: 'PRUEBA Mariana Cruz (la crea quien practica)',
    steps: 'Pacientes → Nuevo Paciente → nombre "PRUEBA Mariana Cruz" → NATACIÓN INDIVIDUAL → marcar el cobro de inscripción → Registrar Paciente.',
    expected: `Se crea con folio automático y en Cobranza aparece con la inscripción de ${money(inscripcion)} y la mensualidad del mes por cobrar.`,
  });

  cases.push({
    id: 'C15', role: 'Staff', situation: 'Reimprimir un recibo y cambiar el mes en que se factura', patient: 'PRUEBA Ana Torres (después del caso C01)',
    steps: 'Cobranza → reloj de PRUEBA Ana Torres → reimprimir. Luego, lápiz del mes en que se factura → mes siguiente → palomita.',
    expected: 'El recibo se abre igual que el original. El historial muestra el mes nuevo con tu nombre y la fecha del cambio.',
  });

  cases.push({
    id: 'C16', role: 'Staff', situation: 'Pegar la hoja del CRM desde Excel', patient: null,
    steps: `Conciliación → Hoja del CRM → elegir ${PRACTICE_SHEET.month === 1 ? 'enero' : PRACTICE_SHEET.month} ${PRACTICE_SHEET.year} → Ver → pegar un rango de Excel → Guardar → recargar la página.`,
    expected: 'Lo pegado sigue ahí después de recargar. Practica SOLO en ese mes.',
  });

  // la consulta medica se cobra siempre a un paciente fijo que crea el SQL 011; este script no lo crea. El nombre
  // de practica va en la nota de la consulta y debe empezar con "PRUEBA ": asi el borrado reconoce ese cargo
  const consultation = catalog.services.find(s => s.name === 'CONSULTA MÉDICA')?.prices.find(p => p.frequency === 1);
  cases.push({
    id: 'C17', role: 'Staff', situation: 'Cobrar una Consulta Médica y verla en su reporte', patient: 'PRUEBA Rosa Medina (la anota quien practica; se cobra a «Juntos por un Caminar»)',
    steps: 'Cobranza → botón Consulta Médica → escribir el nombre "PRUEBA Rosa Medina" (debe empezar con PRUEBA y un espacio) → Generar y cobrar → Efectivo → Guardar Pago. Luego Reportes → Consultas Médicas. Si cierras el cobro sin pagar, el cargo queda pendiente en la fila REAL de «Juntos por un Caminar»: vuelve a Cobrar y bórralo con la basura de la ventana de cobro, y nunca lo cobres junto con una consulta real.',
    expected: `${consultation ? `Total ${money(consultation.monthlyPrice)}` : 'Total del precio vigente de la consulta'}, sin mora, con el concepto "Consulta médica - PRUEBA Rosa Medina". ` +
      'El reporte Consultas Médicas muestra el cobro del mes con ese nombre. La fila «Juntos por un Caminar» no se puede editar ni dar de baja.',
  });

  const rosa = practicePatient(16, 'PRUEBA Rosa Núñez', 'PSICOLOGÍA', 1, 'A');
  currentNotDue(rosa);
  cases.push({
    id: 'C18', role: 'Staff', situation: 'Dar de baja desde Cobranza con el bote de basura', patient: 'PRUEBA Rosa Núñez',
    steps: 'Cobranza → buscar "Rosa Núñez" → bote de basura de su fila → sin elegir motivo probar Dar de baja → elegir "Precios altos" → Dar de baja.',
    expected: 'Sin motivo no deja dar la baja. Con motivo, el estado pasa a Baja Definitiva, ya no aparece en Pacientes y sale en el Reporte de Bajas. Con Contabilidad el bote no aparece.',
  });

  // el color del atraso del mes depende del dia en que se practique: se dice cual toca hoy
  const week = weekOfMonth(now.getDate());
  const todayLate = LATE_BY_WEEK[week];
  cases.push({
    id: 'C19', role: 'Staff', situation: 'Leer los estados de la columna de pago', patient: 'PRUEBA Hugo Mora, PRUEBA Bruno Díaz y PRUEBA Elena Soto (antes de cobrarles)',
    steps: 'Cobranza → buscar cada nombre → leer la insignia del estado. Hacerlo antes de los casos C02, C05 y C08, que les cambian el estado.',
    expected: `Hugo Mora debe la mensualidad de este mes: hoy es día ${now.getDate()}, así que dice ${todayLate.text} (${todayLate.color}). ` +
      'Bruno Díaz debe una mensualidad vencida de un mes anterior: Suspendido (Adeudo), pero sigue activo. Elena Soto tiene una transferencia sin conciliar: Pendiente Validar, en cian.',
  });

  practicePatient(17, 'PRUEBA Tomás Ruiz', 'FISIOTERAPIA A DOMICILIO', 1, 'A');
  cases.push({
    id: 'C20', role: 'Staff', situation: 'Fisioterapia a domicilio: restar una sesión', patient: 'PRUEBA Tomás Ruiz',
    steps: 'Pacientes → botón azul de sesiones de PRUEBA Tomás Ruiz → Comprar sesiones: cantidad 1 → Comprar y cobrar → Efectivo → Guardar Pago. Luego botón azul → Registrar sesión → Confirmar. Comparar con el historial de PRUEBA Irene Vega (caso C09).',
    expected: 'En el historial de Tomás Ruiz la sesión restada dice «Imposibilidad de Pago»; en el de Irene Vega (Fisioterapia) sigue diciendo «Sesión tomada».',
  });

  // ---------- Administracion ----------

  const olga = practicePatient(14, 'PRUEBA Olga Ramos', 'COGNICIÓN Y COMUNICACIÓN', 1, 'A');
  const olgaCharge = addMonthly(olga, prev, 'PENDING');
  const olgaTotals = expectedTotals(olga, [olgaCharge.id]);
  const olgaWaived = expectedTotals(olga, [olgaCharge.id], { waive: true });
  cases.push({
    id: 'A01', role: 'Administrador', situation: 'Perdonar la mora', patient: 'PRUEBA Olga Ramos',
    steps: 'Cobrar → botón para perdonar la mora del cargo → Efectivo → Guardar Pago.',
    expected: `Sin perdonar: ${money(olgaTotals.finalAmountPaid)}. Con la mora perdonada: ${money(olgaWaived.finalAmountPaid)} (se perdonan ${money(olgaWaived.lateFeeWaived)}).`,
  });

  const luis = practicePatient(15, 'PRUEBA Luis Ortega', 'LOGOFONIATRÍA', 1, 'A');
  const luisCharge = addMonthly(luis, current, 'PAID');
  rowOf(luisCharge.id).dueDate = dueOf(next.year, next.month);
  addPayment(luis, yesterday, 'CASH', [luisCharge]);
  cases.push({
    id: 'A02', role: 'Administrador', situation: 'Anular un pago cobrado a la persona equivocada', patient: 'PRUEBA Luis Ortega',
    steps: 'Cobranza → reloj de PRUEBA Luis Ortega → Anular Pago → confirmar con Anular pago.',
    expected: `El pago queda anulado, la mensualidad de ${money(luis.agreedPrice)} vuelve a pendiente y el pago ya no suma en el Reporte de Ingresos.`,
  });

  cases.push({
    id: 'A03', role: 'Administrador', situation: 'Ajustar el saldo de sesiones', patient: 'PRUEBA Irene Vega',
    steps: 'Pacientes → sesiones de PRUEBA Irene Vega → Ajustar saldo +2 con motivo "Saldo inicial de práctica".',
    expected: 'El saldo sube en 2 y el ajuste aparece en el historial con el motivo y tu nombre. Sin motivo no deja guardar.',
  });

  cases.push({
    id: 'A04', role: 'Administrador', situation: 'Beca al 100%', patient: 'PRUEBA Javier Ríos',
    steps: 'Cobranza → lápiz de PRUEBA Javier Ríos → Precio Especial Pactado 0 → Guardar Cambios.',
    expected: 'Se guarda. A partir del mes siguiente el sistema no le genera mensualidades.',
  });

  cases.push({
    id: 'A05', role: 'Administrador', situation: 'Usuario de práctica: alta, contraseña nueva, bloqueo y desbloqueo', patient: null,
    steps: 'Configuración → Cuentas de Personal → crear "practica-recepcion" (rol Staff). En otra ventana, entrar con contraseña mala 5 veces → desbloquear → ponerle contraseña nueva → desactivarlo.',
    expected: 'Al 5.º intento la cuenta queda Bloqueado hasta HH:MM; Desbloquear la libera; con la contraseña nueva se cierran sus sesiones abiertas; desactivado ya no entra.',
  });

  cases.push({
    id: 'A06', role: 'Administrador', situation: 'Servicio de práctica con tarifa e inscripción propia', patient: null,
    steps: 'Configuración → Catálogo de Tarifas → Nuevo Servicio "PRUEBA SERVICIO" → Agregar Tarifa 1x, horario A, $1,000 → marcar Sin mora → Inscripción $0 → luego borrar la tarifa.',
    expected: 'El servicio aparece en la lista al dar de alta pacientes; con la tarifa borrada ya no se puede elegir. No toques las tarifas ni las Reglas Operativas reales.',
  });

  cases.push({
    id: 'A07', role: 'Administrador', situation: 'Revisar los reportes', patient: null,
    steps: 'Reportes → Ingresos del mes; luego Área Comercial, Bajas, Clientes Atrasados, Consultas Médicas y Auditoría.',
    expected: 'Los cobros de práctica de hoy aparecen en Ingresos (se borrarán al final); el pago anulado en A02 y la transferencia rechazada en C05 no suman. La consulta del caso C17 sale en Consultas Médicas y la baja del caso C18 en Bajas.',
  });

  // ---------- Contabilidad ----------

  cases.push({
    id: 'K01', role: 'Contabilidad', situation: 'Consultar sin poder cambiar nada', patient: null,
    steps: 'Entrar con la cuenta de Contabilidad y recorrer Cobranza, Pacientes, Conciliación y Reportes.',
    expected: 'No aparecen Cobrar, editar, dar de baja (bote de basura), Consulta Médica, aprobar, guardar la hoja ni Configuración.',
  });

  cases.push({
    id: 'K02', role: 'Contabilidad', situation: 'Exportar la auditoría a Excel', patient: null,
    steps: 'Reportes → Auditoría → mes actual → Exportar CSV → abrir en Excel.',
    expected: 'El archivo abre con acentos correctos y una fila por cargo, incluidos los de los pacientes PRUEBA.',
  });

  return { data, cases };
}
