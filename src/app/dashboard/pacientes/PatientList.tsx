"use client";

import { useMemo, useState } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { SortableHead } from '@/components/table/SortableHead';
import { TableSearch } from '@/components/table/TableSearch';
import { MobileSort } from '@/components/table/MobileSort';
import { useTableControls } from '@/components/table/useTableControls';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Users, Trash2, Plus, Ticket } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { PatientForm } from './PatientForm';
import { SessionsModal } from './SessionsModal';
import { BajaDialog, type BajaPatient } from '@/components/cobranza/BajaDialog';
import type { getPatientsWithPaymentStatus } from '@/lib/actions/patient.actions';
import { formatModality } from '@/lib/billing/packages';
import { isConsultationPatient } from '@/lib/billing/consultation';
import type { SessionBalance } from '@/lib/billing/sessions';
import { EMPTY_VALUE } from '@/lib/utils/format';
import { categoryLabel } from '@/lib/utils/labels';
import type { Capabilities } from '@/lib/permissions';
import { needsNameOrder } from '@/lib/utils/patient-name';

type Props = {
  patients: Awaited<ReturnType<typeof getPatientsWithPaymentStatus>>;
  // mismo formato que recibe el formulario de alta
  groupedServices: React.ComponentProps<typeof PatientForm>['groupedServices'];
  // que acciones ve quien entra; el servidor vuelve a revisar cada una
  can: Pick<Capabilities, 'createPatient' | 'requestBaja' | 'applyCharge' | 'waiveLateFee' | 'manageSettings'>;
  recordedBy: string;
  sessionBalances: Record<string, SessionBalance>;
  defaultInscriptionFee: number;
  // reglas de Configuracion para la ventana de cobro que se abre desde las sesiones
  paymentRules: { quarterlyDiscountPct: number; lateFeePct: number; graceDays: number };
};

const EMPTY_BALANCE: SessionBalance = { available: 0, pending: 0 };

type PatientItem = Props['patients'][number];

