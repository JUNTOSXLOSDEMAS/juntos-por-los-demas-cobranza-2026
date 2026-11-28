"use server";

import { Prisma } from '@prisma/client';
import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import bcrypt from 'bcrypt';
import { assertAuthorized, authorize } from '@/lib/auth-guards';
import { isRole } from '@/lib/roles';
import { logAudit } from '@/lib/audit';
import { accountChangeError, isSameRole, roleChangeError } from '@/lib/auth/role-changes';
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
  const roleError = roleChangeError({ actor: access.user, targetId: null, newRole: data.role });
  if (roleError) return { success: false, error: roleError };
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
    const actor = { id: access.user.id, name: access.user.name };
    const outcome = await prisma.$transaction(async (tx) => {
      // se lee dentro de la transaccion: la bitacora anota el rol que de verdad tenia
      const current = await tx.user.findUnique({ where: { id }, select: { role: true, isActive: true } });
      if (!current) return 'Usuario no encontrado.';

      // el formulario siempre manda el rol: si es el mismo (o el equivalente de un rol anterior a la
      // matriz), no se toca; la cuenta conserva su valor hasta el SQL 014
      const newRole = data.role !== undefined && !isSameRole(current.role, data.role) ? data.role : undefined;
      const activeChanges = updateData.isActive !== undefined && updateData.isActive !== current.isActive;
      if (updateData.passwordHash !== undefined || activeChanges) {
        const accountError = accountChangeError({ actor: access.user, targetId: id, targetCurrentRole: current.role });
        if (accountError) return accountError;
      }
      if (newRole !== undefined) {
        if (!isRole(newRole)) return 'Rol inválido.';
        const roleError = roleChangeError({ actor: access.user, targetId: id, targetCurrentRole: current.role, newRole });
        if (roleError) return roleError;
        updateData.role = newRole;
      }

      await tx.user.update({ where: { id }, data: updateData });

      if (newRole !== undefined) {
        await logAudit(tx, { entity: 'User', entityId: id, action: 'ROLE_CHANGED', actor, data: { from: current.role, to: newRole } });
      }
      // la contraseña de otra persona y la activacion tambien quedan anotadas (sin la contraseña)
      if (updateData.passwordHash !== undefined && id !== access.user.id) {
        await logAudit(tx, { entity: 'User', entityId: id, action: 'PASSWORD_RESET', actor });
      }
      if (activeChanges) {
        await logAudit(tx, { entity: 'User', entityId: id, action: updateData.isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED', actor });
      }
      return null;
    });
    if (outcome) return { success: false, error: outcome };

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
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data: { failedLogins: 0, lockedUntil: null } });
      await logAudit(tx, { entity: 'User', entityId: id, action: 'USER_UNLOCKED', actor: { id: access.user.id, name: access.user.name } });
    });
    revalidatePath('/dashboard/configuracion');
    return { success: true };
  } catch (error) {
    logActionError('Error al desbloquear el usuario', error);
    return { success: false, error: 'Error al desbloquear el usuario.' };
  }
}
