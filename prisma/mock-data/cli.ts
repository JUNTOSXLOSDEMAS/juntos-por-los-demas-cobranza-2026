import { PrismaClient } from '@prisma/client';
import { MockCatalog, MockData, MOCK_PREFIXES } from './build';
import { nowInMexico } from '../../src/lib/utils/financial-rules';

// Linea de comandos compartida por los lotes de datos de prueba.
//   <comando>                 carga los datos (antes quita los del mismo lote)
//   <comando> --dry-run       muestra que haria, sin escribir
//   <comando> --revert        quita los datos de ese lote
//   <comando> --revert --dry-run
//   --force  permite cargar aunque ya existan pacientes reales

type Lote = {
  label: string; // "lote 1"
  command: string; // "npx tsx prisma/mock-data.ts"
  idPrefix: string; // "mock-"
  build: (now: Date, catalog: MockCatalog, recordedBy: string) => MockData;
};

export async function runMockCli(lote: Lote) {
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
  const pre = { startsWith: lote.idPrefix };

  // filtros que cubren lo marcado como mock y todo lo que cuelgue de un paciente mock del lote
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
      sessionMovement: { OR: [{ id: pre }, { patientId: { in: patientIds } }] },
      patient: { id: pre },
    };
  }

  type Scope = Awaited<ReturnType<typeof mockScope>>;

  async function countMock(scope: Scope) {
    const [patients, patientServices, charges, payments, paymentCharges, sessionMovements] = await Promise.all([
      prisma.patient.count({ where: scope.patient }),
      prisma.patientService.count({ where: scope.patientService }),
      prisma.charge.count({ where: scope.charge }),
      prisma.payment.count({ where: scope.payment }),
      prisma.paymentCharge.count({ where: scope.paymentCharge }),
      prisma.sessionMovement.count({ where: scope.sessionMovement }),
    ]);
    return { patients, patientServices, charges, payments, paymentCharges, sessionMovements };
  }

  function printCounts(title: string, c: Record<string, number>) {
    console.log(`${title}
  pacientes:           ${c.patients}
  servicios asignados: ${c.patientServices}
  cargos:              ${c.charges}
  pagos:               ${c.payments}
  pagos por cargo:     ${c.paymentCharges}
  mov. de sesiones:    ${c.sessionMovements}`);
  }

  // el orden respeta las llaves foraneas: primero lo que depende de otras tablas
  function deleteOps(scope: Scope) {
    return [
      prisma.sessionMovement.deleteMany({ where: scope.sessionMovement }),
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
    printCounts(`Datos de prueba del ${lote.label} encontrados:`, before);
    if (before.patients + before.payments + before.charges + before.sessionMovements === 0) {
      console.log(`\nNo hay datos del ${lote.label} que quitar.`);
      return;
    }
    if (dryRun) {
      console.log('\n--dry-run: no se borro nada.');
      return;
    }
    await prisma.$transaction(deleteOps(scope));
    const after = await countMock(await mockScope());
    printCounts('\nDespues de quitar:', after);
    console.log('\nListo. Los datos reales, el catalogo, los usuarios y los otros lotes no se tocaron.');
  }

  async function runLoad() {
    // real = cualquier paciente que no sea de prueba de ningun lote
    const realPatients = await prisma.patient.count({
      where: { NOT: { OR: MOCK_PREFIXES.map(prefix => ({ id: { startsWith: prefix } })) } },
    });
    console.log(`Pacientes reales en la base: ${realPatients}`);
    if (realPatients > 0 && !force) {
      throw new Error(
        'Ya hay pacientes reales. No se cargan datos de prueba para no mezclarlos. Usa --force si de verdad quieres hacerlo.'
      );
    }

    const [services, settings, admin] = await Promise.all([
      prisma.service.findMany({ include: { prices: { where: { isActive: true } } } }),
      prisma.systemSettings.findFirst(),
      prisma.user.findFirst({ where: { role: { in: ['DIRECCION', 'SISTEMAS', 'ADMIN'] }, isActive: true }, orderBy: { createdAt: 'asc' } }),
    ]);
    if (services.length === 0) throw new Error('No hay servicios en el catalogo. Corre primero el seed.');

    const data = lote.build(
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

    printCounts(`Se cargarian (${lote.label}):`, {
      patients: data.patients.length,
      patientServices: data.patientServices.length,
      charges: data.charges.length,
      payments: data.payments.length,
      paymentCharges: data.paymentCharges.length,
      sessionMovements: data.sessionMovements.length,
    });
    if (dryRun) {
      console.log('\n--dry-run: no se escribio nada.');
      return;
    }

    // primero quita lo anterior del mismo lote para poder repetir la carga con fechas frescas
    await prisma.$transaction([
      ...deleteOps(await mockScope()),
      prisma.patient.createMany({ data: data.patients }),
      prisma.patientService.createMany({ data: data.patientServices }),
      prisma.charge.createMany({ data: data.charges }),
      prisma.payment.createMany({ data: data.payments }),
      prisma.paymentCharge.createMany({ data: data.paymentCharges }),
      prisma.sessionMovement.createMany({ data: data.sessionMovements }),
    ]);
    console.log(`\nListo. Datos del ${lote.label} cargados.`);
    console.log(`Para quitarlos: ${lote.command} --revert`);
  }

  try {
    console.log(`Base de datos: ${databaseHost()}\n`);
    if (revert) await runRevert();
    else await runLoad();
  } catch (e) {
    console.error('\n' + (e instanceof Error ? e.message : e));
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}
