"use client";

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Plus, Edit, Trash2, Tag } from 'lucide-react';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { runAction } from '@/lib/client/run-action';
import { formatMXN } from '@/lib/utils/format';
import { createService, deleteService, updateService, upsertServicePrice, deleteServicePrice, setServiceLateFeeExemption, setServiceOneTime, setServiceInscriptionFee } from '@/lib/actions/service.actions';
import { packageLabel } from '@/lib/billing/packages';

type ServicePrice = {
  id: string;
  frequency: number;
  scheduleType: string;
  monthlyPrice: number;
  label: string | null;
  isActive: boolean;
};

type Service = {
  id: string;
  name: string;
  exemptFromLateFee: boolean;
  isOneTime: boolean;
  inscriptionFee: number | null;
  prices: ServicePrice[];
};

export function ServicesTab({ services, scheduleTypes = ['A', 'B', 'C'] }: { services: Service[], scheduleTypes?: string[] }) {
  const [isServiceOpen, setIsServiceOpen] = useState(false);
  const [editingServiceId, setEditingServiceId] = useState<string | null>(null);
  const [newServiceName, setNewServiceName] = useState('');
  
  const [isPriceOpen, setIsPriceOpen] = useState(false);
  const [selectedService, setSelectedService] = useState<Service | null>(null);
  const [editingPrice, setEditingPrice] = useState<ServicePrice | null>(null);
  const [priceForm, setPriceForm] = useState({ frequency: 1, scheduleType: scheduleTypes[0] || 'A', monthlyPrice: 0, label: '' });
  const [isSubmitting, setIsSubmitting] = useState(false);
  // mientras corre una accion de la lista se apagan los controles, para no repetirla con un segundo clic
  const [isBusy, setIsBusy] = useState(false);
  const confirm = useConfirm();

  const runBusy = async <T extends { success: boolean }>(action: () => Promise<T>, success?: string) => {
    setIsBusy(true);
    const res = await runAction(action, { success });
    setIsBusy(false);
    return res;
  };

  const handleAddService = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    const res = await runAction(
      () => editingServiceId ? updateService(editingServiceId, newServiceName) : createService(newServiceName),
      { success: editingServiceId ? 'Servicio actualizado' : 'Servicio creado' }
    );
    if (res) {
      setIsServiceOpen(false);
      setNewServiceName('');
      setEditingServiceId(null);
    }
    setIsSubmitting(false);
  };

  const handleDeleteService = async (id: string) => {
    const confirmed = await confirm({
      title: 'Eliminar servicio',
      description: '¿Seguro que deseas eliminar este servicio?',
      confirmLabel: 'Eliminar',
      destructive: true
    });
    if (confirmed) await runBusy(() => deleteService(id), 'Servicio eliminado');
  };

  const handleToggleLateFee = async (srv: Service, exempt: boolean) => {
    await runBusy(() => setServiceLateFeeExemption(srv.id, exempt), 'Cambio guardado');
  };

  // vacio = usa la cuota general de Reglas; un numero (incluso 0) es la inscripcion propia del servicio
  const handleInscriptionFee = async (srv: Service, raw: string) => {
    const fee = raw.trim() === '' ? null : Number(raw);
    if (fee === srv.inscriptionFee) return;
    // sin apagar los controles: este guardado se dispara al salir del campo y un clic en otro boton no debe perderse
    await runAction(() => setServiceInscriptionFee(srv.id, fee), { success: 'Inscripción guardada' });
  };

  const handleToggleOneTime = async (srv: Service, isOneTime: boolean) => {
    const message = isOneTime
      ? `¿Marcar ${srv.name} como pago único? Ya no se le generará mensualidad a sus pacientes; se cobra por sesiones en el alta o con el botón Sesiones de Pacientes.`
      : `¿Quitar el pago único a ${srv.name}? Sus pacientes activos volverán a recibir mensualidad cada mes.`;
    const confirmed = await confirm({
      title: isOneTime ? 'Marcar como pago único' : 'Quitar el pago único',
      description: message,
      confirmLabel: 'Sí, cambiar'
    });
    if (!confirmed) return;
    await runBusy(() => setServiceOneTime(srv.id, isOneTime), 'Cambio guardado');
  };

  const openNewPrice = (srv: Service) => {
    setSelectedService(srv);
    setEditingPrice(null);
    setPriceForm({ frequency: 1, scheduleType: 'A', monthlyPrice: 0, label: '' });
    setIsPriceOpen(true);
  };

  const openEditPrice = (srv: Service, price: ServicePrice) => {
    setSelectedService(srv);
    setEditingPrice(price);
    setPriceForm({ frequency: price.frequency, scheduleType: price.scheduleType, monthlyPrice: price.monthlyPrice, label: price.label ?? '' });
    setIsPriceOpen(true);
  };

  const handleSavePrice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedService) return;
    setIsSubmitting(true);
    const res = await runAction(() => upsertServicePrice({
      id: editingPrice?.id,
      serviceId: selectedService.id,
      frequency: priceForm.frequency,
      // los paquetes de pago unico no usan horario
      scheduleType: selectedService.isOneTime ? 'A' : priceForm.scheduleType,
      monthlyPrice: priceForm.monthlyPrice,
      label: selectedService.isOneTime ? priceForm.label : null,
    }), { success: 'Tarifa guardada' });
    if (res) setIsPriceOpen(false);
    setIsSubmitting(false);
  };

  const handleDeletePrice = async (id: string) => {
    const confirmed = await confirm({
      title: 'Eliminar tarifa',
      description: '¿Seguro que deseas eliminar permanentemente esta tarifa?',
      confirmLabel: 'Eliminar',
      destructive: true
    });
    if (confirmed) await runBusy(() => deleteServicePrice(id), 'Tarifa eliminada');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:justify-between sm:items-center bg-white p-4 rounded-lg border shadow-sm">
        <div>
          <h3 className="text-lg font-semibold">Catálogo de Servicios y Precios</h3>
          <p className="text-sm text-slate-500">Administra las modalidades y tarifas vigentes.</p>
        </div>
        <Button onClick={() => setIsServiceOpen(true)}>
          <Plus className="w-4 h-4 mr-2" />
          Nuevo Servicio
        </Button>
      </div>

      <div className="grid gap-6">
        {services.map(srv => (
          <div key={srv.id} className="bg-white rounded-lg border shadow-sm overflow-hidden">
            <div className="bg-slate-50 p-4 border-b flex flex-col gap-3 lg:flex-row lg:justify-between lg:items-center">
              <h4 className="font-bold text-slate-800 flex items-center">
                <Tag className="w-4 h-4 mr-2 text-primary" />
                {srv.name}
              </h4>
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-2 text-sm text-slate-600 mr-2 cursor-pointer" title="Este servicio nunca genera recargo por mora">
                  <Checkbox
                    checked={srv.exemptFromLateFee}
                    disabled={isBusy}
                    onCheckedChange={(c) => handleToggleLateFee(srv, c as boolean)}
                  />
                  Sin mora
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-600 mr-2" title="Inscripción propia de este servicio. Vacío usa la cuota general de Reglas.">
                  Inscripción $
                  <Input
                    key={`${srv.id}-${srv.inscriptionFee ?? 'general'}`}
                    type="number"
                    min={0}
                    step="1"
                    inputMode="decimal"
                    defaultValue={srv.inscriptionFee ?? ''}
                    placeholder="general"
                    className="h-8 w-24"
                    onBlur={(e) => { if (!e.target.validity.badInput) handleInscriptionFee(srv, e.target.value); }}
                  />
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-600 mr-2 cursor-pointer" title="Se cobra por paquete de sesiones; no genera mensualidad">
                  <Checkbox
                    checked={srv.isOneTime}
                    disabled={isBusy}
                    onCheckedChange={(c) => handleToggleOneTime(srv, c as boolean)}
                  />
                  Pago único
                </label>
                <Button variant="outline" size="sm" onClick={() => openNewPrice(srv)}>
                  <Plus className="w-4 h-4 mr-1" /> Agregar Tarifa
                </Button>
                <Button variant="ghost" size="sm" className="text-slate-500 hover:text-slate-800" aria-label={`Editar el servicio ${srv.name}`} title="Editar servicio" onClick={() => {
                  setEditingServiceId(srv.id);
                  setNewServiceName(srv.name);
                  setIsServiceOpen(true);
                }}>
                  <Edit className="w-4 h-4" />
                </Button>
                <Button variant="ghost" size="sm" className="text-red-500 hover:text-red-700" disabled={isBusy} aria-label={`Eliminar servicio ${srv.name}`} onClick={() => handleDeleteService(srv.id)}>
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
            </div>
            <div className="p-0">
              {srv.prices.length === 0 ? (
                <p className="text-sm text-slate-500 p-4 text-center">No hay tarifas configuradas para este servicio.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{srv.isOneTime ? 'Paquete' : 'Frecuencia'}</TableHead>
                      <TableHead>{srv.isOneTime ? 'Sesiones' : 'Horario'}</TableHead>
                      <TableHead>{srv.isOneTime ? 'Precio del Paquete' : 'Precio Mensual'}</TableHead>
                      <TableHead className="text-right">Acciones</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {srv.prices.map(p => (
                      <TableRow key={p.id}>
                        <TableCell className="font-medium">{srv.isOneTime ? packageLabel(p) : `${p.frequency}x por semana`}</TableCell>
                        <TableCell>{srv.isOneTime ? `${p.frequency} sesión(es)` : `Horario ${p.scheduleType}`}</TableCell>
                        <TableCell>{formatMXN(p.monthlyPrice)}</TableCell>
                        <TableCell className="text-right">
                          <Button variant="ghost" size="icon" aria-label="Editar tarifa" title="Editar tarifa" onClick={() => openEditPrice(srv, p)}>
                            <Edit className="w-4 h-4 text-slate-500" />
                          </Button>
                          <Button variant="ghost" size="icon" disabled={isBusy} aria-label="Eliminar tarifa" onClick={() => handleDeletePrice(p.id)} title="Eliminar tarifa">
                            <Trash2 className="w-4 h-4 text-red-500" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Modal para agregar o editar un servicio */}
      <Dialog open={isServiceOpen} onOpenChange={(open) => {
        setIsServiceOpen(open);
        if (!open) { setEditingServiceId(null); setNewServiceName(''); }
      }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingServiceId ? 'Editar Servicio' : 'Nuevo Servicio'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAddService} className="space-y-4 pt-4">
            <div className="space-y-2">
              <Label htmlFor="nombre-del-servicio">Nombre del Servicio</Label>
              <Input id="nombre-del-servicio" required value={newServiceName} onChange={e => setNewServiceName(e.target.value)} placeholder="Ej. NATACIÓN" />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIsServiceOpen(false)}>Cancelar</Button>
              <Button type="submit" disabled={isSubmitting}>Guardar</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal para agregar o editar una tarifa */}
      <Dialog open={isPriceOpen} onOpenChange={setIsPriceOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingPrice ? 'Editar Tarifa' : 'Nueva Tarifa'} - {selectedService?.name}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSavePrice} className="space-y-4 pt-4">
            {selectedService?.isOneTime ? (
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2 col-span-2">
                  <Label htmlFor="nombre-del-paquete">Nombre del paquete</Label>
                  <Input id="nombre-del-paquete" required value={priceForm.label} onChange={e => setPriceForm({...priceForm, label: e.target.value})} placeholder="Ej. Bloque 5 sesiones (convenio)" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="sesiones-del-paquete">Sesiones del paquete</Label>
                  <Input id="sesiones-del-paquete" type="number" min="1" max="100" step="1" required value={priceForm.frequency} onChange={e => setPriceForm({...priceForm, frequency: Number(e.target.value)})} />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="frecuencia-veces-x-sem">Frecuencia (veces x sem)</Label>
                  <Input id="frecuencia-veces-x-sem" type="number" min="1" max="5" required value={priceForm.frequency} onChange={e => setPriceForm({...priceForm, frequency: Number(e.target.value)})} />
                </div>
                <div className="space-y-2">
                  <Label>Tipo de Horario</Label>
                  <Select
                    value={priceForm.scheduleType}
                    onValueChange={v => setPriceForm({...priceForm, scheduleType: (v || '') as string})}
                  >
                    <SelectTrigger><SelectValue/></SelectTrigger>
                    <SelectContent>
                      {scheduleTypes.map(type => (
                        <SelectItem key={type} value={type}>Horario {type}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}
            <div className="space-y-2">
              <Label>{selectedService?.isOneTime ? 'Precio del paquete ($)' : 'Costo Mensual Base ($)'}</Label>
              <Input type="number" min="0" step="0.01" required value={priceForm.monthlyPrice} onChange={e => setPriceForm({...priceForm, monthlyPrice: Number(e.target.value)})} />
            </div>
            <DialogFooter className="pt-4">
              <Button type="button" variant="outline" onClick={() => setIsPriceOpen(false)}>Cancelar</Button>
              <Button type="submit" disabled={isSubmitting}>Guardar Tarifa</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
