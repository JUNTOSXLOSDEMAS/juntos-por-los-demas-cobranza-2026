"use server";

import { Prisma } from '@prisma/client';
import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import bcrypt from 'bcrypt';
import { assertAuthorized, authorize } from '@/lib/auth-guards';
import { isRole } from '@/lib/roles';
import { hasPermission } from '@/lib/permissions';
import { logAudit } from '@/lib/audit';
import { isLocked } from '@/lib/auth/lockout';
import { validatePassword } from '@/lib/auth/password';
import { logActionError } from '@/lib/utils/errors';
import { isId } from '@/lib/utils/ids';
import { cleanText } from '@/lib/utils/text';

const MAX_NAME_LENGTH = 80;
const MAX_USERNAME_LENGTH = 50;

export async function getUsers() {
  await assertAuthorized('settings.manage');
  const users = await prisma.user.findMany({
    orderBy: { createdAt: 'desc' },
    select: { id: true, name: true, username: true, role: true, isActive: true, createdAt: true, lockedUntil: true }
  });
  const now = new Date();
  // "locked" lo calcula el servidor; al navegador solo llega la hora de fin si el bloqueo sigue vigente
  return users.map(({ lockedUntil, ...user }) => ({
    ...user,
    locked: isLocked(lockedUntil, now),
    lockedUntil: isLocked(lockedUntil, now) ? lockedUntil : null
  }));
}

export async function createUser(data: { name: string; username: string; role: string; password?: string }) {
  const access = await authorize('settings.manage');
  if (!access.ok) return { success: false, error: access.error };

  if (!data || typeof data !== 'object') return { success: false, error: 'Los datos del usuario no son válidos.' };
  const nameCheck = cleanText(data.name, 'El nombre', { max: MAX_NAME_LENGTH, required: true });
  if (!nameCheck.ok) return { success: false, error: nameCheck.error };
  const usernameCheck = cleanText(data.username, 'El usuario', { max: MAX_USERNAME_LENGTH, required: true });
  if (!usernameCheck.ok) return { success: false, error: usernameCheck.error };
  const name = nameCheck.value as string;
  const username = usernameCheck.value as string;
  if (!isRole(data.role)) {
    return { success: false, error: 'Rol inválido.' };
  }
  const passwordError = validatePassword(data.password);
  if (passwordError) return { success: false, error: passwordError };

  try {
    const existing = await prisma.user.findUnique({ where: { username } });
    if (existing) {
      return { success: false, error: 'El nombre de usuario ya está en uso.' };
    }

    const passwordHash = await bcrypt.hash(data.password as string, 10);
    const role = data.role;
    await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: { name, username, role, passwordHash }
      });
      await logAudit(tx, {
        entity: 'User', entityId: created.id, action: 'USER_CREATED',
        actor: { id: access.user.id, name: access.user.name },
        data: { username, role },
      });
    });

    revalidatePath('/dashboard/configuracion');
    return { success: true };
  } catch (error) {
    logActionError('Error al crear el usuario', error);
    return { success: false, error: 'Error al crear el usuario.' };
  }
}

export async function updateUser(id: string, data: { name?: string; role?: string; isActive?: boolean; password?: string }) {
  const access = await authorize('settings.manage');
  if (!access.ok) return { success: false, error: access.error };

  if (!isId(id)) return { success: false, error: 'Usuario inválido.' };
  if (!data || typeof data !== 'object') return { success: false, error: 'Los datos del usuario no son válidos.' };

  // solo estos campos se pueden cambiar; el usuario de acceso no se edita
  const updateData: Prisma.UserUpdateInput = {};
  if (data.name !== undefined) {
    const name = cleanText(data.name, 'El nombre', { max: MAX_NAME_LENGTH, required: true });
    if (!name.ok) return { success: false, error: name.error };
    updateData.name = name.value as string;
  }
  if (data.role !== undefined && typeof data.role !== 'string') return { success: false, error: 'Rol inválido.' };
  if (data.isActive !== undefined) {
    if (typeof data.isActive !== 'boolean') return { success: false, error: 'El estado de la cuenta no es válido.' };
    updateData.isActive = data.isActive;
    // al desactivar se cierran las sesiones abiertas: reactivar la cuenta no las revive
    if (!data.isActive) updateData.sessionVersion = { increment: 1 };
  }
  if (data.password !== undefined && data.password !== null && data.password !== '') {
    const passwordError = validatePassword(data.password);
    if (passwordError) return { success: false, error: passwordError };
    updateData.passwordHash = await bcrypt.hash(data.password, 10);
    // quien recibe una contraseña nueva entra de inmediato aunque estuviera bloqueado
    updateData.failedLogins = 0;
    updateData.lockedUntil = null;
    // y las sesiones abiertas con la contraseña anterior dejan de valer
    updateData.sessionVersion = { increment: 1 };
  }

  if (id === access.user.id && updateData.isActive === false) {
    return { success: false, error: 'No puedes desactivar tu propia cuenta.' };
  }

  try {
    const current = await prisma.user.findUnique({ where: { id }, select: { role: true } });
    if (!current) return { success: false, error: 'Usuario no encontrado.' };

    // el formulario siempre manda el rol: si no cambio, no se toca (aunque sea uno anterior a la matriz)
    const newRole = data.role !== undefined && data.role !== current.role ? data.role : undefined;
    if (newRole !== undefined) {
      if (!isRole(newRole)) return { success: false, error: 'Rol inválido.' };
      // evita que el sistema se quede sin quien administre las cuentas por error
      if (id === access.user.id && !hasPermission(newRole, 'settings.manage')) {
        return { success: false, error: 'No puedes quitarte el permiso de administrar la configuración.' };
      }
      updateData.role = newRole;
    }

    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data: updateData });
      if (newRole !== undefined) {
        await logAudit(tx, {
          entity: 'User', entityId: id, action: 'ROLE_CHANGED',
          actor: { id: access.user.id, name: access.user.name },
          data: { from: current.role, to: newRole },
        });
      }
    });

    revalidatePath('/dashboard/configuracion');
    return { success: true };
  } catch (error) {
    logActionError('Error al actualizar el usuario', error);
    return { success: false, error: 'Error al actualizar el usuario.' };
  }
}

// Direccion o Sistemas levantan el bloqueo de una cuenta (por ejemplo, quien olvido su contraseña)
export async function unlockUser(id: string) {
  const access = await authorize('settings.manage');
  if (!access.ok) return { success: false, error: access.error };
  if (!isId(id)) return { success: false, error: 'Usuario inválido.' };

  try {
    await prisma.user.update({ where: { id }, data: { failedLogins: 0, lockedUntil: null } });
    console.info(`Cuenta desbloqueada por ${access.user.name}: ${id}`);
    revalidatePath('/dashboard/configuracion');
    return { success: true };
  } catch (error) {
    logActionError('Error al desbloquear el usuario', error);
    return { success: false, error: 'Error al desbloquear el usuario.' };
  }
}
