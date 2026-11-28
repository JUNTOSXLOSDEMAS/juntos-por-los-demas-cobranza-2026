"use client";

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { runAction } from '@/lib/client/run-action';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { registerPayment } from '@/lib/actions/payment.actions';
import { cancelCharge } from '@/lib/actions/patient.actions';
import { PaymentMethod, Charge } from '@prisma/client';
import { Trash2, BadgePercent } from 'lucide-react';
import { computePaymentTotals, maxCustomDiscount, validateCustomDiscount } from '@/lib/billing/payment-totals';
import { formatMXN, monthLabel } from '@/lib/utils/format';
import { CAPTURE_PAYMENT_METHODS } from '@/lib/billing/payment-methods';
import { paymentMethodLabel } from '@/lib/utils/labels';

type PendingCharge = Charge & { calculatedLateFee: number };

type Props = {
  isOpen: boolean;
  onClose: () => void;
  patientId: string;
  patientName: string;
  pendingCharges: PendingCharge[];
  recordedBy: string;
  canWaiveLateFee?: boolean; // Direccion: perdona la mora y descuenta sin el tope de 50% (nunca la mora)
  quarterlyDiscountPct?: number;
  lateFeePct?: number; // recargo por mora de Configuracion (0.10 = 10%)
  graceDays?: number; // dias habiles de gracia de Configuracion
  initialSelectedIds?: string[]; // cargos que abren ya marcados (ej. la compra de sesiones recien generada)
};

