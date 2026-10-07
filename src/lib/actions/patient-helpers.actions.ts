"use server";
import prisma from '@/lib/prisma';
import { assertAuthorized } from '@/lib/auth-guards';

export async function getAllActivePatients() {
  await assertAuthorized();
  return prisma.patient.findMany({
    where: { status: 'ACTIVE' },
    select: { id: true, fullName: true, folio: true },
    orderBy: { fullName: 'asc' }
  });
}
