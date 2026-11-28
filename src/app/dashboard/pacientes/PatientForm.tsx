"use client";

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { runAction } from '@/lib/client/run-action';
import type { PatientStatus } from '@prisma/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { QuantityStepper } from '@/components/cobranza/QuantityStepper';
import { createPatient, updatePatient, updatePatientName } from '@/lib/actions/patient.actions';
import { SUSPENSION_REASONS, OTHER_REASON, splitReason, joinReason } from '@/lib/suspension-reasons';
import { MAX_PACKAGE_QUANTITY, packageLabel, packageTotal } from '@/lib/billing/packages';
import { formatMXN } from '@/lib/utils/format';
import { PATIENT_STATUS_ITEMS, patientStatusLabel } from '@/lib/utils/labels';
import { buildFullName, MAX_NAME_PART_LENGTH, needsNameOrder } from '@/lib/utils/patient-name';

type ServicePriceData = {
  id: string;
  serviceId: string;
  frequency: number;
  scheduleType: string;
  monthlyPrice: number;
  label?: string | null;
  service: {
    id: string;
    name: string;
    isOneTime: boolean;
    inscriptionFee?: number | null;
  }
};

type Props = {
  groupedServices: Record<string, ServicePriceData[]>;
  initialData?: {
    id: string;
    folio: string | null;
    fullName: string;
    // nulos en pacientes dados de alta antes de capturar el nombre por apellidos
    lastName1?: string | null;
    lastName2?: string | null;
    firstNames?: string | null;
    serviceName: string;
    priceId: string;
    agreedPrice: number;
    quantity?: number;
    status?: string;
    suspensionReason?: string | null;
  };
  defaultInscriptionFee?: number; // cuota general; la usa el servicio que no tiene inscripcion propia
  onSuccess?: () => void;
};

const isOneTimeService = (options?: ServicePriceData[]) => options?.[0]?.service.isOneTime ?? false;

const priceOptionLabel = (sp: ServicePriceData) =>
  sp.service.isOneTime
    ? `${packageLabel(sp)} (${formatMXN(sp.monthlyPrice)})`
    : `${sp.frequency}x sem - Horario ${sp.scheduleType} (${formatMXN(sp.monthlyPrice)})`;

