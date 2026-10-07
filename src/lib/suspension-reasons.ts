// motivos de baja precargados; "Otro" permite escribir uno libre
export const OTHER_REASON = 'Otro';

export const SUSPENSION_REASONS = [
  'Falta de pago',
  'Cambio de ciudad o domicilio',
  'Motivos económicos',
  'Terminó tratamiento / alta médica',
  'Problemas de salud',
  'Horario incompatible',
  'Insatisfacción con el servicio',
  OTHER_REASON,
];

// separa un motivo guardado en la opcion del select y el texto libre
export function splitReason(saved?: string | null): { option: string; otherText: string } {
  if (!saved) return { option: '', otherText: '' };
  if (SUSPENSION_REASONS.includes(saved) && saved !== OTHER_REASON) return { option: saved, otherText: '' };
  return { option: OTHER_REASON, otherText: saved };
}

// arma el motivo final que se guarda en suspensionReason
export function joinReason(option: string, otherText: string): string {
  return option === OTHER_REASON ? otherText.trim() : option;
}
