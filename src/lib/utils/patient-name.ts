// Nombre del paciente por apellidos y en mayusculas (cronograma del 20 de noviembre de 2026):
// "PATERNO MATERNO NOMBRES". Se guarda armado en fullName, asi que tablas, recibo, reportes y
// buscadores lo muestran igual sin cambiar cada pantalla.

export const MAX_NAME_PART_LENGTH = 60;

// una parte del nombre: sin espacios de mas y en mayusculas de español (conserva acentos y ñ)
export function normalizeNamePart(value: string | null | undefined): string {
  return (value ?? '').trim().replace(/\s+/g, ' ').toLocaleUpperCase('es-MX');
}

export type NameParts = { lastName1: string; lastName2?: string | null; firstNames: string };

// el materno es opcional: sin el, no quedan dos espacios seguidos
export function buildFullName(parts: NameParts): string {
  return [parts.lastName1, parts.lastName2 ?? '', parts.firstNames]
    .map(normalizeNamePart)
    .filter(part => part.length > 0)
    .join(' ');
}

// un paciente dado de alta antes del cambio no tiene los apellidos por separado: hay que capturarlos
export function needsNameOrder(patient: { lastName1?: string | null; firstNames?: string | null }): boolean {
  return !patient.lastName1 || !patient.firstNames;
}
