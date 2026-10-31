"use server";

import prisma from '@/lib/prisma';
import { assertAuthorized } from '@/lib/auth-guards';
import { toMexicoTime } from '@/lib/utils/financial-rules';
import { billingPeriodLabel, paymentBillingPeriod } from '@/lib/billing/billing-period';

export async function getAuditReportData(periodMonth: number, periodYear: number) {
  await assertAuthorized();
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
    
    // sumamos cuanto han pagado de este cargo
    const totalPaid = charge.paymentAllocations.reduce((acc, alloc) => acc + alloc.amountAllocated, 0);
    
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
      descuento: 0, // el descuento ya se le quito antes asi que aqui ponemos 0 por si acaso
      recargos: charge.lateFee,
      comentarios: patient.notes || '',
      estado: charge.status,
      horario: primaryService?.scheduleType || ''
    };
  });
}
