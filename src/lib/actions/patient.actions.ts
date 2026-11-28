"use server";

import { PatientStatus, Prisma } from '@prisma/client';
import prisma from '@/lib/prisma';
import { isUniqueViolation, logActionError } from '@/lib/utils/errors';
import { areIds, isId } from '@/lib/utils/ids';
import { cleanText } from '@/lib/utils/text';
import { buildFullName, checkNamePart, type NameParts } from '@/lib/utils/patient-name';
import { logAudit } from '@/lib/audit';
import { revalidatePath } from 'next/cache';
import { computeLateFee, getBusinessDays, isPatientLateFeeExempt, nowInMexico, toMexicoTime } from '@/lib/utils/financial-rules';
import { assertAuthorized, authorize } from '@/lib/auth-guards';
import { hasPermission, type Permission } from '@/lib/permissions';
import { specialPriceError } from '@/lib/billing/special-price';
import { currentReason } from '@/lib/suspension-reasons';
import { paymentBillingPeriod } from '@/lib/billing/billing-period';
import { computePaymentColor } from '@/lib/billing/payment-status';
import { CONSULTATION_PATIENT_ID, CONSULTATION_PATIENT_LOCKED, CONSULTATION_SERVICE_ID, isConsultationPatient } from '@/lib/billing/consultation';
import { buildPackageConcept, isValidPrice, isValidQuantity, MAX_PACKAGE_QUANTITY, MAX_PRICE, packageTotal, roundMoney } from '@/lib/billing/packages';

const MAX_NAME_LENGTH = 120;
const MAX_CHARGE_CONCEPT = 120;
const MAX_SUSPEND_BATCH = 500;

const isPatientStatus = (value: unknown): value is PatientStatus =>
  typeof value === 'string' && (Object.values(PatientStatus) as string[]).includes(value);

// El nombre llega por apellidos y se guarda en mayusculas; fullName se arma aqui, nunca se toma del
// navegador. Cada parte solo lleva letras, espacios, punto, apostrofo o guion (checkNamePart)
function checkNameInput(data: Partial<NameParts> | null | undefined) {
  if (!data || typeof data !== 'object') return { ok: false as const, error: 'Los datos del paciente no son válidos.' };
  const lastName1 = checkNamePart(data.lastName1, 'El apellido paterno', { required: true });
  if (!lastName1.ok) return lastName1;
  const lastName2 = checkNamePart(data.lastName2, 'El apellido materno', { required: false });
  if (!lastName2.ok) return lastName2;
  const firstNames = checkNamePart(data.firstNames, 'El nombre', { required: true });
  if (!firstNames.ok) return firstNames;
  const nameParts = { lastName1: lastName1.value as string, lastName2: lastName2.value, firstNames: firstNames.value as string };
  const fullName = buildFullName(nameParts);
  if (fullName.length > MAX_NAME_LENGTH) {
    return { ok: false as const, error: `El nombre completo no puede pasar de ${MAX_NAME_LENGTH} caracteres.` };
  }
  return { ok: true as const, fullName, nameParts };
}

// nombre y tarifa del alta o de la edicion: tipos y largos revisados antes de tocar la base.
// El folio no viene del navegador: lo genera el sistema y nadie lo edita
function checkPatientInput(data: PatientInput) {
  if (!data || typeof data !== 'object') return { ok: false as const, error: 'Los datos del paciente no son válidos.' };
  const name = checkNameInput(data);
  if (!name.ok) return name;
  if (!isId(data.servicePriceId)) return { ok: false as const, error: 'La tarifa seleccionada no es válida.' };
  if (data.status !== undefined && !isPatientStatus(data.status)) {
    return { ok: false as const, error: 'El estatus del paciente no es válido.' };
  }
  return name;
}

type PatientInput = {
  lastName1: string;
  lastName2?: string | null;
  firstNames: string;
  servicePriceId: string;
  quantity?: number;
  customPrice?: number | null; // precio especial pactado; null usa el del catalogo
  chargeInscription?: boolean;
  status?: PatientStatus;
  suspensionReason?: string | null;
};

