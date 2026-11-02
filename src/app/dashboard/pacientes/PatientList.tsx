"use client";

import { useMemo, useState } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { SortableHead } from '@/components/table/SortableHead';
import { TableSearch } from '@/components/table/TableSearch';
import { MobileSort } from '@/components/table/MobileSort';
import { useTableControls } from '@/components/table/useTableControls';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Users, Trash2, Plus, Ticket } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { PatientForm } from './PatientForm';
import { SessionsModal } from './SessionsModal';
import { updatePatientStatus, type getPatientsWithPaymentStatus } from '@/lib/actions/patient.actions';
import { formatModality } from '@/lib/billing/packages';
import { SUSPENSION_REASONS, OTHER_REASON, joinReason } from '@/lib/suspension-reasons';
import type { SessionBalance } from '@/lib/billing/sessions';
import { toast } from 'sonner';
import { runAction } from '@/lib/client/run-action';
import { EMPTY_VALUE } from '@/lib/utils/format';
import { categoryLabel } from '@/lib/utils/labels';

type Props = {
  patients: Awaited<ReturnType<typeof getPatientsWithPaymentStatus>>;
  // mismo formato que recibe el formulario de alta
  groupedServices: React.ComponentProps<typeof PatientForm>['groupedServices'];
  canEdit: boolean;
  isAdmin: boolean;
  recordedBy: string;
  sessionBalances: Record<string, SessionBalance>;
  defaultInscriptionFee: number;
  // reglas de Configuracion para la ventana de cobro que se abre desde las sesiones
  paymentRules: { quarterlyDiscountPct: number; lateFeePct: number; graceDays: number };
};

const EMPTY_BALANCE: SessionBalance = { available: 0, pending: 0 };

type PatientItem = Props['patients'][number];

export function PatientList({ patients, groupedServices, canEdit, isAdmin, recordedBy, sessionBalances, defaultInscriptionFee, paymentRules }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const [bajaPatient, setBajaPatient] = useState<{ id: string; fullName: string } | null>(null);
  const [reasonOption, setReasonOption] = useState('');
  const [reasonOther, setReasonOther] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  // se guarda el id y no el paciente, para que el saldo se vea actualizado tras cada movimiento
  const [sessionsPatientId, setSessionsPatientId] = useState<string | null>(null);

  const openBaja = (patient: { id: string; fullName: string }) => {
    setBajaPatient(patient);
    setReasonOption('');
    setReasonOther('');
  };

  // la baja definitiva pide motivo para que el reporte de bajas pueda agruparlo
  const handleBaja = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bajaPatient) return;
    const reason = joinReason(reasonOption, reasonOther);
    if (!reason) {
      toast.error('Selecciona el motivo de la baja');
      return;
    }
    setIsSaving(true);
    const res = await runAction(() => updatePatientStatus(bajaPatient.id, 'INACTIVE', reason), { success: 'Paciente dado de baja' });
    setIsSaving(false);
    if (res) setBajaPatient(null);
  };

  const activePatients = useMemo(() => patients.filter(p => p.status !== 'INACTIVE'), [patients]);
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
        {canEdit && (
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
                <TableCell className="font-medium">{patient.fullName}</TableCell>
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
                  {canEdit && (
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
                  <h3 className="font-semibold leading-snug text-slate-800">{patient.fullName}</h3>
                  <p className="text-sm text-slate-600">{patient.serviceName} ({formatModality(patient)})</p>
                </div>
                {canEdit && (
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
          canEdit={canEdit}
          isAdmin={isAdmin}
          recordedBy={recordedBy}
          paymentRules={paymentRules}
          onClose={() => setSessionsPatientId(null)}
        />
      )}

      <Dialog open={!!bajaPatient} onOpenChange={(open) => { if (!open) setBajaPatient(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Baja definitiva</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleBaja} className="space-y-4 pt-2">
            <p className="text-sm text-slate-600">
              ¿Dar de baja definitiva a <span className="font-semibold">{bajaPatient?.fullName}</span>? Ya no se le generarán cargos.
            </p>
            <div className="space-y-2">
              <Label htmlFor="motivo-de-la-baja">Motivo de la baja</Label>
              <Select value={reasonOption} onValueChange={(v) => setReasonOption((v as string) || '')}>
                <SelectTrigger id="motivo-de-la-baja" className="w-full"><SelectValue placeholder="Selecciona un motivo" /></SelectTrigger>
                <SelectContent>
                  {SUSPENSION_REASONS.map(r => (
                    <SelectItem key={r} value={r}>{r}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {reasonOption === OTHER_REASON && (
                <Input value={reasonOther} onChange={(e) => setReasonOther(e.target.value)} placeholder="Escribe el motivo" />
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setBajaPatient(null)}>Cancelar</Button>
              <Button type="submit" variant="destructive" disabled={isSaving}>
                {isSaving ? 'Guardando...' : 'Dar de baja'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
