"use server";

import { PaymentMethod, PaymentStatus } from '@prisma/client';
import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { assertAuthorized, authorize } from '@/lib/auth-guards';
import { computeLateFee, isPatientLateFeeExempt } from '@/lib/utils/financial-rules';
import { computePaymentTotals, validateCustomDiscount } from '@/lib/billing/payment-totals';
import { availableSessions, lockPatient } from '@/lib/billing/session-balance';
import { isValidBillingPeriod } from '@/lib/billing/billing-period';
import { currentMexicoMonth } from '@/lib/reports/params';


type RegisterPaymentInput = {
  patientId?: string;
  chargeIds?: string[];
  totalBaseAmount: number;
  totalLateFee?: number;
  quarterlyDiscount?: number;
  customDiscount?: number;
  customDiscountReason?: string;
  finalAmountPaid: number;
  paymentMethod: PaymentMethod;
  recordedBy: string;
  isQuickPayment?: boolean;
  quickPaymentName?: string;
  quickPaymentNotes?: string;
  customConcepts?: { chargeId: string, concept: string }[];
  waivedLateFeeChargeIds?: string[]; // cargos a los que un admin les perdona la mora
};

export async function registerPayment(data: RegisterPaymentInput) {
  const access = await authorize('ADMIN', 'STAFF');
  if (!access.ok) return { success: false, error: access.error };
  const currentUser = access.user;
  // el mes en que se factura arranca en el mes actual de Mexico (el del servidor, no el del navegador)
  const { year: billingYear, month: billingMonth } = currentMexicoMonth();

  try {
    // si es un cobro rapido sin paciente registrado
    if (data.isQuickPayment) {
      if (!Number.isFinite(data.totalBaseAmount) || data.totalBaseAmount <= 0) {
        return { success: false, error: 'El monto debe ser mayor a cero.' };
      }
      const receiptNumber = `N${Math.floor(10000 + Math.random() * 90000)}`;
      const newPayment = await prisma.payment.create({
        data: {
          totalBaseAmount: data.totalBaseAmount,
          finalAmountPaid: data.totalBaseAmount,
          paymentMethod: data.paymentMethod,
          recordedBy: currentUser.name,
          isQuickPayment: true,
          quickPaymentName: data.quickPaymentName,
          quickPaymentNotes: data.quickPaymentNotes,
          billingMonth,
          billingYear,
          receiptNumber,
          status: data.paymentMethod === 'TRANSFER' ? 'PENDING' : 'COMPLETED',
        }
      });
      revalidatePath('/dashboard/caja-rapida');
      revalidatePath('/dashboard/reportes');
      return { success: true, payment: newPayment };
    }

    // aqui cobramos a un paciente que si esta en la base de datos
    if (!data.patientId || !data.chargeIds || data.chargeIds.length === 0) {
      return { success: false, error: 'Datos incompletos para procesar el pago' };
    }
    const patientId = data.patientId;
    const chargeIds = data.chargeIds;

    const waivedIds = data.waivedLateFeeChargeIds ?? [];
    if (waivedIds.length > 0 && currentUser.role !== 'ADMIN') {
      return { success: false, error: 'Solo un administrador puede perdonar la mora.' };
    }

    // los montos se recalculan aqui; no se confia en lo que manda el navegador
    const [patient, servicePrices, settings, charges] = await Promise.all([
      prisma.patient.findUnique({
        where: { id: patientId },
        include: { services: { include: { service: true } } }
      }),
      prisma.servicePrice.findMany(),
      prisma.systemSettings.findFirst(),
      prisma.charge.findMany({
        where: { id: { in: chargeIds }, patientId, status: 'PENDING' }
      })
    ]);

    if (!patient) {
      return { success: false, error: 'Paciente no encontrado.' };
    }
    if (charges.length !== chargeIds.length) {
      return { success: false, error: 'Alguno de los cargos ya fue pagado. Recarga la página.' };
    }

    const now = new Date();
    const lateFeePercentage = settings?.lateFeePercentage ?? 0.10;
    const isExempt = isPatientLateFeeExempt(patient.services, servicePrices, settings?.exemptDiscountedFromLateFees !== false);

    const fees = charges.map(charge => ({ charge, fee: computeLateFee(charge, now, lateFeePercentage, isExempt) }));
    const totalsInput = {
      charges: fees.map(({ charge, fee }) => ({ id: charge.id, baseAmount: charge.baseAmount, concept: charge.concept, lateFee: fee })),
      waivedIds,
      quarterlyPct: settings?.quarterlyDiscount ?? 0.10,
    };

    // el descuento extra lleva motivo y tope: recepcion hasta el 50% sin la mora, un administrador sin tope
    const customDiscount = Number(data.customDiscount ?? 0);
    const discountError = validateCustomDiscount({
      customDiscount,
      reason: data.customDiscountReason,
      isAdmin: currentUser.role === 'ADMIN',
      totals: computePaymentTotals(totalsInput),
    });
    if (discountError) return { success: false, error: discountError };

    const totals = computePaymentTotals({ ...totalsInput, customDiscount });
    const { totalBaseAmount, totalLateFee, lateFeeWaived, quarterlyDiscount, finalAmountPaid } = totals;
    // mora que queda en cada cargo (la perdonada se guarda en cero)
    const lines = fees.map(({ charge, fee }) => ({ charge, lateFee: waivedIds.includes(charge.id) ? 0 : fee }));

    // si lo que vio quien cobra no coincide (ej. un cargo vencio mientras tanto), no se cobra;
    // un NaN haria pasar la comparacion, por eso se exige numero finito en ambos lados
    if (
      !Number.isFinite(finalAmountPaid) ||
      !Number.isFinite(data.finalAmountPaid) ||
      Math.abs(finalAmountPaid - data.finalAmountPaid) > 0.01
    ) {
      return { success: false, error: 'El total cambió desde que abriste el cobro. Ciérralo y vuelve a abrirlo.' };
    }

    // Lógica para obtener el número de recibo consecutivo
    let receiptNumber = '';
    if (data.isQuickPayment) {
      receiptNumber = `N${Math.floor(10000 + Math.random() * 90000)}`;
    } else {
      const lastPayment = await prisma.payment.findFirst({
        where: { receiptNumber: { startsWith: 'REC-' } },
        orderBy: { createdAt: 'desc' }
      });
      let nextId = 1;
      if (lastPayment && lastPayment.receiptNumber) {
        const match = lastPayment.receiptNumber.match(/REC-(\d+)/);
        if (match && match[1]) {
          nextId = parseInt(match[1], 10) + 1;
        }
      }
      receiptNumber = `REC-${nextId.toString().padStart(4, '0')}`;
    }

    // guardamos el pago y ponemos los cargos como pagados en la base de datos
    const newPayment = await prisma.$transaction(async (tx) => {
      // paso 1: guardar el pago
      const payment = await tx.payment.create({
        data: {
          patientId,
          totalBaseAmount,
          totalLateFee,
          quarterlyDiscount,
          customDiscount: totals.customDiscount,
          customDiscountReason: totals.customDiscount > 0 ? (data.customDiscountReason ?? '').trim() : null,
          lateFeeWaived,
          finalAmountPaid,
          paymentMethod: data.paymentMethod,
          recordedBy: currentUser.name,
          receiptNumber,
          billingMonth,
          billingYear,
          status: data.paymentMethod === 'TRANSFER' ? 'PENDING' : 'COMPLETED',
        }
      });

      // paso 2: enlazar los cargos y actualizarlos
      for (const { charge, lateFee } of lines) {
        // Verificamos que no se cobre doble si presionan el botón varias veces;
        // se guarda la mora aplicada para que el ticket la muestre
        const updateResult = await tx.charge.updateMany({
          where: { id: charge.id, status: 'PENDING' },
          data: { status: 'PAID', lateFee }
        });

        if (updateResult.count === 0) {
          throw new Error('El cargo ya fue pagado en otra sesión. Transacción abortada para prevenir cobro doble.');
        }

        const customConcept = data.customConcepts?.find(c => c.chargeId === charge.id)?.concept;

        await tx.paymentCharge.create({
          data: {
            paymentId: payment.id,
            chargeId: charge.id,
            amountAllocated: charge.baseAmount + lateFee,
            ticketConcept: customConcept || null
          }
        });
      }

      return payment;
    });

    revalidatePath('/dashboard/cobranza');
    revalidatePath('/dashboard/pacientes');
    revalidatePath('/dashboard/reportes');
    revalidatePath('/dashboard/conciliacion'); // una transferencia queda ahi pendiente
    
    return { success: true, payment: newPayment };
  } catch (error) {
    console.error('Error registrando pago:', error);
    return { success: false, error: 'Ocurrió un error al registrar el pago' };
  }
}

