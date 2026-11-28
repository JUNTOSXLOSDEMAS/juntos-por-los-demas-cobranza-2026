"use client";

import { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Edit } from 'lucide-react';
import { PatientForm } from '@/app/dashboard/pacientes/PatientForm';
import type { getPatientsWithPaymentStatus } from '@/lib/actions/patient.actions';

type ServicePriceData = {
  id: string;
  serviceId: string;
  frequency: number;
  scheduleType: string;
  monthlyPrice: number;
  label?: string | null;
  service: { id: string; name: string; isOneTime: boolean; }
};

type PatientRow = Awaited<ReturnType<typeof getPatientsWithPaymentStatus>>[number];

type Props = {
  patient: PatientRow;
  groupedServices: Record<string, ServicePriceData[]>;
  touch?: boolean; // tarjetas del celular: boton mas grande
};

export function EditPatientModal({ patient, groupedServices, touch = false }: Props) {
  const [isOpen, setIsOpen] = useState(false);

  // buscar la tarifa del paciente; si hay paquetes con las mismas sesiones (normal y convenio)
  // se prefiere el que coincide con el precio pactado
  const currentServiceGroup = groupedServices[patient.serviceName] || [];
  const candidates = currentServiceGroup.filter(p => p.frequency === patient.frequency && p.scheduleType === patient.scheduleType);
  const currentPriceObj = candidates.find(p => p.monthlyPrice === patient.baseAmount) ?? candidates[0];

  const initialData = {
    id: patient.id,
    folio: patient.folio,
    fullName: patient.fullName,
    lastName1: patient.lastName1,
    lastName2: patient.lastName2,
    firstNames: patient.firstNames,
    serviceName: patient.serviceName,
    priceId: currentPriceObj?.id || '',
    agreedPrice: patient.baseAmount,
    quantity: patient.quantity ?? 1,
    status: patient.status,
    suspensionReason: patient.suspensionReason
  };

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger 
        render={
          <Button variant="outline" size={touch ? "icon-lg" : "sm"} title="Editar paciente" aria-label={`Editar a ${patient.fullName}`}>
            <Edit className="w-4 h-4" aria-hidden="true" />
          </Button>
        }
      />
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Editar Paciente</DialogTitle>
        </DialogHeader>
        <div className="mt-4">
          <PatientForm 
            groupedServices={groupedServices} 
            initialData={initialData} 
            onSuccess={() => setIsOpen(false)}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
