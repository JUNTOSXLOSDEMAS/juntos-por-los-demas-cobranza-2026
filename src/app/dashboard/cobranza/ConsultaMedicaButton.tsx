"use client";

import { useState } from 'react';
import { Stethoscope } from 'lucide-react';
import type { Charge } from '@prisma/client';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PaymentModal } from '@/components/cobranza/PaymentModal';
import { registerConsultation } from '@/lib/actions/consultation.actions';
import { runAction } from '@/lib/client/run-action';
import { CONSULTATION_PATIENT_ID, CONSULTATION_PATIENT_NAME, MAX_CONSULTATION_NOTE } from '@/lib/billing/consultation';

type Props = {
  recordedBy: string;
  canWaiveLateFee: boolean;
  quarterlyDiscountPct: number;
  lateFeePct: number;
  graceDays: number;
};

// Consulta medica: se anota el nombre, se genera el cargo con el precio del catalogo (lo pone el
// servidor) y se abre la ventana de cobro de siempre con ese cargo ya marcado.
export function ConsultaMedicaButton({ recordedBy, canWaiveLateFee, quarterlyDiscountPct, lateFeePct, graceDays }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const [note, setNote] = useState('');
  const [isWorking, setIsWorking] = useState(false);
  const [charge, setCharge] = useState<Charge | null>(null);

  const close = () => {
    setIsOpen(false);
    setNote('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsWorking(true);
    const res = await runAction(() => registerConsultation(note));
    setIsWorking(false);
    const created = res && 'charge' in res ? res.charge : undefined;
    if (!created) return;
    close();
    setCharge(created);
  };

  return (
    <>
      <Button variant="outline" className="gap-2" onClick={() => setIsOpen(true)}>
        <Stethoscope className="w-4 h-4" aria-hidden="true" />
        Consulta Médica
      </Button>

      <Dialog open={isOpen} onOpenChange={(open) => { if (!open && !isWorking) close(); }}>
        <DialogContent className="sm:max-w-110">
          <DialogHeader>
            <DialogTitle>Nueva Consulta Médica</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4 pt-2">
            <p className="text-sm text-slate-600">
              Se cobra a <span className="font-semibold">{CONSULTATION_PATIENT_NAME}</span> al precio de la consulta.
            </p>
            <div className="space-y-2">
              <Label htmlFor="nombre-de-la-consulta">Nombre de quien recibe la consulta (opcional)</Label>
              <Input
                id="nombre-de-la-consulta"
                maxLength={MAX_CONSULTATION_NOTE}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ej. María López"
                autoFocus
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={close} disabled={isWorking}>Cancelar</Button>
              <Button type="submit" disabled={isWorking}>{isWorking ? 'Generando...' : 'Generar y cobrar'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {charge && (
        <PaymentModal
          isOpen
          onClose={() => setCharge(null)}
          patientId={CONSULTATION_PATIENT_ID}
          patientName={CONSULTATION_PATIENT_NAME}
          pendingCharges={[{ ...charge, calculatedLateFee: 0 }]}
          recordedBy={recordedBy}
          canWaiveLateFee={canWaiveLateFee}
          quarterlyDiscountPct={quarterlyDiscountPct}
          lateFeePct={lateFeePct}
          graceDays={graceDays}
          initialSelectedIds={[charge.id]}
        />
      )}
    </>
  );
}
