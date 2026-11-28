"use client";

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { SortableHead } from '@/components/table/SortableHead';
import { TableSearch } from '@/components/table/TableSearch';
import { useTableControls } from '@/components/table/useTableControls';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { UserPlus, Edit, UserX, UserCheck, Lock, Unlock } from 'lucide-react';
import { createUser, unlockUser, updateUser } from '@/lib/actions/user.actions';
import { normalizeRole, ROLE_LABELS, ROLES, roleLabel } from '@/lib/roles';
import { toast } from 'sonner';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { runAction } from '@/lib/client/run-action';

// el color sigue al rol vigente: una cuenta con un rol anterior a la matriz se ve como su equivalente
const ROLE_BADGE: Record<string, string> = {
  ATENCION: 'bg-blue-100 text-blue-700',
  FINANZAS: 'bg-amber-100 text-amber-700',
  COMERCIAL: 'bg-emerald-100 text-emerald-700',
  DIRECCION: 'bg-purple-100 text-purple-700',
  SISTEMAS: 'bg-slate-200 text-slate-800',
};

// que hace cada rol, para escogerlo sin adivinar (la matriz completa esta en src/lib/permissions.ts)
const ROLE_HELP: Record<string, string> = {
  ATENCION: 'cobra, da de alta y pide bajas',
  FINANZAS: 'concilia y autoriza; no cobra',
  COMERCIAL: 'cobra y autoriza',
  DIRECCION: 'cobra, concilia y configura',
  SISTEMAS: 'configura, inhabilita y revierte; no cobra',
};

const roleOption = (role: string) => `${ROLE_LABELS[role as keyof typeof ROLE_LABELS]} (${ROLE_HELP[role]})`;

type User = {
  id: string;
  name: string;
  username: string;
  role: string;
  isActive: boolean;
  locked: boolean; // la cuenta esta bloqueada por intentos fallidos
  lockedUntil: Date | null;
};

const sorters = {
  name: (u: User) => u.name,
  username: (u: User) => u.username,
  role: (u: User) => roleLabel(u.role),
  status: (u: User) => (u.isActive ? 'Activo' : 'Inactivo'),
};

const searchText = (u: User) => [u.name, u.username, roleLabel(u.role), u.isActive ? 'Activo' : 'Inactivo'].join(' ');