export async function getServicePrices() {
  await assertAuthorized();
  return prisma.servicePrice.findMany({
    // la consulta medica se cobra desde su boton: no se ofrece para dar de alta a un paciente
    where: { isActive: true, serviceId: { not: CONSULTATION_SERVICE_ID } },
    include: { service: true },
    orderBy: [{ service: { name: 'asc' } }, { frequency: 'asc' }, { scheduleType: 'asc' }, { monthlyPrice: 'desc' }]
  });
}

// el servicio, la modalidad y el precio salen del catalogo; del navegador solo se toma la tarifa elegida
// el precio pactado sale del catalogo; uno por debajo del de lista lo revisa specialPriceError
// (src/lib/billing/special-price.ts): solo Direccion y Sistemas, salvo conservar el que ya tiene en la misma tarifa
type CurrentRate = { serviceId: string; frequency: number; scheduleType: string; agreedPrice: number };

async function resolveServicePrice(data: PatientInput, opts: { canSpecialPrice: boolean; current?: CurrentRate | null }) {
  const price = await prisma.servicePrice.findFirst({
    where: { id: data.servicePriceId, isActive: true },
    include: { service: true }
  });
  if (!price) {
    return { ok: false as const, error: 'La tarifa seleccionada ya no está disponible. Recarga la página.' };
  }

  // la consulta medica se cobra al paciente fijo desde su boton, no se inscribe a una persona
  if (price.serviceId === CONSULTATION_SERVICE_ID) {
    return { ok: false as const, error: 'La Consulta Médica no se puede asignar a un paciente. Se cobra desde su botón en Cobranza.' };
  }

  const isOneTime = price.service.isOneTime;
  const quantity = isOneTime ? Number(data.quantity ?? 1) : 1;
  if (!isValidQuantity(quantity)) {
    return { ok: false as const, error: `La cantidad debe ser un número entero entre 1 y ${MAX_PACKAGE_QUANTITY}.` };
  }

  let agreedPrice = price.monthlyPrice;
  if (data.customPrice !== undefined && data.customPrice !== null) {
    const custom = Number(data.customPrice);
    if (!isValidPrice(custom)) {
      return { ok: false as const, error: 'El precio especial no es válido.' };
    }
    const priceError = specialPriceError({
      price: custom,
      listPrice: price.monthlyPrice,
      canSpecialPrice: opts.canSpecialPrice,
      target: price,
      current: opts.current,
    });
    if (priceError) return { ok: false as const, error: priceError };
    agreedPrice = roundMoney(custom);
  }

  return { ok: true as const, price, isOneTime, quantity, agreedPrice };
}

