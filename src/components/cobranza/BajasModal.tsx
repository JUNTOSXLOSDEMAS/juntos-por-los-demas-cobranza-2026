"use client";

import { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { runAction } from '@/lib/client/run-action';
import { formatDateMX } from '@/lib/utils/format';
import { suspendPatients } from '@/lib/actions/patient.actions';
import { SUSPENSION_REASONS, OTHER_REASON, joinReason } from '@/lib/suspension-reasons';

type SuspendablePatient = {
  id: string;
  folio: string | null;
  fullName: string;
  lastPaymentDate?: Date;
};

type Props = {
  isOpen: boolean;
  onClose: () => void;
  suspendablePatients: SuspendablePatient[];
  weeks: number; // semanas de adeudo que marca Configuracion
};

export function BajasModal({ isOpen, onClose, suspendablePatients, weeks }: Props) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [reasonOption, setReasonOption] = useState('');
  const [reasonOther, setReasonOther] = useState('');
  const reason = joinReason(reasonOption, reasonOther);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleToggle = (id: string, checked: boolean) => {
    if (checked) {
      setSelectedIds(prev => [...prev, id]);
    } else {
      setSelectedIds(prev => prev.filter(x => x !== id));
    }
  };

  const handleSelectAll = () => {
    if (selectedIds.length === suspendablePatients.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(suspendablePatients.map(p => p.id));
    }
  };

  const handleSubmit = async () => {
    if (selectedIds.length === 0) return;
    if (!reason) {
      toast.error('Selecciona un motivo para la baja');
      return;
    }
    setIsSubmitting(true);
    const res = await runAction(() => suspendPatients(selectedIds, reason), { success: 'Pacientes suspendidos' });
    setIsSubmitting(false);
    if (res) {
      onClose();
      setSelectedIds([]);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Revisar Bajas por Falta de Pago</DialogTitle>
          <DialogDescription>
            Estos pacientes tienen una mensualidad vencida desde hace más de {weeks} {weeks === 1 ? 'semana' : 'semanas'}. Selecciona los que deseas suspender del sistema. Recuerda que la deuda histórica se mantendrá.
          </DialogDescription>
        </DialogHeader>
        
        <div className="max-h-[300px] overflow-y-auto space-y-3 py-4 border-t border-b">
          {suspendablePatients.length === 0 ? (
            <p className="text-center text-muted-foreground">No hay pacientes en riesgo de suspensión.</p>
          ) : (
            <>
              <div className="flex items-center space-x-2 mb-4">
                <Checkbox 
                  id="selectAll" 
                  checked={selectedIds.length === suspendablePatients.length}
                  onCheckedChange={handleSelectAll}
                />
                <label htmlFor="selectAll" className="text-sm font-semibold cursor-pointer">Seleccionar Todos</label>
              </div>
              {suspendablePatients.map(p => (
                <div key={p.id} className="flex items-start space-x-3 p-2 hover:bg-slate-50 rounded-md border">
                  <Checkbox 
                    id={`chk-${p.id}`} 
                    checked={selectedIds.includes(p.id)}
                    onCheckedChange={(c) => handleToggle(p.id, c as boolean)}
                  />
                  <div className="grid gap-1.5 leading-none">
                    <label htmlFor={`chk-${p.id}`} className="text-sm font-medium leading-none cursor-pointer">
                      {p.folio && <span className="text-muted-foreground text-xs mr-2">{p.folio}</span>}
                      {p.fullName}
                    </label>
                    <p className="text-xs text-muted-foreground">
                      Último pago: {p.lastPaymentDate ? formatDateMX(p.lastPaymentDate) : 'Ninguno'}
                    </p>
                  </div>
                </div>
              ))}
            </>
          )}
        </div>

        <div className="py-2 px-4 space-y-2">
          <label className="text-sm font-medium">Motivo de la baja (Aplica para todos los seleccionados)</label>
          <Select value={reasonOption} onValueChange={(v) => setReasonOption((v as string) || '')}>
            <SelectTrigger><SelectValue placeholder="Selecciona un motivo" /></SelectTrigger>
            <SelectContent>
              {SUSPENSION_REASONS.map(r => (
                <SelectItem key={r} value={r}>{r}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {reasonOption === OTHER_REASON && (
            <Input
              placeholder="Escribe el motivo"
              value={reasonOther}
              onChange={e => setReasonOther(e.target.value)}
            />
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button 
            variant="destructive" 
            onClick={handleSubmit} 
            disabled={selectedIds.length === 0 || isSubmitting || !reason}
          >
            {isSubmitting ? 'Suspendiendo...' : `Suspender (${selectedIds.length})`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
