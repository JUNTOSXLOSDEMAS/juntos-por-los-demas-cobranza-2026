import { Prisma, PrismaClient } from '@prisma/client';
import {
  buildCapacitacion,
  CAP_PREFIX,
  PRACTICE_CONSULTATION_PREFIX,
  PRACTICE_NAME_PREFIX,
  PRACTICE_SERVICE_PREFIX,
  PRACTICE_SHEET,
  PRACTICE_USERNAME_PREFIX,
} from './mock-data/capacitacion';
import { nowInMexico } from '../src/lib/utils/financial-rules';
import { CONSULTATION_PATIENT_ID } from '../src/lib/billing/consultation';

// Pacientes de practica para la capacitacion. Se pueden cargar en la base real: todo lleva el prefijo
// "cap-" en el id o empieza con "PRUEBA" en el nombre, y el borrado quita exactamente eso.
//
//   npx tsx prisma/capacitacion.ts --dry-run                  muestra que cargaria, sin escribir
//   npx tsx prisma/capacitacion.ts                            carga (en una base que no es local pide --confirmar-produccion)
//   npx tsx prisma/capacitacion.ts --resumen [--json]         casos y resultado esperado con los precios de esta base
//   npx tsx prisma/capacitacion.ts --verificar --desde <ISO>  cambios a datos reales desde que empezo la practica
//   npx tsx prisma/capacitacion.ts --revert --desde <ISO>     borra lo de practica (--desde = inicio de la practica,
//                                                             ISO con zona horaria; mas de 14 dias pide --aceptar-desde-antiguo)
//
// Cualquier opcion que no sea de esta lista aborta: una errata (--reverts, --dryrun) no debe terminar cargando datos.
// En una base que no es local, escribir exige --confirmar-produccion=<servidor>, con el servidor que se muestra al iniciar.
//
// No lee .env.local: DATABASE_URL se pasa a mano, para que el destino sea siempre una decision explicita.

const rawArgs = process.argv.slice(2);
const KNOWN_FLAGS = ['--dry-run', '--resumen', '--json', '--verificar', '--revert', '--aceptar-desde-antiguo'];
const KNOWN_VALUES = ['--desde'];
const argValue = (name: string) => {
  const i = rawArgs.indexOf(name);
  return i >= 0 ? rawArgs[i + 1] : undefined;
};
{
  const unknown = rawArgs.filter((a, i) => {
    if (KNOWN_FLAGS.includes(a) || a.startsWith('--confirmar-produccion=')) return false;
    if (KNOWN_VALUES.includes(a)) return false;
    return !(i > 0 && KNOWN_VALUES.includes(rawArgs[i - 1])); // el valor de --desde
  });
  if (unknown.length) {
    console.error(`Opción desconocida: ${unknown.join(' ')}. Opciones: ${[...KNOWN_FLAGS, '--desde <ISO>', '--confirmar-produccion=<servidor>'].join(', ')}`);
    process.exit(2);
  }
}
const args = new Set(rawArgs);
const dryRun = args.has('--dry-run');

// --desde: el inicio de la practica, con zona horaria (la que imprimio la carga, en UTC). Una fecha sin zona se
// leeria en la hora de esta maquina; una muy antigua o futura haria que el borrado alcance mas de lo debido.
const MAX_SINCE_DAYS = 14;
function parseSince(): Date {
  const desde = argValue('--desde');
  if (!desde) throw new Error('Falta --desde con la fecha en que empezó la práctica (la que imprimió la carga).');
  const since = new Date(desde);
  if (Number.isNaN(since.getTime()) || !/(Z|[+-]\d{2}:?\d{2})$/i.test(desde)) {
    throw new Error('--desde debe ser una fecha ISO completa con zona horaria, por ejemplo 2026-11-23T08:00:00Z (la que imprimió la carga).');
  }
  const ageDays = (Date.now() - since.getTime()) / 86_400_000;
  if (ageDays < -0.01) throw new Error('--desde es una fecha futura.');
  if (ageDays > MAX_SINCE_DAYS && !args.has('--aceptar-desde-antiguo')) {
    throw new Error(`--desde es de hace ${Math.floor(ageDays)} días: la práctica no suele durar más de ${MAX_SINCE_DAYS}. Una fecha vieja alcanza más registros de los debidos. Si es correcta, agrega --aceptar-desde-antiguo.`);
  }
  console.log(`Desde: ${since.toISOString()}  (${since.toLocaleString('es-MX', { timeZone: 'America/Mexico_City' })}, hora de la Ciudad de México)\n`);
  return since;
}
const confirmation = rawArgs.find(a => a.startsWith('--confirmar-produccion='))?.split('=')[1];

