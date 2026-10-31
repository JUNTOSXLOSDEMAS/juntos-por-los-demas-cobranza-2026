"use server";

import prisma from '@/lib/prisma';
import { errorMessage } from '@/lib/utils/errors';
import { revalidatePath } from 'next/cache';
import { assertAuthorized, authorize } from '@/lib/auth-guards';
import { generateMonthlyCharges } from '@/lib/billing/monthly-charges';
import { isValidPrice } from '@/lib/billing/packages';

export async function getSystemSettings() {
  await assertAuthorized();
  let settings = await prisma.systemSettings.findUnique({
    where: { id: 1 }
  });

  if (!settings) {
    settings = await prisma.systemSettings.create({
      data: {
        id: 1,
        lateFeePercentage: 0.10,
        quarterlyDiscount: 0.10,
        daysBeforeLateFee: 5,
        weeksBeforeSuspension: 4,
        holidays: [],
        inscriptionFee: 1700,
        patientCategories: ["FUNDACION", "PARTICULAR"],
        scheduleTypes: ["A", "B", "C"],
        exemptDiscountedFromLateFees: true
      }
    });
  }

  return settings;
}

export async function updateSystemSettings(data: {
  lateFeePercentage?: number;
  quarterlyDiscount?: number;
  daysBeforeLateFee?: number;
  weeksBeforeSuspension?: number;
  holidays?: Date[];
  inscriptionFee?: number;
  patientCategories?: string[];
  scheduleTypes?: string[];
  exemptDiscountedFromLateFees?: boolean;
}) {
  const access = await authorize('ADMIN');
  if (!access.ok) return { success: false, error: access.error };
  // 0 significa "sin inscripcion"; un monto invalido no debe llegar a la base
  if (data.inscriptionFee !== undefined && !isValidPrice(data.inscriptionFee)) {
    return { success: false, error: 'La cuota de inscripción no es válida.' };
  }
  try {
    await prisma.systemSettings.update({
      where: { id: 1 },
      data
    });
    revalidatePath('/', 'layout');
    return { success: true };
  } catch (error) {
    return { success: false, error: errorMessage(error) };
  }
}

export async function forceGenerateMonthlyCharges() {
  const access = await authorize('ADMIN');
  if (!access.ok) return { success: false, error: access.error };
  try {
    const { createdCount } = await generateMonthlyCharges();
    revalidatePath('/dashboard/cobranza');
    return { success: true, count: createdCount, message: `Se generaron ${createdCount} mensualidades nuevas.` };
  } catch {
    return { success: false, error: 'Error al generar mensualidades' };
  }
}
