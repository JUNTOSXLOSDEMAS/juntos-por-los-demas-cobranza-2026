// Limpieza de los textos que escribe el personal. Sin dependencias de servidor.
// Un texto sin tope de largo o con caracteres de control llena la base y los reportes; y un valor que
// no es texto (numero, objeto) hace tronar el .trim() de la accion con un error interno.

// caracteres de control (menos tabulador y salto de linea) y sustitutos sueltos de UTF-16
const UNSAFE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

type Options = { max: number; required?: boolean };

export function cleanText(
  value: unknown,
  label: string,
  { max, required = false }: Options,
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (value === undefined || value === null) {
    return required ? { ok: false, error: `${label} es obligatorio.` } : { ok: true, value: null };
  }
  if (typeof value !== 'string') return { ok: false, error: `${label} no es válido.` };
  const text = value.trim();
  if (!text) return required ? { ok: false, error: `${label} es obligatorio.` } : { ok: true, value: null };
  if (text.length > max) return { ok: false, error: `${label} no puede pasar de ${max} caracteres.` };
  if (UNSAFE.test(text)) return { ok: false, error: `${label} tiene caracteres no válidos.` };
  return { ok: true, value: text };
}