const url = process.env.DATABASE_URL ?? '';
let host = '';
try {
  host = new URL(url).hostname;
} catch {
  /* se reporta abajo */
}
// un host= en la cadena (o varios servidores) podria cambiar el destino real: no se acepta
const hasHostOverride = /[?&]host=/i.test(url) || /@[^/]*,/.test(url);
const isLocal = !hasHostOverride && (host === 'localhost' || host === '127.0.0.1');
const prisma = new PrismaClient({ datasources: { db: { url } } });

// cliente de la base o de una transaccion: la lectura de las consultas se repite dentro del borrado
type Db = Prisma.TransactionClient;

// consultas medicas de practica con sus pagos.
//  - paymentIds: pagos que cubren SOLO consultas de practica; se borran completos.
//  - mixedPaymentIds: pagos vigentes que cubren una consulta de practica junto con otro cargo (una consulta real, por
//    ejemplo). Borrarlos se llevaria dinero real: el borrado se niega hasta que se anulen.
//  - Un pago mixto ya ANULADO no bloquea: se conserva con su historial y solo se le quita la asignacion al cargo de
//    practica (el borrado de PaymentCharge filtra por chargeId). Sin esto, anular el pago no destrabaria nunca el borrado.
async function practiceConsultations(since: Date | null, db: Db = prisma) {
  if (!since) return { charges: [], paymentIds: [] as string[], mixedPaymentIds: [] as string[], cancelledMixedIds: [] as string[] };
  const charges = await db.charge.findMany({
    where: {
      patientId: CONSULTATION_PATIENT_ID,
      concept: { startsWith: PRACTICE_CONSULTATION_PREFIX, mode: 'insensitive' },
      createdAt: { gte: since },
    },
    select: { id: true, concept: true, baseAmount: true, status: true },
    orderBy: { createdAt: 'asc' },
  });
  const chargeIds = charges.map(c => c.id);
  const allocations = await db.paymentCharge.findMany({ where: { chargeId: { in: chargeIds } }, select: { paymentId: true } });
  const touched = [...new Set(allocations.map(a => a.paymentId))];
  // pagos que ademas cubren algo fuera de las consultas de practica
  const outside = await db.paymentCharge.findMany({
    where: { paymentId: { in: touched }, chargeId: { notIn: chargeIds } },
    select: { paymentId: true, payment: { select: { status: true } } },
  });
  const mixedAll = new Set(outside.map(o => o.paymentId));
  const mixedLive = new Set(outside.filter(o => o.payment.status !== 'CANCELLED').map(o => o.paymentId));
  return {
    charges,
    paymentIds: touched.filter(id => !mixedAll.has(id)),
    mixedPaymentIds: [...mixedLive],
    cancelledMixedIds: [...mixedAll].filter(id => !mixedLive.has(id)),
  };
}

// todo lo de practica: lo cargado por este script (cap-) y, si se da --desde, lo que el personal creo con el
// prefijo PRUEBA a partir de esa fecha. Un paciente "Prueba ..." anterior (de cuando se probo el sistema) puede
// tener pagos reales: sin la fecha de inicio nunca se borra.
async function practiceScope(since: Date | null) {
  const patients = await prisma.patient.findMany({
    where: {
      OR: [
        { id: { startsWith: CAP_PREFIX } },
        ...(since ? [{ fullName: { startsWith: PRACTICE_NAME_PREFIX, mode: 'insensitive' as const }, createdAt: { gte: since } }] : []),
      ],
    },
    select: { id: true, fullName: true },
  });
  // el paciente fijo de las consultas es real (lo crea el SQL 011): nunca se borra, aunque su nombre coincidiera
  const ids = patients.map(p => p.id).filter(id => id !== CONSULTATION_PATIENT_ID);

  // consultas medicas de practica: cargos al paciente fijo cuyo concepto lleva un nombre PRUEBA. Solo con --desde,
  // y solo los creados desde entonces, para no llevarse una consulta real que un dia tuviera un nombre parecido
  const consultation = await practiceConsultations(since);
  const consultIds = consultation.charges.map(c => c.id);
  const consultPaymentIds = consultation.paymentIds;

  return {
    patients,
    ids,
    consultation,
    sessionMovement: { patientId: { in: ids } },
    paymentCharge: {
      OR: [
        { payment: { patientId: { in: ids } } },
        { charge: { patientId: { in: ids } } },
        { chargeId: { in: consultIds } },
        { paymentId: { in: consultPaymentIds } },
      ],
    },
    payment: { OR: [{ patientId: { in: ids } }, { id: { in: consultPaymentIds } }] },
    charge: { OR: [{ patientId: { in: ids } }, { id: { in: consultIds } }] },
    patientService: { patientId: { in: ids } },
    patient: { id: { in: ids } },
    servicePrice: { service: { name: { startsWith: PRACTICE_SERVICE_PREFIX, mode: 'insensitive' as const } } },
    service: { name: { startsWith: PRACTICE_SERVICE_PREFIX, mode: 'insensitive' as const } },
    user: { username: { startsWith: PRACTICE_USERNAME_PREFIX, mode: 'insensitive' as const }, ...(since ? { createdAt: { gte: since } } : {}) },
    sheet: { periodYear: PRACTICE_SHEET.year, periodMonth: PRACTICE_SHEET.month },
  };
}

