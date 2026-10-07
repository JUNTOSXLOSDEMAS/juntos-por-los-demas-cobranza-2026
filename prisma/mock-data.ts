import { PrismaClient } from '@prisma/client';
import { buildMockData, MOCK_PREFIX } from './mock-data/build';
import { nowInMexico } from '../src/lib/utils/financial-rules';

// Carga o quita datos de prueba (pacientes ficticios con cargos y pagos).
//   npx tsx prisma/mock-data.ts               carga los datos (antes quita los anteriores)
//   npx tsx prisma/mock-data.ts --dry-run     muestra que haria, sin escribir
//   npx tsx prisma/mock-data.ts --revert      quita los datos de prueba
//   npx tsx prisma/mock-data.ts --revert --dry-run
//   --force  permite cargar aunque ya existan pacientes reales
// Todo lo de prueba lleva el prefijo "mock-" en el id y folios MOCK-xxx.

try {
  process.loadEnvFile('.env.local');
} catch {
  // si no existe .env.local se usan las variables que ya esten en el entorno
}

const args = new Set(process.argv.slice(2));
const revert = args.has('--revert');
const dryRun = args.has('--dry-run');
const force = args.has('--force');

const prisma = new PrismaClient();
const pre = { startsWith: MOCK_PREFIX };

// filtros que cubren lo marcado como mock y todo lo que cuelgue de un paciente mock
// (cobros hechos a mano o mensualidades que genero el cron despues)
async function mockScope() {
  const patientIds = (await prisma.patient.findMany({ where: { id: pre }, select: { id: true } })).map(p => p.id);
  return {
    paymentCharge: {
      OR: [
        { id: pre },
        { paymentId: pre },
        { chargeId: pre },
        { payment: { patientId: { in: patientIds } } },
        { charge: { patientId: { in: patientIds } } },
      ],
    },
    payment: { OR: [{ id: pre }, { patientId: { in: patientIds } }] },
    charge: { OR: [{ id: pre }, { patientId: { in: patientIds } }] },
    patientService: { OR: [{ id: pre }, { patientId: { in: patientIds } }] },
    patient: { id: pre },
  };
}

type Scope = Awaited<ReturnType<typeof mockScope>>;

async function countMock(scope: Scope) {
  const [patients, patientServices, charges, payments, paymentCharges] = await Promise.all([
    prisma.patient.count({ where: scope.patient }),
    prisma.patientService.count({ where: scope.patientService }),
    prisma.charge.count({ where: scope.charge }),
    prisma.payment.count({ where: scope.payment }),
    prisma.paymentCharge.count({ where: scope.paymentCharge }),
  ]);
  return { patients, patientServices, charges, payments, paymentCharges };
}

function printCounts(title: string, c: Record<string, number>) {
  console.log(`${title}
  pacientes:           ${c.patients}
  servicios asignados: ${c.patientServices}
  cargos:              ${c.charges}
  pagos:               ${c.payments}
  pagos por cargo:     ${c.paymentCharges}`);
}

// el orden respeta las llaves foraneas: primero lo que depende de otras tablas
function deleteOps(scope: Scope) {
  return [
    prisma.paymentCharge.deleteMany({ where: scope.paymentCharge }),
    prisma.payment.deleteMany({ where: scope.payment }),
    prisma.charge.deleteMany({ where: scope.charge }),
    prisma.patientService.deleteMany({ where: scope.patientService }),
    prisma.patient.deleteMany({ where: scope.patient }),
  ];
}

function databaseHost() {
  try {
    return new URL(process.env.DATABASE_URL ?? '').host || '(desconocido)';
  } catch {
    return '(DATABASE_URL no es una URL valida)';
  }
}

async function runRevert() {
  const scope = await mockScope();
  const before = await countMock(scope);
  printCounts('Datos de prueba encontrados:', before);
  if (before.patients + before.payments + before.charges === 0) {
    console.log('\nNo hay datos de prueba que quitar.');
    return;
  }
  if (dryRun) {
    console.log('\n--dry-run: no se borro nada.');
    return;
  }
  await prisma.$transaction(deleteOps(scope));
  const after = await countMock(await mockScope());
  printCounts('\nDespues de quitar:', after);
  console.log('\nListo. Los datos reales, el catalogo y los usuarios no se tocaron.');
}

async function runLoad() {
  const realPatients = await prisma.patient.count({ where: { NOT: { id: pre } } });
  console.log(`Pacientes reales en la base: ${realPatients}`);
  if (realPatients > 0 && !force) {
    throw new Error(
      'Ya hay pacientes reales. No se cargan datos de prueba para no mezclarlos. Usa --force si de verdad quieres hacerlo.'
    );
  }

  const [services, settings, admin] = await Promise.all([
    prisma.service.findMany({ include: { prices: { where: { isActive: true } } } }),
    prisma.systemSettings.findFirst(),
    prisma.user.findFirst({ where: { role: 'ADMIN', isActive: true }, orderBy: { createdAt: 'asc' } }),
  ]);
  if (services.length === 0) throw new Error('No hay servicios en el catalogo. Corre primero el seed.');

  const data = buildMockData(
    nowInMexico(),
    {
      services,
      holidays: settings?.holidays ?? [],
      daysBeforeLateFee: settings?.daysBeforeLateFee ?? 5,
      lateFeePercentage: settings?.lateFeePercentage ?? 0.1,
      quarterlyDiscount: settings?.quarterlyDiscount ?? 0.1,
      inscriptionFee: settings?.inscriptionFee ?? 1700,
    },
    admin?.name ?? 'Sistema'
  );

  printCounts('Se cargarian:', {
    patients: data.patients.length,
    patientServices: data.patientServices.length,
    charges: data.charges.length,
    payments: data.payments.length,
    paymentCharges: data.paymentCharges.length,
  });
  if (dryRun) {
    console.log('\n--dry-run: no se escribio nada.');
    return;
  }

  // primero quita lo anterior para poder repetir la carga con fechas frescas
  await prisma.$transaction([
    ...deleteOps(await mockScope()),
    prisma.patient.createMany({ data: data.patients }),
    prisma.patientService.createMany({ data: data.patientServices }),
    prisma.charge.createMany({ data: data.charges }),
    prisma.payment.createMany({ data: data.payments }),
    prisma.paymentCharge.createMany({ data: data.paymentCharges }),
  ]);
  console.log('\nListo. Los datos de prueba se ven con folio MOCK-001 en adelante.');
  console.log('Para quitarlos: npx tsx prisma/mock-data.ts --revert');
}

async function main() {
  console.log(`Base de datos: ${databaseHost()}\n`);
  if (revert) await runRevert();
  else await runLoad();
}

main()
  .catch(e => {
    console.error('\n' + (e instanceof Error ? e.message : e));
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
