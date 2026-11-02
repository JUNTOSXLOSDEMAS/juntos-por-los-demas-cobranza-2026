import { addDays, getDay, startOfMonth, isAfter } from 'date-fns';
import { roundMoney } from '@/lib/billing/packages';

/**
 * Encuentra el 5to día hábil de un mes dado.
 * Excluye Sábados (6) y Domingos (0).
 * Ahora también excluye las fechas pasadas en `holidays`.
 */
export function getBusinessDays(targetDate: Date, holidays: Date[] = [], limitDays: number = 5): Date {
  const monthStart = startOfMonth(targetDate);
  let current = monthStart;
  let businessDaysCount = 0;

  while (businessDaysCount < limitDays) {
    const dayOfWeek = getDay(current);

    // Verificar si es un día festivo (tratando la DB date y el current ambos como fechas cortas UTC o con un simple includes)
    const currentIso = current.toISOString().split('T')[0];
    const isHoliday = holidays.some(holiday => {
      const hDate = typeof holiday === 'string' ? new Date(holiday) : holiday;
      return hDate.toISOString().split('T')[0] === currentIso;
    });

    // 0 = Domingo, 6 = Sábado
    if (dayOfWeek !== 0 && dayOfWeek !== 6 && !isHoliday) {
      businessDaysCount++;
    }
    if (businessDaysCount < limitDays) {
      current = addDays(current, 1);
    }
  }
  return current;
}

/**
 * Fecha actual en la zona horaria de Mexico. El servidor (Vercel) corre en UTC,
 * y sin esto el mes cambia horas antes de tiempo.
 */
export function nowInMexico(): Date {
  return toMexicoTime(new Date());
}

// misma conversion para una fecha guardada (ej. la de un pago), para comparar dia y mes en hora local
export function toMexicoTime(date: Date): Date {
  return new Date(date.toLocaleString('en-US', { timeZone: 'America/Mexico_City' }));
}

// Ciudad de Mexico es UTC-6 todo el año desde 2022 (sin horario de verano)
const MEXICO_OFFSET_MS = 6 * 3600 * 1000;

// inicio y fin (exclusivo) de un mes calendario de Mexico, como instantes para consultar la BD
export function mexicoMonthRange(year: number, month: number): { start: Date; end: Date } {
  return {
    start: new Date(Date.UTC(year, month - 1, 1) + MEXICO_OFFSET_MS),
    end: new Date(Date.UTC(year, month, 1) + MEXICO_OFFSET_MS),
  };
}

/**
 * Indica si ya paso el dia limite de pago, contando por dias de calendario de Mexico.
 * La fecha limite se guarda como la medianoche (UTC) del quinto dia habil, que en Mexico son las
 * 18:00 del dia anterior; comparar el instante exacto cobraba la mora desde la tarde del dia previo.
 * Aqui el dia limite es ese dia completo: la mora empieza al dia siguiente, a las 00:00 de Mexico.
 */
export function isPastDueMexico(dueDate: Date, now: Date): boolean {
  const dueDay = Date.UTC(dueDate.getUTCFullYear(), dueDate.getUTCMonth(), dueDate.getUTCDate());
  const local = new Date(now.getTime() - MEXICO_OFFSET_MS);
  const today = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  return today > dueDay;
}

// mes calendario de Mexico al que pertenece un instante guardado en la BD
export function mexicoYearMonth(date: Date): { year: number; month: number } {
  const local = new Date(date.getTime() - MEXICO_OFFSET_MS);
  return { year: local.getUTCFullYear(), month: local.getUTCMonth() + 1 };
}

type LateFeeService = {
  serviceId: string;
  frequency: number;
  scheduleType: string;
  agreedPrice: number;
  // precio de lista con el que se dio de alta; nulo en altas anteriores (entonces se usa el catalogo actual)
  listPrice?: number | null;
  service?: { exemptFromLateFee: boolean } | null;
};

type StandardPrice = {
  serviceId: string;
  frequency: number;
  scheduleType: string;
  monthlyPrice: number;
};