type Scope = Awaited<ReturnType<typeof practiceScope>>;

async function counts(scope: Scope) {
  const [sessionMovements, paymentCharges, payments, charges, patientServices, servicePrices, services, users, sheets] =
    await Promise.all([
      prisma.sessionMovement.count({ where: scope.sessionMovement }),
      prisma.paymentCharge.count({ where: scope.paymentCharge }),
      prisma.payment.count({ where: scope.payment }),
      prisma.charge.count({ where: scope.charge }),
      prisma.patientService.count({ where: scope.patientService }),
      prisma.servicePrice.count({ where: scope.servicePrice }),
      prisma.service.count({ where: scope.service }),
      prisma.user.count({ where: scope.user }),
      prisma.reconciliationSheet.count({ where: scope.sheet }),
    ]);
  return { patients: scope.ids.length, patientServices, charges, payments, paymentCharges, sessionMovements, services, servicePrices, users, sheets, consultations: scope.consultation.charges.length };
}

function printCounts(title: string, c: Record<string, number>) {
  console.log(`${title}
  pacientes PRUEBA:      ${c.patients}
  servicios asignados:   ${c.patientServices}
  cargos:                ${c.charges}
  pagos:                 ${c.payments}
  pagos por cargo:       ${c.paymentCharges}
  mov. de sesiones:      ${c.sessionMovements}
  servicios PRUEBA:      ${c.services ?? 0}
  tarifas PRUEBA:        ${c.servicePrices ?? 0}
  usuarios practica*:    ${c.users ?? 0}
  hoja CRM de practica:  ${c.sheets ?? 0}
  consultas PRUEBA:      ${c.consultations ?? 0}  (ya cuentan dentro de cargos y pagos)`);
}

// orden que respeta las llaves foraneas
function deleteOps(scope: Scope, db: Db = prisma) {
  return [
    db.sessionMovement.deleteMany({ where: scope.sessionMovement }),
    db.paymentCharge.deleteMany({ where: scope.paymentCharge }),
    db.payment.deleteMany({ where: scope.payment }),
    db.charge.deleteMany({ where: scope.charge }),
    db.patientService.deleteMany({ where: scope.patientService }),
    db.patient.deleteMany({ where: scope.patient }),
    db.servicePrice.deleteMany({ where: scope.servicePrice }),
    db.service.deleteMany({ where: scope.service }),
    db.user.deleteMany({ where: scope.user }),
    db.reconciliationSheet.deleteMany({ where: scope.sheet }),
  ];
}

function requireWriteAllowed() {
  if (dryRun || isLocal) return;
  if (confirmation !== host) {
    throw new Error(`La base ${host || '(sin DATABASE_URL)'} no es local. Para escribir en ella agrega --confirmar-produccion=${host} (el servidor exacto; corre antes --dry-run).`);
  }
}

async function catalogAndSettings() {
  const [services, settings, admin] = await Promise.all([
    prisma.service.findMany({ include: { prices: { where: { isActive: true } } } }),
    prisma.systemSettings.findFirst(),
    prisma.user.findFirst({ where: { role: { in: ['DIRECCION', 'SISTEMAS', 'ADMIN'] }, isActive: true }, orderBy: { createdAt: 'asc' } }),
  ]);
  if (services.length === 0) throw new Error('No hay servicios en el catálogo.');
  return {
    catalog: {
      services,
      holidays: settings?.holidays ?? [],
      daysBeforeLateFee: settings?.daysBeforeLateFee ?? 5,
      lateFeePercentage: settings?.lateFeePercentage ?? 0.1,
      quarterlyDiscount: settings?.quarterlyDiscount ?? 0.1,
      inscriptionFee: settings?.inscriptionFee ?? 1700,
    },
    recordedBy: admin?.name ?? 'Sistema',
  };
}

