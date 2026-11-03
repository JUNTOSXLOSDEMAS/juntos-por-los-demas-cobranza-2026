"use client";

import { useCallback, useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { getPatientRecentPayments, voidPayment } from '@/lib/actions/payment.actions';
import { formatDateTimeMX, formatMXN, monthLabel } from '@/lib/utils/format';
import { paymentMethodLabel, paymentStatusText } from '@/lib/utils/labels';
import { billingPeriodLabel, paymentBillingPeriod } from '@/lib/billing/billing-period';
import { Trash2, Printer } from 'lucide-react';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { runAction } from '@/lib/client/run-action';

type Payment = Awaited<ReturnType<typeof getPatientRecentPayments>>[number];

type Props = {
  isOpen: boolean;
  onClose: () => void;
  patientId: string;
  patientName: string;
  canVoid?: boolean;
};

export function PaymentHistoryModal({ isOpen, onClose, patientId, patientName, canVoid }: Props) {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const confirm = useConfirm();

  // al abrir, y si se cierra antes de que llegue la respuesta no se actualiza nada
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    getPatientRecentPayments(patientId).then(data => {
      if (cancelled) return;
      setPayments(data);
      setLoadFailed(false);
      setIsLoading(false);
    }).catch(() => {
      if (cancelled) return;
      setLoadFailed(true);
      setIsLoading(false);
    });
    return () => { cancelled = true; };
  }, [isOpen, patientId]);

  // despues de anular un pago se vuelve a pedir la lista
  const reloadPayments = useCallback(async () => {
    setIsLoading(true);
    setLoadFailed(false);
    try {
      setPayments(await getPatientRecentPayments(patientId));
    } catch {
      setLoadFailed(true);
    } finally {
      setIsLoading(false);
    }
  }, [patientId]);

  const handleCancel = async (paymentId: string) => {
    const confirmed = await confirm({
      title: 'Anular pago',
      description: 'Los cargos asociados regresarán a pendientes y el recibo quedará marcado como anulado.',
      confirmLabel: 'Anular pago',
      destructive: true
    });
    if (!confirmed) return;

    setCancellingId(paymentId);
    const res = await runAction(() => voidPayment(paymentId), { success: 'Pago anulado' });
    setCancellingId(null);
    if (res) reloadPayments();
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Historial de Pagos - {patientName}</DialogTitle>
        </DialogHeader>
        
        <div className="mt-4 space-y-4">
          {isLoading ? (
            <p className="text-sm text-slate-500">Cargando pagos...</p>
          ) : loadFailed ? (
            <p className="text-sm text-red-600">No se pudo cargar el historial. Cierra la ventana e inténtalo de nuevo.</p>
          ) : payments.length === 0 ? (
            <p className="text-sm text-slate-500">No hay pagos recientes registrados para este paciente.</p>
          ) : (
            <div className="space-y-3">
              {payments.map(payment => (
                <div key={payment.id} className="flex items-center justify-between p-4 bg-slate-50 border rounded-lg">
                  <div>
                    <p className="font-bold">{formatMXN(payment.finalAmountPaid)} - {paymentMethodLabel(payment.paymentMethod)}</p>
                    <p className="text-xs text-slate-500">Fecha: {formatDateTimeMX(payment.paymentDate)} | Estado: {paymentStatusText(payment.status)}</p>
                    <p className="text-xs text-slate-500">Folio: {payment.receiptNumber || payment.id.slice(-6).toUpperCase()}</p>
                    <p className="text-xs text-slate-500">
                      Mes en que se factura: {billingPeriodLabel(paymentBillingPeriod({
                        billingMonth: payment.billingMonth,
                        billingYear: payment.billingYear,
                        paymentDate: new Date(payment.paymentDate)
                      }))}
                      {payment.billingChangedBy && (
                        <span className="text-amber-700">
                          {' '}· cambiado a mano por {payment.billingChangedBy}
                          {payment.billingChangedAt ? ` el ${formatDateTimeMX(payment.billingChangedAt)}` : ''}
                        </span>
                      )}
                    </p>
                    {payment.approvedBy && (
                      <p className="text-xs text-slate-500">
                        Transferencia confirmada por {payment.approvedBy}
                        {payment.approvedAt ? ` el ${formatDateTimeMX(payment.approvedAt)}` : ''}
                      </p>
                    )}
                    {payment.chargeAllocations?.length > 0 && (
                      <div className="mt-1 text-xs text-blue-600">
                        Meses cubiertos: {payment.chargeAllocations.map(ca => monthLabel(ca.charge.periodYear, ca.charge.periodMonth)).join(', ')}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => window.open(`/ticket/${payment.id}`, '_blank')}
                      title="Reimprimir ticket"
                      className="flex items-center gap-2"
                    >
                      <Printer className="w-4 h-4" />
                      Reimprimir
                    </Button>
                    {canVoid && (
                      <Button
                        variant="destructive"
                        size="sm"
                        onClick={() => handleCancel(payment.id)}
                        disabled={cancellingId === payment.id}
                        className="flex items-center gap-2"
                      >
                        <Trash2 className="w-4 h-4" />
                        {cancellingId === payment.id ? 'Anulando...' : 'Anular Pago'}
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
