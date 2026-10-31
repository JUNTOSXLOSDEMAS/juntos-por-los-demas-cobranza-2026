"use server";

import prisma from '@/lib/prisma';
import { errorMessage } from '@/lib/utils/errors';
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

type SponsorPaymentInput = {
  sponsorId: string;
  amount: number;
  commission: number;
  paymentDate: Date;
  paymentMethod: string;
  receiptNumber?: string;
  authorizationCode?: string;
  periodCovered?: string;
  cfdiUse?: string;
  notes?: string;
};

export async function registerSponsorPayment(data: SponsorPaymentInput) {
  const access = await authorize('ADMIN', 'STAFF');
  if (!access.ok) return { success: false, error: access.error };
  if (!Number.isFinite(data.amount) || data.amount <= 0) {
    return { success: false, error: 'El monto debe ser mayor a cero.' };
  }
  try {
    // solo los campos capturables; el estado y los ids los define el servidor
    await prisma.sponsorPayment.create({
      data: {
        sponsorId: data.sponsorId,
        amount: data.amount,
        commission: Number.isFinite(data.commission) ? data.commission : 0,
        paymentDate: data.paymentDate,
        paymentMethod: data.paymentMethod,
        receiptNumber: data.receiptNumber,
        authorizationCode: data.authorizationCode,
        periodCovered: data.periodCovered,
        cfdiUse: data.cfdiUse,
        notes: data.notes
      }
    });
    revalidatePath('/dashboard/padrinos');
    revalidatePath('/dashboard/reportes');
    return { success: true };
  } catch (error) {
    return { success: false, error: errorMessage(error) };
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