export async function createPatient(data: PatientInput) {
  const access = await authorize('patient.create');
  if (!access.ok) return { success: false, error: access.error };

  const input = checkPatientInput(data);
  if (!input.ok) return { success: false, error: input.error };
  const { fullName, nameParts } = input;

  try {
    const resolved = await resolveServicePrice(data, { canSpecialPrice: hasPermission(access.user.role, 'patient.specialPrice') });
    if (!resolved.ok) return { success: false, error: resolved.error };
    const { price, isOneTime, quantity, agreedPrice } = resolved;

    const settings = await prisma.systemSettings.findFirst();
    // la inscripcion propia del servicio (ej. natacion) manda sobre la cuota general
    const inscriptionFee = price.service.inscriptionFee ?? settings?.inscriptionFee ?? 1700;

    // el folio siempre lo genera el sistema; nadie lo edita ni lo escoge en el alta
    const lastPatient = await prisma.patient.findFirst({
      where: { folio: { startsWith: 'PAC-' } },
      orderBy: { createdAt: 'desc' },
    });
    let nextNumber = 1;
    if (lastPatient && lastPatient.folio) {
      const match = lastPatient.folio.match(/PAC-(\d+)/);
      if (match) nextNumber = parseInt(match[1], 10) + 1;
    }
    const newFolio = `PAC-${nextNumber.toString().padStart(4, '0')}`;

    const mxNow = nowInMexico();
    const periodMonth = mxNow.getMonth() + 1;
    const periodYear = mxNow.getFullYear();

    // la primera mensualidad vence hasta el dia habil limite del mes siguiente,
    // asi el paciente nuevo no paga mora su primer mes
    const firstMonthDueDate = getBusinessDays(
      new Date(periodYear, periodMonth, 1),
      settings?.holidays || [],
      settings?.daysBeforeLateFee ?? 5
    );

    const charges: Prisma.ChargeCreateWithoutPatientInput[] = [];
    // una inscripcion en cero (servicio sin inscripcion) no genera cargo
    if (data.chargeInscription && inscriptionFee > 0) {
      charges.push({
        periodMonth,
        periodYear,
        concept: "Inscripción Anual",
        baseAmount: inscriptionFee,
        dueDate: new Date(),
        status: 'PENDING'
      });
    }
    // una beca completa ($0) no genera mensualidades en cero que luego salgan como atraso
    if (!isOneTime && agreedPrice > 0) {
      // mensualidad del mes en curso con el mismo precio que se mostro en el alta
      charges.push({
        periodMonth,
        periodYear,
        baseAmount: agreedPrice,
        dueDate: firstMonthDueDate,
        status: 'PENDING'
      });
    }

    const newPatient = await prisma.$transaction(async (tx) => {
      const created = await tx.patient.create({
        data: {
          folio: newFolio,
          fullName,
          ...nameParts,
          services: {
            create: {
              serviceId: price.serviceId,
              frequency: price.frequency,
              scheduleType: price.scheduleType,
              agreedPrice,
              listPrice: price.monthlyPrice,
              quantity
            }
          },
          charges: { create: charges }
        }
      });

      if (isOneTime) {
        // pago unico: un solo cargo por las sesiones; lleva concepto, asi que no genera mora ni mensualidad.
        // Las sesiones se suman al saldo cuando el cargo se paga.
        const packageCharge = await tx.charge.create({
          data: {
            patientId: created.id,
            periodMonth,
            periodYear,
            concept: buildPackageConcept(price.service.name, price, quantity),
            baseAmount: packageTotal(agreedPrice, quantity),
            dueDate: new Date(),
            status: 'PENDING'
          }
        });
        await tx.sessionMovement.create({
          data: {
            patientId: created.id,
            type: 'PURCHASE',
            sessions: price.frequency * quantity,
            chargeId: packageCharge.id,
            recordedBy: access.user.name
          }
        });
      }
      return created;
    });
    
    revalidatePath('/dashboard/pacientes');
    revalidatePath('/dashboard/cobranza');
    
    return { success: true, patient: newPatient };
  } catch (error) {
    logActionError('Error creating patient', error);
    if (isUniqueViolation(error, 'folio')) {
      return { success: false, error: 'Otra alta tomó el mismo folio al mismo tiempo. Intenta de nuevo.' };
    }
    return { success: false, error: 'Error al registrar el paciente' };
  }
}