async function runLoad() {
  requireWriteAllowed();
  const { catalog, recordedBy } = await catalogAndSettings();
  const { data, cases } = buildCapacitacion(nowInMexico(), catalog, recordedBy);

  const sheet = await prisma.reconciliationSheet.findFirst({ where: { periodYear: PRACTICE_SHEET.year, periodMonth: PRACTICE_SHEET.month } });
  if (sheet) {
    throw new Error(`Ya existe una hoja del CRM de ${PRACTICE_SHEET.month}/${PRACTICE_SHEET.year}. No se carga para no mezclarla con la práctica: revísala antes.`);
  }

  printCounts('Se cargarían:', {
    patients: data.patients.length,
    patientServices: data.patientServices.length,
    charges: data.charges.length,
    payments: data.payments.length,
    paymentCharges: data.paymentCharges.length,
    sessionMovements: data.sessionMovements.length,
  });
  console.log(`  casos de práctica:     ${cases.length}`);
  if (dryRun) {
    console.log('\n--dry-run: no se escribió nada.');
    return;
  }

  // solo se reemplaza lo cargado antes por este script (cap-); lo que el personal haya creado se queda
  const ids = (await prisma.patient.findMany({ where: { id: { startsWith: CAP_PREFIX } }, select: { id: true } })).map(p => p.id);
  const started = new Date();
  await prisma.$transaction([
    prisma.sessionMovement.deleteMany({ where: { patientId: { in: ids } } }),
    prisma.paymentCharge.deleteMany({ where: { OR: [{ payment: { patientId: { in: ids } } }, { charge: { patientId: { in: ids } } }] } }),
    prisma.payment.deleteMany({ where: { patientId: { in: ids } } }),
    prisma.charge.deleteMany({ where: { patientId: { in: ids } } }),
    prisma.patientService.deleteMany({ where: { patientId: { in: ids } } }),
    prisma.patient.deleteMany({ where: { id: { in: ids } } }),
    prisma.patient.createMany({ data: data.patients }),
    prisma.patientService.createMany({ data: data.patientServices }),
    prisma.charge.createMany({ data: data.charges }),
    prisma.payment.createMany({ data: data.payments }),
    prisma.paymentCharge.createMany({ data: data.paymentCharges }),
    prisma.sessionMovement.createMany({ data: data.sessionMovements }),
  ]);
  printCounts('\nCargado. Ahora hay de práctica:', await counts(await practiceScope(null)));
  console.log(`\nInicio de la práctica: ${started.toISOString()}  (para --verificar --desde)`);
}

