"use server";

import { PaymentMethod, PaymentStatus } from '@prisma/client';
import { isCapturablePaymentMethod } from '@/lib/billing/payment-methods';
import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { assertAuthorized, authorize } from '@/lib/auth-guards';
import { hasPermission } from '@/lib/permissions';
import { computeLateFee, isPatientLateFeeExempt } from '@/lib/utils/financial-rules';
import { computePaymentTotals, validateCustomDiscount } from '@/lib/billing/payment-totals';
import { availableSessions, lockPatient } from '@/lib/billing/session-balance';
import { isValidBillingPeriod } from '@/lib/billing/billing-period';
import { currentMexicoMonth } from '@/lib/reports/params';
import { isUniqueViolation, logActionError } from '@/lib/utils/errors';
import { areIds, isId } from '@/lib/utils/ids';
import { cleanText } from '@/lib/utils/text';

const MAX_TICKET_CONCEPT = 120;
const MAX_CONCEPTS = 100;
const MAX_RECEIPT_ATTEMPTS = 10;
const INVALID_TRANSFER_TYPE = 'El tipo de transferencia es inválido.';

const isTransferType = (type: unknown): type is 'PATIENT' | 'SPONSOR' => type === 'PATIENT' || type === 'SPONSOR';

// siguiente folio REC consecutivo segun el ultimo cobro
async function nextReceiptNumber() {
  // el numero mas alto, no el ultimo por fecha: un cobro lento que se confirma fuera de orden no debe
  // dejar a todos los cobros siguientes calculando un folio que ya existe
  const [row] = await prisma.$queryRaw<{ max: number | null }[]>`
    SELECT MAX(CAST(SUBSTRING("receiptNumber" FROM 5) AS INTEGER)) AS max
    FROM "Payment" WHERE "receiptNumber" ~ '^REC-[0-9]{1,9}$'`;
  const nextId = Number(row?.max ?? 0) + 1;
  return `REC-${nextId.toString().padStart(4, '0')}`;
}

// dos cobros simultaneos pueden calcular el mismo folio: el segundo choca con la llave unica y su
// transaccion completa se revierte. En lugar de mostrarle un error a quien cobra, se reintenta con el
// siguiente folio (con una pausa corta al azar para que no choquen otra vez al mismo tiempo)
async function withReceiptNumber<T>(save: (receiptNumber: string) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await save(await nextReceiptNumber());
    } catch (error) {
      if (attempt >= MAX_RECEIPT_ATTEMPTS || !isUniqueViolation(error, 'receiptNumber')) throw error;
      await new Promise((resolve) => setTimeout(resolve, 10 + Math.random() * 40));
    }
  }
}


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
  customConcepts?: { chargeId: string, concept: string }[];
  waivedLateFeeChargeIds?: string[]; // cargos a los que Direccion les perdona la mora
};

