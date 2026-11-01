"use client";

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { runAction } from '@/lib/client/run-action';
import { approveTransfer, rejectTransfer } from '@/lib/actions/payment.actions';

export function ConciliationActions({ paymentId, type }: { paymentId: string; type: 'PATIENT' | 'SPONSOR' }) {
  // cual de las dos acciones esta corriendo, para que solo ese boton diga "...ando"
  const [running, setRunning] = useState<'approve' | 'reject' | null>(null);
  const confirm = useConfirm();

  const handleApprove = async () => {
    const confirmed = await confirm({
      title: 'Aprobar transferencia',
      description: '¿Confirmas que el dinero ya está en el banco?',
      confirmLabel: 'Sí, ya llegó'
    });
    if (!confirmed) return;
    setRunning('approve');
    await runAction(() => approveTransfer(paymentId, type), { success: 'Transferencia aprobada' });
    setRunning(null);
  };

  const handleReject = async () => {
    const confirmed = await confirm({
      title: 'Rechazar transferencia',
      description: type === 'PATIENT'
        ? 'Las mensualidades del paciente regresarán a pendientes para que se le vuelvan a cobrar.'
        : 'El donativo se cancelará y dejará de contar como ingreso.',
      confirmLabel: 'Rechazar',
      destructive: true
    });
    if (!confirmed) return;
    setRunning('reject');
    await runAction(() => rejectTransfer(paymentId, type), { success: 'Transferencia rechazada' });
    setRunning(null);
  };

  return (
    <div className="flex items-center justify-end gap-2">
      <Button
        variant="outline"
        size="sm"
        onClick={handleReject}
        disabled={running !== null}
        className="bg-red-50 text-red-700 hover:bg-red-100 border-red-200"
      >
        {running === 'reject' ? 'Rechazando...' : 'Rechazar'}
      </Button>
      <Button
        variant="outline"
        size="sm"
        onClick={handleApprove}
        disabled={running !== null}
        className="bg-green-50 text-green-700 hover:bg-green-100 border-green-200"
      >
        {running === 'approve' ? 'Aprobando...' : 'Aprobar'}
      </Button>
    </div>
  );
}