export async function updatePatient(patientId: string, data: PatientInput) {
  const access = await authorize('patient.edit');
  if (!access.ok) return { success: false, error: access.error };
  if (!isId(patientId)) return { success: false, error: 'El paciente no es válido.' };
  if (isConsultationPatient(patientId)) return { success: false, error: CONSULTATION_PATIENT_LOCKED };

  const input = checkPatientInput(data);
  if (!input.ok) return { success: false, error: input.error };
  const { fullName, nameParts } = input;

  try {
    const current = await prisma.patient.findUnique({
      where: { id: patientId },
      select: { fullName: true, status: true, deactivatedAt: true, suspensionReason: true, services: { select: { agreedPrice: true, serviceId: true, frequency: true, scheduleType: true, listPrice: true }, take: 1 } }
    });
    if (!current) return { success: false, error: 'Paciente no encontrado.' };

    const resolved = await resolveServicePrice(data, {
      canSpecialPrice: hasPermission(access.user.role, 'patient.specialPrice'),
      current: current.services[0] ?? null,
    });
    if (!resolved.ok) return { success: false, error: resolved.error };
    const { price, quantity, agreedPrice } = resolved;

    const nextStatus = data.status ?? current.status;
    const reason = validateReason(nextStatus, data.suspensionReason);
    if (!reason.ok) return { success: false, error: reason.error };
    // corregir datos no basta para dar de baja, reactivar ni cambiar el motivo de una baja (lo cuenta el
    // reporte de bajas): cada uno pide el permiso del estado al que queda
    // un motivo con nombre anterior (ej. "Recomendación médica") que el formulario muestra con el vigente no es un cambio
    const reasonChanged = nextStatus !== 'ACTIVE'
      && currentReason(reason.reason ?? '') !== currentReason(current.suspensionReason ?? '');
    if ((nextStatus !== current.status || reasonChanged) && !hasPermission(access.user.role, statusPermission(nextStatus))) {
      return { success: false, error: 'No tienes permiso para cambiar el estado del paciente ni el motivo de su baja.' };
    }

    // si sigue en la misma tarifa conserva su precio de lista de origen; un cambio de tarifa toma el del catalogo
    const currentService = current.services[0];
    const sameRate = !!currentService && currentService.listPrice != null
      && currentService.serviceId === price.serviceId
      && currentService.frequency === price.frequency
      && currentService.scheduleType === price.scheduleType;
    const listPrice = sameRate ? currentService.listPrice : price.monthlyPrice;

    // editar no genera cargos; el servicio se reemplaza junto con los datos en una sola transaccion
    await prisma.$transaction([
      prisma.patient.update({
        where: { id: patientId },
        // el folio no se edita: no se toma lo que mande el navegador
        data: {
          fullName,
          ...nameParts,
          ...statusChange(current, nextStatus, reason.reason)
        }
      }),
      prisma.patientService.deleteMany({ where: { patientId } }),
      prisma.patientService.create({
        data: {
          patientId,
          serviceId: price.serviceId,
          frequency: price.frequency,
          scheduleType: price.scheduleType,
          agreedPrice,
          listPrice,
          quantity
        }
      }),
      // el nombre sale en los recibos reimpresos: si cambia, queda el anterior en la bitacora
      ...(current.fullName !== fullName ? [nameChangedLog(patientId, current.fullName, fullName, access.user)] : []),
    ]);

    revalidatePath('/dashboard/pacientes');
    revalidatePath('/dashboard/cobranza');
    
    return { success: true };
  } catch (error) {
    logActionError('Error updating patient', error);
    return { success: false, error: 'Error al actualizar el paciente' };
  }
}

function nameChangedLog(patientId: string, from: string, to: string, actor: { id: string; name: string }) {
  return logAudit(prisma, { entity: 'Patient', entityId: patientId, action: 'NAME_CHANGED', actor, data: { from, to } });
}

// Ordenar por apellidos el nombre de un paciente anterior sin tocar nada mas: la edicion completa
// vuelve a guardar tarifa, precio, estado y motivo, y en un paciente con una tarifa que ya no existe
// o con una baja sin motivo eso cambiaria su cobro o el reporte de bajas
export async function updatePatientName(patientId: string, data: NameParts) {
  const access = await authorize('patient.edit');
  if (!access.ok) return { success: false, error: access.error };
  if (!isId(patientId)) return { success: false, error: 'El paciente no es válido.' };
  if (isConsultationPatient(patientId)) return { success: false, error: CONSULTATION_PATIENT_LOCKED };
  const name = checkNameInput(data);
  if (!name.ok) return { success: false, error: name.error };

  try {
    const current = await prisma.patient.findUnique({ where: { id: patientId }, select: { fullName: true } });
    if (!current) return { success: false, error: 'Paciente no encontrado.' };
    await prisma.$transaction([
      prisma.patient.update({ where: { id: patientId }, data: { fullName: name.fullName, ...name.nameParts } }),
      ...(current.fullName !== name.fullName ? [nameChangedLog(patientId, current.fullName, name.fullName, access.user)] : []),
    ]);
    revalidatePath('/dashboard/pacientes');
    revalidatePath('/dashboard/cobranza');
    return { success: true };
  } catch (error) {
    logActionError('Error al guardar el nombre del paciente', error);
    return { success: false, error: 'Error al guardar el nombre del paciente' };
  }
}

const MAX_REASON_LENGTH = 200;

// permiso que exige pasar a un estado: dar de baja (suspension o definitiva) o reactivar
function statusPermission(status: PatientStatus): Permission {
  return status === 'ACTIVE' ? 'patient.reactivate' : 'baja.request';
}

