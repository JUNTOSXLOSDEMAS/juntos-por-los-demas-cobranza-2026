"use server";

import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { assertAuthorized, authorize } from '@/lib/auth-guards';
import { availableSessions, lockPatient, ONE_TIME_SERVICE_INCLUDE } from '@/lib/billing/session-balance';
import { nowInMexico } from '@/lib/utils/financial-rules';
import { CONSULTATION_PATIENT_LOCKED, isConsultationPatient } from '@/lib/billing/consultation';
import { buildPackageConcept, isValidQuantity, MAX_PACKAGE_QUANTITY, packageTotal } from '@/lib/billing/packages';
import { isValidAdjustment, MAX_SESSION_ADJUSTMENT, MAX_SESSION_NOTE_LENGTH, type SessionBalance } from '@/lib/billing/sessions';
import { logActionError } from '@/lib/utils/errors';
import { isId } from '@/lib/utils/ids';

const INVALID_PATIENT = 'El paciente no es válido.';

function refreshViews() {
  revalidatePath('/dashboard/pacientes');
  revalidatePath('/dashboard/cobranza');
}

function cleanNote(note: unknown) {
  const clean = typeof note === 'string' ? note.trim() : '';
  if (clean.length > MAX_SESSION_NOTE_LENGTH) {
    return { ok: false as const, error: `La nota no puede pasar de ${MAX_SESSION_NOTE_LENGTH} caracteres.` };
  }
  return { ok: true as const, note: clean || null };
}

export async function getSessionBalances(): Promise<Record<string, SessionBalance>> {
  await assertAuthorized();
  const movements = await prisma.sessionMovement.findMany({
    select: {
      patientId: true,
      sessions: true,
      charge: { select: { status: true, paymentAllocations: { select: { payment: { select: { status: true } } } } } }
    }
  });

  const balances: Record<string, SessionBalance> = {};
  for (const m of movements) {
    const balance = (balances[m.patientId] ??= { available: 0, pending: 0 });
    if (!m.charge) balance.available += m.sessions;
    else if (m.charge.status === 'PAID') {
      // pagado en caja pero con transferencia sin aprobar: aun no se puede usar
      const confirmed = m.charge.paymentAllocations.some(a => a.payment.status === 'COMPLETED');
      if (confirmed) balance.available += m.sessions;
      else balance.pending += m.sessions;
    } else if (m.charge.status === 'PENDING') balance.pending += m.sessions;
  }
  return balances;
}

export async function getSessionHistory(patientId: string) {
  await assertAuthorized();
  // un id-objeto ({ not: 'x' }) lo tomaria Prisma como filtro y listaria los movimientos de otros pacientes
  if (!isId(patientId)) throw new Error(INVALID_PATIENT);
  const movements = await prisma.sessionMovement.findMany({
    where: { patientId },
    include: { charge: { select: { status: true, concept: true, baseAmount: true } } },
    orderBy: { createdAt: 'desc' },
    take: 30
  });
  return movements.map(m => ({
    id: m.id,
    type: m.type,
    sessions: m.sessions,
    notes: m.notes,
    recordedBy: m.recordedBy,
    createdAt: m.createdAt,
    chargeStatus: m.charge?.status ?? null,
    chargeConcept: m.charge?.concept ?? null
  }));
}

// compra de sesiones: el precio sale del paciente en la base de datos, no del navegador.
// Crea el cargo y el movimiento juntos; las sesiones se suman al saldo cuando el cargo se paga.
export async function buySessions(patientId: string, quantity: number, servicePriceId?: string) {
  const access = await authorize('charge.apply');
  if (!access.ok) return { success: false as const, error: access.error };

  if (!isId(patientId)) return { success: false as const, error: INVALID_PATIENT };
  if (isConsultationPatient(patientId)) return { success: false as const, error: CONSULTATION_PATIENT_LOCKED };
  if (!isValidQuantity(quantity)) {
    return { success: false as const, error: `La cantidad debe ser un número entero entre 1 y ${MAX_PACKAGE_QUANTITY}.` };
  }
  if (servicePriceId !== undefined && (typeof servicePriceId !== 'string' || servicePriceId === '')) {
    return { success: false as const, error: 'El paquete elegido no es válido.' };
  }

  try {
    const patient = await prisma.patient.findUnique({
      where: { id: patientId },
      include: { services: ONE_TIME_SERVICE_INCLUDE }
    });
    if (!patient) return { success: false as const, error: 'Paciente no encontrado.' };
    if (patient.status !== 'ACTIVE') {
      return { success: false as const, error: 'Solo se pueden comprar sesiones para pacientes activos.' };
    }
    const enrolled = patient.services[0];
    if (!enrolled) {
      return { success: false as const, error: 'Este paciente no tiene un servicio por sesiones.' };
    }

    // por defecto se cobra el paquete con el que el paciente se dio de alta y a su precio pactado.
    // Si se elige otro paquete del mismo servicio, el precio sale del catalogo en la base de datos,
    // nunca del navegador
    let unitPrice = enrolled.agreedPrice;
    let sessionsPerUnit = enrolled.frequency;
    let packagePrice: { frequency: number; label?: string | null } = { frequency: enrolled.frequency };
    if (!servicePriceId) {
      // el paquete con el que se inscribio se reconoce por servicio, sesiones y precio pactado
      const own = await prisma.servicePrice.findFirst({
        where: { serviceId: enrolled.serviceId, frequency: enrolled.frequency, monthlyPrice: enrolled.agreedPrice, isActive: true },
        select: { label: true }
      });
      if (own?.label) packagePrice = { frequency: enrolled.frequency, label: own.label };
    } else {
      const chosen = await prisma.servicePrice.findUnique({ where: { id: servicePriceId } });
      if (!chosen || !chosen.isActive || chosen.serviceId !== enrolled.serviceId) {
        return { success: false as const, error: 'El paquete elegido no corresponde al servicio del paciente.' };
      }
      unitPrice = chosen.monthlyPrice;
      sessionsPerUnit = chosen.frequency;
      packagePrice = { frequency: chosen.frequency, label: chosen.label };
    }

    const mxNow = nowInMexico();
    const sessions = sessionsPerUnit * quantity;
    const charge = await prisma.$transaction(async (tx) => {
      const created = await tx.charge.create({
        data: {
          patientId,
          periodMonth: mxNow.getMonth() + 1,
          periodYear: mxNow.getFullYear(),
          concept: buildPackageConcept(enrolled.service.name, packagePrice, quantity),
          baseAmount: packageTotal(unitPrice, quantity),
          dueDate: new Date(),
          status: 'PENDING'
        }
      });
      await tx.sessionMovement.create({
        data: {
          patientId,
          type: 'PURCHASE',
          sessions,
          chargeId: created.id,
          recordedBy: access.user.name
        }
      });
      return created;
    });

    refreshViews();
    return { success: true as const, charge };
  } catch (error) {
    logActionError('Error comprando sesiones', error);
    return { success: false as const, error: 'Error al generar el cargo de las sesiones.' };
  }
}

