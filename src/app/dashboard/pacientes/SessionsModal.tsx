"use client";

import { useEffect, useState } from 'react';
import type { Charge } from '@prisma/client';
import { format } from 'date-fns';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { QuantityStepper } from '@/components/cobranza/QuantityStepper';
import { PaymentModal } from '@/components/cobranza/PaymentModal';
import type { getPatientsWithPaymentStatus } from '@/lib/actions/patient.actions';
import { adjustSessions, buySessions, getSessionHistory, registerSessionUse } from '@/lib/actions/session.actions';
import { MAX_PACKAGE_QUANTITY, packageLabel, packageTotal } from '@/lib/billing/packages';
import {
  MAX_SESSION_ADJUSTMENT,
  MAX_SESSION_NOTE_LENGTH,
  sessionMovementLabel,
  sessionsText,
  type SessionBalance
} from '@/lib/billing/sessions';
import { Minus, Plus, SlidersHorizontal } from 'lucide-react';
import { toast } from 'sonner';
import { formatMXN } from '@/lib/utils/format';
import { runAction } from '@/lib/client/run-action';

type HistoryRow = Awaited<ReturnType<typeof getSessionHistory>>[number];
type PatientRow = Awaited<ReturnType<typeof getPatientsWithPaymentStatus>>[number];
type PendingCharge = Charge & { calculatedLateFee: number };

// paquetes del catalogo del servicio del paciente (los activos)
export type SessionPackage = { id: string; label?: string | null; frequency: number; monthlyPrice: number };

type Props = {
  patient: PatientRow;
  packages: SessionPackage[];
  balance: SessionBalance;
  canEdit: boolean; // comprar y usar sesiones (aplicar cobro)
  canWaiveLateFee: boolean; // temporal: Direccion perdona la mora al cobrar
  canAdjust: boolean; // ajuste manual del saldo (Configuracion)
  recordedBy: string;
  paymentRules: { quarterlyDiscountPct: number; lateFeePct: number; graceDays: number };
  onClose: () => void;
};

const chargeStatusLabel: Record<string, { text: string; className: string }> = {
  PAID: { text: 'Pagada', className: 'text-green-700 bg-green-50' },
  PENDING: { text: 'Por pagar', className: 'text-orange-700 bg-orange-50' },
  CANCELLED: { text: 'Cancelada', className: 'text-slate-500 bg-slate-100' }
};