/**
 * Indica si a un paciente nunca se le cobra mora: porque su servicio esta
 * exento (ej. domicilio) o porque tiene descuento de direccion y la regla
 * de exentar descuentos esta activa.
 */
export function isPatientLateFeeExempt(
  services: LateFeeService[],
  servicePrices: StandardPrice[],
  exemptDiscountedFromLateFees: boolean
): boolean {
  const serviceConfig = services[0];
  if (!serviceConfig) return false;
  if (serviceConfig.service?.exemptFromLateFee) return true;

  if (!exemptDiscountedFromLateFees) return false;
  // el precio de lista de cuando se dio de alta: si el catalogo sube despues, no deja a todos exentos
  if (serviceConfig.listPrice != null) return serviceConfig.agreedPrice < serviceConfig.listPrice;
  const standardPrice = servicePrices.find(sp =>
    sp.serviceId === serviceConfig.serviceId &&
    sp.frequency === serviceConfig.frequency &&
    sp.scheduleType === serviceConfig.scheduleType
  );
  return !!standardPrice && serviceConfig.agreedPrice < standardPrice.monthlyPrice;
}

/**
 * Mora de un cargo pendiente. Solo las mensualidades (sin concepto) generan
 * mora; inscripciones y cargos extra nunca.
 */
export function computeLateFee(
  charge: { baseAmount: number; concept: string | null; dueDate: Date },
  now: Date,
  lateFeePercentage: number,
  isExempt: boolean
): number {
  if (charge.concept !== null || isExempt) return 0;
  if (!isPastDueMexico(charge.dueDate, now)) return 0;
  return roundMoney(charge.baseAmount * lateFeePercentage);
}

type CalculatePaymentInput = {
  baseAmount: number;
  currentDate: Date;
  targetMonth: Date; // Mes que se está pagando
  isQuarterlyAdvance?: boolean;
  customDiscount?: number;
  lateFeePercentage?: number;
  quarterlyDiscountPercentage?: number;
  holidays?: Date[];
  daysBeforeLateFee?: number;
};

type CalculatePaymentOutput = {
  subtotal: number;
  lateFeeApplied: number;
  quarterlyDiscountAmount: number;
  customDiscountAmount: number;
  finalAmountPaid: number;
};

/**
 * Calcula el desglose del cobro, aplicando recargos y descuentos.
 */
export function calculateMonthlyDue(input: CalculatePaymentInput): CalculatePaymentOutput {
  const { 
    baseAmount, 
    currentDate, 
    targetMonth, 
    isQuarterlyAdvance = false,
    customDiscount = 0,
    lateFeePercentage = 0.10,
    quarterlyDiscountPercentage = 0.10,
    holidays = [],
    daysBeforeLateFee = 5
  } = input;

  let subtotal = baseAmount;
  let lateFeeApplied = 0;
  let quarterlyDiscountAmount = 0;

  // 1. Verificamos si paga trimestre adelantado
  if (isQuarterlyAdvance) {
    subtotal = baseAmount * 3;
    quarterlyDiscountAmount = subtotal * quarterlyDiscountPercentage;
  }

  // 2. Verificamos mora (solo aplica si NO hay un descuento especial aplicado)
  if (customDiscount === 0) {
    const limitDate = getBusinessDays(targetMonth, holidays, daysBeforeLateFee);
    // Solo se cobra recargo si NO se está pagando por adelantado
    // Y si se pagó después de la fecha límite
    if (!isQuarterlyAdvance && isAfter(currentDate, limitDate)) {
      lateFeeApplied = baseAmount * lateFeePercentage;
    }
  }

  // 3. Calculamos total
  const finalAmountPaid = subtotal + lateFeeApplied - quarterlyDiscountAmount - customDiscount;

  return {
    subtotal,
    lateFeeApplied,
    quarterlyDiscountAmount,
    customDiscountAmount: customDiscount,
    finalAmountPaid: Math.max(finalAmountPaid, 0)
  };
}