// resta una sesion tomada; nunca deja el saldo por debajo de cero
export async function registerSessionUse(patientId: string, notes?: string) {
  const access = await authorize('charge.apply');
  if (!access.ok) return { success: false as const, error: access.error };

  if (!isId(patientId)) return { success: false as const, error: INVALID_PATIENT };
  if (isConsultationPatient(patientId)) return { success: false as const, error: CONSULTATION_PATIENT_LOCKED };
  const note = cleanNote(notes);
  if (!note.ok) return { success: false as const, error: note.error };

  try {
    const result = await prisma.$transaction(async (tx) => {
      await lockPatient(tx, patientId);
      const patient = await tx.patient.findUnique({
        where: { id: patientId },
        select: { status: true, services: { where: { service: { isOneTime: true } }, select: { id: true }, take: 1 } }
      });
      if (!patient) return { ok: false as const, error: 'Paciente no encontrado.' };
      if (patient.status !== 'ACTIVE') return { ok: false as const, error: 'El paciente no está activo.' };
      if (patient.services.length === 0) {
        return { ok: false as const, error: 'Este paciente no tiene un servicio por sesiones.' };
      }

      const available = await availableSessions(tx, patientId);
      if (available < 1) return { ok: false as const, error: 'No hay sesiones pagadas disponibles.' };

      await tx.sessionMovement.create({
        data: { patientId, type: 'USE', sessions: -1, notes: note.note, recordedBy: access.user.name }
      });
      return { ok: true as const };
    });

    if (!result.ok) return { success: false as const, error: result.error };
    refreshViews();
    return { success: true as const };
  } catch (error) {
    logActionError('Error registrando sesion', error);
    return { success: false as const, error: 'Error al registrar la sesión.' };
  }
}

// ajuste manual del saldo (saldo inicial o correccion de un error): solo Direccion o Sistemas y con motivo
export async function adjustSessions(patientId: string, delta: number, reason: string) {
  const access = await authorize('settings.manage');
  if (!access.ok) return { success: false as const, error: access.error };

  if (!isId(patientId)) return { success: false as const, error: INVALID_PATIENT };
  if (isConsultationPatient(patientId)) return { success: false as const, error: CONSULTATION_PATIENT_LOCKED };
  if (!isValidAdjustment(delta)) {
    return { success: false as const, error: `El ajuste debe ser un entero distinto de cero, hasta ${MAX_SESSION_ADJUSTMENT}.` };
  }
  const note = cleanNote(reason);
  if (!note.ok) return { success: false as const, error: note.error };
  if (!note.note) return { success: false as const, error: 'Escribe el motivo del ajuste.' };

  try {
    const result = await prisma.$transaction(async (tx) => {
      await lockPatient(tx, patientId);
      const patient = await tx.patient.findUnique({
        where: { id: patientId },
        select: { services: { where: { service: { isOneTime: true } }, select: { id: true }, take: 1 } }
      });
      if (!patient) return { ok: false as const, error: 'Paciente no encontrado.' };
      if (patient.services.length === 0) {
        return { ok: false as const, error: 'Este paciente no tiene un servicio por sesiones.' };
      }

      const available = await availableSessions(tx, patientId);
      if (available + delta < 0) {
        return { ok: false as const, error: 'El saldo no puede quedar negativo.' };
      }

      await tx.sessionMovement.create({
        data: { patientId, type: 'ADJUSTMENT', sessions: delta, notes: note.note, recordedBy: access.user.name }
      });
      return { ok: true as const };
    });

    if (!result.ok) return { success: false as const, error: result.error };
    refreshViews();
    return { success: true as const };
  } catch (error) {
    logActionError('Error ajustando sesiones', error);
    return { success: false as const, error: 'Error al ajustar el saldo.' };
  }
}
