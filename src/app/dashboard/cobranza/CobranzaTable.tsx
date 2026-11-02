"use client";

import { Users } from 'lucide-react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { PaymentStatusBadge, paymentStatusLabel, paymentStatusUrgency } from '@/components/cobranza/PaymentStatusBadge';
import { SortableHead } from '@/components/table/SortableHead';
import { TableSearch } from '@/components/table/TableSearch';
import { useTableControls } from '@/components/table/useTableControls';
import { formatModality } from '@/lib/billing/packages';
import { EMPTY_VALUE, monthLabel } from '@/lib/utils/format';
import type { getPatientsWithPaymentStatus } from '@/lib/actions/patient.actions';
import { CobrarButton } from './CobrarButton';
import { ExtraChargeModal } from './ExtraChargeModal';
import { EditPatientModal } from './EditPatientModal';
import { BillingMonthCell } from './BillingMonthCell';

type PatientRow = Awaited<ReturnType<typeof getPatientsWithPaymentStatus>>[number];

type Props = {
  patients: PatientRow[];
  // misma forma que recibe EditPatientModal
  groupedServices: React.ComponentProps<typeof EditPatientModal>['groupedServices'];
  recordedBy: string;
  canEdit: boolean;
  isAdmin: boolean;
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

export function CobranzaTable({ patients, groupedServices, recordedBy, canEdit, isAdmin, quarterlyDiscountPct, lateFeePct, graceDays }: Props) {
  const { visible, query, setQuery, sort, toggleSort, total } = useTableControls({ rows: patients, searchText, sorters });

  return (
    <div className="bg-white rounded-3xl border border-slate-100 shadow-2xl shadow-blue-900/5 overflow-x-auto">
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
                <BillingMonthCell patientName={patient.fullName} payment={patient.lastPayment} canEdit={canEdit} />
              </TableCell>
              <TableCell className="min-w-[8rem] pr-4">
                <PaymentStatusBadge {...statusProps(patient)} />
              </TableCell>
              <TableCell className="sticky right-0 z-10 bg-white text-right shadow-[-8px_0_8px_-8px_rgba(15,23,42,0.18)] group-hover:bg-slate-50">
                <div className="flex items-center justify-end gap-2">
                <CobrarButton
                  patient={patient}
                  recordedBy={recordedBy}
                  canCharge={canEdit}
                  canWaiveLateFee={isAdmin}
                  canVoidPayments={isAdmin}
                  quarterlyDiscountPct={quarterlyDiscountPct}
                  lateFeePct={lateFeePct}
                  graceDays={graceDays}
                />
                {canEdit && <ExtraChargeModal patientId={patient.id} patientName={patient.fullName} />}
                {canEdit && <EditPatientModal patient={patient} groupedServices={groupedServices} />}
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
  );
}
