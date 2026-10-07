"use client";

import { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { createExtraordinaryCharge, sellPackage } from '@/lib/actions/patient.actions';
import { MAX_PACKAGE_QUANTITY, packageTotal, quantityLabel } from '@/lib/billing/packages';

export type PackageOption = {
  id: string;
  serviceName: string;
  label: string;
  frequency: number;
  price: number;
};

type Props = {
  patientId: string;
  patientName: string;
  packages?: PackageOption[];
};

const packageOptionLabel = (p: PackageOption) => `${p.serviceName} - ${p.label} ($${p.price})`;

export function ExtraChargeModal({ patientId, patientName, packages = [] }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const [mode, setMode] = useState<'free' | 'package'>('free');
  const [concept, setConcept] = useState('');
  const [amount, setAmount] = useState<number | ''>('');
  const [packageId, setPackageId] = useState('');
  const [quantity, setQuantity] = useState<number | ''>(1);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const selectedPackage = packages.find(p => p.id === packageId);
  const quantityValue = quantity === '' ? 0 : Number(quantity);

  const reset = () => {
    setConcept('');
    setAmount('');
    setPackageId('');
    setQuantity(1);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    let res;
    if (mode === 'package') {
      if (!selectedPackage) return;
      if (!Number.isInteger(quantityValue) || quantityValue < 1 || quantityValue > MAX_PACKAGE_QUANTITY) {
        alert(`La cantidad debe ser un número entero entre 1 y ${MAX_PACKAGE_QUANTITY}.`);
        return;
      }
      setIsSubmitting(true);
      res = await sellPackage(patientId, selectedPackage.id, quantityValue);
    } else {
      if (!concept || !amount) return;
      setIsSubmitting(true);
      res = await createExtraordinaryCharge(patientId, concept, Number(amount));
    }
    setIsSubmitting(false);

    if (res.success) {
      setIsOpen(false);
      reset();
    } else {
      alert(res.error);
    }
  };

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setIsOpen(true)} className="ml-2">
        Cargo Extra
      </Button>

      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="sm:max-w-110">
          <DialogHeader>
            <DialogTitle>Generar Cargo Extraordinario</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Paciente</Label>
              <Input value={patientName} disabled />
            </div>

            {packages.length > 0 && (
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" variant={mode === 'free' ? 'default' : 'outline'} onClick={() => setMode('free')}>
                  Cargo libre
                </Button>
                <Button type="button" variant={mode === 'package' ? 'default' : 'outline'} onClick={() => setMode('package')}>
                  Vender paquete
                </Button>
              </div>
            )}

            {mode === 'free' ? (
              <>
                <div className="space-y-2">
                  <Label>Concepto (Ej. Inscripción)</Label>
                  <Input required value={concept} onChange={e => setConcept(e.target.value)} placeholder="Inscripción 2026" />
                </div>
                <div className="space-y-2">
                  <Label>Monto ($)</Label>
                  <Input required type="number" min="1" value={amount} onChange={e => setAmount(Number(e.target.value))} placeholder="500" />
                </div>
              </>
            ) : (
              <>
                <div className="space-y-2">
                  <Label>Paquete</Label>
                  <Select
                    value={packageId}
                    onValueChange={(v) => { setPackageId((v as string) || ''); setQuantity(1); }}
                    items={Object.fromEntries(packages.map(p => [p.id, packageOptionLabel(p)]))}
                  >
                    <SelectTrigger><SelectValue placeholder="Selecciona paquete" /></SelectTrigger>
                    <SelectContent>
                      {packages.map(p => (
                        <SelectItem key={p.id} value={p.id}>{packageOptionLabel(p)}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {selectedPackage && (
                  <div className="grid grid-cols-2 gap-4 items-end">
                    <div className="space-y-2">
                      <Label>{quantityLabel(selectedPackage.frequency)}</Label>
                      <Input
                        required
                        type="number"
                        min={1}
                        max={MAX_PACKAGE_QUANTITY}
                        step={1}
                        value={quantity}
                        onChange={e => setQuantity(e.target.value === '' ? '' : Number(e.target.value))}
                      />
                    </div>
                    <div className="text-right">
                      <p className="text-sm text-slate-500">Total estimado</p>
                      <p className="text-xl font-bold text-slate-800">
                        ${packageTotal(selectedPackage.price, quantityValue).toLocaleString('es-MX')}
                      </p>
                    </div>
                  </div>
                )}
                <p className="text-xs text-slate-500">
                  El monto final se calcula con el precio vigente del catálogo.
                </p>
              </>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIsOpen(false)}>Cancelar</Button>
              <Button type="submit" disabled={isSubmitting || (mode === 'package' && !selectedPackage)}>
                {isSubmitting ? 'Guardando...' : 'Generar Cargo'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
