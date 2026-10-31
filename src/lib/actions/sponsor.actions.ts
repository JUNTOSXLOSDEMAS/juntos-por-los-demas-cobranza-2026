"use server";

import prisma from '@/lib/prisma';
import { validateSponsorPayment, type SponsorPaymentInput } from '@/lib/billing/sponsor-payments';
import { errorCode, errorMessage } from '@/lib/utils/errors';
import { revalidatePath } from 'next/cache';
import { assertAuthorized, authorize } from '@/lib/auth-guards';

export async function getSponsors() {
  await assertAuthorized();
  return prisma.sponsor.findMany({
    include: {
      patients: {
        include: {
          services: { include: { service: true } }
        }
      },
      sponsorPayments: {
        orderBy: { paymentDate: 'desc' }
      }
    },
    orderBy: { name: 'asc' }
  });
}

type SponsorInput = {
  id?: string;
  folio?: string;
  name: string;
  monthlyCommitment: number;
  billingData?: string;
  comments?: string;
  birthday?: Date;
  contributionMethod?: string;
  periodicity: string;
  whatsapp?: string;
  billingContactName?: string;
  billingContactEmail?: string;
  approxPaymentDate?: string;
  patientIds?: string[];
};

export async function upsertSponsor(data: SponsorInput) {
  const access = await authorize('ADMIN', 'STAFF');
  if (!access.ok) return { success: false, error: access.error };
  try {
    const { patientIds, ...sponsorData } = data;
    if (data.id) {
      await prisma.sponsor.update({
        where: { id: data.id },
        data: {
          ...sponsorData,
          patients: {
            set: patientIds?.map(id => ({ id })) || []
          }
        }
      });
    } else {
      await prisma.sponsor.create({
        data: {
          ...sponsorData,
          patients: {
            connect: patientIds?.map(id => ({ id })) || []
          }
        }
      });
    }
    revalidatePath('/dashboard/padrinos');
    return { success: true };
  } catch (error) {
    return { success: false, error: errorMessage(error) };
  }
}

export async function deleteSponsor(id: string) {
  const access = await authorize('ADMIN', 'STAFF');
  if (!access.ok) return { success: false, error: access.error };
  try {
    await prisma.$transaction(async (tx) => {
      await tx.patient.updateMany({
        where: { sponsorId: id },
        data: { sponsorId: null }
      });
      await tx.sponsorPayment.deleteMany({
        where: { sponsorId: id }
      });
      await tx.sponsor.delete({
        where: { id }
      });
    });
    revalidatePath('/dashboard/padrinos');
    return { success: true };
  } catch {
    return { success: false, error: 'Error al eliminar padrino' };
  }
}

export async function registerSponsorPayment(data: SponsorPaymentInput) {
  const access = await authorize('ADMIN', 'STAFF');
  if (!access.ok) return { success: false, error: access.error };

  // la accion es publica aunque ninguna pantalla la llame: se revisa todo lo que llega
  const checked = validateSponsorPayment(data);
  if (!checked.ok) return { success: false, error: checked.error };

  try {
    // solo los campos validados; el estado y los ids los define el servidor
    await prisma.sponsorPayment.create({ data: checked.value });
    revalidatePath('/dashboard/padrinos');
    revalidatePath('/dashboard/reportes');
    return { success: true };
  } catch (error) {
    // la llave foranea al padrino: un id que no existe
    if (errorCode(error) === 'P2003') return { success: false, error: 'El padrino no existe.' };
    return { success: false, error: 'Error al registrar el donativo.' };
  }
}

export async function updateSponsorPaymentReceipt(id: string, receiptNumber: string) {
  const access = await authorize('ADMIN', 'STAFF');
  if (!access.ok) return { success: false, error: access.error };
  try {
    await prisma.sponsorPayment.update({
      where: { id },
      data: { receiptNumber }
    });
    revalidatePath('/dashboard/padrinos');
    return { success: true };
  } catch {
    return { success: false, error: 'Error al actualizar el folio' };
  }
}

export async function cancelSponsorPayment(paymentId: string) {
  const access = await authorize('ADMIN');
  if (!access.ok) return { success: false, error: access.error };
  try {
    const result = await prisma.sponsorPayment.updateMany({
      where: { id: paymentId, status: { in: ['COMPLETED', 'PENDING'] } },
      data: { status: 'CANCELLED' }
    });
    if (result.count === 0) {
      return { success: false, error: 'Este pago ya estaba anulado.' };
    }
    revalidatePath('/dashboard/padrinos');
    revalidatePath('/dashboard/reportes');
    return { success: true };
  } catch {
    return { success: false, error: 'Error al anular el pago del padrino' };
  }
}