async function runRevert() {
  // sin --desde solo se borrarian los pacientes cap-, y los PRUEBA que creo el personal se quedarian
  const since = parseSince();
  const scope = await practiceScope(since);
  const before = await counts(scope);
  printCounts('Datos de práctica encontrados:', before);

  // lo que se va a borrar, con nombre: quien revisa el simulacro ve exactamente que se lleva
  const detalle = await prisma.patient.findMany({
    where: { id: { in: scope.ids } },
    select: { fullName: true, folio: true, payments: { where: { status: { not: 'CANCELLED' } }, select: { finalAmountPaid: true } } },
    orderBy: { fullName: 'asc' },
  });
  console.log('\nPacientes que se borran (nombre, folio, pagos vigentes y suma):');
  for (const p of detalle) {
    const total = p.payments.reduce((acc, x) => acc + x.finalAmountPaid, 0);
    console.log(`  ${p.fullName}  ${p.folio ?? ''}  ${p.payments.length} pago(s)  $${total.toFixed(2)}`);
  }
  const usuarios = await prisma.user.findMany({ where: scope.user, select: { username: true, role: true, isActive: true } });
  // consultas medicas de practica: cargos al paciente fijo real; se listan una por una porque son dinero
  if (scope.consultation.charges.length > 0) {
    console.log('\nConsultas médicas de práctica que se borran (concepto, monto y estado; son cargos de «Juntos por un Caminar»):');
    for (const c of scope.consultation.charges) console.log(`  ${c.concept}  $${c.baseAmount.toFixed(2)}  ${c.status}`);
    console.log(`  Pagos que se borran junto con ellas: ${scope.consultation.paymentIds.length}`);
    if (scope.consultation.cancelledMixedIds.length > 0) {
      console.log(
        `  ${scope.consultation.cancelledMixedIds.length} pago(s) ANULADO(s) cubrían una consulta de práctica junto con otro cargo: ` +
        'se conservan con su historial y solo se les quita la asignación a la consulta de práctica.'
      );
    }
  }
  // un pago que cubre una consulta de practica y ademas otro cargo (una consulta real) no se puede borrar sin llevarse dinero real
  if (scope.consultation.mixedPaymentIds.length > 0) {
    throw new Error(
      `${scope.consultation.mixedPaymentIds.length} pago(s) vigentes cubren una consulta de práctica junto con otro cargo (una consulta real, por ejemplo). ` +
      'Borrarlos se llevaría dinero real. Anula ese pago desde el historial de «Juntos por un Caminar» (el pago anulado se conserva y deja de bloquear) y vuelve a correr --revert.'
    );
  }
  console.log(`\nUsuarios que se borran: ${usuarios.map(u => `${u.username} (${u.role})`).join(', ') || 'ninguno'}`);
  const servicios = await prisma.service.findMany({ where: scope.service, select: { name: true } });
  console.log(`Servicios que se borran: ${servicios.map(s => s.name).join(', ') || 'ninguno'}`);
  const hoja = await prisma.reconciliationSheet.findFirst({ where: scope.sheet, select: { rows: true, updatedBy: true } });
  if (hoja) console.log(`Hoja del CRM de práctica (${PRACTICE_SHEET.month}/${PRACTICE_SHEET.year}): ${Array.isArray(hoja.rows) ? hoja.rows.length : 0} fila(s), guardada por ${hoja.updatedBy}`);

  // una cuenta que administra la configuracion no se borra por un prefijo: si alguien la creo
  // "practica-..." se revisa a mano (ADMIN es el rol anterior a la matriz de permisos)
  if (usuarios.some(u => ['DIRECCION', 'SISTEMAS', 'ADMIN'].includes(u.role))) {
    throw new Error('Uno de los usuarios que se borrarían es de Dirección o Sistemas. Revísalo y, si de verdad es de práctica, cámbiale el rol antes de borrar.');
  }

  // un paciente real asignado a un servicio PRUEBA impediria borrar el servicio: se avisa antes
  const realOnPracticeService = await prisma.patientService.count({
    where: { service: scope.service, patientId: { notIn: scope.ids } },
  });
  if (realOnPracticeService > 0) {
    throw new Error(`${realOnPracticeService} paciente(s) que NO son de práctica tienen asignado un servicio PRUEBA. Cámbialos de servicio antes de borrar.`);
  }

  if (dryRun) {
    console.log('\n--dry-run: no se borró nada.');
    return;
  }
  requireWriteAllowed();
  // las consultas y sus pagos se leyeron arriba, fuera de esta transaccion: si alguien cobro mientras tanto, el
  // borrado dejaria un pago real descuadrado. Se vuelven a leer dentro, con aislamiento serializable, y si algo
  // cambio no se borra nada
  const sameIds = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join('|') === [...b].sort().join('|');
  await prisma.$transaction(
    async (tx) => {
      const fresh = await practiceConsultations(since, tx);
      const changed =
        fresh.mixedPaymentIds.length > 0 ||
        !sameIds(fresh.charges.map(c => c.id), scope.consultation.charges.map(c => c.id)) ||
        !sameIds(fresh.paymentIds, scope.consultation.paymentIds);
      if (changed) throw new Error('Las consultas de práctica cambiaron mientras se preparaba el borrado (alguien cobró). No se borró nada: vuelve a correr --revert --dry-run y luego --revert.');
      for (const op of deleteOps(scope, tx)) await op;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10_000, timeout: 60_000 }
  );
  printCounts('\nDespués de borrar:', await counts(await practiceScope(since)));
  console.log('\nListo. Los datos reales no se tocaron.');
}

async function runResumen() {
  const { catalog, recordedBy } = await catalogAndSettings();
  const { cases } = buildCapacitacion(nowInMexico(), catalog, recordedBy);
  if (args.has('--json')) {
    console.log(JSON.stringify(cases, null, 2));
    return;
  }
  for (const c of cases) {
    console.log(`\n${c.id} · ${c.role} · ${c.situation}${c.patient ? ` · ${c.patient}` : ''}\n  Qué hacer: ${c.steps}\n  Esperado:  ${c.expected}`);
  }
}

