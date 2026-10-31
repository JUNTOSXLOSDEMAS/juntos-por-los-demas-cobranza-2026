import prisma from '@/lib/prisma';
import { getBusinessDays, nowInMexico } from '@/lib/utils/financial-rules';

// Genera la mensualidad del mes en curso a cada paciente activo con servicio mensual.
// No vive en un archivo "use server" para no quedar expuesta como endpoint sin permisos.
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
    where: { status: 'ACTIVE' },
    include: { services: { include: { service: true } } }
  });

  let createdCount = 0;

  for (const patient of activePatients) {
    // un servicio por paciente en este MVP; los de pago unico se cobran por paquete, no por mes
    const service = patient.services[0];
    // una beca completa ($0) no genera mensualidad en cero
    if (!service || service.service.isOneTime || service.agreedPrice <= 0) continue;

    const existingCharge = await prisma.charge.findFirst({
      where: {
        patientId: patient.id,
        periodMonth: currentMonth,
        periodYear: currentYear,
        concept: null // solo mensualidades; inscripcion o cargos extra no cuentan
      }
    });
    if (existingCharge) continue;

    await prisma.charge.create({
      data: {
        patientId: patient.id,
        periodMonth: currentMonth,
        periodYear: currentYear,
        baseAmount: service.agreedPrice,
        dueDate,
        status: 'PENDING'
      }
    });
    createdCount++;
  }

  return { createdCount, currentMonth, currentYear };
}
