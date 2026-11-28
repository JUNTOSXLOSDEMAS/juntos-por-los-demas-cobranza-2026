"use server";

import prisma from '@/lib/prisma';
import { logActionError, safeErrorMessage } from '@/lib/utils/errors';
import { revalidatePath } from 'next/cache';
import { assertAuthorized, authorize } from '@/lib/auth-guards';
import { generateMonthlyCharges } from '@/lib/billing/monthly-charges';
import { validateSettings, type SettingsInput } from '@/lib/settings-validation';
import { logAudit } from '@/lib/audit';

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

export async function updateSystemSettings(data: SettingsInput) {
  const access = await authorize('settings.manage');
  if (!access.ok) return { success: false, error: access.error };
  // cada campo con su rango; solo los campos permitidos llegan a la base
  const checked = validateSettings(data);
  if (!checked.ok) return { success: false, error: checked.error };
  try {
    // las reglas mueven dinero (mora, descuentos, dias de gracia): cada cambio queda en la bitacora
    await prisma.$transaction(async (tx) => {
      await tx.systemSettings.update({ where: { id: 1 }, data: checked.value });
      await logAudit(tx, {
        entity: 'SystemSettings', entityId: '1', action: 'SETTINGS_CHANGED',
        actor: { id: access.user.id, name: access.user.name },
        data: JSON.parse(JSON.stringify(checked.value)),
      });
    });
    revalidatePath('/', 'layout');
    return { success: true };
  } catch (error) {
    logActionError('Error al guardar las reglas operativas', error);
    return { success: false, error: safeErrorMessage(error, 'No se pudieron guardar las reglas.') };
  }
}

export async function forceGenerateMonthlyCharges() {
  const access = await authorize('settings.manage');
  if (!access.ok) return { success: false, error: access.error };
  try {
    const { createdCount } = await generateMonthlyCharges();
    revalidatePath('/dashboard/cobranza');
    return { success: true, count: createdCount, message: `Se generaron ${createdCount} mensualidades nuevas.` };
  } catch (error) {
    logActionError('Error al generar mensualidades', error);
    return { success: false, error: 'Error al generar mensualidades' };
  }
}
