"use client";

import { useState } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Users, Trash2, Plus, Ticket } from 'lucide-react';
import { PatientForm } from './PatientForm';
import { SessionsModal } from './SessionsModal';
import { updatePatientStatus } from '@/lib/actions/patient.actions';
import { formatModality } from '@/lib/billing/packages';
import { SUSPENSION_REASONS, OTHER_REASON, joinReason } from '@/lib/suspension-reasons';
import type { SessionBalance } from '@/lib/billing/sessions';

type Props = {
  patients: any[];
  groupedServices: any;
  canEdit: boolean;
  isAdmin: boolean;
  recordedBy: string;
  sessionBalances: Record<string, SessionBalance>;
  defaultInscriptionFee: number;
};

const EMPTY_BALANCE: SessionBalance = { available: 0, pending: 0 };

export function PatientList({ patients, groupedServices, canEdit, isAdmin, recordedBy, sessionBalances, defaultInscriptionFee }: Props) {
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
      alert('Selecciona el motivo de la baja');
      return;
    }
    setIsSaving(true);
    const res = await updatePatientStatus(bajaPatient.id, 'INACTIVE', reason);
    setIsSaving(false);
    if (res.success) setBajaPatient(null);
    else alert(res.error || 'Ocurrió un error al dar de baja.');
  };

  const activePatients = patients.filter(p => p.status !== 'INACTIVE');
  const sessionsPatient = sessionsPatientId ? patients.find(p => p.id === sessionsPatientId) : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center bg-white p-4 sm:p-6 rounded-2xl shadow-sm border border-slate-100 mb-6 gap-4 sm:gap-0">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-800">Directorio de Pacientes</h1>
          <p className="text-slate-500">Gestiona los datos de los pacientes inscritos.</p>
        </div>
        {canEdit && (
          <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogTrigger render={<Button className="gap-2"><Plus className="w-4 h-4" /> Nuevo Paciente</Button>} />
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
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
      </div>

      <div className="bg-white rounded-3xl border border-slate-100 shadow-2xl shadow-blue-900/5 overflow-x-auto">
        <Table className="min-w-[900px] whitespace-nowrap">
          <TableHeader className="bg-slate-50/50">
            <TableRow className="hover:bg-transparent">
              <TableHead>Folio</TableHead>
              <TableHead>Nombre</TableHead>
              <TableHead>Categoría</TableHead>
              <TableHead>Servicio Activo</TableHead>
              <TableHead>Sesiones</TableHead>
              <TableHead className="text-right">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {activePatients.map((patient) => (
              <TableRow key={patient.id} className="hover:bg-slate-50/80">
                <TableCell className="font-semibold text-slate-700">{patient.folio || 'N/A'}</TableCell>
                <TableCell className="font-medium">{patient.fullName}</TableCell>
                <TableCell>{patient.category}</TableCell>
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
                    <Button variant="ghost" size="sm" className="text-red-500 hover:text-red-700 hover:bg-red-50" title="Dar de baja" onClick={() => openBaja(patient)}>
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {activePatients.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-20">
                  <div className="flex flex-col items-center justify-center space-y-3">
                    <Users className="w-8 h-8 text-slate-300" />
                    <p className="text-lg font-semibold text-slate-700">No hay pacientes activos</p>
                  </div>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {sessionsPatient && (
        <SessionsModal
          patient={sessionsPatient}
          balance={sessionBalances[sessionsPatient.id] ?? EMPTY_BALANCE}
          canEdit={canEdit}
          isAdmin={isAdmin}
          recordedBy={recordedBy}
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
              <Label>Motivo de la baja</Label>
              <Select value={reasonOption} onValueChange={(v) => setReasonOption((v as string) || '')}>
                <SelectTrigger className="w-full"><SelectValue placeholder="Selecciona un motivo" /></SelectTrigger>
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
