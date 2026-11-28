import { isValidPrice } from '@/lib/billing/packages';

// Reglas operativas que Direccion o Sistemas pueden cambiar en Configuracion. Solo estos campos llegan a
// la base, y cada uno con su rango: un porcentaje negativo o de 500% cobraria de mas o de menos a todos.

export type SettingsInput = {
  lateFeePercentage?: number;
  quarterlyDiscount?: number;
  daysBeforeLateFee?: number;
  weeksBeforeSuspension?: number;
  holidays?: Date[];
  inscriptionFee?: number;
  patientCategories?: string[];
  scheduleTypes?: string[];
  exemptDiscountedFromLateFees?: boolean;
};

export type ValidSettings = SettingsInput;

const isFraction = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
const isIntBetween = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

const MAX_HOLIDAYS = 400;
const MAX_LABELS = 30;
const MAX_LABEL_LENGTH = 40;

function validLabels(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > MAX_LABELS) return null;
  const labels: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') return null;
    const text = item.trim();
    if (text.length < 1 || text.length > MAX_LABEL_LENGTH) return null;
    labels.push(text);
  }
  return labels;
}

export function validateSettings(data: SettingsInput): { ok: true; value: ValidSettings } | { ok: false; error: string } {
  const value: ValidSettings = {};

  if (data.lateFeePercentage !== undefined) {
    if (!isFraction(data.lateFeePercentage)) return { ok: false, error: 'El recargo por mora debe estar entre 0% y 100%.' };
    value.lateFeePercentage = data.lateFeePercentage;
  }
  if (data.quarterlyDiscount !== undefined) {
    if (!isFraction(data.quarterlyDiscount)) return { ok: false, error: 'El descuento trimestral debe estar entre 0% y 100%.' };
    value.quarterlyDiscount = data.quarterlyDiscount;
  }
  if (data.daysBeforeLateFee !== undefined) {
    if (!isIntBetween(data.daysBeforeLateFee, 0, 31)) return { ok: false, error: 'Los días de gracia deben ser un número entero de 0 a 31.' };
    value.daysBeforeLateFee = data.daysBeforeLateFee;
  }
  if (data.weeksBeforeSuspension !== undefined) {
    if (!isIntBetween(data.weeksBeforeSuspension, 1, 52)) return { ok: false, error: 'Las semanas para baja deben ser un número entero de 1 a 52.' };
    value.weeksBeforeSuspension = data.weeksBeforeSuspension;
  }
  if (data.inscriptionFee !== undefined) {
    // 0 significa "sin inscripcion"
    if (!isValidPrice(data.inscriptionFee)) return { ok: false, error: 'La cuota de inscripción no es válida.' };
    value.inscriptionFee = data.inscriptionFee;
  }
  if (data.holidays !== undefined) {
    if (!Array.isArray(data.holidays) || data.holidays.length > MAX_HOLIDAYS) return { ok: false, error: 'La lista de días festivos no es válida.' };
    const dates: Date[] = [];
    for (const item of data.holidays) {
      const date = new Date(item);
      if (Number.isNaN(date.getTime())) return { ok: false, error: 'Hay un día festivo con fecha inválida.' };
      dates.push(date);
    }
    value.holidays = dates;
  }
  if (data.patientCategories !== undefined) {
    const labels = validLabels(data.patientCategories);
    if (!labels) return { ok: false, error: 'Las categorías no son válidas (hasta 30, de 1 a 40 caracteres).' };
    value.patientCategories = labels;
  }
  if (data.scheduleTypes !== undefined) {
    const labels = validLabels(data.scheduleTypes);
    if (!labels) return { ok: false, error: 'Los tipos de horario no son válidos (hasta 30, de 1 a 40 caracteres).' };
    value.scheduleTypes = labels;
  }
  if (data.exemptDiscountedFromLateFees !== undefined) {
    if (typeof data.exemptDiscountedFromLateFees !== 'boolean') return { ok: false, error: 'La regla de mora con descuento no es válida.' };
    value.exemptDiscountedFromLateFees = data.exemptDiscountedFromLateFees;
  }

  return { ok: true, value };
}