// toda baja lleva motivo (lo agrupa el reporte de bajas); un paciente activo no guarda motivo
function validateReason(status: PatientStatus, reason: string | null | undefined) {
  if (status === 'ACTIVE') return { ok: true as const, reason: null };
  const clean = typeof reason === 'string' ? reason.trim() : '';
  if (!clean) return { ok: false as const, error: 'Selecciona el motivo de la baja.' };
  if (clean.length > MAX_REASON_LENGTH) {
    return { ok: false as const, error: `El motivo no puede pasar de ${MAX_REASON_LENGTH} caracteres.` };
  }
  return { ok: true as const, reason: clean };
}

// fecha y motivo de baja segun la transicion: la fecha se fija al dejar de estar activo y se
// conserva entre suspendido y baja definitiva; al reactivar se limpian fecha y motivo
function statusChange(
  current: { status: PatientStatus; deactivatedAt: Date | null },
  nextStatus: PatientStatus,
  reason: string | null
) {
  if (nextStatus === 'ACTIVE') {
    return { status: nextStatus, deactivatedAt: null, suspensionReason: null };
  }
  const deactivatedAt = current.status === 'ACTIVE' || !current.deactivatedAt ? new Date() : current.deactivatedAt;
  return { status: nextStatus, deactivatedAt, suspensionReason: reason };
}

export async function updatePatientStatus(patientId: string, status: PatientStatus, reason?: string) {
  const access = await authorize('baja.request');
  if (!access.ok) return { success: false, error: access.error };
  if (!isId(patientId)) return { success: false, error: 'El paciente no es válido.' };
  if (isConsultationPatient(patientId)) return { success: false, error: CONSULTATION_PATIENT_LOCKED };
  if (!isPatientStatus(status)) return { success: false, error: 'El estatus del paciente no es válido.' };
  if (!hasPermission(access.user.role, statusPermission(status))) {
    return { success: false, error: 'No tienes permiso para cambiar el estado del paciente.' };
  }
  const validReason = validateReason(status, reason);
  if (!validReason.ok) return { success: false, error: validReason.error };
  try {
    const current = await prisma.patient.findUnique({
      where: { id: patientId },
      select: { status: true, deactivatedAt: true }
    });
    if (!current) return { success: false, error: 'Paciente no encontrado.' };
    // una segunda baja (lista desactualizada o dos pestañas) no debe pisar el motivo de la primera
    if (current.status === 'INACTIVE' && status === 'INACTIVE') {
      return { success: false, error: 'El paciente ya está dado de baja.' };
    }
    await prisma.patient.update({
      where: { id: patientId },
      data: statusChange(current, status, validReason.reason)
    });
    revalidatePath('/dashboard/pacientes');
    revalidatePath('/dashboard/cobranza');
    return { success: true };
  } catch (error) {
    logActionError('Error al cambiar estatus del paciente', error);
    return { success: false, error: 'Error al cambiar estatus del paciente' };
  }
}