export async function getPendingTransfers() {
  await assertAuthorized();
  const patientTransfers = await prisma.payment.findMany({
    where: { status: 'PENDING', paymentMethod: 'TRANSFER' },
    include: { 
      patient: true,
      chargeAllocations: {
        include: { charge: true }
      }
    },
    orderBy: { createdAt: 'desc' }
  });

  const sponsorTransfers = await prisma.sponsorPayment.findMany({
    where: { status: 'PENDING', paymentMethod: 'TRANSFER' },
    include: { sponsor: true },
    orderBy: { createdAt: 'desc' }
  });

  return {
    patientTransfers,
    sponsorTransfers
  };
}

// cancela el pago solo si sigue en uno de los estados esperados y regresa sus cargos a pendiente.
// Si el pago habia comprado sesiones que ya se usaron, no se cancela: el saldo quedaria negativo.
async function cancelPatientPayment(paymentId: string, fromStatuses: PaymentStatus[]): Promise<'ok' | 'stale' | 'sessions-used'> {
  return prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({ where: { id: paymentId }, select: { patientId: true } });
    // el mismo bloqueo que usan las sesiones: un uso en curso no puede leer el saldo a medio cancelar
    if (payment?.patientId) await lockPatient(tx, payment.patientId);

    const updated = await tx.payment.updateMany({
      where: { id: paymentId, status: { in: fromStatuses } },
      data: { status: 'CANCELLED' }
    });
    if (updated.count === 0) return 'stale';

    const allocations = await tx.paymentCharge.findMany({
      where: { paymentId },
      select: { chargeId: true }
    });
    const chargeIds = allocations.map(a => a.chargeId);
    if (chargeIds.length > 0) {
      // la mora se vuelve a calcular cuando se cobre de nuevo
      await tx.charge.updateMany({
        where: { id: { in: chargeIds }, status: 'PAID' },
        data: { status: 'PENDING', lateFee: 0 }
      });
    }

    if (payment?.patientId && (await availableSessions(tx, payment.patientId)) < 0) {
      throw new SessionsUsedError();
    }
    return 'ok';
  }).catch((error) => {
    if (error instanceof SessionsUsedError) return 'sessions-used' as const;
    throw error;
  });
}

