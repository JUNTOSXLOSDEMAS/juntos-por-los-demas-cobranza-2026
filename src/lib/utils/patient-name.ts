// Nombre del paciente por apellidos y en mayusculas (cronograma del 20 de noviembre de 2026):
// "PATERNO MATERNO NOMBRES". Se guarda armado en fullName, asi que tablas, recibo, reportes y
// buscadores lo muestran igual sin cambiar cada pantalla.

export const MAX_NAME_PART_LENGTH = 60;

// una parte del nombre: sin espacios de mas, con los acentos en su forma compuesta (NFC) y en
// mayusculas de español (conserva acentos y ñ). El apostrofo y el guion tipograficos (los que escriben
// el iPad y el celular, como en O’Connor) se guardan como los simples
export function normalizeNamePart(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFC')
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/[\u2010-\u2013]/g, '-')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleUpperCase('es-MX');
}

// letras (con acentos), espacios, punto, apostrofo y guion; empieza con letra. Deja fuera los
// caracteres invisibles o que invierten el texto, que harian un nombre ilegible en el recibo
const NAME_PART_PATTERN = /^\p{L}[\p{L}\p{M} .'-]*$/u;

// revisa una parte del nombre tal como llega del navegador y la regresa lista para guardar.
// El largo se mide ya en mayusculas: algunas letras crecen al pasar a mayusculas (ej. ß -> SS)
export function checkNamePart(
  value: unknown,
  label: string,
  { required }: { required: boolean }
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (value !== undefined && value !== null && typeof value !== 'string') {
    return { ok: false, error: `${label} no es válido.` };
  }
  const part = normalizeNamePart(value as string | null | undefined);
  if (!part) return required ? { ok: false, error: `${label} es obligatorio.` } : { ok: true, value: null };
  if (part.length > MAX_NAME_PART_LENGTH) {
    return { ok: false, error: `${label} no puede pasar de ${MAX_NAME_PART_LENGTH} caracteres.` };
  }
  if (!NAME_PART_PATTERN.test(part)) {
    return { ok: false, error: `${label} solo puede llevar letras, espacios, punto, apóstrofo o guion.` };
  }
  return { ok: true, value: part };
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