export async function getPatientsWithPaymentStatus() {
  await assertAuthorized();
  const mxNow = nowInMexico();
  const currentMonth = mxNow.getMonth() + 1;
  const currentYear = mxNow.getFullYear();

  const patients = await prisma.patient.findMany({
    include: {
      services: { include: { service: true } },
      charges: {
        where: {
          OR: [
            { status: 'PENDING' },
            {
              periodMonth: currentMonth,
              periodYear: currentYear,
              concept: null
            }
          ]
        },
        include: {
          paymentAllocations: {
            include: { payment: true }
          }
        },
        orderBy: { dueDate: 'asc' }
      }
    },
    orderBy: { fullName: 'asc' }
  });

  const servicePrices = await prisma.servicePrice.findMany();
  const settings = await prisma.systemSettings.findFirst();
  const lateFeePercentage = settings?.lateFeePercentage ?? 0.10;

  // el ultimo pago vigente de cada paciente (los anulados no cuentan): de ahi sale "Mes en que se factura"
  const lastPayments = await prisma.payment.findMany({
    where: { patientId: { in: patients.map(p => p.id) }, status: { not: 'CANCELLED' } },
    // con la misma fecha exacta gana el pago mas nuevo
    orderBy: [{ paymentDate: 'desc' }, { id: 'desc' }],
    distinct: ['patientId'],
    select: { id: true, patientId: true, paymentDate: true, billingMonth: true, billingYear: true }
  });
  const lastPaymentByPatient = new Map(lastPayments.map(lp => [lp.patientId, lp]));

  // pacientes con una transferencia registrada que todavia no se aprueba en Conciliacion
  const pendingTransfers = await prisma.payment.findMany({
    where: { patientId: { in: patients.map(p => p.id) }, status: 'PENDING' },
    distinct: ['patientId'],
    select: { patientId: true }
  });
  const patientsWithPendingTransfer = new Set(pendingTransfers.map(t => t.patientId));

  return patients.map(p => {
    // si el paciente debe dinero y ya paso la fecha de pago lo marcamos como moroso
    const now = new Date();
    let hasLateFee = false;
    let totalDebt = 0;

    const isExempt = isPatientLateFeeExempt(p.services, servicePrices, settings?.exemptDiscountedFromLateFees !== false);

    const pendingCharges = p.charges.filter(c => c.status === 'PENDING').map(c => {
      const currentLateFee = computeLateFee(c, now, lateFeePercentage, isExempt);
      if (currentLateFee > 0) hasLateFee = true;
      totalDebt += (c.baseAmount + currentLateFee);
      
      return { ...c, calculatedLateFee: currentLateFee };
    });

    const baseAmount = p.services[0]?.agreedPrice ?? 0;
    const serviceName = p.services[0]?.service?.name || 'N/A';
    const frequency = p.services[0]?.frequency || 0;
    const scheduleType = p.services[0]?.scheduleType || 'N/A';
    const isOneTime = p.services[0]?.service?.isOneTime ?? false;
    const quantity = p.services[0]?.quantity ?? 1;

    const currentMonthCharge = p.charges.find(c => c.periodMonth === currentMonth && c.periodYear === currentYear && c.concept === null);

    // mensualidad del mes: si esta pagada, el dia del ultimo pago que la cubre (hora de Mexico) da el color
    const paidDates = currentMonthCharge?.status === 'PAID'
      ? currentMonthCharge.paymentAllocations.map(pa => pa.payment.paymentDate.getTime())
      : [];
    const paymentColor = computePaymentColor({
      today: { year: currentYear, month: currentMonth, day: mxNow.getDate() },
      now,
      isOneTime,
      pendingCharges: pendingCharges.map(c => ({
        periodMonth: c.periodMonth,
        periodYear: c.periodYear,
        concept: c.concept,
        dueDate: c.dueDate
      })),
      currentCharge: currentMonthCharge
        ? {
            state: currentMonthCharge.status === 'PAID' ? 'paid' : currentMonthCharge.status === 'PENDING' ? 'pending' : 'other',
            paidAt: paidDates.length > 0 ? toMexicoTime(new Date(Math.max(...paidDates))) : null
          }
        : null
    });

    return {
      id: p.id,
      folio: p.folio,
      fullName: p.fullName,
      // apellidos por separado para el formulario de edicion; nulos en pacientes anteriores
      lastName1: p.lastName1,
      lastName2: p.lastName2,
      firstNames: p.firstNames,
      category: p.category,
      status: p.status,
      suspensionReason: p.suspensionReason,
      serviceName,
      frequency,
      scheduleType,
      isOneTime,
      quantity,
      baseAmount,
      hasLateFee,
      totalDebt,
      pendingCharges,
      paymentColor,
      lastPayment: lastPaymentByPatient.has(p.id)
        ? { id: lastPaymentByPatient.get(p.id)!.id, ...paymentBillingPeriod(lastPaymentByPatient.get(p.id)!) }
        : null,
      hasPendingTransfer: patientsWithPendingTransfer.has(p.id)
    };
  });
}

export async function getPatientsForSuspension() {
  await assertAuthorized();
  const settings = await prisma.systemSettings.findFirst();
  // minimo 1 semana: un 0 guardado marcaria como suspendible a todo el que tenga un cargo vencido
  const weeksLimit = Math.max(1, settings?.weeksBeforeSuspension ?? 4);
  
  const limitDate = new Date();
  limitDate.setDate(limitDate.getDate() - (weeksLimit * 7));

  // buscamos los pacientes que ya se pasaron del limite de semanas sin pagar
  const patients = await prisma.patient.findMany({
    where: {
      status: 'ACTIVE',
      // el paciente fijo de las consultas no es una persona que pueda dejar de pagar
      id: { not: CONSULTATION_PATIENT_ID },
      charges: {
        some: {
          status: 'PENDING',
          // solo mensualidades: una inscripcion, un cargo extra o un paquete sin pagar no son falta de pago
          concept: null,
          dueDate: { lt: limitDate }
        }
      }
    },
    include: {
      charges: { where: { status: 'PENDING', concept: null } },
      payments: { orderBy: { paymentDate: 'desc' }, take: 1 }
    }
  });

  return patients;
}

