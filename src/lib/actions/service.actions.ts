"use server";

import prisma from '@/lib/prisma';
import { errorCode, isUniqueViolation, logActionError, safeErrorMessage } from '@/lib/utils/errors';
import { revalidatePath } from 'next/cache';
import { assertAuthorized, authorize } from '@/lib/auth-guards';
import { isValidPrice, roundMoney } from '@/lib/billing/packages';
import { isId } from '@/lib/utils/ids';
import { cleanText } from '@/lib/utils/text';
import { logAudit } from '@/lib/audit';

const MAX_SERVICE_NAME = 60;
const MAX_SCHEDULE_TYPE = 40; // el mismo tope que los tipos de horario de Reglas operativas
const MAX_PRICE_LABEL = 80;

const INVALID_ID = { success: false as const, error: 'El identificador no es válido.' };

function serviceName(name: unknown) {
  const clean = cleanText(name, 'El nombre del servicio', { max: MAX_SERVICE_NAME, required: true });
  return clean.ok ? { ok: true as const, value: (clean.value as string).toUpperCase() } : clean;
}

export async function getServicesWithPrices() {
  await assertAuthorized();
  return prisma.service.findMany({
    include: {
      prices: {
        where: { isActive: true },
        orderBy: [{ frequency: 'asc' }, { scheduleType: 'asc' }, { monthlyPrice: 'desc' }]
      }
    },
    orderBy: { name: 'asc' }
  });
}

export async function createService(name: string) {
  const access = await authorize('settings.manage');
  if (!access.ok) return { success: false, error: access.error };
  const checked = serviceName(name);
  if (!checked.ok) return { success: false, error: checked.error };
  try {
    await prisma.service.create({
      data: { name: checked.value }
    });
    revalidatePath('/dashboard/configuracion');
    return { success: true };
  } catch (error) {
    if (isUniqueViolation(error, 'name')) return { success: false, error: 'Ya existe un servicio con ese nombre.' };
    logActionError('Error al crear el servicio', error);
    return { success: false, error: safeErrorMessage(error, 'No se pudo crear el servicio.') };
  }
}

export async function updateService(id: string, name: string) {
  const access = await authorize('settings.manage');
  if (!access.ok) return { success: false, error: access.error };
  if (!isId(id)) return INVALID_ID;
  const checked = serviceName(name);
  if (!checked.ok) return { success: false, error: checked.error };
  try {
    await prisma.service.update({
      where: { id },
      data: { name: checked.value }
    });
    revalidatePath('/dashboard/configuracion');
    return { success: true };
  } catch (error) {
    if (isUniqueViolation(error, 'name')) return { success: false, error: 'Ya existe un servicio con ese nombre.' };
    logActionError('Error al actualizar el servicio', error);
    return { success: false, error: safeErrorMessage(error, 'No se pudo actualizar el servicio.') };
  }
}

// marca un servicio para que nunca genere mora (ej. fisioterapia a domicilio)
export async function setServiceLateFeeExemption(id: string, exempt: boolean) {
  const access = await authorize('settings.manage');
  if (!access.ok) return { success: false, error: access.error };
  if (!isId(id)) return INVALID_ID;
  if (typeof exempt !== 'boolean') return { success: false, error: 'El valor no es válido.' };
  try {
    // un servicio exento nunca cobra mora: el cambio queda en la bitacora
    await prisma.$transaction(async (tx) => {
      await tx.service.update({ where: { id }, data: { exemptFromLateFee: exempt } });
      await logAudit(tx, {
        entity: 'Service', entityId: id, action: 'LATE_FEE_EXEMPTION_CHANGED',
        actor: { id: access.user.id, name: access.user.name },
        data: { exempt },
      });
    });
    revalidatePath('/dashboard/configuracion');
    revalidatePath('/dashboard/cobranza');
    return { success: true };
  } catch (error) {
    logActionError('Error al cambiar la exencion de mora del servicio', error);
    return { success: false, error: safeErrorMessage(error, 'No se pudo actualizar el servicio.') };
  }
}

// pago unico: se cobra por paquete en el alta o al vender, y el cron no le genera mensualidad
export async function setServiceOneTime(id: string, isOneTime: boolean) {
  const access = await authorize('settings.manage');
  if (!access.ok) return { success: false, error: access.error };
  if (!isId(id)) return INVALID_ID;
  if (typeof isOneTime !== 'boolean') return { success: false, error: 'El valor no es válido.' };
  try {
    await prisma.service.update({
      where: { id },
      data: { isOneTime }
    });
    revalidatePath('/dashboard/configuracion');
    revalidatePath('/dashboard/cobranza');
    revalidatePath('/dashboard/pacientes');
    return { success: true };
  } catch (error) {
    logActionError('Error al cambiar el pago unico del servicio', error);
    return { success: false, error: safeErrorMessage(error, 'Error al actualizar el servicio.') };
  }
}