export function PaymentModal({ 
  isOpen, 
  onClose, 
  patientId, 
  patientName, 
  pendingCharges,
  recordedBy,
  canWaiveLateFee = false,
  quarterlyDiscountPct = 0.10,
  lateFeePct = 0.10,
  graceDays = 5,
  initialSelectedIds = []
}: Props) {
  const router = useRouter();
  const confirm = useConfirm();
  const [selectedChargeIds, setSelectedChargeIds] = useState<string[]>(initialSelectedIds);
  const [customConcepts, setCustomConcepts] = useState<Record<string, string>>({});
  const [customDiscount, setCustomDiscount] = useState<number | ''>('');
  const [customDiscountReason, setCustomDiscountReason] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successPaymentId, setSuccessPaymentId] = useState<string | null>(null);
  const [cancellingChargeId, setCancellingChargeId] = useState<string | null>(null);
  const [waivedChargeIds, setWaivedChargeIds] = useState<string[]>([]);

  const toggleWaive = (id: string) => {
    setWaivedChargeIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  const handleToggleCharge = (id: string, checked: boolean) => {
    if (checked) {
      setSelectedChargeIds(prev => [...prev, id]);
    } else {
      setSelectedChargeIds(prev => prev.filter(x => x !== id));
    }
  };

  const handleConceptChange = (id: string, value: string) => {
    setCustomConcepts(prev => ({ ...prev, [id]: value }));
  };

  // Cálculos dinámicos: los mismos que hace el servidor al cobrar
  const selectedCharges = pendingCharges.filter(c => selectedChargeIds.includes(c.id));
  const isWaived = (c: PendingCharge) => canWaiveLateFee && waivedChargeIds.includes(c.id);
  const totalsInput = {
    charges: selectedCharges.map(c => ({ id: c.id, baseAmount: c.baseAmount, concept: c.concept, lateFee: c.calculatedLateFee })),
    waivedIds: selectedCharges.filter(isWaived).map(c => c.id),
    quarterlyPct: quarterlyDiscountPct,
  };
  const discountValue = Number(customDiscount) || 0;
  const totals = computePaymentTotals({ ...totalsInput, customDiscount: discountValue });
  const { totalBaseAmount, totalLateFee, lateFeeWaived: totalWaived, quarterlyDiscount: quarterlyDiscountAmount, finalAmountPaid: finalAmount } = totals;
  const isQuarterly = quarterlyDiscountAmount > 0;
  const discountCap = maxCustomDiscount(canWaiveLateFee, totals);
  const discountError = validateCustomDiscount({
    customDiscount: discountValue,
    reason: customDiscountReason,
    uncapped: canWaiveLateFee,
    totals,
  });

  // Warning de recargo
  const hasLateFeeWarning = totalLateFee > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedChargeIds.length === 0) {
      toast.error('Selecciona al menos un cargo a pagar');
      return;
    }

    if (discountError) {
      toast.error(discountError);
      return;
    }

    setIsSubmitting(true);

    const customConceptsArray = selectedChargeIds.map(id => ({
      chargeId: id,
      concept: customConcepts[id] || ''
    })).filter(c => c.concept !== '');

    const res = await runAction(() => registerPayment({
      patientId,
      chargeIds: selectedChargeIds,
      totalBaseAmount,
      totalLateFee,
      quarterlyDiscount: quarterlyDiscountAmount,
      customDiscount: discountValue,
      customDiscountReason,
      finalAmountPaid: finalAmount,
      paymentMethod,
      recordedBy,
      customConcepts: customConceptsArray,
      waivedLateFeeChargeIds: selectedCharges.filter(isWaived).map(c => c.id)
    }));

    setIsSubmitting(false);
    if (res && 'payment' in res && res.payment) {
      setSuccessPaymentId(res.payment.id);
      setSelectedChargeIds([]);
      setCustomConcepts({});
      setCustomDiscount('');
      setWaivedChargeIds([]);
    } else {
      // si el total cambio (ej. un cargo vencio mientras estaba abierto), se recargan los montos de la pagina
      router.refresh();
    }
  };

  const handleCancelCharge = async (chargeId: string) => {
    const confirmed = await confirm({
      title: 'Eliminar cargo extra',
      description: '¿Estás seguro de que deseas eliminar este cargo extraordinario?',
      confirmLabel: 'Eliminar',
      destructive: true
    });
    if (!confirmed) return;
    setCancellingChargeId(chargeId);
    const res = await runAction(() => cancelCharge(chargeId), { success: 'Cargo eliminado' });
    setCancellingChargeId(null);
    // se cierra la ventana y la pagina recarga los cargos
    if (res) onClose();
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => {
      if (!open) {
        setSuccessPaymentId(null);
        onClose();
      }
    }}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>{successPaymentId ? 'Pago Exitoso' : `Registrar Pago - ${patientName}`}</DialogTitle>
        </DialogHeader>

        {successPaymentId ? (
          <div className="py-10 flex flex-col items-center text-center space-y-6">
            <div className="w-16 h-16 bg-green-100 text-green-600 rounded-full flex items-center justify-center mb-2">
              <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7"></path></svg>
            </div>
            <div>
              <h3 className="text-2xl font-bold text-slate-800">¡Cobro Registrado!</h3>
              <p className="text-slate-500 mt-1">El pago se ha guardado correctamente.</p>
            </div>
            <div className="flex flex-col gap-3 w-full max-w-xs mt-4">
              <Button onClick={() => window.open(`/ticket/${successPaymentId}`, '_blank')} className="w-full flex items-center gap-2" variant="default">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z"></path></svg>
                Imprimir Ticket
              </Button>
              <Button onClick={() => { setSuccessPaymentId(null); onClose(); }} variant="outline" className="w-full">
                Cerrar
              </Button>
            </div>
          </div>
        ) : (
        <form onSubmit={handleSubmit} className="grid gap-4 py-4">
          <div className="space-y-3">
            <Label>Cargos Pendientes (Estado de Cuenta)</Label>
            <div className="border rounded-md p-3 max-h-[300px] overflow-y-auto space-y-3">
              {pendingCharges.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center">No hay adeudos.</p>
              ) : (
                pendingCharges.map(c => {
                  const isChecked = selectedChargeIds.includes(c.id);
                  const defaultConceptName = !c.concept ? monthLabel(c.periodYear, c.periodMonth) : (c.concept || 'Cargo Extra');
                  return (
                  <div key={c.id} className="flex flex-col space-y-2 border-b border-slate-100 last:border-0 pb-2">
                    <div className="flex items-center space-x-3">
                      <Checkbox 
                        id={`charge-${c.id}`}
                        checked={isChecked}
                        onCheckedChange={(checked) => handleToggleCharge(c.id, checked as boolean)}
                      />
                      <label htmlFor={`charge-${c.id}`} className="text-sm flex-1 cursor-pointer">
                        {c.concept ? `${c.concept} (${monthLabel(c.periodYear, c.periodMonth)})` : monthLabel(c.periodYear, c.periodMonth)}
                        <span className="ml-2 font-semibold">{formatMXN(c.baseAmount)}</span>
                        {c.calculatedLateFee > 0 && (
                          <span className={`ml-2 text-xs ${isWaived(c) ? 'text-slate-400 line-through' : 'text-orange-600'}`}>(+{formatMXN(c.calculatedLateFee)} mora)</span>
                        )}
                      </label>
                      {canWaiveLateFee && c.calculatedLateFee > 0 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className={`px-2 ${isWaived(c) ? 'text-green-600 bg-green-50' : 'text-slate-400 hover:text-slate-600'}`}
                          onClick={() => toggleWaive(c.id)}
                          title={isWaived(c) ? 'Volver a cobrar la mora' : 'Perdonar la mora'}
                          aria-label={isWaived(c) ? 'Volver a cobrar la mora' : 'Perdonar la mora'}
                          aria-pressed={isWaived(c)}
                        >
                          <BadgePercent className="w-4 h-4" />
                        </Button>
                      )}
                      {c.concept !== null && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="text-red-500 hover:text-red-700 hover:bg-red-50 px-2"
                          onClick={() => handleCancelCharge(c.id)}
                          disabled={cancellingChargeId === c.id}
                          title="Eliminar cargo extra"
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      )}
                    </div>
                    {isChecked && (
                      <div className="pl-7 pr-2">
                         <Input 
                           placeholder="Concepto en recibo (opcional)" 
                           className="h-7 text-xs" 
                           value={customConcepts[c.id] !== undefined ? customConcepts[c.id] : defaultConceptName}
                           onChange={(e) => handleConceptChange(c.id, e.target.value)}
                         />
                      </div>
                    )}
                  </div>
                )})
              )}
            </div>
          </div>

          {hasLateFeeWarning && (
            <div className="bg-orange-50 border border-orange-200 text-orange-800 p-3 rounded-md text-sm">
              <span className="font-semibold">Aviso:</span> Se aplicará {Math.round(lateFeePct * 100)}% de recargo automáticamente por fecha de pago posterior al día hábil {graceDays} del mes.
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-4 items-center gap-2 sm:gap-4">
            <Label htmlFor="discount" className="sm:text-right">Descuento Extra ($)</Label>
            <Input 
              id="discount" 
              type="number" 
              min="0" 
              step="0.01" 
              className="sm:col-span-3" 
              value={customDiscount}
              onChange={(e) => setCustomDiscount(e.target.value === '' ? '' : Number(e.target.value))}
              placeholder="Descuento de dirección"
            />
            <p className={`sm:col-start-2 sm:col-span-3 -mt-1 text-xs ${discountValue > discountCap ? 'text-red-600 font-medium' : 'text-slate-500'}`}>
              {canWaiveLateFee ? `Máximo ${formatMXN(discountCap)}: lo que se cobra sin la mora.` : `Máximo ${formatMXN(discountCap)} (50% sin la mora); más de eso lo autoriza Dirección.`}
            </p>
          </div>

          {discountValue > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-4 items-center gap-2 sm:gap-4">
              <Label htmlFor="reason" className="sm:text-right text-xs">Motivo</Label>
              <Input 
                id="reason" 
                placeholder="Razón del descuento" 
                className="sm:col-span-3" 
                required 
                minLength={3}
                maxLength={200}
                value={customDiscountReason}
                onChange={(e) => setCustomDiscountReason(e.target.value)}
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-4 items-center gap-2 sm:gap-4">
            <Label className="sm:text-right">Método de pago</Label>
            <div className="sm:col-span-3">
              <Select 
                value={paymentMethod} 
                onValueChange={(v) => setPaymentMethod(v as PaymentMethod)}
                items={Object.fromEntries(CAPTURE_PAYMENT_METHODS.map(method => [method, paymentMethodLabel(method)]))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Seleccionar método de pago" />
                </SelectTrigger>
                <SelectContent>
                  {CAPTURE_PAYMENT_METHODS.map(method => (
                    <SelectItem key={method} value={method}>{paymentMethodLabel(method)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="mt-4 p-4 bg-slate-50 dark:bg-slate-900 rounded-md space-y-2 text-sm">
            <div className="flex justify-between">
              <span>Cargos Seleccionados ({selectedCharges.length}):</span>
              <span>{formatMXN(totalBaseAmount)}</span>
            </div>
            {totalLateFee > 0 && (
              <div className="flex justify-between text-orange-600">
                <span>Recargos por mora acumulados:</span>
                <span>+{formatMXN(totalLateFee)}</span>
              </div>
            )}
            {totalWaived > 0 && (
              <div className="flex justify-between text-slate-500">
                <span>Mora perdonada:</span>
                <span>-{formatMXN(totalWaived)}</span>
              </div>
            )}
            {isQuarterly && (
              <div className="flex justify-between text-green-600">
                <span>Descuento Trimestral (-{Math.round(quarterlyDiscountPct * 100)}%):</span>
                <span>-{formatMXN(quarterlyDiscountAmount)}</span>
              </div>
            )}
            {discountValue > 0 && (
              <div className="flex justify-between text-green-600">
                <span>Descuento Especial:</span>
                <span>-{formatMXN(totals.customDiscount)}</span>
              </div>
            )}
            <div className="flex justify-between font-bold text-lg pt-2 border-t">
              <span>Total a Cobrar:</span>
              <span>{formatMXN(finalAmount)}</span>
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={isSubmitting || selectedChargeIds.length === 0}>
              {isSubmitting ? 'Procesando...' : 'Guardar Pago'}
            </Button>
          </DialogFooter>
        </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
