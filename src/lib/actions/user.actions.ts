"use server";

import { Prisma } from '@prisma/client';
import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import bcrypt from 'bcrypt';
import { assertAuthorized, authorize } from '@/lib/auth-guards';
import { isRole } from '@/lib/roles';
import { isLocked } from '@/lib/auth/lockout';

const MIN_PASSWORD_LENGTH = 10;

export async function getUsers() {
  await assertAuthorized('ADMIN');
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
  const access = await authorize('ADMIN');
  if (!access.ok) return { success: false, error: access.error };

  const name = data.name?.trim();
  const username = data.username?.trim();
  if (!name || !username) {
    return { success: false, error: 'El nombre y el usuario son obligatorios.' };
  }
  if (!isRole(data.role)) {
    return { success: false, error: 'Rol inválido.' };
  }
  if (!data.password || data.password.length < MIN_PASSWORD_LENGTH) {
    return { success: false, error: `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.` };
  }

  try {
    const existing = await prisma.user.findUnique({ where: { username } });
    if (existing) {
      return { success: false, error: 'El nombre de usuario ya está en uso.' };
    }

    const passwordHash = await bcrypt.hash(data.password, 10);
    await prisma.user.create({
      data: { name, username, role: data.role, passwordHash }
    });

    revalidatePath('/dashboard/configuracion');
    return { success: true };
  } catch {
    return { success: false, error: 'Error al crear el usuario.' };
  }
}

export async function updateUser(id: string, data: { name?: string; role?: string; isActive?: boolean; password?: string }) {
  const access = await authorize('ADMIN');
  if (!access.ok) return { success: false, error: access.error };

  // solo estos campos se pueden cambiar; el usuario de acceso no se edita
  const updateData: Prisma.UserUpdateInput = {};
  if (data.name !== undefined) {
    const name = data.name.trim();
    if (!name) return { success: false, error: 'El nombre es obligatorio.' };
    updateData.name = name;
  }
  if (data.role !== undefined) {
    if (!isRole(data.role)) return { success: false, error: 'Rol inválido.' };
    updateData.role = data.role;
  }
  if (data.isActive !== undefined) {
    updateData.isActive = Boolean(data.isActive);
  }
  if (data.password) {
    if (data.password.length < MIN_PASSWORD_LENGTH) {
      return { success: false, error: `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.` };
    }
    updateData.passwordHash = await bcrypt.hash(data.password, 10);
    // quien recibe una contraseña nueva entra de inmediato aunque estuviera bloqueado
    updateData.failedLogins = 0;
    updateData.lockedUntil = null;
  }

  // evita que el sistema se quede sin administrador por error
  if (id === access.user.id) {
    if (updateData.role !== undefined && updateData.role !== 'ADMIN') {
      return { success: false, error: 'No puedes quitarte el rol de administrador.' };
    }
    if (updateData.isActive === false) {
      return { success: false, error: 'No puedes desactivar tu propia cuenta.' };
    }
  }

  try {
    await prisma.user.update({
      where: { id },
      data: updateData
    });

    revalidatePath('/dashboard/configuracion');
    return { success: true };
  } catch {
    return { success: false, error: 'Error al actualizar el usuario.' };
  }
}

// el administrador levanta el bloqueo de una cuenta (por ejemplo, quien olvido su contraseña)
export async function unlockUser(id: string) {
  const access = await authorize('ADMIN');
  if (!access.ok) return { success: false, error: access.error };
  if (typeof id !== 'string' || id === '') return { success: false, error: 'Usuario inválido.' };

  try {
    await prisma.user.update({ where: { id }, data: { failedLogins: 0, lockedUntil: null } });
    console.info(`Cuenta desbloqueada por ${access.user.name}: ${id}`);
    revalidatePath('/dashboard/configuracion');
    return { success: true };
  } catch {
    return { success: false, error: 'Error al desbloquear el usuario.' };
  }
}
