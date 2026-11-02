"use client";

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { PaymentModal } from '@/components/cobranza/PaymentModal';
import { PaymentHistoryModal } from '@/components/cobranza/PaymentHistoryModal';
import { Charge } from '@prisma/client';
import { History } from 'lucide-react';

type PendingCharge = Charge & { calculatedLateFee: number };

type PatientData = {
  id: string;
  fullName: string;
  pendingCharges: PendingCharge[];
};

type Props = {
  patient: PatientData;
  disabled?: boolean;
  recordedBy: string;
  canCharge?: boolean;
  canWaiveLateFee?: boolean;
  canVoidPayments?: boolean;
  quarterlyDiscountPct?: number;
  lateFeePct?: number;
  graceDays?: number;
  touch?: boolean; // tarjetas del celular: botones mas grandes
};

export function CobrarButton({ patient, disabled, recordedBy, canCharge, canWaiveLateFee, canVoidPayments, quarterlyDiscountPct, lateFeePct, graceDays, touch = false }: Props) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);

  return (
    <div className={touch ? "flex flex-1 items-center gap-2" : "flex items-center justify-end gap-2"}>
      <Button
        variant="outline"
        size={touch ? "icon-lg" : "sm"}
        onClick={() => setIsHistoryOpen(true)}
        title="Historial de Pagos"
        aria-label={`Historial de pagos de ${patient.fullName}`}
        className="text-slate-600 hover:text-primary hover:bg-primary/5 transition-all duration-200"
      >
        <History className="w-4 h-4" />
      </Button>
      {canCharge && (
        <Button
          variant="default"
          size={touch ? "lg" : "sm"}
          disabled={disabled || patient.pendingCharges.length === 0}
          onClick={() => setIsModalOpen(true)}
          className={`shadow-lg shadow-primary/20 hover:-translate-y-0.5 transition-all duration-200 active:scale-95 font-semibold ${touch ? "flex-1" : ""}`}
        >
          Cobrar
        </Button>
      )}
      {canCharge && isModalOpen && (
        <PaymentModal 
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          patientId={patient.id}
          patientName={patient.fullName}
          pendingCharges={patient.pendingCharges}
          recordedBy={recordedBy}
          canWaiveLateFee={canWaiveLateFee}
          quarterlyDiscountPct={quarterlyDiscountPct}
          lateFeePct={lateFeePct}
          graceDays={graceDays}
        />
      )}
      {isHistoryOpen && (
        <PaymentHistoryModal 
          isOpen={isHistoryOpen}
          onClose={() => setIsHistoryOpen(false)}
          patientId={patient.id}
          patientName={patient.fullName}
          canVoid={canVoidPayments}
        />
      )}
    </div>
  );
}
