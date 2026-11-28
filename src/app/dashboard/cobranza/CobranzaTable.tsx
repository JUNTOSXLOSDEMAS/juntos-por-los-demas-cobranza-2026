"use client";

import { useState } from 'react';
import { Trash2, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { BajaDialog, type BajaPatient } from '@/components/cobranza/BajaDialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { PaymentStatusBadge, paymentStatusLabel, paymentStatusUrgency } from '@/components/cobranza/PaymentStatusBadge';
import { SortableHead } from '@/components/table/SortableHead';
import { TableSearch } from '@/components/table/TableSearch';
import { MobileSort } from '@/components/table/MobileSort';
import { useTableControls } from '@/components/table/useTableControls';
import { formatModality } from '@/lib/billing/packages';
import { isConsultationPatient } from '@/lib/billing/consultation';
import { EMPTY_VALUE, monthLabel } from '@/lib/utils/format';
import type { getPatientsWithPaymentStatus } from '@/lib/actions/patient.actions';
import { CobrarButton } from './CobrarButton';
import { ExtraChargeModal } from './ExtraChargeModal';
import { EditPatientModal } from './EditPatientModal';
import { BillingMonthCell } from './BillingMonthCell';
import type { Capabilities } from '@/lib/permissions';

type PatientRow = Awaited<ReturnType<typeof getPatientsWithPaymentStatus>>[number];

type Props = {
  patients: PatientRow[];
  // misma forma que recibe EditPatientModal
  groupedServices: React.ComponentProps<typeof EditPatientModal>['groupedServices'];
  recordedBy: string;
  // que acciones ve quien entra; el servidor vuelve a revisar cada una
  can: Pick<Capabilities, 'applyCharge' | 'editPatient' | 'requestBaja' | 'waiveLateFee' | 'voidPayments'>;
  quarterlyDiscountPct: number;
  lateFeePct: number;
  graceDays: number;
};

const statusProps = (p: PatientRow) => ({
  status: p.status,
  hasPendingTransfer: p.hasPendingTransfer,
  hasLateFee: p.hasLateFee,
  isSuspended: p.status === 'SUSPENDED',
  paymentColor: p.paymentColor,
});

const sorters = {
  folio: (p: PatientRow) => p.folio,
  fullName: (p: PatientRow) => p.fullName,
  serviceName: (p: PatientRow) => p.serviceName,
  modality: (p: PatientRow) => formatModality(p),
  // año y mes juntos para ordenar por fecha y no por el nombre del mes; sin pagos queda al final
  billing: (p: PatientRow) => (p.lastPayment ? p.lastPayment.year * 100 + p.lastPayment.month : null),
  // ordena por urgencia: primero suspendidos y atrasados
  status: (p: PatientRow) => paymentStatusUrgency(statusProps(p)),
};

const searchText = (p: PatientRow) =>
  [p.folio, p.fullName, p.serviceName, formatModality(p), p.lastPayment ? monthLabel(p.lastPayment.year, p.lastPayment.month) : '', paymentStatusLabel(statusProps(p))].join(' ');

export function CobranzaTable({ patients, groupedServices, recordedBy, can, quarterlyDiscountPct, lateFeePct, graceDays }: Props) {
  const { visible, query, setQuery, sort, setSort, toggleSort, total } = useTableControls({ rows: patients, searchText, sorters });
  const [bajaPatient, setBajaPatient] = useState<BajaPatient | null>(null);

  // el paciente fijo de las consultas medicas solo se cobra: no se edita, no se le agregan cargos ni se da de baja
  const locked = (patient: PatientRow) => isConsultationPatient(patient.id);

  // quien ya esta dado de baja definitiva no vuelve a pedir la baja
  const baja = (patient: PatientRow, touch = false) =>
    can.requestBaja && patient.status !== 'INACTIVE' && !locked(patient) ? (
      <Button
        variant={touch ? 'outline' : 'ghost'}
        size={touch ? 'icon-lg' : 'sm'}
        className="text-red-500 hover:bg-red-50 hover:text-red-700"
        title="Dar de baja"
        aria-label={`Dar de baja a ${patient.fullName}`}
        onClick={() => setBajaPatient({ id: patient.id, fullName: patient.fullName })}
      >
        <Trash2 className="w-4 h-4" aria-hidden="true" />
      </Button>
    ) : null;

  // en la tabla cada accion tiene su propia posicion fija: si falta una (baja definitiva, paciente fijo de
  // consultas, sin permiso) queda el hueco y las demas no se recorren
  const slot = (node: React.ReactNode) => <div className="flex w-10 shrink-0 justify-center">{node}</div>;

  return (
    <>
    {/* tabla: pantallas medianas y grandes */}
    <div className="hidden md:block bg-white rounded-3xl border border-slate-100 shadow-2xl shadow-blue-900/5 overflow-x-auto">
      <TableSearch value={query} onChange={setQuery} shown={visible.length} total={total} placeholder="Buscar por folio, nombre, servicio, mes o estado" />
      <Table className="min-w-[900px]">
        <TableHeader className="bg-slate-50/50">
          <TableRow className="hover:bg-transparent">
            <SortableHead label="Folio" sortKey="folio" sort={sort} onSort={toggleSort} />
            <SortableHead label="Nombre del Paciente" sortKey="fullName" sort={sort} onSort={toggleSort} className="h-auto whitespace-normal py-2" />
            <SortableHead label="Servicio" sortKey="serviceName" sort={sort} onSort={toggleSort} />
            <SortableHead label="Modalidad" sortKey="modality" sort={sort} onSort={toggleSort} />
            <SortableHead label="Mes en que se factura" sortKey="billing" sort={sort} onSort={toggleSort} className="h-auto whitespace-normal py-2" />
            <SortableHead label="Estado de Pago" sortKey="status" sort={sort} onSort={toggleSort} className="h-auto whitespace-normal py-2" />
            {/* la columna de acciones se queda fija a la derecha: el contenido mide como maximo 1280 px, asi que aun en pantallas grandes la tabla puede no caber y el boton Cobrar no se pierde al deslizar */}
            <TableHead className="text-right sticky right-0 z-10 bg-slate-50">Acciones</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {visible.map((patient) => (
            <TableRow key={patient.id} className="group hover:bg-slate-50/80 transition-colors duration-200">
              <TableCell className="whitespace-nowrap font-semibold text-slate-700">{patient.folio || EMPTY_VALUE}</TableCell>
              <TableCell className="min-w-[8rem] whitespace-normal font-medium">{patient.fullName}</TableCell>
              <TableCell className="min-w-[7rem] whitespace-normal text-slate-600">{patient.serviceName}</TableCell>
              <TableCell className="whitespace-nowrap text-slate-600">{formatModality(patient)}</TableCell>
              <TableCell className="whitespace-nowrap">
                <BillingMonthCell patientName={patient.fullName} payment={patient.lastPayment} canEdit={can.applyCharge} />
              </TableCell>
              <TableCell className="min-w-[8rem] pr-4">
                <PaymentStatusBadge {...statusProps(patient)} />
              </TableCell>
              <TableCell className="sticky right-0 z-10 bg-white text-right shadow-[-8px_0_8px_-8px_rgba(15,23,42,0.18)] group-hover:bg-slate-50">
                <div className="flex items-center justify-end gap-2">
                <CobrarButton
                  patient={patient}
                  recordedBy={recordedBy}
                  canCharge={can.applyCharge}
                  canWaiveLateFee={can.waiveLateFee}
                  canVoidPayments={can.voidPayments}
                  quarterlyDiscountPct={quarterlyDiscountPct}
                  lateFeePct={lateFeePct}
                  graceDays={graceDays}
                />
                {slot(can.applyCharge && !locked(patient) && <ExtraChargeModal patientId={patient.id} patientName={patient.fullName} />)}
                {slot(can.editPatient && !locked(patient) && <EditPatientModal patient={patient} groupedServices={groupedServices} />)}
                {slot(baja(patient))}
                </div>
              </TableCell>
            </TableRow>
          ))}
          {visible.length === 0 && (
            <TableRow>
              <TableCell colSpan={7} className="text-center py-20">
                <div className="flex flex-col items-center justify-center space-y-3">
                  <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mb-2">
                    <Users className="w-8 h-8 text-slate-300" />
                  </div>
                  {total === 0 ? (
                    <>
                      <p className="text-lg font-semibold text-slate-700">No hay pacientes</p>
                      <p className="text-sm text-slate-500">Comienza agregando un paciente nuevo al sistema.</p>
                    </>
                  ) : (
                    <p className="text-lg font-semibold text-slate-700">Ningún paciente coincide con la búsqueda</p>
                  )}
                </div>
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>

    {/* tarjetas: celular. Mismas acciones y mismas ventanas que la tabla, con botones grandes */}
    <div className="md:hidden space-y-3">
      <div className="rounded-2xl border border-slate-100 bg-white shadow-sm">
        <TableSearch value={query} onChange={setQuery} shown={visible.length} total={total} placeholder="Buscar por folio, nombre, servicio, mes o estado" />
        <MobileSort
          sort={sort}
          onChange={setSort}
          options={[
            { key: 'fullName', label: 'Nombre' },
            { key: 'folio', label: 'Folio' },
            { key: 'status', label: 'Estado de pago (urgencia)' },
            { key: 'billing', label: 'Mes en que se factura' },
          ]}
        />
      </div>
      {visible.length === 0 ? (
        <p className="rounded-2xl border border-slate-100 bg-white p-8 text-center text-sm text-slate-500">
          {total === 0 ? 'No hay pacientes. Comienza agregando un paciente nuevo.' : 'Ningún paciente coincide con la búsqueda'}
        </p>
      ) : (
        visible.map((patient) => (
          <article key={patient.id} className="space-y-3 rounded-2xl border border-slate-100 bg-white p-4 shadow-sm" aria-label={`Paciente ${patient.fullName}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-500">{patient.folio || EMPTY_VALUE}</p>
                <h3 className="font-semibold leading-snug text-slate-800">{patient.fullName}</h3>
                <p className="text-sm text-slate-600">{patient.serviceName} · {formatModality(patient)}</p>
              </div>
              <div className="max-w-[45%] shrink-0">
                <PaymentStatusBadge {...statusProps(patient)} />
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="text-slate-500">Mes en que se factura</span>
              <BillingMonthCell patientName={patient.fullName} payment={patient.lastPayment} canEdit={can.applyCharge} />
            </div>
            <div className="flex items-center gap-2">
              <CobrarButton
                patient={patient}
                recordedBy={recordedBy}
                canCharge={can.applyCharge}
                canWaiveLateFee={can.waiveLateFee}
                canVoidPayments={can.voidPayments}
                quarterlyDiscountPct={quarterlyDiscountPct}
                lateFeePct={lateFeePct}
                graceDays={graceDays}
                touch
              />
              {can.applyCharge && !locked(patient) && <ExtraChargeModal patientId={patient.id} patientName={patient.fullName} touch />}
              {can.editPatient && !locked(patient) && <EditPatientModal patient={patient} groupedServices={groupedServices} touch />}
              {baja(patient, true)}
            </div>
          </article>
        ))
      )}
    </div>

    <BajaDialog patient={bajaPatient} onClose={() => setBajaPatient(null)} />
    </>
  );
}