// inscripcion propia del servicio (ej. natacion); null usa la cuota general de Configuracion
export async function setServiceInscriptionFee(id: string, fee: number | null) {
  const access = await authorize('settings.manage');
  if (!access.ok) return { success: false, error: access.error };
  if (!isId(id)) return INVALID_ID;
  if (fee !== null && !isValidPrice(fee)) {
    return { success: false, error: 'El monto de la inscripción no es válido.' };
  }
  try {
    await prisma.service.update({
      where: { id },
      data: { inscriptionFee: fee === null ? null : roundMoney(fee) }
    });
    revalidatePath('/dashboard/configuracion');
    revalidatePath('/dashboard/pacientes');
    return { success: true };
  } catch (error) {
    logActionError('Error al cambiar la inscripcion del servicio', error);
    return { success: false, error: safeErrorMessage(error, 'Error al actualizar la inscripción del servicio.') };
  }
}

export async function deleteService(id: string) {
  const access = await authorize('settings.manage');
  if (!access.ok) return { success: false, error: access.error };
  if (!isId(id)) return INVALID_ID;
  try {
    await prisma.service.delete({
      where: { id }
    });
    revalidatePath('/dashboard/configuracion');
    return { success: true };
  } catch (error) {
    if (errorCode(error) === 'P2003') {
      return { success: false, error: 'No se puede eliminar porque este servicio ya está asignado a pacientes o tiene tarifas activas.' };
    }
    logActionError('Error al eliminar el servicio', error);
    return { success: false, error: 'Ocurrió un error al eliminar el servicio.' };
  }
}

export async function upsertServicePrice(data: {
  id?: string;
  serviceId: string;
  frequency: number;
  scheduleType: string;
  monthlyPrice: number;
  label?: string | null;
}) {
  const access = await authorize('settings.manage');
  if (!access.ok) return { success: false, error: access.error };
  if (!data || typeof data !== 'object') return { success: false, error: 'Los datos del precio no son válidos.' };

  if ((data.id !== undefined && !isId(data.id)) || !isId(data.serviceId)) return INVALID_ID;
  // en mensuales es veces por semana; en pago unico son las sesiones del paquete
  if (!Number.isInteger(data.frequency) || data.frequency < 1 || data.frequency > 100) {
    return { success: false, error: 'La frecuencia o el número de sesiones no es válido.' };
  }
  if (!isValidPrice(data.monthlyPrice)) {
    return { success: false, error: 'El precio no es válido.' };
  }
  const scheduleType = cleanText(data.scheduleType, 'El tipo de horario', { max: MAX_SCHEDULE_TYPE, required: true });
  if (!scheduleType.ok) return { success: false, error: scheduleType.error };
  const label = cleanText(data.label, 'El nombre del paquete', { max: MAX_PRICE_LABEL });
  if (!label.ok) return { success: false, error: label.error };

  try {
    if (data.id) {
      await prisma.servicePrice.update({
        where: { id: data.id },
        data: {
          frequency: data.frequency,
          scheduleType: scheduleType.value as string,
          monthlyPrice: data.monthlyPrice,
          label: label.value,
        }
      });
    } else {
      await prisma.servicePrice.create({
        data: {
          serviceId: data.serviceId,
          frequency: data.frequency,
          scheduleType: scheduleType.value as string,
          monthlyPrice: data.monthlyPrice,
          label: label.value,
        }
      });
    }
    revalidatePath('/dashboard/configuracion');
    return { success: true };
  } catch (error) {
    logActionError('Error al guardar el precio del servicio', error);
    return { success: false, error: safeErrorMessage(error, 'No se pudo guardar el precio.') };
  }
}

export async function deactivateServicePrice(id: string) {
  const access = await authorize('settings.manage');
  if (!access.ok) return { success: false, error: access.error };
  if (!isId(id)) return INVALID_ID;
  try {
    await prisma.servicePrice.update({
      where: { id },
      data: { isActive: false }
    });
    revalidatePath('/dashboard/configuracion');
    return { success: true };
  } catch (error) {
    logActionError('Error al desactivar el precio', error);
    return { success: false, error: safeErrorMessage(error, 'No se pudo desactivar el precio.') };
  }
}

export async function deleteServicePrice(id: string) {
  const access = await authorize('settings.manage');
  if (!access.ok) return { success: false, error: access.error };
  if (!isId(id)) return INVALID_ID;
  try {
    await prisma.servicePrice.delete({
      where: { id }
    });
    revalidatePath('/dashboard/configuracion');
    return { success: true };
  } catch (error) {
    logActionError('Error al eliminar el precio', error);
    return { success: false, error: 'Ocurrió un error al eliminar el precio.' };
  }
}
