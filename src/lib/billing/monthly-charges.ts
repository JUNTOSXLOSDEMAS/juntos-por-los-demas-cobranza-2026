import prisma from '@/lib/prisma';
import { getBusinessDays, nowInMexico } from '@/lib/utils/financial-rules';
import { planMonthlyCharges } from '@/lib/billing/monthly-plan';
import { CONSULTATION_PATIENT_ID } from '@/lib/billing/consultation';

// Genera la mensualidad del mes en curso a cada paciente activo con servicio mensual.
// No vive en un archivo "use server" para no quedar expuesta como endpoint sin permisos.
// Es seguro correrla varias veces, incluso a la vez (cron del dia 1 y boton Forzar): el indice unico
// "Charge_mensualidad_unica" de la base descarta los duplicados y createMany los salta sin fallar.
export async function generateMonthlyCharges() {
  const now = nowInMexico();
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();

  const settings = await prisma.systemSettings.findFirst();
  const dueDate = getBusinessDays(
    new Date(currentYear, currentMonth - 1, 1),
    settings?.holidays || [],
    settings?.daysBeforeLateFee ?? 5
  );

  const activePatients = await prisma.patient.findMany({
    // el paciente fijo de las consultas medicas nunca lleva mensualidad, aunque el servicio cambie de tipo
    where: { status: 'ACTIVE', id: { not: CONSULTATION_PATIENT_ID } },
    include: { services: { include: { service: true } } }
  });

  // una sola consulta con los que ya tienen su mensualidad; inscripcion o cargos extra (con concepto) no cuentan
  const existing = await prisma.charge.findMany({
    where: { periodMonth: currentMonth, periodYear: currentYear, concept: null },
    select: { patientId: true }
  });
  const planned = planMonthlyCharges(activePatients, new Set(existing.map(c => c.patientId)));

  const { count: createdCount } = await prisma.charge.createMany({
    data: planned.map(p => ({
      patientId: p.patientId,
      periodMonth: currentMonth,
      periodYear: currentYear,
      baseAmount: p.baseAmount,
      dueDate,
      status: 'PENDING' as const
    })),
    skipDuplicates: true
  });

  return { createdCount, currentMonth, currentYear };
}
