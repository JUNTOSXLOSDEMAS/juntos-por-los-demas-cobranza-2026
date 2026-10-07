"use server";

import { PatientStatus, Prisma } from '@prisma/client';
import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { computeLateFee, getBusinessDays, isPatientLateFeeExempt, nowInMexico } from '@/lib/utils/financial-rules';
import { assertAuthorized, authorize } from '@/lib/auth-guards';


type CreatePatientInput = {
  folio?: string;
  fullName: string;
  category?: string;
  serviceId: string;
  frequency: number;
  scheduleType: string;
  agreedPrice: number;
  notes?: string;
  sponsorId?: string | null;
  chargeInscription?: boolean;
  status?: PatientStatus;
  suspensionReason?: string | null;
};

export async function getServicePrices() {
  await assertAuthorized();
  return prisma.servicePrice.findMany({
    where: { isActive: true },
    include: { service: true },
    orderBy: { service: { name: 'asc' } }
  });
}

export async function createPatient(data: CreatePatientInput) {
  const access = await authorize('ADMIN', 'STAFF');
  if (!access.ok) return { success: false, error: access.error };
  try {
    const settings = await prisma.systemSettings.findFirst();
    const inscriptionFee = settings?.inscriptionFee || 1700;

    let newFolio = data.folio || undefined;
    if (!newFolio) {
      const lastPatient = await prisma.patient.findFirst({
        where: { folio: { startsWith: 'PAC-' } },
        orderBy: { createdAt: 'desc' },
      });
      let nextNumber = 1;
      if (lastPatient && lastPatient.folio) {
        const match = lastPatient.folio.match(/PAC-(\d+)/);
        if (match) nextNumber = parseInt(match[1], 10) + 1;
      }
      newFolio = `PAC-${nextNumber.toString().padStart(4, '0')}`;
    }

    const mxNow = nowInMexico();
    const periodMonth = mxNow.getMonth() + 1;
    const periodYear = mxNow.getFullYear();

    // la primera mensualidad vence hasta el dia habil limite del mes siguiente,
    // asi el paciente nuevo no paga mora su primer mes
    const firstMonthDueDate = getBusinessDays(
      new Date(periodYear, periodMonth, 1),
      settings?.holidays || [],
      settings?.daysBeforeLateFee || 5
    );

    const charges: Prisma.ChargeCreateWithoutPatientInput[] = [];
    if (data.chargeInscription) {
      charges.push({
        periodMonth,
        periodYear,
        concept: "Inscripción Anual",
        baseAmount: inscriptionFee,
        dueDate: new Date(),
        status: 'PENDING'
      });
    }
    // mensualidad del mes en curso con el mismo precio que se mostro en el alta
    charges.push({
      periodMonth,
      periodYear,
      baseAmount: data.agreedPrice,
      dueDate: firstMonthDueDate,
      status: 'PENDING'
    });

    const newPatient = await prisma.patient.create({
      data: {
        folio: newFolio,
        fullName: data.fullName,
        category: data.category,
        notes: data.notes,
        sponsorId: data.sponsorId,
        services: {
          create: {
            serviceId: data.serviceId,
            frequency: data.frequency,
            scheduleType: data.scheduleType,
            agreedPrice: data.agreedPrice
          }
        },
        charges: { create: charges }
      }
    });
    
    revalidatePath('/dashboard/pacientes');
    revalidatePath('/dashboard/cobranza');
    
    return { success: true, patient: newPatient };
  } catch (error: any) {
    console.error('Error creating patient:', error);
    if (error.code === 'P2002' && error.meta?.target?.includes('folio')) {
      return { success: false, error: 'Este número de folio ya está asignado a otro paciente.' };
    }
    return { success: false, error: 'Error al registrar el paciente' };
  }
}

export async function updatePatient(patientId: string, data: CreatePatientInput) {
  const access = await authorize('ADMIN', 'STAFF');
  if (!access.ok) return { success: false, error: access.error };
  try {
    // aqui le movemos a los datos basicos del paciente
    await prisma.patient.update({
      where: { id: patientId },
      data: {
        folio: data.folio || undefined,
        fullName: data.fullName,
        category: data.category,
        notes: data.notes,
        sponsorId: data.sponsorId,
        status: data.status,
        suspensionReason: data.suspensionReason
      }
    });

    // quitamos el servicio viejo y metemos el nuevo para que funcione
    await prisma.patientService.deleteMany({ where: { patientId } });
    await prisma.patientService.create({
      data: {
        patientId,
        serviceId: data.serviceId,
        frequency: data.frequency,
        scheduleType: data.scheduleType,
        agreedPrice: data.agreedPrice
      }
    });

    revalidatePath('/dashboard/pacientes');
    revalidatePath('/dashboard/cobranza');
    
    return { success: true };
  } catch (error: any) {
    console.error('Error updating patient:', error);
    if (error.code === 'P2002' && error.meta?.target?.includes('folio')) {
      return { success: false, error: 'Este número de folio ya está asignado a otro paciente.' };
    }
    return { success: false, error: 'Error al actualizar el paciente' };
  }
}

export async function updatePatientStatus(patientId: string, status: PatientStatus, reason?: string) {
  const access = await authorize('ADMIN', 'STAFF');
  if (!access.ok) return { success: false, error: access.error };
  try {
    await prisma.patient.update({
      where: { id: patientId },
      data: { status, suspensionReason: reason }
    });
    revalidatePath('/dashboard/pacientes');
    revalidatePath('/dashboard/cobranza');
    return { success: true };
  } catch (error) {
    return { success: false, error: 'Error al cambiar estatus del paciente' };
  }
}

