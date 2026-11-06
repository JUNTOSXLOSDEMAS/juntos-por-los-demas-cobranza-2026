// Color del estado de pago de un paciente en Cobranza. Sin dependencias de servidor: lo usan la
// consulta de pacientes y las pruebas.
//
// Pagado: verde si pago en un mes anterior al actual; si pago en el mes actual, amarillo, rosa, azul
// o morado segun la semana del mes en que pago.
// Atraso: con la mensualidad del mes sin pagar, la misma escala por dia del mes (amarillo, rosa,
// azul, morado y naranja del dia 29 en adelante).
// Suspendido (Adeudo): debe una mensualidad de un mes anterior que ya vencio. Es un valor calculado:
// el paciente sigue activo, solo la insignia lo muestra.

import { isPastDueMexico } from '@/lib/utils/financial-rules';

export type PaymentColor =
  | 'gray'
  | 'green'
  | 'yellow'
  | 'pink'
  | 'blue'
  | 'purple'
  | 'oneTime'
  | 'lateYellow'
  | 'latePink'
  | 'lateBlue'
  | 'latePurple'
  | 'lateOrange'
  | 'suspended';

export type StatusCharge = {
  periodMonth: number;
  periodYear: number;
  concept: string | null;
  dueDate: Date;
};

export type PaymentColorInput = {
  // hoy en Mexico; "now" es el instante real, para saber si ya paso un vencimiento
  today: { year: number; month: number; day: number };
  now: Date;
  isOneTime: boolean;
  // cargos pendientes del paciente (de cualquier mes)
  pendingCharges: StatusCharge[];
  // mensualidad del mes actual, si ya existe. paidAt = dia del ultimo pago que la cubre, en hora de
  // Mexico, o null si no hay pago. 'other' es una mensualidad cancelada: no tiene color propio
  currentCharge: { state: 'paid' | 'pending' | 'other'; paidAt: Date | null } | null;
};

const monthIndex = (year: number, month: number) => year * 12 + month;

// semana del mes por dia: 1-7, 8-14, 15-21, 22-28 y del 29 en adelante
export function weekOfMonth(day: number): 1 | 2 | 3 | 4 | 5 {
  if (day <= 7) return 1;
  if (day <= 14) return 2;
  if (day <= 21) return 3;
  if (day <= 28) return 4;
  return 5;
}

const PAID_BY_WEEK = { 1: 'yellow', 2: 'pink', 3: 'blue', 4: 'purple', 5: 'purple' } as const;
const LATE_BY_WEEK = { 1: 'lateYellow', 2: 'latePink', 3: 'lateBlue', 4: 'latePurple', 5: 'lateOrange' } as const;

export function computePaymentColor(input: PaymentColorInput): PaymentColor {
  const { today, now, isOneTime, pendingCharges, currentCharge } = input;
  const current = monthIndex(today.year, today.month);

  // una mensualidad (sin concepto) de un mes anterior que ya vencio. Un cargo extra, una
  // inscripcion o un paquete sin pagar no cuentan como falta de pago mensual
  const hasOverdueOldMonthly = pendingCharges.some(
    c => c.concept === null && monthIndex(c.periodYear, c.periodMonth) < current && isPastDueMexico(c.dueDate, now)
  );
  if (hasOverdueOldMonthly) return 'suspended';

  const lateColor = LATE_BY_WEEK[weekOfMonth(today.day)];

  if (currentCharge) {
    if (currentCharge.state === 'pending') return lateColor;
    if (currentCharge.state === 'paid' && currentCharge.paidAt) {
      const paid = currentCharge.paidAt;
      if (monthIndex(paid.getFullYear(), paid.getMonth() + 1) < current) return 'green';
      return PAID_BY_WEEK[weekOfMonth(paid.getDate())];
    }
    // cancelada, o pagada sin ningun pago registrado (ej. beca): no hay nada que colorear
    return 'gray';
  }

  // sin mensualidad del mes (aun no se genera, o es de pago unico): se ve lo que tenga pendiente
  if (pendingCharges.length > 0) return lateColor;
  return isOneTime ? 'oneTime' : 'green';
}