export function SessionsModal({ patient, packages, balance, canEdit, canWaiveLateFee, canAdjust, recordedBy, paymentRules, onClose }: Props) {
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isWorking, setIsWorking] = useState(false);
  const [mode, setMode] = useState<'none' | 'use' | 'buy' | 'adjust'>('none');
  const [useNote, setUseNote] = useState('');
  const [buyQuantity, setBuyQuantity] = useState(1);
  // vacio = el paquete con el que se dio de alta al paciente, a su precio pactado
  const [packageId, setPackageId] = useState('');
  const [adjustDelta, setAdjustDelta] = useState<number | ''>('');
  const [adjustReason, setAdjustReason] = useState('');
  const [paying, setPaying] = useState<{ charges: PendingCharge[]; chargeId: string } | null>(null);

  const chosenPackage = packages.find(p => p.id === packageId);
  const sessionsPerUnit: number = chosenPackage?.frequency ?? (patient.frequency || 1);
  const unitPrice: number = chosenPackage?.monthlyPrice ?? patient.baseAmount;
  const isActive = patient.status === 'ACTIVE';
  const canOperate = canEdit && isActive;

  // el historial se vuelve a pedir al abrir y cada vez que cambia el saldo (tras comprar, pagar o restar)
  const [historyVersion, setHistoryVersion] = useState(0);
  const [historyFailed, setHistoryFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    getSessionHistory(patient.id)
      .then(rows => { if (!cancelled) { setHistory(rows); setHistoryFailed(false); } })
      .catch(() => { if (!cancelled) { setHistory([]); setHistoryFailed(true); } })
      .finally(() => { if (!cancelled) setIsLoading(false); });
    return () => { cancelled = true; };
  }, [patient.id, balance.available, balance.pending, historyVersion]);

  const reset = () => {
    setMode('none');
    setUseNote('');
    setBuyQuantity(1);
    setPackageId('');
    setAdjustDelta('');
    setAdjustReason('');
  };

  const handleUse = async () => {
    setIsWorking(true);
    const res = await runAction(() => registerSessionUse(patient.id, useNote), { success: 'Sesión registrada' });
    setIsWorking(false);
    if (res) reset();
  };

  const handleBuy = async () => {
    setIsWorking(true);
    const res = await runAction(() => buySessions(patient.id, buyQuantity, packageId || undefined));
    setIsWorking(false);
    const charge = res && 'charge' in res ? res.charge : undefined;
    if (!charge) return;
    // se cobra ahi mismo: el cargo nuevo abre marcado en la ventana de cobro de siempre
    reset();
    setPaying({
      chargeId: charge.id,
      charges: [...patient.pendingCharges, { ...charge, calculatedLateFee: 0 }]
    });
  };

  const handleAdjust = async () => {
    if (adjustDelta === '' || !Number.isInteger(adjustDelta) || adjustDelta === 0) {
      toast.error('Escribe un número entero distinto de cero.');
      return;
    }
    setIsWorking(true);
    const res = await runAction(() => adjustSessions(patient.id, adjustDelta, adjustReason), { success: 'Saldo ajustado' });
    setIsWorking(false);
    if (res) reset();
  };

  if (paying) {
    return (
      <PaymentModal
        isOpen
        onClose={() => { setPaying(null); setHistoryVersion(v => v + 1); }}
        patientId={patient.id}
        patientName={patient.fullName}
        pendingCharges={paying.charges}
        recordedBy={recordedBy}
        canWaiveLateFee={canWaiveLateFee}
        quarterlyDiscountPct={paymentRules.quarterlyDiscountPct}
        lateFeePct={paymentRules.lateFeePct}
        graceDays={paymentRules.graceDays}
        initialSelectedIds={[paying.chargeId]}
      />
    );
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>Sesiones - {patient.fullName}</DialogTitle>
        </DialogHeader>

        <div className="rounded-xl bg-blue-50 border border-blue-100 p-5 text-center">
          <p className="text-sm text-blue-800">Sesiones disponibles</p>
          <p className="text-5xl font-extrabold text-blue-900 tabular-nums">{balance.available}</p>
          {balance.pending > 0 && (
            <p className="mt-2 text-sm text-orange-700">
              + {sessionsText(balance.pending)} por pagar (aún no se pueden usar)
            </p>
          )}
        </div>

        {!isActive && (
          <p className="text-sm text-amber-700">El paciente no está activo: no se pueden registrar ni comprar sesiones.</p>
        )}

        {canOperate && mode === 'none' && (
          <div className="grid grid-cols-2 gap-3">
            <Button variant="outline" disabled={balance.available < 1} onClick={() => setMode('use')} className="gap-2">
              <Minus className="w-4 h-4" /> Registrar sesión
            </Button>
            <Button onClick={() => setMode('buy')} className="gap-2">
              <Plus className="w-4 h-4" /> Comprar sesiones
            </Button>
          </div>
        )}

        {canOperate && mode === 'use' && (
          <div className="space-y-3 rounded-xl border p-4">
            <p className="text-sm text-slate-700">
              Se restará 1 sesión. Quedarán <span className="font-semibold">{balance.available - 1}</span>.
            </p>
            <div className="space-y-1">
              <Label htmlFor="useNote">Nota (opcional)</Label>
              <Input id="useNote" maxLength={MAX_SESSION_NOTE_LENGTH} value={useNote} onChange={e => setUseNote(e.target.value)} placeholder="Ej. visita del martes" />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={reset} disabled={isWorking}>Cancelar</Button>
              <Button onClick={handleUse} disabled={isWorking}>{isWorking ? 'Guardando...' : 'Confirmar'}</Button>
            </div>
          </div>
        )}

        {canOperate && mode === 'buy' && (
          <div className="space-y-4 rounded-xl border p-4">
            {packages.length > 1 && (
              <div className="space-y-1">
                <Label htmlFor="packageId">Paquete</Label>
                <select
                  id="packageId"
                  value={packageId}
                  onChange={e => setPackageId(e.target.value)}
                  disabled={isWorking}
                  className="h-9 w-full rounded-lg border border-input bg-white px-2 text-sm"
                >
                  <option value="">
                    Su paquete actual · {formatMXN(patient.baseAmount)} por {sessionsText(patient.frequency || 1)}
                  </option>
                  {packages.map(p => (
                    <option key={p.id} value={p.id}>
                      {packageLabel(p)} · {formatMXN(p.monthlyPrice)}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="flex items-center justify-between gap-4">
              <div>
                <Label>{packages.length > 1 ? 'Cantidad de paquetes' : 'Sesiones a comprar'}</Label>
                <p className="text-xs text-slate-500">
                  {sessionsPerUnit > 1
                    ? `${formatMXN(unitPrice)} por paquete de ${sessionsText(sessionsPerUnit)}`
                    : `${formatMXN(unitPrice)} por sesión${chosenPackage ? '' : ' (precio pactado)'}`}
                </p>
              </div>
              <QuantityStepper value={buyQuantity} onChange={setBuyQuantity} max={MAX_PACKAGE_QUANTITY} disabled={isWorking} />
            </div>
            <div className="flex items-end justify-between">
              <p className="text-xs text-slate-500">Se suman al saldo cuando el cargo se pague.</p>
              <div className="text-right">
                <p className="text-sm text-slate-500">Total a cobrar</p>
                <p className="text-2xl font-bold text-slate-800">
                  {formatMXN(packageTotal(unitPrice, buyQuantity))}
                </p>
                {sessionsPerUnit > 1 && (
                  <p className="text-xs text-slate-500">{sessionsText(sessionsPerUnit * buyQuantity)}</p>
                )}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={reset} disabled={isWorking}>Cancelar</Button>
              <Button onClick={handleBuy} disabled={isWorking}>{isWorking ? 'Generando...' : 'Comprar y cobrar'}</Button>
            </div>
          </div>
        )}

        {canAdjust && isActive && mode === 'none' && (
          <button
            type="button"
            onClick={() => setMode('adjust')}
            className="flex items-center gap-1.5 self-start text-xs text-slate-500 hover:text-slate-800"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" /> Ajustar saldo (Dirección o Sistemas)
          </button>
        )}

        {canAdjust && mode === 'adjust' && (
          <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/50 p-4">
            <p className="text-xs text-amber-800">
              Para capturar el saldo inicial o corregir un error. Usa un número negativo para restar. Queda en el historial.
            </p>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label htmlFor="adjustDelta">Sesiones (±)</Label>
                <Input
                  id="adjustDelta"
                  type="number"
                  step={1}
                  min={-MAX_SESSION_ADJUSTMENT}
                  max={MAX_SESSION_ADJUSTMENT}
                  value={adjustDelta}
                  onChange={e => setAdjustDelta(e.target.value === '' ? '' : Number(e.target.value))}
                />
              </div>
              <div className="col-span-2 space-y-1">
                <Label htmlFor="adjustReason">Motivo</Label>
                <Input id="adjustReason" maxLength={MAX_SESSION_NOTE_LENGTH} value={adjustReason} onChange={e => setAdjustReason(e.target.value)} placeholder="Ej. saldo inicial" />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={reset} disabled={isWorking}>Cancelar</Button>
              <Button onClick={handleAdjust} disabled={isWorking}>{isWorking ? 'Guardando...' : 'Aplicar ajuste'}</Button>
            </div>
          </div>
        )}

        <div className="space-y-2">
          <p className="text-sm font-semibold text-slate-700">Historial</p>
          {isLoading ? (
            <p className="text-sm text-slate-500">Cargando...</p>
          ) : historyFailed ? (
            <p className="text-sm text-red-600">No se pudo cargar el historial. Cierra la ventana e inténtalo de nuevo.</p>
          ) : history.length === 0 ? (
            <p className="text-sm text-slate-500">Sin movimientos todavía.</p>
          ) : (
            <ul className="divide-y rounded-xl border text-sm">
              {history.map(m => {
                const status = m.chargeStatus ? chargeStatusLabel[m.chargeStatus] : null;
                return (
                  <li key={m.id} className="flex items-start justify-between gap-3 p-3">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-800">
                        {sessionMovementLabel(m.type, patient.serviceName)}
                        {status && (
                          <span className={`ml-2 rounded-full px-2 py-0.5 text-xs font-medium ${status.className}`}>{status.text}</span>
                        )}
                      </p>
                      <p className="text-xs text-slate-500">
                        {format(new Date(m.createdAt), 'dd/MM/yyyy HH:mm')} · {m.recordedBy}
                      </p>
                      {m.notes && <p className="text-xs text-slate-500 break-words">{m.notes}</p>}
                    </div>
                    <span className={`shrink-0 font-bold tabular-nums ${m.sessions > 0 ? 'text-green-700' : 'text-red-600'}`}>
                      {m.sessions > 0 ? `+${m.sessions}` : m.sessions}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