export async function registerPayment(data: RegisterPaymentInput) {
  const access = await authorize('charge.apply');
  if (!access.ok) return { success: false, error: access.error };
  const currentUser = access.user;
  // el mes en que se factura arranca en el mes actual de Mexico (el del servidor, no el del navegador)
  const { year: billingYear, month: billingMonth } = currentMexicoMonth();

  // la accion es publica: todo lo que llega se revisa, tambien los ids (un objeto { not } lo tomaria Prisma como filtro)
  if (!data || typeof data !== 'object') return { success: false, error: 'Datos incompletos para procesar el pago' };
  if (!isId(data.patientId) || !areIds(data.chargeIds) || data.chargeIds.length === 0) {
    return { success: false, error: 'Datos incompletos para procesar el pago' };
  }
  // Tarjeta (CARD) ya no se acepta en cobros nuevos: solo existe en los pagos anteriores
  if (!isCapturablePaymentMethod(data.paymentMethod)) {
    return { success: false, error: 'El método de pago no es válido.' };
  }
  const waivedIds = data.waivedLateFeeChargeIds ?? [];
  if (!areIds(waivedIds)) return { success: false, error: 'Datos incompletos para procesar el pago' };
  if (data.customDiscountReason != null && typeof data.customDiscountReason !== 'string') {
    return { success: false, error: 'El motivo del descuento no es válido.' };
  }
  // concepto que se imprime en el ticket por cargo, con tope de largo
  const rawConcepts = data.customConcepts ?? [];
  if (!Array.isArray(rawConcepts) || rawConcepts.length > MAX_CONCEPTS) {
    return { success: false, error: 'Los conceptos del ticket no son válidos.' };
  }
  const ticketConcepts = new Map<string, string>();
  for (const item of rawConcepts) {
    const concept = cleanText(item?.concept, 'El concepto del ticket', { max: MAX_TICKET_CONCEPT });
    if (!isId(item?.chargeId) || !concept.ok) {
      return { success: false, error: concept.ok ? 'Los conceptos del ticket no son válidos.' : concept.error };
    }
    if (concept.value) ticketConcepts.set(item.chargeId, concept.value);
  }

  try {
    const patientId = data.patientId;
    const chargeIds = data.chargeIds;

    // temporal: hasta que exista la autorizacion de Finanzas y Comercial, la mora la perdona Direccion
    if (waivedIds.length > 0 && !hasPermission(currentUser.role, 'lateFee.waiveDirect')) {
      return { success: false, error: 'No tienes permiso para perdonar la mora.' };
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

    // el descuento extra lleva motivo y tope: hasta el 50% sin la mora, Direccion hasta todo lo que se
    // cobra sin la mora. La mora nunca se cubre con un descuento
    const customDiscount = Number(data.customDiscount ?? 0);
    const discountError = validateCustomDiscount({
      customDiscount,
      reason: data.customDiscountReason,
      uncapped: hasPermission(currentUser.role, 'discount.uncapped'),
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

    // guardamos el pago y ponemos los cargos como pagados en la base de datos (con el folio consecutivo)
    const newPayment = await withReceiptNumber((receiptNumber) => prisma.$transaction(async (tx) => {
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

        const customConcept = ticketConcepts.get(charge.id);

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
    }));

    revalidatePath('/dashboard/cobranza');
    revalidatePath('/dashboard/pacientes');
    revalidatePath('/dashboard/reportes');
    revalidatePath('/dashboard/conciliacion'); // una transferencia queda ahi pendiente
    
    return { success: true, payment: newPayment };
  } catch (error) {
    logActionError('Error registrando pago', error);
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
async function cancelPatientPayment(paymentId: string, fromStatuses: PaymentStatus[], actorName: string): Promise<'ok' | 'stale' | 'sessions-used'> {
  return prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({ where: { id: paymentId }, select: { patientId: true } });
    // el mismo bloqueo que usan las sesiones: un uso en curso no puede leer el saldo a medio cancelar
    if (payment?.patientId) await lockPatient(tx, payment.patientId);

    const updated = await tx.payment.updateMany({
      where: { id: paymentId, status: { in: fromStatuses } },
      // queda quien y cuando: anular un pago cambia lo que se declara y debe poder rastrearse
      data: { status: 'CANCELLED', cancelledBy: actorName, cancelledAt: new Date() }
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
  const access = await authorize('conciliation.manage');
  if (!access.ok) return { success: false, error: access.error };
  // un id-objeto ({ not: 'x' }) en este updateMany aprobaria TODAS las transferencias pendientes sin conciliar
  if (!isId(paymentId)) return { success: false, error: 'La transferencia no es válida.' };
  if (!isTransferType(type)) return { success: false, error: INVALID_TRANSFER_TYPE };
  try {
    const result = type === 'PATIENT'
      ? await prisma.payment.updateMany({
          where: { id: paymentId, status: 'PENDING' },
          data: { status: 'COMPLETED', approvedBy: access.user.name, approvedAt: new Date() }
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
  } catch (error) {
    logActionError('Error al aprobar la transferencia', error);
    return { success: false, error: 'Error al aprobar la transferencia' };
  }
}

export async function rejectTransfer(paymentId: string, type: 'PATIENT' | 'SPONSOR') {
  const access = await authorize('conciliation.manage');
  if (!access.ok) return { success: false, error: access.error };
  if (!isId(paymentId)) return { success: false, error: 'La transferencia no es válida.' };
  if (!isTransferType(type)) return { success: false, error: INVALID_TRANSFER_TYPE };
  try {
    let rejected: boolean;
    if (type === 'PATIENT') {
      const outcome = await cancelPatientPayment(paymentId, ['PENDING'], access.user.name);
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
  } catch (error) {
    logActionError('Error al rechazar la transferencia', error);
    return { success: false, error: 'Error al rechazar la transferencia' };
  }
}

// anular un pago ya registrado. Temporal: hasta que exista el candado de Finanzas y Comercial,
// lo hacen directo Direccion y Sistemas
export async function voidPayment(paymentId: string) {
  const access = await authorize('payment.voidDirect');
  if (!access.ok) return { success: false, error: access.error };
  if (!isId(paymentId)) return { success: false, error: 'El pago no es válido.' };
  try {
    const outcome = await cancelPatientPayment(paymentId, ['COMPLETED', 'PENDING'], access.user.name);
    if (outcome === 'sessions-used') return { success: false, error: SESSIONS_USED_MESSAGE };
    if (outcome !== 'ok') {
      return { success: false, error: 'Este pago ya estaba anulado.' };
    }
    revalidatePath('/dashboard/cobranza');
    revalidatePath('/dashboard/pacientes');
    revalidatePath('/dashboard/conciliacion');
    revalidatePath('/dashboard/reportes');
    return { success: true };
  } catch (error) {
    logActionError('Error al anular el pago', error);
    return { success: false, error: 'Error al anular el pago' };
  }
}

// cambia a mano el mes en que se factura un pago; un pago anulado ya no se toca
export async function setPaymentBillingPeriod(paymentId: string, year: number, month: number) {
  const access = await authorize('charge.apply');
  if (!access.ok) return { success: false as const, error: access.error };
  if (!isId(paymentId)) {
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
    logActionError('Error al cambiar el mes de facturación', error);
    return { success: false as const, error: 'No se pudo cambiar el mes de facturación.' };
  }
}

export async function getPatientRecentPayments(patientId: string) {
  await assertAuthorized();
  // un id-objeto ({ not: 'x' }) listaria los pagos de otros pacientes
  if (!isId(patientId)) throw new Error('El paciente no es válido.');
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