export async function suspendPatients(patientIds: string[], reason: string) {
  const access = await authorize('baja.request');
  if (!access.ok) return { success: false, error: access.error };
  // una lista invalida o un objeto en lugar de la lista no debe llegar al filtro de la base
  if (!areIds(patientIds, MAX_SUSPEND_BATCH) || patientIds.length === 0) {
    return { success: false, error: 'Selecciona los pacientes que se van a dar de baja.' };
  }
  const validReason = validateReason('SUSPENDED', reason);
  if (!validReason.ok) return { success: false, error: validReason.error };
  try {
    // solo pacientes activos: asi la fecha de baja de quien ya estaba dado de baja no se mueve
    await prisma.patient.updateMany({
      where: { id: { in: patientIds.filter(id => !isConsultationPatient(id)) }, status: 'ACTIVE' },
      data: {
        status: 'SUSPENDED',
        suspensionReason: validReason.reason,
        deactivatedAt: new Date()
      }
    });
    revalidatePath('/dashboard/cobranza');
    revalidatePath('/dashboard/pacientes');
    return { success: true };
  } catch (error) {
    logActionError('Error al suspender pacientes', error);
    return { success: false, error: 'Error al suspender pacientes' };
  }
}

export async function createExtraordinaryCharge(patientId: string, concept: string, amount: number) {
  const access = await authorize('charge.apply');
  if (!access.ok) return { success: false, error: access.error };

  if (!isId(patientId)) return { success: false, error: 'El paciente no es válido.' };
  if (isConsultationPatient(patientId)) return { success: false, error: CONSULTATION_PATIENT_LOCKED };
  // un concepto vacio haria que el cargo se trate como mensualidad en el cobro
  const checkedConcept = cleanText(concept, 'El concepto del cargo', { max: MAX_CHARGE_CONCEPT, required: true });
  if (!checkedConcept.ok) return { success: false, error: checkedConcept.error };
  const cleanConcept = checkedConcept.value as string;
  if (!isValidPrice(amount) || amount <= 0) {
    return { success: false, error: `El monto debe ser mayor a cero y menor a $${MAX_PRICE.toLocaleString('es-MX')}.` };
  }

  try {
    const mxNow = nowInMexico();
    await prisma.charge.create({
      data: {
        patientId,
        periodMonth: mxNow.getMonth() + 1,
        periodYear: mxNow.getFullYear(),
        concept: cleanConcept,
        baseAmount: Math.round(amount * 100) / 100,
        dueDate: new Date(),
        status: 'PENDING'
      }
    });
    revalidatePath('/dashboard/cobranza');
    revalidatePath('/dashboard/pacientes');
    return { success: true };
  } catch (error) {
    logActionError('Error al generar cargo', error);
    return { success: false, error: 'Error al generar cargo' };
  }
}

export async function cancelCharge(chargeId: string) {
  const access = await authorize('charge.apply');
  if (!access.ok) return { success: false, error: access.error };
  // un id-objeto ({ not: 'x' }) en este updateMany cancelaria TODOS los cargos extra pendientes
  if (!isId(chargeId)) return { success: false, error: 'El cargo no es válido.' };
  try {
    // solo cargos extra pendientes; las mensualidades y los cargos pagados no se cancelan aqui
    const result = await prisma.charge.updateMany({
      where: { id: chargeId, status: 'PENDING', concept: { not: null } },
      data: { status: 'CANCELLED' }
    });
    if (result.count === 0) {
      return { success: false, error: 'Este cargo ya no se puede cancelar.' };
    }
    revalidatePath('/dashboard/cobranza');
    revalidatePath('/dashboard/pacientes');
    return { success: true };
  } catch (error) {
    logActionError('Error al cancelar cargo', error);
    return { success: false, error: 'Error al cancelar cargo' };
  }
}