export function PatientList({ patients, groupedServices, can, recordedBy, sessionBalances, defaultInscriptionFee, paymentRules }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const [bajaPatient, setBajaPatient] = useState<BajaPatient | null>(null);
  // se guarda el id y no el paciente, para que el saldo se vea actualizado tras cada movimiento
  const [sessionsPatientId, setSessionsPatientId] = useState<string | null>(null);

  const openBaja = (patient: BajaPatient) => setBajaPatient(patient);

  // el paciente fijo de las consultas medicas no es una persona inscrita: solo se ve en Cobranza
  const listed = useMemo(() => patients.filter(p => p.status !== 'INACTIVE' && !isConsultationPatient(p.id)), [patients]);
  // pacientes dados de alta antes de capturar el nombre por apellidos: se corrigen editandolos
  const [onlyUnordered, setOnlyUnordered] = useState(false);
  const unorderedCount = useMemo(() => listed.filter(needsNameOrder).length, [listed]);
  const activePatients = useMemo(() => (onlyUnordered ? listed.filter(needsNameOrder) : listed), [listed, onlyUnordered]);
  const sorters = useMemo(() => ({
    folio: (p: PatientItem) => p.folio,
    fullName: (p: PatientItem) => p.fullName,
    category: (p: PatientItem) => p.category,
    service: (p: PatientItem) => `${p.serviceName} (${formatModality(p)})`,
    // solo los servicios de pago unico llevan saldo; el resto queda al final
    sessions: (p: PatientItem) => (p.isOneTime ? (sessionBalances[p.id] ?? EMPTY_BALANCE).available : null),
  }), [sessionBalances]);
  const { visible, query, setQuery, sort, setSort, toggleSort, total } = useTableControls({
    rows: activePatients,
    searchText: (p: PatientItem) => [p.folio, p.fullName, p.category, p.serviceName, formatModality(p)].join(' '),
    sorters,
  });
  const sessionsPatient = sessionsPatientId ? patients.find(p => p.id === sessionsPatientId) : null;

  return (
    <div className="space-y-6">
      <PageHeader title="Directorio de Pacientes" subtitle="Gestiona los datos de los pacientes inscritos.">
        {can.createPatient && (
          <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogTrigger render={<Button className="gap-2"><Plus className="w-4 h-4" /> Nuevo Paciente</Button>} />
            <DialogContent className="sm:max-w-2xl">
              <DialogHeader>
                <DialogTitle>Alta de Paciente</DialogTitle>
              </DialogHeader>
              <PatientForm
                groupedServices={groupedServices}
                defaultInscriptionFee={defaultInscriptionFee}
                onSuccess={() => setIsOpen(false)}
              />
            </DialogContent>
          </Dialog>
        )}
      </PageHeader>

      {unorderedCount > 0 && (
        <label className="flex flex-wrap items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <input type="checkbox" className="h-4 w-4" checked={onlyUnordered} onChange={(e) => setOnlyUnordered(e.target.checked)} />
          <span>
            <span className="font-semibold">{unorderedCount} {unorderedCount === 1 ? 'paciente tiene' : 'pacientes tienen'} el nombre por ordenar.</span>{' '}
            Ver solo esos. Edítalos desde Cobranza y usa «Guardar solo el nombre» para no cambiar su tarifa ni su estado.
          </span>
        </label>
      )}

      {/* tabla: pantallas medianas y grandes */}
      <div className="hidden md:block bg-white rounded-3xl border border-slate-100 shadow-2xl shadow-blue-900/5 overflow-x-auto">
        <TableSearch value={query} onChange={setQuery} shown={visible.length} total={total} placeholder="Buscar por folio, nombre o servicio" />
        <Table className="min-w-[900px] whitespace-nowrap">
          <TableHeader className="bg-slate-50/50">
            <TableRow className="hover:bg-transparent">
              <SortableHead label="Folio" sortKey="folio" sort={sort} onSort={toggleSort} />
              <SortableHead label="Nombre" sortKey="fullName" sort={sort} onSort={toggleSort} />
              <SortableHead label="Categoría" sortKey="category" sort={sort} onSort={toggleSort} />
              <SortableHead label="Servicio Activo" sortKey="service" sort={sort} onSort={toggleSort} />
              <SortableHead label="Sesiones" sortKey="sessions" sort={sort} onSort={toggleSort} />
              <TableHead className="text-right">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((patient) => (
              <TableRow key={patient.id} className="hover:bg-slate-50/80">
                <TableCell className="font-semibold text-slate-700">{patient.folio || EMPTY_VALUE}</TableCell>
                <TableCell className="font-medium">{patient.fullName}{needsNameOrder(patient) && <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">Nombre por ordenar</span>}</TableCell>
                <TableCell>{categoryLabel(patient.category)}</TableCell>
                <TableCell className="text-slate-600">{patient.serviceName} ({formatModality(patient)})</TableCell>
                <TableCell>
                  {patient.isOneTime ? (
                    <Button
                      size="sm"
                      className="gap-1.5 bg-blue-600 text-white hover:bg-blue-700"
                      title="Ver y administrar las sesiones"
                      onClick={() => setSessionsPatientId(patient.id)}
                    >
                      <Ticket className="w-4 h-4" />
                      {(sessionBalances[patient.id] ?? EMPTY_BALANCE).available} sesiones
                    </Button>
                  ) : (
                    <span className="text-slate-300">—</span>
                  )}
                </TableCell>
                <TableCell className="text-right">
                  {can.requestBaja && (
                    <Button variant="ghost" size="sm" className="text-red-500 hover:text-red-700 hover:bg-red-50" title="Dar de baja" aria-label={`Dar de baja a ${patient.fullName}`} onClick={() => openBaja(patient)}>
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {visible.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-20">
                  <div className="flex flex-col items-center justify-center space-y-3">
                    <Users className="w-8 h-8 text-slate-300" />
                    <p className="text-lg font-semibold text-slate-700">
                      {total === 0 ? 'No hay pacientes activos' : 'Ningún paciente coincide con la búsqueda'}
                    </p>
                  </div>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {/* tarjetas: celular */}
      <div className="md:hidden space-y-3">
        <div className="rounded-2xl border border-slate-100 bg-white shadow-sm">
          <TableSearch value={query} onChange={setQuery} shown={visible.length} total={total} placeholder="Buscar por folio, nombre o servicio" />
          <MobileSort
            sort={sort}
            onChange={setSort}
            options={[
              { key: 'fullName', label: 'Nombre' },
              { key: 'folio', label: 'Folio' },
              { key: 'category', label: 'Categoría' },
              { key: 'service', label: 'Servicio' },
              { key: 'sessions', label: 'Sesiones' },
            ]}
          />
        </div>
        {visible.length === 0 ? (
          <p className="rounded-2xl border border-slate-100 bg-white p-8 text-center text-sm text-slate-500">
            {total === 0 ? 'No hay pacientes activos' : 'Ningún paciente coincide con la búsqueda'}
          </p>
        ) : (
          visible.map((patient) => (
            <article key={patient.id} className="space-y-3 rounded-2xl border border-slate-100 bg-white p-4 shadow-sm" aria-label={`Paciente ${patient.fullName}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-500">{patient.folio || EMPTY_VALUE} · {categoryLabel(patient.category)}</p>
                  <h3 className="font-semibold leading-snug text-slate-800">{patient.fullName}{needsNameOrder(patient) && <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">Nombre por ordenar</span>}</h3>
                  <p className="text-sm text-slate-600">{patient.serviceName} ({formatModality(patient)})</p>
                </div>
                {can.requestBaja && (
                  <Button
                    variant="outline"
                    size="icon-lg"
                    className="shrink-0 text-red-500 hover:bg-red-50 hover:text-red-700"
                    aria-label={`Dar de baja a ${patient.fullName}`}
                    onClick={() => openBaja(patient)}
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </Button>
                )}
              </div>
              {patient.isOneTime && (
                <Button
                  size="lg"
                  className="w-full gap-1.5 bg-blue-600 text-white hover:bg-blue-700"
                  onClick={() => setSessionsPatientId(patient.id)}
                >
                  <Ticket className="w-4 h-4" aria-hidden="true" />
                  {(sessionBalances[patient.id] ?? EMPTY_BALANCE).available} sesiones
                </Button>
              )}
            </article>
          ))
        )}
      </div>

      {sessionsPatient && (
        <SessionsModal
          patient={sessionsPatient}
          packages={groupedServices[sessionsPatient.serviceName] ?? []}
          balance={sessionBalances[sessionsPatient.id] ?? EMPTY_BALANCE}
          canEdit={can.applyCharge}
          canWaiveLateFee={can.waiveLateFee}
          canAdjust={can.manageSettings}
          recordedBy={recordedBy}
          paymentRules={paymentRules}
          onClose={() => setSessionsPatientId(null)}
        />
      )}

      <BajaDialog patient={bajaPatient} onClose={() => setBajaPatient(null)} />
    </div>
  );
}