class SessionsUsedError extends Error {}

const SESSIONS_USED_MESSAGE = 'Este pago compró sesiones que ya se usaron. No se puede anular sin dejar el saldo negativo.';

export async function approveTransfer(paymentId: string, type: 'PATIENT' | 'SPONSOR') {
  const access = await authorize('ADMIN', 'STAFF');
  if (!access.ok) return { success: false, error: access.error };
  try {
    const result = type === 'PATIENT'
      ? await prisma.payment.updateMany({
          where: { id: paymentId, status: 'PENDING' },
          data: { status: 'COMPLETED' }
        })
      : await prisma.sponsorPayment.updateMany({
          where: { id: paymentId, status: 'PENDING' },
          data: { status: 'COMPLETED' }
        });
    if (result.count === 0) {
      return { success: false, error: 'Esta transferencia ya fue procesada.' };
    }
    // al aprobarla el dinero ya cuenta: cambian Cobranza (el estado), Pacientes y los reportes
    revalidatePath('/dashboard/conciliacion');
    revalidatePath('/dashboard/cobranza');
    revalidatePath('/dashboard/pacientes');
    revalidatePath('/dashboard/reportes');
    return { success: true };
  } catch {
    return { success: false, error: 'Error al aprobar la transferencia' };
  }
}

