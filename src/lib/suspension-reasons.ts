// motivos de baja precargados; "Otro" permite escribir uno libre
export const OTHER_REASON = 'Otro';

// "Falta de pago" no viene en el cronograma pero se conserva: "Revisar bajas" en Cobranza
// suspende a quienes no pagaron y necesita ese motivo
export const SUSPENSION_REASONS = [
  'Terminó su bloque',
  'Suspensión por recomendación médica',
  'Precios altos',
  'Complicación por distancia',
  'Horarios no se acomodan',
  'Vacaciones',
  'Falta de pago',
  OTHER_REASON,
];

// motivos que cambiaron de nombre el 20 de noviembre de 2026: las bajas guardadas con el nombre
// anterior se muestran y se cuentan con el nombre nuevo, sin tocar la base de datos
const RENAMED_REASONS: Record<string, string> = {
  'Recomendación médica': 'Suspensión por recomendación médica',
};

// el nombre vigente de un motivo guardado
export function currentReason(saved: string): string {
  return Object.hasOwn(RENAMED_REASONS, saved) ? RENAMED_REASONS[saved] : saved;
}

// motivos que se ofrecieron antes de noviembre de 2026: las bajas viejas los conservan y el
// reporte debe seguir contandolos por separado en lugar de mandarlos todos a "Otro"
export const LEGACY_REASONS = [
  'Cambio de ciudad o domicilio',
  'Motivos económicos',
  'Terminó tratamiento / alta médica',
  'Problemas de salud',
  'Horario incompatible',
  'Insatisfacción con el servicio',
];

// separa un motivo guardado en la opcion del select y el texto libre
export function splitReason(saved?: string | null): { option: string; otherText: string } {
  if (!saved) return { option: '', otherText: '' };
  const current = currentReason(saved);
  if (SUSPENSION_REASONS.includes(current) && current !== OTHER_REASON) return { option: current, otherText: '' };
  return { option: OTHER_REASON, otherText: saved };
}

// arma el motivo final que se guarda en suspensionReason
export function joinReason(option: string, otherText: string): string {
  return option === OTHER_REASON ? otherText.trim() : option;
}

export const NO_REASON = 'Sin motivo';

// agrupa un motivo guardado para los reportes: el texto libre cuenta como "Otro"
export function normalizeReason(saved?: string | null): string {
  if (!saved?.trim()) return NO_REASON;
  const current = currentReason(saved);
  return SUSPENSION_REASONS.includes(current) || LEGACY_REASONS.includes(current) ? current : OTHER_REASON;
}