export function PatientForm({ groupedServices, initialData, defaultInscriptionFee, onSuccess }: Props) {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const folio = initialData?.folio || '';
  // el nombre se captura por apellidos y se ve en mayusculas mientras se escribe; el servidor lo vuelve a armar
  const [lastName1, setLastName1] = useState(initialData?.lastName1 || '');
  const [lastName2, setLastName2] = useState(initialData?.lastName2 || '');
  const [firstNames, setFirstNames] = useState(initialData?.firstNames || '');
  const upper = (value: string) => value.toLocaleUpperCase('es-MX');
  const fullNamePreview = buildFullName({ lastName1, lastName2, firstNames });
  const previousName = initialData && needsNameOrder(initialData) ? initialData.fullName : null;
  const [chargeInscription, setChargeInscription] = useState(true);
  const [selectedServiceName, setSelectedServiceName] = useState<string>(initialData?.serviceName || '');
  const [selectedPriceId, setSelectedPriceId] = useState<string>(initialData?.priceId || '');
  const [customPrice, setCustomPrice] = useState<number | ''>(initialData?.agreedPrice ?? '');
  const [quantity, setQuantity] = useState<number | ''>(initialData?.quantity ?? 1);
  const [status, setStatus] = useState<string>(initialData?.status || 'ACTIVE');
  const initialReason = splitReason(initialData?.suspensionReason);
  const [reasonOption, setReasonOption] = useState<string>(initialReason.option);
  const [reasonOther, setReasonOther] = useState<string>(initialReason.otherText);

  const currentServiceOptions = selectedServiceName ? groupedServices[selectedServiceName] ?? [] : [];
  const isOneTime = isOneTimeService(currentServiceOptions);
  const selectedPriceObj = currentServiceOptions.find(p => p.id === selectedPriceId);
  const unitPrice = selectedPriceObj ? (customPrice !== '' ? Number(customPrice) : selectedPriceObj.monthlyPrice) : 0;
  const quantityValue = quantity === '' ? 0 : Number(quantity);
  const hasSinglePrice = isOneTime && currentServiceOptions.length === 1;
  // el servidor decide el monto real; aqui solo se muestra la misma regla
  const inscriptionAmount = currentServiceOptions[0]?.service.inscriptionFee ?? defaultInscriptionFee;

  // Función que se ejecuta al presionar el botón de guardar
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPriceObj) return;

    const isBaja = status === 'SUSPENDED' || status === 'INACTIVE';
    const suspensionReason = joinReason(reasonOption, reasonOther);
    if (isBaja && !suspensionReason) {
      toast.error('Selecciona el motivo de la baja');
      return;
    }
    if (isOneTime && (!Number.isInteger(quantityValue) || quantityValue < 1 || quantityValue > MAX_PACKAGE_QUANTITY)) {
      toast.error(`La cantidad debe ser un número entero entre 1 y ${MAX_PACKAGE_QUANTITY}.`);
      return;
    }

    setIsSubmitting(true);

    // el servidor toma servicio, modalidad y precio del catalogo con la tarifa elegida;
    // el folio lo genera el sistema y no se manda
    const dataToSave = {
      lastName1,
      lastName2: lastName2.trim() ? lastName2 : null,
      firstNames,
      servicePriceId: selectedPriceObj.id,
      quantity: isOneTime ? quantityValue : 1,
      customPrice: customPrice === '' ? null : Number(customPrice),
      chargeInscription,
      status: status as PatientStatus,
      suspensionReason
    };

    const res = await runAction(
      () => initialData ? updatePatient(initialData.id, dataToSave) : createPatient(dataToSave),
      { success: initialData ? 'Paciente actualizado' : 'Paciente registrado' }
    );

    setIsSubmitting(false);
    if (res) {
      if (onSuccess) {
        onSuccess();
      } else {
        router.push('/dashboard/cobranza');
      }
    }
  };

  // guarda solo los apellidos y el nombre: para ordenar el nombre de un paciente anterior sin volver a
  // guardar su tarifa, precio, estado ni motivo de baja
  const handleSaveNameOnly = async () => {
    if (!initialData) return;
    setIsSubmitting(true);
    const res = await runAction(
      () => updatePatientName(initialData.id, { lastName1, lastName2: lastName2.trim() ? lastName2 : null, firstNames }),
      { success: 'Nombre guardado' }
    );
    setIsSubmitting(false);
    if (res) {
      if (onSuccess) onSuccess();
      else router.push('/dashboard/cobranza');
    }
  };

  // Aquí comienza el código HTML del formulario
  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="space-y-2">
        <Label htmlFor="folio">Folio / Expediente</Label>
        <Input id="folio" value={folio || 'Autogenerado (PAC-XXXX)'} disabled className="bg-slate-50 text-slate-500" />
      </div>

      {initialData && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="status">Estado del Paciente</Label>
            <Select
              value={status}
              onValueChange={(v) => setStatus(v || 'ACTIVE')}
              items={PATIENT_STATUS_ITEMS}
            >
              <SelectTrigger id="status"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ACTIVE">{patientStatusLabel('ACTIVE')}</SelectItem>
                <SelectItem value="SUSPENDED">{patientStatusLabel('SUSPENDED')}</SelectItem>
                <SelectItem value="INACTIVE">{patientStatusLabel('INACTIVE')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {(status === 'SUSPENDED' || status === 'INACTIVE') && (
            <div className="space-y-2">
              <Label htmlFor="motivo-baja">Motivo de la Baja/Suspensión</Label>
              <Select
                value={reasonOption}
                onValueChange={(v) => setReasonOption((v as string) || '')}
              >
                <SelectTrigger id="motivo-baja"><SelectValue placeholder="Selecciona un motivo" /></SelectTrigger>
                <SelectContent>
                  {SUSPENSION_REASONS.map(r => (
                    <SelectItem key={r} value={r}>{r}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {reasonOption === OTHER_REASON && (
                <Input
                  value={reasonOther}
                  onChange={(e) => setReasonOther(e.target.value)}
                  placeholder="Escribe el motivo"
                />
              )}
            </div>
          )}
        </div>
      )}

      <fieldset className="space-y-3">
        <legend className="text-sm font-medium">Nombre del Paciente</legend>
        {previousName && (
          <p className="rounded-md border border-amber-200 bg-amber-50 p-2 text-sm text-amber-800">
            Nombre anterior: <span className="font-semibold">{previousName}</span>. Captúralo por apellidos para guardarlo.
          </p>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1">
            <Label htmlFor="lastName1" className="text-xs">Apellido paterno</Label>
            <Input id="lastName1" required maxLength={MAX_NAME_PART_LENGTH} value={lastName1} onChange={(e) => setLastName1(upper(e.target.value))} placeholder="PÉREZ" autoComplete="off" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="lastName2" className="text-xs">Apellido materno (opcional)</Label>
            <Input id="lastName2" maxLength={MAX_NAME_PART_LENGTH} value={lastName2} onChange={(e) => setLastName2(upper(e.target.value))} placeholder="LÓPEZ" autoComplete="off" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="firstNames" className="text-xs">Nombre(s)</Label>
            <Input id="firstNames" required maxLength={MAX_NAME_PART_LENGTH} value={firstNames} onChange={(e) => setFirstNames(upper(e.target.value))} placeholder="JUAN" autoComplete="off" />
          </div>
        </div>
        {fullNamePreview && (
          <p className="text-xs text-slate-500">Se guarda como: <span className="font-semibold text-slate-700">{fullNamePreview}</span></p>
        )}
      </fieldset>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t">
        <div className="space-y-2">
          <Label>Servicio a Inscribir</Label>
          <Select
            value={selectedServiceName}
            onValueChange={(v) => {
              const name = v as string;
              setSelectedServiceName(name);
              // un servicio por sesiones con una sola tarifa no necesita que se elija paquete
              const options = groupedServices[name] ?? [];
              setSelectedPriceId(isOneTimeService(options) && options.length === 1 ? options[0].id : '');
              setCustomPrice('');
              setQuantity(1);
              // la inscripcion anual no aplica por defecto a los servicios de pago unico
              if (!initialData) setChargeInscription(!isOneTimeService(groupedServices[name]));
            }}
            items={Object.fromEntries(Object.keys(groupedServices).map(name => [name, name]))}
          >
            <SelectTrigger className="w-full min-w-0"><SelectValue placeholder="Selecciona Servicio" /></SelectTrigger>
            <SelectContent>
              {Object.keys(groupedServices).map(name => (
                <SelectItem key={name} value={name}>{name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {!hasSinglePrice && (
        <div className="space-y-2">
          <Label htmlFor="paquete-o-frecuencia">{isOneTime ? 'Paquete' : 'Frecuencia y Horario'}</Label>
          <Select
            value={selectedPriceId}
            onValueChange={(v) => {
              setSelectedPriceId(v as string);
              setCustomPrice('');
            }}
            disabled={!selectedServiceName}
            items={Object.fromEntries(currentServiceOptions.map(sp => [sp.id, priceOptionLabel(sp)]))}
          >
            <SelectTrigger id="paquete-o-frecuencia" className="w-full min-w-0"><SelectValue placeholder={isOneTime ? 'Selecciona paquete' : 'Selecciona modalidad'} /></SelectTrigger>
            <SelectContent>
              {currentServiceOptions.map(sp => (
                <SelectItem key={sp.id} value={sp.id}>
                  {priceOptionLabel(sp)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        )}
      </div>

      {selectedPriceObj && (
        <div className="p-4 bg-blue-50 border border-blue-100 rounded-md space-y-4">
          <div className="flex justify-between items-center">
            <span className="font-medium text-blue-900">{isOneTime ? (hasSinglePrice ? 'Precio por sesión:' : 'Precio del paquete:') : 'Tarifa Base Sugerida:'}</span>
            <span className="text-xl font-bold text-blue-900">{formatMXN(selectedPriceObj.monthlyPrice)}</span>
          </div>
          <div className="space-y-2">
            <Label htmlFor="customPrice" className="text-blue-800">
              {isOneTime ? 'Precio especial por sesión (solo si aplica descuento de dirección)' : 'Precio Especial Pactado (solo si aplica descuento de dirección)'}
            </Label>
            <Input
              id="customPrice"
              type="number"
              min="0"
              placeholder={`Dejar en blanco para usar ${formatMXN(selectedPriceObj.monthlyPrice)}`}
              value={customPrice}
              onChange={(e) => setCustomPrice(e.target.value === '' ? '' : Number(e.target.value))}
            />
            <p className="text-xs text-blue-600">
              {isOneTime
                ? 'Pago por sesiones: no genera mensualidades. Se crea un solo cargo por el total y las sesiones se suman al saldo cuando se pague.'
                : 'El precio que dejes aquí será la base para todos los cobros mensuales futuros.'}
            </p>
          </div>

          {isOneTime && (
            <div className="flex items-end justify-between gap-4">
              <div className="space-y-2">
                <Label className="text-blue-800">{hasSinglePrice ? 'Sesiones a comprar' : 'Cantidad de paquetes'}</Label>
                <div>
                  <QuantityStepper
                    value={quantityValue || 1}
                    onChange={setQuantity}
                    max={MAX_PACKAGE_QUANTITY}
                  />
                </div>
              </div>
              <div className="text-right">
                <p className="text-sm text-blue-800">{initialData ? 'Total del alta' : 'Total a cobrar'}</p>
                <p className="text-2xl font-bold text-blue-900">
                  {formatMXN(packageTotal(unitPrice, quantityValue))}
                </p>
              </div>
            </div>
          )}

          {isOneTime && initialData && (
            <p className="text-xs text-amber-700">
              Cambiar la cantidad aquí no genera cargos ni modifica el saldo. Para comprar más sesiones usa el botón Sesiones en Pacientes.
            </p>
          )}
        </div>
      )}

      {!initialData && inscriptionAmount !== 0 && (
        <div className="flex flex-col space-y-2 p-4 bg-slate-50 border rounded-md">
          <div className="flex items-center space-x-2">
            <Checkbox
              id="chargeInscription"
              checked={chargeInscription}
              onCheckedChange={(c) => setChargeInscription(c as boolean)}
            />
            <Label htmlFor="chargeInscription" className="font-medium">
              Generar cobro de inscripción inicial
              {inscriptionAmount !== undefined && <span className="text-slate-500"> ({formatMXN(inscriptionAmount)})</span>}
            </Label>
          </div>
          <p className="text-xs text-slate-500 pl-6">
            Se generará automáticamente un recibo pendiente por el concepto de &quot;Inscripción Anual&quot;. La inscripción de cada servicio se configura en Configuración.
          </p>
        </div>
      )}

      {initialData && (
        <Button
          type="button"
          variant="outline"
          className="w-full"
          disabled={isSubmitting || !lastName1.trim() || !firstNames.trim()}
          onClick={handleSaveNameOnly}
          title="Guarda solo apellidos y nombre; los demás cambios del formulario no se guardan"
        >
          Guardar solo el nombre (sin los demás cambios)
        </Button>
      )}
      <Button type="submit" className="w-full" disabled={isSubmitting || !selectedPriceId}>
        {isSubmitting ? (initialData ? 'Actualizando...' : 'Registrando...') : (initialData ? 'Guardar Cambios' : 'Registrar Paciente')}
      </Button>
    </form>
  );
}
