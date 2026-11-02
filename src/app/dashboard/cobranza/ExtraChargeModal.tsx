"use client";

import { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Plus } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { runAction } from '@/lib/client/run-action';
import { createExtraordinaryCharge } from '@/lib/actions/patient.actions';

type Props = {
  touch?: boolean; // tarjetas del celular: boton mas grande
  patientId: string;
  patientName: string;
};

export function ExtraChargeModal({ patientId, patientName, touch = false }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const [concept, setConcept] = useState('');
  const [amount, setAmount] = useState<number | ''>('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!concept || !amount) return;

    setIsSubmitting(true);
    const res = await runAction(() => createExtraordinaryCharge(patientId, concept, Number(amount)), { success: 'Cargo extra agregado' });
    setIsSubmitting(false);

    if (res) {
      setIsOpen(false);
      setConcept('');
      setAmount('');
    }
  };

  return (
    <>
      <Button variant="outline" size={touch ? "icon-lg" : "sm"} onClick={() => setIsOpen(true)} title="Cargo extra" aria-label={`Cargo extra para ${patientName}`}>
        <Plus className="w-4 h-4" aria-hidden="true" />
      </Button>

      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="sm:max-w-110">
          <DialogHeader>
            <DialogTitle>Generar Cargo Extraordinario</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="paciente">Paciente</Label>
              <Input id="paciente" value={patientName} disabled />
            </div>
            <div className="space-y-2">
              <Label htmlFor="concepto-ej-inscripcion">Concepto (Ej. Inscripción)</Label>
              <Input id="concepto-ej-inscripcion" required value={concept} onChange={e => setConcept(e.target.value)} placeholder="Inscripción 2026" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="monto">Monto ($)</Label>
              <Input id="monto" required type="number" min="1" value={amount} onChange={e => setAmount(Number(e.target.value))} placeholder="500" />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIsOpen(false)}>Cancelar</Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Guardando...' : 'Generar Cargo'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
