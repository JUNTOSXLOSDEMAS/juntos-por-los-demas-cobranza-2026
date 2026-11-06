import type { Metadata } from 'next';
import Link from 'next/link';
import prisma from '@/lib/prisma';
import { notFound } from 'next/navigation';
import { format } from 'date-fns';
import { PrintButton } from './PrintButton';
import { EditableConcept } from './EditableConcept';
import { requirePageUser } from '@/lib/auth-guards';
import { toMexicoTime } from '@/lib/utils/financial-rules';
import { formatDateTimeMX, formatMXN, monthLabel } from '@/lib/utils/format';
import { paymentMethodLabel } from '@/lib/utils/labels';
import { roundMoney } from '@/lib/billing/packages';

type Params = Promise<{ id: string }> | { id: string };

// el titulo de la pestaña es el nombre que propone el navegador al guardar el comprobante como PDF
export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  await requirePageUser();
  const { id } = await params;
  const payment = await prisma.payment.findUnique({ where: { id }, select: { receiptNumber: true } });
  // titulo exacto (sin el sufijo del sistema): es el nombre que propone el navegador al guardar el PDF
  return { title: { absolute: payment?.receiptNumber ? `Comprobante ${payment.receiptNumber}` : 'Comprobante de pago' } };
}

export default async function TicketPage({ params }: { params: Params }) {
  await requirePageUser();
  const resolvedParams = await params;
  // solo los campos que el recibo muestra
  const payment = await prisma.payment.findUnique({
    where: { id: resolvedParams.id },
    select: {
      id: true,
      receiptNumber: true,
      paymentDate: true,
      recordedBy: true,
      paymentMethod: true,
      status: true,
      isQuickPayment: true,
      quickPaymentName: true,
      quickPaymentNotes: true,
      totalBaseAmount: true,
      totalLateFee: true,
      quarterlyDiscount: true,
      customDiscount: true,
      finalAmountPaid: true,
      cancelledBy: true,
      cancelledAt: true,
      patient: {
        select: {
          fullName: true,
          folio: true,
          services: { select: { service: { select: { name: true } } } }
        }
      },
      chargeAllocations: {
        select: {
          id: true,
          ticketConcept: true,
          amountAllocated: true,
          charge: { select: { concept: true, periodMonth: true, periodYear: true, baseAmount: true } }
        }
      }
    }
  });

  if (!payment) {
    notFound();
  }

  // un pago anulado o una transferencia sin confirmar no deben imprimirse como un comprobante valido
  const notice = payment.status === 'CANCELLED'
    ? {
        title: 'ANULADO',
        detail: payment.cancelledBy
          ? `Este pago fue anulado por ${payment.cancelledBy}${payment.cancelledAt ? ` el ${formatDateTimeMX(payment.cancelledAt)}` : ''}: el comprobante no tiene validez.`
          : 'Este pago fue anulado: el comprobante no tiene validez.'
      }
    : payment.status === 'PENDING'
      ? { title: 'PENDIENTE DE CONCILIAR', detail: 'La transferencia aún no se confirma: este comprobante no es definitivo.' }
      : null;

  // mora que se imprime linea por linea (lo asignado a cada cargo menos su monto)
  const lineLateFeeTotal = roundMoney(payment.chargeAllocations.reduce((acc, ca) => acc + Math.max(0, ca.amountAllocated - ca.charge.baseAmount), 0));

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col items-center py-10 px-4 print:bg-white print:py-0 print:px-0 print:min-h-0 print:block">
      {/* hoja carta con margen chico; el recibo ocupa la mitad de arriba */}
      <style>{`@page { size: letter portrait; margin: 0.35in; }`}</style>

      {/* Botón de impresión (oculto al imprimir) */}
      <div className="mb-6 print:hidden">
        <PrintButton />
      </div>

      {/* Contenedor del Ticket: media hoja carta; si hay muchos conceptos crece hacia abajo en vez de recortarse */}
      <div className="bg-white w-full max-w-[7.8in] p-8 rounded-xl shadow-xl border border-slate-200 print:w-full print:max-w-[7.8in] print:shadow-none print:rounded-none print:border-0 print:border-b print:border-dashed print:border-slate-400 print:px-0 print:pt-0 print:pb-4 print:break-inside-avoid text-slate-800 print:text-black">

        {notice && (
          <div role="alert" className="mb-4 border-2 border-red-600 text-red-700 rounded-md px-4 py-2 text-center print:mb-2 print:py-1">
            <p className="font-black text-xl tracking-widest">{notice.title}</p>
            <p className="text-sm">{notice.detail}</p>
          </div>
        )}

        <div className="flex items-center justify-center gap-4 mb-5 print:mb-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-jpld.png" alt="Juntos por los Demás" className="h-14 print:h-12 object-contain grayscale print:grayscale-0" />
          <div className="text-left">
            <h1 className="font-bold text-xl uppercase tracking-widest">Comprobante de Pago</h1>
            <p className="text-sm text-slate-500">Fundación JPLD</p>
          </div>
        </div>

        <div className="grid gap-x-8 gap-y-4 md:grid-cols-2 print:grid-cols-2">
        <div>
        <div className="space-y-2 text-sm border-b pb-4 mb-4 border-slate-200 border-dashed">
          <div className="flex justify-between">
            <span className="font-medium">Folio Transacción:</span>
            <span>{payment.receiptNumber || payment.id.slice(-6).toUpperCase()}</span>
          </div>
          <div className="flex justify-between">
            <span className="font-medium">Fecha:</span>
            <span>{format(toMexicoTime(payment.paymentDate), "dd/MM/yyyy HH:mm")}</span>
          </div>
          <div className="flex justify-between">
            <span className="font-medium">Le Atendió:</span>
            <span className="uppercase">{payment.recordedBy}</span>
          </div>
          <div className="flex justify-between">
            <span className="font-medium">Método de pago:</span>
            <span>{paymentMethodLabel(payment.paymentMethod)}</span>
          </div>
        </div>

        <div className="mb-4">
          <p className="font-bold mb-1">Cliente:</p>
          <p className="text-sm uppercase">
            {payment.isQuickPayment ? payment.quickPaymentName : payment.patient?.fullName}
          </p>
          {payment.patient?.folio && (
            <p className="text-xs text-slate-500">Expediente: {payment.patient.folio}</p>
          )}
        </div>
        </div>

        <div>
        <div className="border-b pb-4 mb-4 border-slate-200 border-dashed text-sm">
          <p className="font-bold mb-2">Conceptos Pagados:</p>
          {payment.isQuickPayment ? (
            <div className="flex justify-between gap-4">
              <EditableConcept initialValue={payment.quickPaymentNotes || 'Caja Rápida / Valoración'} />
              <span className="shrink-0">{formatMXN(payment.totalBaseAmount)}</span>
            </div>
          ) : (
            <div className="space-y-1">
              {payment.chargeAllocations.map(ca => {
                const isMonthly = !ca.charge.concept;
                const periodStr = monthLabel(ca.charge.periodYear, ca.charge.periodMonth);
                const therapies = payment.patient?.services.map(s => s.service?.name).filter(Boolean).join(' + ');
                // la mora de ESTE pago: lo que se asigno menos el cargo (lo que cobraba en su momento, no el valor actual)
                const lateFee = roundMoney(ca.amountAllocated - ca.charge.baseAmount);

                let conceptName = '';
                if (ca.ticketConcept) {
                  conceptName = ca.ticketConcept;
                } else {
                  conceptName = isMonthly ? (therapies ? `${periodStr} - ${therapies}` : periodStr) : (ca.charge.concept || 'Cargo Extra');
                }

                return (
                  <div key={ca.id} className="flex flex-col print:break-inside-avoid">
                    <div className="flex justify-between gap-4">
                      <EditableConcept initialValue={conceptName} />
                      <span className="shrink-0">{formatMXN(ca.charge.baseAmount)}</span>
                    </div>
                    {lateFee > 0 && (
                      <div className="flex justify-between text-slate-500 mt-1">
                        <span>Otros cargos (Morosidad)</span>
                        <span>{formatMXN(lateFee)}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* un recibo muy largo se parte en dos hojas: la mora general y los descuentos no se separan del TOTAL */}
          <div className="print:break-inside-avoid print:break-after-avoid">
            {/* pagos anteriores no guardaban la mora por cargo: si hay mora en el pago pero ninguna linea la muestra, se imprime completa para que el total cuadre */}
            {!payment.isQuickPayment && payment.totalLateFee > 0 && lineLateFeeTotal === 0 && (
              <div className="flex justify-between text-slate-500 mt-1">
                <span>Otros cargos (Morosidad)</span>
                <span>{formatMXN(payment.totalLateFee)}</span>
              </div>
            )}
            {payment.quarterlyDiscount > 0 && (
              <div className="flex justify-between text-slate-500 mt-1">
                <span>Descuento Trimestral</span>
                <span>-{formatMXN(payment.quarterlyDiscount)}</span>
              </div>
            )}
            {payment.customDiscount > 0 && (
              <div className="flex justify-between text-slate-500 mt-1">
                <span>Desc. Dirección</span>
                <span>-{formatMXN(payment.customDiscount)}</span>
              </div>
            )}
          </div>
        </div>

        <div className={`flex justify-between items-center font-black text-2xl ${payment.status === 'CANCELLED' ? 'line-through text-slate-400' : ''}`}>
          <span>TOTAL</span>
          <span>{formatMXN(payment.finalAmountPaid)}</span>
        </div>
        </div>
        </div>

        <div className="text-center text-xs text-slate-500 mt-5 print:mt-3">
          <p>¡Gracias por tu aportación! · Juntos por los Demás A.C. · Este comprobante no tiene validez fiscal.</p>
          <p className="mt-1 print:hidden"><Link href="/privacidad" className="underline">Aviso de privacidad</Link></p>
        </div>
      </div>
    </div>
  );
}
