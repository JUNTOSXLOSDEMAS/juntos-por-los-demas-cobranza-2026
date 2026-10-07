"use server";
import prisma from '@/lib/prisma';
import { assertAuthorized } from '@/lib/auth-guards';

export async function getAllSponsors() {
  await assertAuthorized();
  return prisma.sponsor.findMany({
    select: { id: true, name: true, folio: true },
    orderBy: { name: 'asc' }
  });
}
