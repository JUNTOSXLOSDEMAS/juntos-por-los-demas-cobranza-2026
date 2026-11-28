import { normalizeRole, type Role } from '@/lib/roles';

// Reglas para dar o quitar roles en Cuentas de Personal (Direccion y Sistemas administran las cuentas):
// - nadie cambia su propio rol: evita quedarse sin quien administre y que alguien se de mas permisos;
// - el rol de Direccion (cobra, concilia, perdona mora, descuenta sin tope) solo lo da o lo quita
//   Direccion: Sistemas administra cuentas pero no maneja dinero.
export function roleChangeError(args: {
  actor: { id: string; role: Role };
  targetId: string | null; // null al crear una cuenta
  targetCurrentRole?: string | null;
  newRole: Role;
}): string | null {
  const { actor, targetId, targetCurrentRole, newRole } = args;
  if (targetId !== null && targetId === actor.id) return 'No puedes cambiar tu propio rol.';
  const touchesDireccion = newRole === 'DIRECCION' || normalizeRole(targetCurrentRole) === 'DIRECCION';
  if (touchesDireccion && actor.role !== 'DIRECCION') return 'Solo Dirección puede dar o quitar el rol de Dirección.';
  return null;
}

// el rol que manda el formulario equivale al que ya tiene la cuenta (tambien si es uno anterior a la
// matriz, que se muestra como su equivalente): no hay cambio que aplicar
export function isSameRole(stored: string | null | undefined, requested: string): boolean {
  return stored === requested || normalizeRole(stored) === requested;
}
