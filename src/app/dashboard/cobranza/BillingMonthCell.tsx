"use client";

import { useState } from 'react';
import { Check, Pencil, X } from 'lucide-react';
import { billingYears } from '@/lib/billing/billing-period';
import { setPaymentBillingPeriod } from '@/lib/actions/payment.actions';
import { currentMexicoMonth } from '@/lib/reports/params';
import { MONTH_NAMES, monthLabel } from '@/lib/utils/format';

type Props = {
  patientName: string;
  // ultimo pago vigente del paciente; null si todavia no paga nada
  payment: { id: string; year: number; month: number } | null;
  canEdit: boolean;
};

const selectClass = 'h-8 rounded-md border border-slate-200 bg-white px-1.5 text-sm text-slate-700';

// mes en que se factura el ultimo pago: por defecto el mes del cobro, y se puede cambiar a mano
export function BillingMonthCell({ patientName, payment, canEdit }: Props) {
  const [editing, setEditing] = useState(false);
  const [month, setMonth] = useState(payment?.month ?? 1);
  const [year, setYear] = useState(payment?.year ?? 2026);
  const [saving, setSaving] = useState(false);

  if (!payment) return <span className="text-slate-400">—</span>;

  const open = () => {
    setMonth(payment.month);
    setYear(payment.year);
    setEditing(true);
  };

  const save = async () => {
    setSaving(true);
    try {
      const res = await setPaymentBillingPeriod(payment.id, year, month);
      if (res.success) setEditing(false);
      else alert(res.error);
    } catch {
      alert('No se pudo cambiar el mes. Revisa tu conexión e inténtalo de nuevo.');
    } finally {
      setSaving(false);
    }
  };

  if (editing) {
    return (
      <div className="flex items-center gap-1">
        <select aria-label={`Mes de facturación de ${patientName}`} value={month} onChange={e => setMonth(Number(e.target.value))} disabled={saving} className={selectClass}>
          {MONTH_NAMES.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
        </select>
        <select aria-label={`Año de facturación de ${patientName}`} value={year} onChange={e => setYear(Number(e.target.value))} disabled={saving} className={selectClass}>
          {billingYears(currentMexicoMonth().year).map(y => <option key={y} value={y}>{y}</option>)}
        </select>
        <button type="button" onClick={save} disabled={saving} title="Guardar" aria-label="Guardar mes de facturación" className="rounded p-1 text-emerald-600 hover:bg-emerald-50 disabled:opacity-50">
          <Check className="size-4" />
        </button>
        <button type="button" onClick={() => setEditing(false)} disabled={saving} title="Cancelar" aria-label="Cancelar" className="rounded p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-50">
          <X className="size-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1.5">
      <span className="text-slate-700">{monthLabel(payment.year, payment.month)}</span>
      {canEdit && (
        <button type="button" onClick={open} title="Cambiar el mes en que se factura" aria-label={`Cambiar el mes de facturación de ${patientName}`} className="rounded p-1 text-slate-300 hover:bg-slate-100 hover:text-slate-600">
          <Pencil className="size-3.5" />
        </button>
      )}
    </div>
  );
}
