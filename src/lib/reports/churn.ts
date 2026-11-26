import prisma from '@/lib/prisma';
import { mexicoMonthRange, mexicoYearMonth } from '@/lib/utils/financial-rules';
import { currentReason, normalizeReason } from '@/lib/suspension-reasons';
import { roundMoney } from '@/lib/billing/packages';
import { CONSULTATION_PATIENT_ID } from '@/lib/billing/consultation';

// Consultas de bajas y altas para los reportes. Solo lectura y solo desde componentes de
// servidor que ya validaron la sesion; no vive en un archivo "use server".

type ServiceRow = { agreedPrice: number; quantity: number; service: { name: string; isOneTime: boolean } };

export type ChurnRow = {
  id: string;
  folio: string | null;
  fullName: string;
  serviceName: string;
  isOneTime: boolean;
  reason: string;
  reasonGroup: string;
  deactivatedAt: Date;
  monthlyLoss: number;
  debt: number;
};

export type NewPatientRow = {
  id: string;
  folio: string | null;
  fullName: string;
  serviceName: string;
  isOneTime: boolean;
  createdAt: Date;
  monthlyAmount: number;
  packageAmount: number;
};

export type MonthKey = { year: number; month: number };

// lo que se deja de cobrar cada mes: solo servicios mensuales (un pago unico no se repite)
function monthlyLoss(services: ServiceRow[]): number {
  return roundMoney(services.reduce((acc, s) => acc + (s.service.isOneTime ? 0 : s.agreedPrice), 0));
}

export async function getChurn(start: Date, end: Date): Promise<ChurnRow[]> {
  const patients = await prisma.patient.findMany({
    where: {
      status: { in: ['SUSPENDED', 'INACTIVE'] },
      deactivatedAt: { gte: start, lt: end },
      // el paciente fijo de las consultas medicas no es una baja
      id: { not: CONSULTATION_PATIENT_ID }
    },
    include: {
      services: { include: { service: true } },
      charges: { where: { status: 'PENDING' } }
    },
    orderBy: { deactivatedAt: 'desc' }
  });

  return patients.map(p => ({
    id: p.id,
    folio: p.folio,
    fullName: p.fullName,
    serviceName: p.services[0]?.service.name ?? 'N/A',
    isOneTime: p.services[0]?.service.isOneTime ?? false,
    // el motivo se muestra con el nombre vigente, igual que en la grafica por motivo
    reason: p.suspensionReason?.trim() ? currentReason(p.suspensionReason.trim()) : 'Sin motivo',
    reasonGroup: normalizeReason(p.suspensionReason),
    deactivatedAt: p.deactivatedAt as Date,
    monthlyLoss: monthlyLoss(p.services),
    debt: roundMoney(p.charges.reduce((acc, c) => acc + c.baseAmount + c.lateFee, 0))
  }));
}

export async function getNewPatients(start: Date, end: Date): Promise<NewPatientRow[]> {
  const patients = await prisma.patient.findMany({
    // el paciente fijo de las consultas medicas no es un alta: no es una persona que se inscribio
    where: { createdAt: { gte: start, lt: end }, id: { not: CONSULTATION_PATIENT_ID } },
    include: { services: { include: { service: true } } },
    orderBy: { createdAt: 'desc' }
  });

  return patients.map(p => {
    const service = p.services[0];
    const isOneTime = service?.service.isOneTime ?? false;
    return {
      id: p.id,
      folio: p.folio,
      fullName: p.fullName,
      serviceName: service?.service.name ?? 'N/A',
      isOneTime,
      createdAt: p.createdAt,
      monthlyAmount: service && !isOneTime ? service.agreedPrice : 0,
      packageAmount: service && isOneTime ? roundMoney(service.agreedPrice * service.quantity) : 0
    };
  });
}

export function getChurnForMonth({ year, month }: MonthKey) {
  const { start, end } = mexicoMonthRange(year, month);
  return getChurn(start, end);
}

export function getNewPatientsForMonth({ year, month }: MonthKey) {
  const { start, end } = mexicoMonthRange(year, month);
  return getNewPatients(start, end);
}

export function shiftMonth({ year, month }: MonthKey, delta: number): MonthKey {
  const d = new Date(Date.UTC(year, month - 1 + delta, 1));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
}

export type TrendPoint = MonthKey & {
  lost: number;
  newMonthly: number;
  newPackages: number;
  bajas: number;
  altas: number;
};

// totales por mes de los ultimos `months` meses que terminan en `last`
export async function getCommercialTrend(last: MonthKey, months = 6): Promise<TrendPoint[]> {
  const first = shiftMonth(last, -(months - 1));
  const start = mexicoMonthRange(first.year, first.month).start;
  const end = mexicoMonthRange(last.year, last.month).end;
  const [churn, news] = await Promise.all([getChurn(start, end), getNewPatients(start, end)]);

  const points: TrendPoint[] = Array.from({ length: months }, (_, i) => ({
    ...shiftMonth(first, i),
    lost: 0,
    newMonthly: 0,
    newPackages: 0,
    bajas: 0,
    altas: 0
  }));
  const pointOf = (date: Date) => {
    const { year, month } = mexicoYearMonth(date);
    return points.find(p => p.year === year && p.month === month);
  };

  for (const row of churn) {
    const point = pointOf(row.deactivatedAt);
    if (!point) continue;
    point.lost = roundMoney(point.lost + row.monthlyLoss);
    point.bajas += 1;
  }
  for (const row of news) {
    const point = pointOf(row.createdAt);
    if (!point) continue;
    point.newMonthly = roundMoney(point.newMonthly + row.monthlyAmount);
    point.newPackages = roundMoney(point.newPackages + row.packageAmount);
    point.altas += 1;
  }
  return points;
}
