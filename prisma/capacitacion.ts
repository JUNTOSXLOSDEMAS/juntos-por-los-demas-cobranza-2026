import { PrismaClient } from '@prisma/client';
import {
  buildCapacitacion,
  CAP_PREFIX,
  PRACTICE_NAME_PREFIX,
  PRACTICE_SERVICE_PREFIX,
  PRACTICE_SHEET,
  PRACTICE_USERNAME_PREFIX,
} from './mock-data/capacitacion';
import { nowInMexico } from '../src/lib/utils/financial-rules';

// Pacientes de practica para la capacitacion. Se pueden cargar en la base real: todo lleva el prefijo
// "cap-" en el id o empieza con "PRUEBA" en el nombre, y el borrado quita exactamente eso.
//
//   npx tsx prisma/capacitacion.ts --dry-run                  muestra que cargaria, sin escribir
//   npx tsx prisma/capacitacion.ts                            carga (en una base que no es local pide --confirmar-produccion)
//   npx tsx prisma/capacitacion.ts --resumen [--json]         casos y resultado esperado con los precios de esta base
//   npx tsx prisma/capacitacion.ts --verificar --desde <ISO>  cambios a datos reales desde que empezo la practica
//   npx tsx prisma/capacitacion.ts --revert [--dry-run]       borra todo lo de practica
//
// No lee .env.local: DATABASE_URL se pasa a mano, para que el destino sea siempre una decision explicita.

const args = new Set(process.argv.slice(2));
const argValue = (name: string) => {
  const list = process.argv.slice(2);
  const i = list.indexOf(name);
  return i >= 0 ? list[i + 1] : undefined;
};
const dryRun = args.has('--dry-run');
const confirmed = args.has('--confirmar-produccion');

const url = process.env.DATABASE_URL ?? '';
let host = '';
try {
  host = new URL(url).hostname;
} catch {
  /* se reporta abajo */
}
const isLocal = host === 'localhost' || host === '127.0.0.1';
const prisma = new PrismaClient({ datasources: { db: { url } } });

// todo lo de practica: lo cargado por este script y lo que el personal cree con el prefijo
async function practiceScope() {
  const patients = await prisma.patient.findMany({
    where: {
      OR: [
        { id: { startsWith: CAP_PREFIX } },
        { fullName: { startsWith: PRACTICE_NAME_PREFIX, mode: 'insensitive' } },
      ],
    },
    select: { id: true, fullName: true },
  });
  const ids = patients.map(p => p.id);
  return {
    patients,
    ids,
    sessionMovement: { patientId: { in: ids } },
    paymentCharge: { OR: [{ payment: { patientId: { in: ids } } }, { charge: { patientId: { in: ids } } }] },
    payment: { patientId: { in: ids } },
    charge: { patientId: { in: ids } },
    patientService: { patientId: { in: ids } },
    patient: { id: { in: ids } },
    servicePrice: { service: { name: { startsWith: PRACTICE_SERVICE_PREFIX, mode: 'insensitive' as const } } },
    service: { name: { startsWith: PRACTICE_SERVICE_PREFIX, mode: 'insensitive' as const } },
    user: { username: { startsWith: PRACTICE_USERNAME_PREFIX, mode: 'insensitive' as const } },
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
  return { patients: scope.ids.length, patientServices, charges, payments, paymentCharges, sessionMovements, services, servicePrices, users, sheets };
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
  hoja CRM de practica:  ${c.sheets ?? 0}`);
}

// orden que respeta las llaves foraneas
function deleteOps(scope: Scope) {
  return [
    prisma.sessionMovement.deleteMany({ where: scope.sessionMovement }),
    prisma.paymentCharge.deleteMany({ where: scope.paymentCharge }),
    prisma.payment.deleteMany({ where: scope.payment }),
    prisma.charge.deleteMany({ where: scope.charge }),
    prisma.patientService.deleteMany({ where: scope.patientService }),
    prisma.patient.deleteMany({ where: scope.patient }),
    prisma.servicePrice.deleteMany({ where: scope.servicePrice }),
    prisma.service.deleteMany({ where: scope.service }),
    prisma.user.deleteMany({ where: scope.user }),
    prisma.reconciliationSheet.deleteMany({ where: scope.sheet }),
  ];
}

function requireWriteAllowed() {
  if (dryRun || isLocal) return;
  if (!confirmed) {
    throw new Error(`La base ${host || '(sin DATABASE_URL)'} no es local. Para escribir en ella agrega --confirmar-produccion (corre antes --dry-run).`);
  }
}

async function catalogAndSettings() {
  const [services, settings, admin] = await Promise.all([
    prisma.service.findMany({ include: { prices: { where: { isActive: true } } } }),
    prisma.systemSettings.findFirst(),
    prisma.user.findFirst({ where: { role: 'ADMIN', isActive: true }, orderBy: { createdAt: 'asc' } }),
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
  printCounts('\nCargado. Ahora hay de práctica:', await counts(await practiceScope()));
  console.log(`\nInicio de la práctica: ${started.toISOString()}  (para --verificar --desde)`);
}

async function runRevert() {
  const scope = await practiceScope();
  const before = await counts(scope);
  printCounts('Datos de práctica encontrados:', before);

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
  await prisma.$transaction(deleteOps(scope));
  printCounts('\nDespués de borrar:', await counts(await practiceScope()));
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
  const desde = argValue('--desde');
  const since = desde ? new Date(desde) : null;
  if (!since || Number.isNaN(since.getTime())) throw new Error('Falta --desde con la fecha de inicio de la práctica (ISO), la que imprimió la carga.');
  const scope = await practiceScope();
  const notPractice = { notIn: scope.ids };

  const [patients, payments, charges] = await Promise.all([
    prisma.patient.findMany({ where: { id: notPractice, updatedAt: { gte: since } }, select: { fullName: true, status: true, updatedAt: true }, orderBy: { updatedAt: 'desc' }, take: 50 }),
    prisma.payment.findMany({ where: { patientId: notPractice, createdAt: { gte: since } }, select: { receiptNumber: true, finalAmountPaid: true, recordedBy: true, status: true, createdAt: true, patient: { select: { fullName: true } } }, orderBy: { createdAt: 'desc' }, take: 50 }),
    prisma.charge.findMany({ where: { patientId: notPractice, updatedAt: { gte: since }, OR: [{ status: 'CANCELLED' }, { concept: { not: null } }] }, select: { concept: true, status: true, baseAmount: true, updatedAt: true, patient: { select: { fullName: true } } }, orderBy: { updatedAt: 'desc' }, take: 50 }),
  ]);

  console.log(`Cambios a pacientes reales desde ${since.toISOString()}:\n`);
  console.log(`Pacientes modificados (${patients.length}):`);
  for (const p of patients) console.log(`  ${p.updatedAt.toISOString()}  ${p.fullName}  →  ${p.status}`);
  console.log(`\nPagos registrados (${payments.length}):`);
  for (const p of payments) console.log(`  ${p.createdAt.toISOString()}  ${p.receiptNumber ?? ''}  ${p.patient?.fullName ?? ''}  $${p.finalAmountPaid}  ${p.status}  por ${p.recordedBy}`);
  console.log(`\nCargos extra o cancelados (${charges.length}):`);
  for (const c of charges) console.log(`  ${c.updatedAt.toISOString()}  ${c.patient.fullName}  ${c.concept ?? 'mensualidad'}  $${c.baseAmount}  ${c.status}`);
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
