"use server";

import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { authorize } from '@/lib/auth-guards';
import { nowInMexico } from '@/lib/utils/financial-rules';
import { roundMoney } from '@/lib/billing/packages';
import { cleanText } from '@/lib/utils/text';
import { logActionError } from '@/lib/utils/errors';
import {
  buildConsultationConcept,
  CONSULTATION_PATIENT_ID,
  CONSULTATION_SERVICE_ID,
  MAX_CONSULTATION_NOTE,
} from '@/lib/billing/consultation';

// Genera el cargo de una consulta medica para el paciente fijo. El precio sale del catalogo en la base
// de datos, nunca del navegador. Despues el cargo se cobra en la ventana de cobro de siempre.
export async function registerConsultation(note?: string) {
  const access = await authorize('ADMIN', 'STAFF');
  if (!access.ok) return { success: false as const, error: access.error };

  const clean = cleanText(note, 'La nota', { max: MAX_CONSULTATION_NOTE });
  if (!clean.ok) return { success: false as const, error: clean.error };

  try {
    const [patient, price] = await Promise.all([
      prisma.patient.findUnique({ where: { id: CONSULTATION_PATIENT_ID }, select: { status: true } }),
      prisma.servicePrice.findFirst({
        // la tarifa de una consulta: si se agrega otro paquete al servicio no se cobra por error
        where: { serviceId: CONSULTATION_SERVICE_ID, isActive: true, frequency: 1 },
        orderBy: { effectiveDate: 'desc' },
        select: { monthlyPrice: true },
      }),
    ]);
    if (!patient || !price) {
      return { success: false as const, error: 'Falta configurar la Consulta Médica en la base de datos. Avisa a quien mantiene el sistema.' };
    }
    if (patient.status !== 'ACTIVE') {
      return { success: false as const, error: 'El registro de consultas médicas no está activo.' };
    }

    const mxNow = nowInMexico();
    // lleva concepto: no es mensualidad, asi que no genera mora ni cuenta como falta de pago
    const charge = await prisma.charge.create({
      data: {
        patientId: CONSULTATION_PATIENT_ID,
        periodMonth: mxNow.getMonth() + 1,
        periodYear: mxNow.getFullYear(),
        concept: buildConsultationConcept(clean.value),
        baseAmount: roundMoney(price.monthlyPrice),
        dueDate: new Date(),
        status: 'PENDING',
      },
    });

    revalidatePath('/dashboard/cobranza');
    return { success: true as const, charge };
  } catch (error) {
    logActionError('Error generando la consulta médica', error);
    return { success: false as const, error: 'Error al generar el cargo de la consulta.' };
  }
}