export async function rejectTransfer(paymentId: string, type: 'PATIENT' | 'SPONSOR') {
  const access = await authorize('ADMIN', 'STAFF');
  if (!access.ok) return { success: false, error: access.error };
  try {
    let rejected: boolean;
    if (type === 'PATIENT') {
      const outcome = await cancelPatientPayment(paymentId, ['PENDING']);
      if (outcome === 'sessions-used') return { success: false, error: SESSIONS_USED_MESSAGE };
      rejected = outcome === 'ok';
    } else {
      const result = await prisma.sponsorPayment.updateMany({
        where: { id: paymentId, status: 'PENDING' },
        data: { status: 'CANCELLED' }
      });
      rejected = result.count > 0;
    }
    if (!rejected) {
      return { success: false, error: 'Esta transferencia ya fue procesada.' };
    }
    revalidatePath('/dashboard/conciliacion');
    revalidatePath('/dashboard/cobranza');
    revalidatePath('/dashboard/pacientes');
    return { success: true };
  } catch {
    return { success: false, error: 'Error al rechazar la transferencia' };
  }
}

// anular un pago ya registrado solo lo puede hacer un administrador
export async function voidPayment(paymentId: string) {
  const access = await authorize('ADMIN');
  if (!access.ok) return { success: false, error: access.error };
  try {
    const outcome = await cancelPatientPayment(paymentId, ['COMPLETED', 'PENDING']);
    if (outcome === 'sessions-used') return { success: false, error: SESSIONS_USED_MESSAGE };
    if (outcome !== 'ok') {
      return { success: false, error: 'Este pago ya estaba anulado.' };
    }
    revalidatePath('/dashboard/cobranza');
    revalidatePath('/dashboard/pacientes');
    revalidatePath('/dashboard/conciliacion');
    revalidatePath('/dashboard/reportes');
    return { success: true };
  } catch {
    return { success: false, error: 'Error al anular el pago' };
  }
}

export async function registerExpense(concept: string, amount: number, notes: string) {
  const access = await authorize('ADMIN', 'STAFF');
  if (!access.ok) return { success: false, error: access.error };
  if (!concept?.trim() || !Number.isFinite(amount) || amount <= 0) {
    return { success: false, error: 'Escribe el concepto y un monto mayor a cero.' };
  }
  try {
    await prisma.expense.create({
      data: { concept, amount, notes, recordedBy: access.user.name }
    });
    revalidatePath('/dashboard/caja-rapida');
    revalidatePath('/dashboard/reportes');
    return { success: true };
  } catch {
    return { success: false, error: 'Error al registrar gasto' };
  }
}

export async function cancelExpense(expenseId: string) {
  const access = await authorize('ADMIN', 'STAFF');
  if (!access.ok) return { success: false, error: access.error };
  try {
    await prisma.expense.delete({
      where: { id: expenseId }
    });
    revalidatePath('/dashboard/caja-rapida');
    revalidatePath('/dashboard/reportes');
    return { success: true };
  } catch {
    return { success: false, error: 'Error al cancelar gasto' };
  }
}

// cambia a mano el mes en que se factura un pago; un pago anulado ya no se toca
export async function setPaymentBillingPeriod(paymentId: string, year: number, month: number) {
  const access = await authorize('ADMIN', 'STAFF');
  if (!access.ok) return { success: false as const, error: access.error };
  if (typeof paymentId !== 'string' || paymentId === '') {
    return { success: false as const, error: 'El pago no es válido.' };
  }
  if (!isValidBillingPeriod(year, month, currentMexicoMonth().year)) {
    return { success: false as const, error: 'El mes o el año no son válidos.' };
  }

  try {
    const result = await prisma.payment.updateMany({
      where: { id: paymentId, status: { not: 'CANCELLED' } },
      // queda quien y cuando lo cambio: el mes en que se factura afecta lo que se declara
      data: { billingYear: year, billingMonth: month, billingChangedBy: access.user.name, billingChangedAt: new Date() }
    });
    if (result.count === 0) {
      return { success: false as const, error: 'No se encontró el pago o ya está anulado.' };
    }
    revalidatePath('/dashboard/cobranza');
    revalidatePath('/dashboard/reportes');
    return { success: true as const };
  } catch (error) {
    console.error('Error al cambiar el mes de facturación:', (error as { name?: string })?.name ?? 'Error');
    return { success: false as const, error: 'No se pudo cambiar el mes de facturación.' };
  }
}

export async function getPatientRecentPayments(patientId: string) {
  await assertAuthorized();
  return prisma.payment.findMany({
    where: { patientId, status: { in: ['COMPLETED', 'PENDING'] } },
    include: {
      chargeAllocations: {
        include: { charge: true }
      }
    },
    orderBy: { createdAt: 'desc' },
    take: 5
  });
}
