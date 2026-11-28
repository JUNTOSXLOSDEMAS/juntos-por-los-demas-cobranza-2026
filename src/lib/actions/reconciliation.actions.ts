"use server";

import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { assertAuthorized, authorize } from '@/lib/auth-guards';
import { currentMexicoMonth, FIRST_REPORT_YEAR } from '@/lib/reports/params';
import { validateSheet } from '@/lib/reconciliation/sheet-limits';

export type ReconciliationSheetResult = {
  headers: string[];
  rows: string[][];
  // milisegundos de la ultima version guardada; null si el mes todavia no tiene hoja
  updatedAt: number | null;
  updatedBy: string | null;
  // la hoja guardada no pasa la validacion (se edito a mano en la base): no se muestra vacia
  // ni se deja guardar encima, para no borrar sin querer lo que sigue en la base
  damaged: boolean;
};

function isValidPeriod(year: unknown, month: unknown): year is number {
  return Number.isInteger(year) && Number.isInteger(month)
    && (year as number) >= FIRST_REPORT_YEAR && (year as number) <= currentMexicoMonth().year
    && (month as number) >= 1 && (month as number) <= 12;
}

// solo el nombre y el codigo: el mensaje de Prisma puede traer los datos de la hoja
function logError(context: string, error: unknown) {
  const { name, code } = (error ?? {}) as { name?: string; code?: string };
  console.error(`${context}:`, name ?? 'Error', code ?? '');
}

export async function getReconciliationSheet(year: number, month: number): Promise<ReconciliationSheetResult> {
  await assertAuthorized();
  if (!isValidPeriod(year, month)) throw new Error('Periodo inválido.');

  const sheet = await prisma.reconciliationSheet.findUnique({
    where: { periodYear_periodMonth: { periodYear: year, periodMonth: month } },
  });
  if (!sheet) return { headers: [], rows: [], updatedAt: null, updatedBy: null, damaged: false };

  // la columna es JSON: se revalida por si alguien la edito directo en la base
  const checked = validateSheet({ headers: sheet.headers, rows: sheet.rows });
  if (!checked.ok) {
    return { headers: [], rows: [], updatedAt: sheet.updatedAt.getTime(), updatedBy: sheet.updatedBy, damaged: true };
  }
  return {
    headers: checked.value.headers,
    rows: checked.value.rows,
    updatedAt: sheet.updatedAt.getTime(),
    updatedBy: sheet.updatedBy,
    damaged: false,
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
  const access = await authorize('conciliation.manage');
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

    // la condicion sobre updatedAt hace la comparacion y la escritura en un solo paso y devuelve
    // exactamente la fila escrita; si alguien guardo antes, no encuentra la fila (P2025)
    const saved = await prisma.reconciliationSheet.update({
      where: { id: existing.id, updatedAt: existing.updatedAt },
      data: { headers, rows, updatedBy: access.user.name },
    });
    revalidatePath('/dashboard/conciliacion');
    return { success: true, updatedAt: saved.updatedAt.getTime(), updatedBy: saved.updatedBy };
  } catch (error) {
    // dos personas creando la hoja del mes al mismo tiempo: gana la primera
    const code = (error as { code?: string })?.code;
    if (code === 'P2002' || code === 'P2025') return { success: false, error: CONFLICT };
    logError('Error al guardar la hoja de conciliación', error);
    return { success: false, error: 'No se pudo guardar la hoja.' };
  }
}
