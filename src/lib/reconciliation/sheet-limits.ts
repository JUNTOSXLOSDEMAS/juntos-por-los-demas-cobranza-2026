// Limites de la hoja de conciliacion. Las server actions aceptan hasta 1 MB de cuerpo HTTP, y ese
// limite se mide en bytes: con acentos o emojis un caracter pesa mas de un byte, por eso el tope
// se mide en bytes UTF-8 y deja margen para la codificacion de la peticion.
export const MAX_COLUMNS = 30;
export const MAX_ROWS = 2000;
export const MAX_CELL_LENGTH = 300;
export const MAX_SHEET_BYTES = 500_000;

export type SheetData = { headers: string[]; rows: string[][] };

// caracteres de control (menos tabulador y salto de linea) y sustitutos sueltos de UTF-16:
// Postgres no acepta el NUL en texto y el resto no tiene sentido en una celda
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

// para lo que se pega desde fuera: se limpia en lugar de rechazar
export function stripUnsafeChars(value: string): string {
  return value
    .replace(new RegExp(CONTROL_CHARS.source, 'g'), '')
    .replace(new RegExp(LONE_SURROGATE.source, 'g'), '');
}

// misma validacion en el navegador (para avisar rapido) y en el servidor (la que de verdad cuenta)
export function validateSheet(data: unknown): { ok: true; value: SheetData } | { ok: false; error: string } {
  if (!data || typeof data !== 'object') return { ok: false, error: 'La hoja no tiene un formato válido.' };
  const { headers, rows } = data as { headers?: unknown; rows?: unknown };

  if (!Array.isArray(headers) || !Array.isArray(rows)) return { ok: false, error: 'La hoja no tiene un formato válido.' };
  if (rows.length > MAX_ROWS) return { ok: false, error: `La hoja puede tener máximo ${MAX_ROWS} filas.` };
  if (headers.length > MAX_COLUMNS) return { ok: false, error: `La hoja puede tener máximo ${MAX_COLUMNS} columnas.` };

  const isText = (v: unknown): v is string => typeof v === 'string';
  if (!headers.every(isText)) return { ok: false, error: 'Los encabezados deben ser texto.' };

  const cleanRows: string[][] = [];
  for (const row of rows) {
    // el ancho se revisa antes de recorrer la fila
    if (Array.isArray(row) && row.length > MAX_COLUMNS) return { ok: false, error: `La hoja puede tener máximo ${MAX_COLUMNS} columnas.` };
    if (!Array.isArray(row) || !row.every(isText)) return { ok: false, error: 'Todas las celdas deben ser texto.' };
    cleanRows.push(row);
  }

  const cells = [...headers, ...cleanRows.flat()];
  if (cells.some(cell => cell.length > MAX_CELL_LENGTH)) {
    return { ok: false, error: `Una celda tiene más de ${MAX_CELL_LENGTH} caracteres.` };
  }
  if (cells.some(cell => CONTROL_CHARS.test(cell) || LONE_SURROGATE.test(cell))) {
    return { ok: false, error: 'Una celda tiene caracteres no válidos.' };
  }

  if (new TextEncoder().encode(JSON.stringify({ headers, rows: cleanRows })).length > MAX_SHEET_BYTES) {
    return { ok: false, error: 'La hoja es demasiado grande para guardarse.' };
  }

  return { ok: true, value: { headers, rows: cleanRows } };
}
