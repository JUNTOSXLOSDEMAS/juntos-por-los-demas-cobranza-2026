"use client";

import { useState } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Users, Trash2, Plus } from 'lucide-react';
import { PatientForm } from './PatientForm';
import { updatePatientStatus } from '@/lib/actions/patient.actions';
import { formatModality } from '@/lib/billing/packages';
import { SUSPENSION_REASONS, OTHER_REASON, joinReason } from '@/lib/suspension-reasons';

type Props = {
  patients: any[];
  groupedServices: any;
  canEdit: boolean;
};

export function PatientList({ patients, groupedServices, canEdit }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const [bajaPatient, setBajaPatient] = useState<{ id: string; fullName: string } | null>(null);
  const [reasonOption, setReasonOption] = useState('');
  const [reasonOther, setReasonOther] = useState('');
  const [isSaving, setIsSaving] = useState(false);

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
                onSuccess={() => setIsOpen(false)}
              />
            </DialogContent>
          </Dialog>
        )}
      </div>

      <div className="bg-white rounded-3xl border border-slate-100 shadow-2xl shadow-blue-900/5 overflow-x-auto">
        <Table className="min-w-[800px] whitespace-nowrap">
          <TableHeader className="bg-slate-50/50">
            <TableRow className="hover:bg-transparent">
              <TableHead>Folio</TableHead>
              <TableHead>Nombre</TableHead>
              <TableHead>Categoría</TableHead>
              <TableHead>Servicio Activo</TableHead>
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
                <TableCell colSpan={5} className="text-center py-20">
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