// cambios a datos REALES desde que empezo la practica: sirve para revisar que nadie toco un paciente
// real por error. Incluye el trabajo real del dia, asi que es una lista para revisar, no una alarma.
async function runVerificar() {
  const since = parseSince();
  const scope = await practiceScope(since);
  const notPractice = { notIn: scope.ids };
  // las consultas de practica son del paciente fijo pero ya son de practica: no se listan como cambios reales
  const notPracticeCharge = { notIn: scope.consultation.charges.map(c => c.id) };
  const notPracticePayment = { notIn: scope.consultation.paymentIds };

  const [patients, payments, charges] = await Promise.all([
    prisma.patient.findMany({ where: { id: notPractice, updatedAt: { gte: since } }, select: { fullName: true, status: true, updatedAt: true }, orderBy: { updatedAt: 'desc' }, take: 50 }),
    prisma.payment.findMany({ where: { patientId: notPractice, id: notPracticePayment, createdAt: { gte: since } }, select: { id: true, receiptNumber: true, finalAmountPaid: true, recordedBy: true, status: true, createdAt: true, patient: { select: { fullName: true } } }, orderBy: { createdAt: 'desc' }, take: 50 }),
    prisma.charge.findMany({ where: { patientId: notPractice, id: notPracticeCharge, updatedAt: { gte: since }, OR: [{ status: 'CANCELLED' }, { concept: { not: null } }] }, select: { patientId: true, concept: true, status: true, baseAmount: true, updatedAt: true, patient: { select: { fullName: true } } }, orderBy: { updatedAt: 'desc' }, take: 50 }),
  ]);

  console.log(`Cambios a pacientes reales desde ${since.toISOString()}:\n`);
  console.log(`Pacientes modificados (${patients.length}):`);
  for (const p of patients) console.log(`  ${p.updatedAt.toISOString()}  ${p.fullName}  →  ${p.status}`);
  console.log(`\nPagos registrados (${payments.length}):`);
  for (const p of payments) {
    // un pago que cubre una consulta de practica junto con otra real lleva dinero real: no se oculta, se marca
    const mixto = scope.consultation.mixedPaymentIds.includes(p.id) ? '  ← MIXTO: cubre una consulta de práctica junto con otro cargo' : '';
    console.log(`  ${p.createdAt.toISOString()}  ${p.receiptNumber ?? ''}  ${p.patient?.fullName ?? ''}  $${p.finalAmountPaid}  ${p.status}  por ${p.recordedBy}${mixto}`);
  }
  console.log(`\nCargos extra o cancelados (${charges.length}):`);
  for (const c of charges) {
    // el concepto de una consulta lleva el nombre de la persona atendida (dato de salud): esta lista se comparte, no se imprime
    const concepto = c.patientId === CONSULTATION_PATIENT_ID ? 'Consulta médica (nombre omitido)' : c.concept ?? 'mensualidad';
    console.log(`  ${c.updatedAt.toISOString()}  ${c.patient.fullName}  ${concepto}  $${c.baseAmount}  ${c.status}`);
  }
  // lo que no cuelga de un paciente: pagos sin paciente (cobro rapido antiguo), gastos y padrinos
  const [sinPaciente, gastos, padrinos] = await Promise.all([
    prisma.payment.count({ where: { patientId: null, createdAt: { gte: since } } }),
    prisma.expense.count({ where: { createdAt: { gte: since } } }),
    prisma.sponsor.count({ where: { updatedAt: { gte: since } } }),
  ]);
  console.log(`\nPagos sin paciente: ${sinPaciente}. Gastos: ${gastos}. Padrinos modificados: ${padrinos}. (Deben ser 0: la práctica no los usa.)`);
  console.log('\nRevisa con quien practicó que cada cambio sea trabajo real. Los cambios a Reglas Operativas y tarifas no dejan fecha: revísalos en Configuración.');
}

async function main() {
  console.log(`Base de datos: ${host || '(DATABASE_URL vacía o inválida)'}${isLocal ? ' (local)' : ''}\n`);
  if (!host) throw new Error('Pasa DATABASE_URL de forma explícita.');
  if (args.has('--resumen')) await runResumen();
  else if (args.has('--verificar')) await runVerificar();
  else if (args.has('--revert')) await runRevert();
  else await runLoad();
}

main()
  .catch((e) => {
    console.error('\n' + (e instanceof Error ? e.message : e));
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
