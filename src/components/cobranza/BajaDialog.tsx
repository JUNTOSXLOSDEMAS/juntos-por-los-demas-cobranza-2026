"use client";

import { useState } from 'react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { updatePatientStatus } from '@/lib/actions/patient.actions';
import { runAction } from '@/lib/client/run-action';
import { SUSPENSION_REASONS, OTHER_REASON, joinReason } from '@/lib/suspension-reasons';

export type BajaPatient = { id: string; fullName: string };

// baja definitiva con motivo (el reporte de bajas los agrupa). Se usa desde Pacientes y desde Cobranza.
// Mientras no hay paciente el dialogo no existe, asi cada baja empieza con el motivo en blanco
export function BajaDialog({ patient, onClose }: { patient: BajaPatient | null; onClose: () => void }) {
  if (!patient) return null;
  return <BajaDialogContent patient={patient} onClose={onClose} />;
}

function BajaDialogContent({ patient, onClose }: { patient: BajaPatient; onClose: () => void }) {
  const [reasonOption, setReasonOption] = useState('');
  const [reasonOther, setReasonOther] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const handleBaja = async (e: React.FormEvent) => {
    e.preventDefault();
    const reason = joinReason(reasonOption, reasonOther);
    if (!reason) {
      toast.error('Selecciona el motivo de la baja');
      return;
    }
    setIsSaving(true);
    const res = await runAction(() => updatePatientStatus(patient.id, 'INACTIVE', reason), { success: 'Paciente dado de baja' });
    setIsSaving(false);
    if (res) onClose();
  };

  return (
    // mientras se guarda no se puede cerrar: si se cerrara y se abriera otra baja, la respuesta de esta
    // cerraria el dialogo equivocado
    <Dialog open onOpenChange={(open) => { if (!open && !isSaving) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Baja definitiva</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleBaja} className="space-y-4 pt-2">
          <p className="text-sm text-slate-600">
            ¿Dar de baja definitiva a <span className="font-semibold">{patient.fullName}</span>? Ya no se le generarán cargos.
          </p>
          <div className="space-y-2">
            <Label htmlFor="motivo-de-la-baja">Motivo de la baja</Label>
            <Select value={reasonOption} onValueChange={(v) => setReasonOption((v as string) || '')}>
              <SelectTrigger id="motivo-de-la-baja" className="w-full"><SelectValue placeholder="Selecciona un motivo" /></SelectTrigger>
              <SelectContent>
                {SUSPENSION_REASONS.map(r => (
                  <SelectItem key={r} value={r}>{r}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {reasonOption === OTHER_REASON && (
              <Input value={reasonOther} onChange={(e) => setReasonOther(e.target.value)} placeholder="Escribe el motivo" />
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={isSaving}>Cancelar</Button>
            <Button type="submit" variant="destructive" disabled={isSaving}>
              {isSaving ? 'Guardando...' : 'Dar de baja'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
