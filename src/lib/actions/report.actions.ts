"use server";

import prisma from '@/lib/prisma';
import { assertAuthorized } from '@/lib/auth-guards';
import { toMexicoTime } from '@/lib/utils/financial-rules';
import { billingPeriodLabel, paymentBillingPeriod } from '@/lib/billing/billing-period';
import { allocationDiscount } from '@/lib/billing/payment-totals';
import { roundMoney } from '@/lib/billing/packages';
import { currentMexicoMonth, FIRST_REPORT_YEAR } from '@/lib/reports/params';

export async function getAuditReportData(periodMonth: number, periodYear: number) {
  await assertAuthorized();
  // un objeto ({ gt: 0 }) en lugar del numero lo tomaria Prisma como filtro y traeria todos los periodos
  if (!Number.isInteger(periodMonth) || periodMonth < 1 || periodMonth > 12
    || !Number.isInteger(periodYear) || periodYear < FIRST_REPORT_YEAR || periodYear > currentMexicoMonth().year) {
    throw new Error('Periodo inválido.');
  }
  const charges = await prisma.charge.findMany({
    where: {
      periodMonth,
      periodYear,
      patient: {
        status: { not: 'INACTIVE' }
      }
    },
    include: {
      patient: {
        include: {
          services: {
            include: { service: true }
          }
        }
      },
      // un pago anulado regresa el cargo a pendiente pero conserva sus asignaciones: no es dinero pagado
      paymentAllocations: {
        where: { payment: { status: { not: 'CANCELLED' } } },
        include: { payment: true }
      }
    },
    orderBy: { patient: { fullName: 'asc' } }
  });

  return charges.map(charge => {
    const patient = charge.patient;
    const primaryService = patient.services[0];
    
    // lo que se pagó de este cargo: lo asignado menos la parte que le toca de los descuentos del pago
    const discount = roundMoney(charge.paymentAllocations.reduce((acc, alloc) => acc + allocationDiscount(alloc.amountAllocated, alloc.payment), 0));
    const totalPaid = roundMoney(charge.paymentAllocations.reduce((acc, alloc) => acc + alloc.amountAllocated, 0) - discount);
    
    // agarramos la fecha del primer pago para ver en que semana pagaron
    const firstPaymentDate = charge.paymentAllocations.length > 0 
      ? charge.paymentAllocations[0].payment.paymentDate 
      : null;
    
    const weekOfPayment = firstPaymentDate 
      ? Math.ceil(toMexicoTime(firstPaymentDate).getDate() / 7) 
      : null;

    // el mes en que se factura es el del primer pago que cubrio este cargo
    const firstPayment = charge.paymentAllocations[0]?.payment;
    const billingMonthLabel = firstPayment ? billingPeriodLabel(paymentBillingPeriod(firstPayment)) : '';

    return {
      id: charge.id,
      semanaDePago: weekOfPayment,
      mesFactura: billingMonthLabel,
      area: primaryService?.service.name || 'N/A',
      folio: patient.folio || '',
      nombre: patient.fullName,
      servicio: primaryService?.service.name || 'N/A',
      vxs: primaryService?.frequency || 0,
      pago: totalPaid,
      precioDeLista: charge.baseAmount,
      inscripcionORecargo: charge.concept || '',
      descuento: discount,
      recargos: charge.lateFee,
      comentarios: patient.notes || '',
      estado: charge.status,
      horario: primaryService?.scheduleType || ''
    };
  });
}