export async function getPatientsWithPaymentStatus() {
  await assertAuthorized();
  const patients = await prisma.patient.findMany({
    include: {
      services: { include: { service: true } },
      charges: {
        where: {
          OR: [
            { status: 'PENDING' },
            { 
              periodMonth: new Date().getMonth() + 1,
              periodYear: new Date().getFullYear(),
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
  const lateFeePercentage = settings?.lateFeePercentage || 0.10;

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

    const baseAmount = p.services[0]?.agreedPrice || 0;
    const serviceName = p.services[0]?.service?.name || 'N/A';
    const frequency = p.services[0]?.frequency || 0;
    const scheduleType = p.services[0]?.scheduleType || 'N/A';

    const currentMonth = new Date().getMonth() + 1;
    const currentYear = new Date().getFullYear();
    const currentMonthCharge = p.charges.find(c => c.periodMonth === currentMonth && c.periodYear === currentYear && c.concept === null);
    
    let paymentColor = 'gray';
    
    if (currentMonthCharge) {
      if (currentMonthCharge.status === 'PAID' && currentMonthCharge.paymentAllocations.length > 0) {
        const dates = currentMonthCharge.paymentAllocations.map(pa => pa.payment.paymentDate.getTime());
        const maxDate = new Date(Math.max(...dates));
        
        if (maxDate.getMonth() + 1 < currentMonth || maxDate.getFullYear() < currentYear) {
          paymentColor = 'green';
        } else {
          const day = maxDate.getDate();
          if (day <= 7) paymentColor = 'yellow';
          else if (day <= 14) paymentColor = 'pink';
          else if (day <= 21) paymentColor = 'blue';
          else paymentColor = 'purple';
        }
      } else if (currentMonthCharge.status === 'PENDING') {
         const hasOldDebt = p.charges.some(c => c.status === 'PENDING' && (c.periodYear < currentYear || (c.periodYear === currentYear && c.periodMonth < currentMonth)));
         if (hasOldDebt) {
           paymentColor = 'orange';
         } else {
           paymentColor = 'red';
         }
      }
    } else {
      // Si no hay cargo del mes actual (aún no se genera), checamos si debe meses anteriores
      const hasOldDebt = p.charges.some(c => c.status === 'PENDING' && (c.periodYear < currentYear || (c.periodYear === currentYear && c.periodMonth < currentMonth)));
      if (hasOldDebt) {
        paymentColor = 'orange';
      } else {
        // No tiene cargo actual y no debe nada anterior = Al corriente (verde)
        paymentColor = 'green';
      }
    }

    return {
      id: p.id,
      folio: p.folio,
      fullName: p.fullName,
      category: p.category,
      status: p.status,
      suspensionReason: p.suspensionReason,
      serviceName,
      frequency,
      scheduleType,
      baseAmount,
      hasLateFee,
      totalDebt,
      pendingCharges,
      paymentColor,
      // TODO: aqui me falta checar si la transferencia ya paso o sigue pendiente, luego lo hago
      hasPendingTransfer: false 
    };
  });
}

export async function getPatientsForSuspension() {
  await assertAuthorized();
  const settings = await prisma.systemSettings.findFirst();
  const weeksLimit = settings?.weeksBeforeSuspension || 4;
  
  const limitDate = new Date();
  limitDate.setDate(limitDate.getDate() - (weeksLimit * 7));

  // buscamos los pacientes que ya se pasaron del limite de semanas sin pagar
  const patients = await prisma.patient.findMany({
    where: {
      status: 'ACTIVE',
      charges: {
        some: {
          status: 'PENDING',
          dueDate: { lt: limitDate }
        }
      }
    },
    include: {
      charges: { where: { status: 'PENDING' } },
      payments: { orderBy: { paymentDate: 'desc' }, take: 1 }
    }
  });

  return patients;
}

export async function suspendPatients(patientIds: string[], reason: string = 'SUSPENSION AUTOMATICA') {
  const access = await authorize('ADMIN', 'STAFF');
  if (!access.ok) return { success: false, error: access.error };
  try {
    await prisma.patient.updateMany({
      where: { id: { in: patientIds } },
      data: { 
        status: 'SUSPENDED', 
        suspensionReason: reason 
      }
    });
    revalidatePath('/dashboard/cobranza');
    return { success: true };
  } catch (error) {
    return { success: false, error: 'Error al suspender pacientes' };
  }
}

export async function createExtraordinaryCharge(patientId: string, concept: string, amount: number) {
  const access = await authorize('ADMIN', 'STAFF');
  if (!access.ok) return { success: false, error: access.error };

  // un concepto vacio haria que el cargo se trate como mensualidad en el cobro
  const cleanConcept = typeof concept === 'string' ? concept.trim() : '';
  if (!cleanConcept) return { success: false, error: 'Escribe el concepto del cargo.' };
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
    return { success: false, error: 'El monto debe ser mayor a cero.' };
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
    return { success: true };
  } catch (error) {
    return { success: false, error: 'Error al generar cargo' };
  }
}

export async function cancelCharge(chargeId: string) {
  const access = await authorize('ADMIN', 'STAFF');
  if (!access.ok) return { success: false, error: access.error };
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
    return { success: true };
  } catch (error) {
    return { success: false, error: 'Error al cancelar cargo' };
  }
}
