"use server";

import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { assertAuthorized, authorize } from '@/lib/auth-guards';
import { FIRST_REPORT_YEAR } from '@/lib/reports/params';
import { validateSheet } from '@/lib/reconciliation/sheet-limits';

export type ReconciliationSheetResult = {
  headers: string[];
  rows: string[][];
  // milisegundos de la ultima version guardada; null si el mes todavia no tiene hoja
  updatedAt: number | null;
  updatedBy: string | null;
};

function isValidPeriod(year: unknown, month: unknown): year is number {
  return Number.isInteger(year) && Number.isInteger(month)
    && (year as number) >= FIRST_REPORT_YEAR && (year as number) <= 2100
    && (month as number) >= 1 && (month as number) <= 12;
}

export async function getReconciliationSheet(year: number, month: number): Promise<ReconciliationSheetResult> {
  await assertAuthorized();
  if (!isValidPeriod(year, month)) throw new Error('Periodo inválido.');

  const sheet = await prisma.reconciliationSheet.findUnique({
    where: { periodYear_periodMonth: { periodYear: year, periodMonth: month } },
  });
  if (!sheet) return { headers: [], rows: [], updatedAt: null, updatedBy: null };

  // la columna es JSON: se revalida por si alguien la edito directo en la base
  const checked = validateSheet({ headers: sheet.headers, rows: sheet.rows });
  return {
    headers: checked.ok ? checked.value.headers : [],
    rows: checked.ok ? checked.value.rows : [],
    updatedAt: sheet.updatedAt.getTime(),
    updatedBy: sheet.updatedBy,
  };
}

type SaveInput = {
  year: number;
  month: number;
  headers: string[];
  rows: string[][];
  // version que tenia la persona al abrir la hoja; evita pisar lo que guardo alguien mas
  expectedUpdatedAt: number | null;
};

const CONFLICT = 'Otra persona guardó cambios en esta hoja. Recarga la página para ver su versión antes de guardar la tuya.';

export async function saveReconciliationSheet(input: SaveInput): Promise<{ success: true; updatedAt: number; updatedBy: string } | { success: false; error: string }> {
  const access = await authorize('ADMIN', 'STAFF');
  if (!access.ok) return { success: false, error: access.error };
  if (!input || !isValidPeriod(input.year, input.month)) return { success: false, error: 'Periodo inválido.' };

  const checked = validateSheet({ headers: input.headers, rows: input.rows });
  if (!checked.ok) return { success: false, error: checked.error };
  const { headers, rows } = checked.value;
  const where = { periodYear_periodMonth: { periodYear: input.year, periodMonth: input.month } };

  try {
    const existing = await prisma.reconciliationSheet.findUnique({ where });

    if (!existing) {
      // si la persona esperaba una version y ya no existe, algo cambio: que recargue
      if (input.expectedUpdatedAt !== null) return { success: false, error: CONFLICT };
      const created = await prisma.reconciliationSheet.create({
        data: { periodYear: input.year, periodMonth: input.month, headers, rows, updatedBy: access.user.name },
      });
      revalidatePath('/dashboard/conciliacion');
      return { success: true, updatedAt: created.updatedAt.getTime(), updatedBy: created.updatedBy };
    }

    if (input.expectedUpdatedAt !== existing.updatedAt.getTime()) return { success: false, error: CONFLICT };

    // la condicion sobre updatedAt hace la comparacion y la escritura en un solo paso
    const result = await prisma.reconciliationSheet.updateMany({
      where: { id: existing.id, updatedAt: existing.updatedAt },
      data: { headers, rows, updatedBy: access.user.name },
    });
    if (result.count === 0) return { success: false, error: CONFLICT };

    const saved = await prisma.reconciliationSheet.findUniqueOrThrow({ where });
    revalidatePath('/dashboard/conciliacion');
    return { success: true, updatedAt: saved.updatedAt.getTime(), updatedBy: saved.updatedBy };
  } catch (error) {
    // dos personas creando la hoja del mes al mismo tiempo: gana la primera
    if ((error as { code?: string })?.code === 'P2002') return { success: false, error: CONFLICT };
    console.error('Error al guardar la hoja de conciliación:', error);
    return { success: false, error: 'No se pudo guardar la hoja.' };
  }
}