export function UsersTab({ users }: { users: User[] }) {
  const { visible, query, setQuery, sort, toggleSort, total } = useTableControls({ rows: users, searchText, sorters });
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [formData, setFormData] = useState({ name: '', username: '', role: 'ATENCION', password: '' });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const openNewUser = () => {
    setEditingUser(null);
    setFormData({ name: '', username: '', role: 'ATENCION', password: '' });
    setIsDialogOpen(true);
  };

  const openEditUser = (user: User) => {
    setEditingUser(user);
    setFormData({ name: user.name, username: user.username, role: normalizeRole(user.role) ?? 'ATENCION', password: '' });
    setIsDialogOpen(true);
  };

  const [isBusy, setIsBusy] = useState(false);
  const confirm = useConfirm();

  const handleToggleActive = async (user: User) => {
    const confirmed = await confirm({
      title: user.isActive ? 'Desactivar cuenta' : 'Activar cuenta',
      description: `¿Seguro que deseas ${user.isActive ? 'desactivar' : 'activar'} a ${user.name}?${user.isActive ? ' Ya no podrá entrar al sistema.' : ''}`,
      confirmLabel: user.isActive ? 'Desactivar' : 'Activar',
      destructive: user.isActive
    });
    if (!confirmed) return;
    setIsBusy(true);
    await runAction(() => updateUser(user.id, { isActive: !user.isActive }), { success: user.isActive ? 'Cuenta desactivada' : 'Cuenta activada' });
    setIsBusy(false);
  };

  const handleUnlock = async (user: User) => {
    const confirmed = await confirm({
      title: 'Desbloquear cuenta',
      description: `¿Desbloquear la cuenta de ${user.name}?`,
      confirmLabel: 'Desbloquear'
    });
    if (!confirmed) return;
    setIsBusy(true);
    await runAction(() => unlockUser(user.id), { success: 'Cuenta desbloqueada' });
    setIsBusy(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);

    if (editingUser) {
      const res = await runAction(() => updateUser(editingUser.id, {
        name: formData.name,
        role: formData.role,
        password: formData.password || undefined
      }), { success: 'Cuenta actualizada' });
      if (res) setIsDialogOpen(false);
    } else {
      if (!formData.password) {
        toast.error('La contraseña es requerida para nuevos usuarios');
        setIsSubmitting(false);
        return;
      }
      const res = await runAction(() => createUser(formData), { success: 'Cuenta creada' });
      if (res) setIsDialogOpen(false);
    }
    setIsSubmitting(false);
  };

  return (
    <div className="bg-white p-6 rounded-lg border shadow-sm">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h3 className="text-lg font-semibold">Personal Autorizado</h3>
          <p className="text-sm text-slate-500">Cuentas con acceso al sistema.</p>
        </div>
        <Button onClick={openNewUser}>
          <UserPlus className="w-4 h-4 mr-2" />
          Nuevo Usuario
        </Button>
      </div>

      <div className="border rounded-md overflow-hidden">
        <TableSearch value={query} onChange={setQuery} shown={visible.length} total={total} placeholder="Buscar por nombre, usuario o rol" />
        <Table>
          <TableHeader>
            <TableRow className="bg-slate-50">
              <SortableHead label="Nombre" sortKey="name" sort={sort} onSort={toggleSort} />
              <SortableHead label="Usuario" sortKey="username" sort={sort} onSort={toggleSort} />
              <SortableHead label="Rol" sortKey="role" sort={sort} onSort={toggleSort} />
              <SortableHead label="Estado" sortKey="status" sort={sort} onSort={toggleSort} />
              <TableHead className="text-right">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map(u => (
              <TableRow key={u.id}>
                <TableCell className="font-medium">{u.name}</TableCell>
                <TableCell>{u.username}</TableCell>
                <TableCell>
                  <span className={`px-2 py-1 rounded text-xs font-semibold ${ROLE_BADGE[normalizeRole(u.role) ?? ''] ?? 'bg-slate-100 text-slate-700'}`}>
                    {roleLabel(u.role)}
                  </span>
                </TableCell>
                <TableCell>
                  {u.isActive ? (
                    <span className="text-green-600 flex items-center text-xs font-medium"><UserCheck className="w-3 h-3 mr-1"/> Activo</span>
                  ) : (
                    <span className="text-red-600 flex items-center text-xs font-medium"><UserX className="w-3 h-3 mr-1"/> Inactivo</span>
                  )}
                  {u.locked && u.lockedUntil && (
                    <span className="mt-1 flex items-center text-xs font-medium text-amber-700">
                      <Lock className="w-3 h-3 mr-1"/> Bloqueado hasta {new Date(u.lockedUntil).toLocaleTimeString('es-MX', { timeZone: 'America/Mexico_City', hour: '2-digit', minute: '2-digit' })}
                    </span>
                  )}
                </TableCell>
                <TableCell className="text-right">
                  {u.locked && (
                    <Button variant="ghost" size="icon" disabled={isBusy} onClick={() => handleUnlock(u)} title="Desbloquear cuenta" aria-label={`Desbloquear la cuenta de ${u.name}`}>
                      <Unlock className="w-4 h-4 text-amber-600" />
                    </Button>
                  )}
                  <Button variant="ghost" size="icon" onClick={() => openEditUser(u)} title="Editar">
                    <Edit className="w-4 h-4 text-slate-500" />
                  </Button>
                  <Button variant="ghost" size="icon" disabled={isBusy} onClick={() => handleToggleActive(u)} title={u.isActive ? 'Desactivar' : 'Activar'} aria-label={`${u.isActive ? 'Desactivar' : 'Activar'} a ${u.name}`}>
                    {u.isActive ? <UserX className="w-4 h-4 text-red-500" /> : <UserCheck className="w-4 h-4 text-green-500" />}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
            {visible.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-center py-6 text-slate-500">
                  Ningún usuario coincide con la búsqueda.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingUser ? 'Editar Usuario' : 'Nuevo Usuario'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4 pt-4">
            <div className="space-y-2">
              <Label htmlFor="nombre-completo">Nombre Completo</Label>
              <Input id="nombre-completo" required value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} placeholder="Ej. María Gómez" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="usuario-de-acceso-login">Usuario de acceso (Login)</Label>
              <Input id="usuario-de-acceso-login" required value={formData.username} onChange={e => setFormData({...formData, username: e.target.value})} placeholder="ej. mgomez" disabled={!!editingUser} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="rol-del-sistema">Rol del Sistema</Label>
              <Select
                value={formData.role}
                onValueChange={v => setFormData({...formData, role: (v || '') as string})}
                items={Object.fromEntries(ROLES.map(role => [role, roleOption(role)]))}
              >
                <SelectTrigger id="rol-del-sistema"><SelectValue/></SelectTrigger>
                <SelectContent>
                  {ROLES.map(role => (
                    <SelectItem key={role} value={role}>{roleOption(role)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>{editingUser ? 'Nueva Contraseña (opcional)' : 'Contraseña'}</Label>
              <Input type="password" value={formData.password} onChange={e => setFormData({...formData, password: e.target.value})} placeholder="********" />
              <p className="text-xs text-slate-500">
                Mínimo 10 caracteres.{editingUser && ' Deja en blanco para mantener la actual.'}
              </p>
            </div>
            <DialogFooter className="pt-4">
              <Button type="button" variant="outline" onClick={() => setIsDialogOpen(false)}>Cancelar</Button>
              <Button type="submit" disabled={isSubmitting}>{isSubmitting ? 'Guardando...' : 'Guardar'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
