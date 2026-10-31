"use server";

import prisma from '@/lib/prisma';
import { errorMessage, errorCode } from '@/lib/utils/errors';
import { revalidatePath } from 'next/cache';
import { assertAuthorized, authorize } from '@/lib/auth-guards';
import { isValidPrice, roundMoney } from '@/lib/billing/packages';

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
  const access = await authorize('ADMIN');
  if (!access.ok) return { success: false, error: access.error };
  try {
    await prisma.service.create({
      data: { name: name.trim().toUpperCase() }
    });
    revalidatePath('/dashboard/configuracion');
    return { success: true };
  } catch (error) {
    return { success: false, error: errorMessage(error) };
  }
}

export async function updateService(id: string, name: string) {
  const access = await authorize('ADMIN');
  if (!access.ok) return { success: false, error: access.error };
  try {
    await prisma.service.update({
      where: { id },
      data: { name: name.trim().toUpperCase() }
    });
    revalidatePath('/dashboard/configuracion');
    return { success: true };
  } catch (error) {
    return { success: false, error: errorMessage(error) };
  }
}

// marca un servicio para que nunca genere mora (ej. fisioterapia a domicilio)
export async function setServiceLateFeeExemption(id: string, exempt: boolean) {
  const access = await authorize('ADMIN');
  if (!access.ok) return { success: false, error: access.error };
  try {
    await prisma.service.update({
      where: { id },
      data: { exemptFromLateFee: exempt }
    });
    revalidatePath('/dashboard/configuracion');
    revalidatePath('/dashboard/cobranza');
    return { success: true };
  } catch (error) {
    return { success: false, error: errorMessage(error) };
  }
}

// pago unico: se cobra por paquete en el alta o al vender, y el cron no le genera mensualidad
export async function setServiceOneTime(id: string, isOneTime: boolean) {
  const access = await authorize('ADMIN');
  if (!access.ok) return { success: false, error: access.error };
  try {
    await prisma.service.update({
      where: { id },
      data: { isOneTime: Boolean(isOneTime) }
    });
    revalidatePath('/dashboard/configuracion');
    revalidatePath('/dashboard/cobranza');
    revalidatePath('/dashboard/pacientes');
    return { success: true };
  } catch {
    return { success: false, error: 'Error al actualizar el servicio.' };
  }
}

// inscripcion propia del servicio (ej. natacion); null usa la cuota general de Configuracion
export async function setServiceInscriptionFee(id: string, fee: number | null) {
  const access = await authorize('ADMIN');
  if (!access.ok) return { success: false, error: access.error };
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
  } catch {
    return { success: false, error: 'Error al actualizar la inscripción del servicio.' };
  }
}

export async function deleteService(id: string) {
  const access = await authorize('ADMIN');
  if (!access.ok) return { success: false, error: access.error };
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
  const access = await authorize('ADMIN');
  if (!access.ok) return { success: false, error: access.error };

  // en mensuales es veces por semana; en pago unico son las sesiones del paquete
  if (!Number.isInteger(data.frequency) || data.frequency < 1 || data.frequency > 100) {
    return { success: false, error: 'La frecuencia o el número de sesiones no es válido.' };
  }
  if (!isValidPrice(data.monthlyPrice)) {
    return { success: false, error: 'El precio no es válido.' };
  }
  const label = data.label?.trim() || null;

  try {
    if (data.id) {
      await prisma.servicePrice.update({
        where: { id: data.id },
        data: {
          frequency: data.frequency,
          scheduleType: data.scheduleType,
          monthlyPrice: data.monthlyPrice,
          label,
        }
      });
    } else {
      await prisma.servicePrice.create({
        data: {
          serviceId: data.serviceId,
          frequency: data.frequency,
          scheduleType: data.scheduleType,
          monthlyPrice: data.monthlyPrice,
          label,
        }
      });
    }
    revalidatePath('/dashboard/configuracion');
    return { success: true };
  } catch (error) {
    return { success: false, error: errorMessage(error) };
  }
}

export async function deactivateServicePrice(id: string) {
  const access = await authorize('ADMIN');
  if (!access.ok) return { success: false, error: access.error };
  try {
    await prisma.servicePrice.update({
      where: { id },
      data: { isActive: false }
    });
    revalidatePath('/dashboard/configuracion');
    return { success: true };
  } catch (error) {
    return { success: false, error: errorMessage(error) };
  }
}

export async function deleteServicePrice(id: string) {
  const access = await authorize('ADMIN');
  if (!access.ok) return { success: false, error: access.error };
  try {
    await prisma.servicePrice.delete({
      where: { id }
    });
    revalidatePath('/dashboard/configuracion');
    return { success: true };
  } catch {
    return { success: false, error: 'Ocurrió un error al eliminar el precio.' };
  }
}
