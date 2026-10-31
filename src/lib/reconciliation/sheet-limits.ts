// Limites de la hoja de conciliacion. Las server actions aceptan hasta 1 MB por peticion:
// 2,000 filas x 30 columnas x 300 caracteres seria mucho mas, pero una hoja real es una
// fraccion de eso; el tope de bytes es el que de verdad protege la peticion.
export const MAX_COLUMNS = 30;
export const MAX_ROWS = 2000;
export const MAX_CELL_LENGTH = 300;
export const MAX_SHEET_BYTES = 700_000;

export type SheetData = { headers: string[]; rows: string[][] };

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
    if (!Array.isArray(row) || !row.every(isText)) return { ok: false, error: 'Todas las celdas deben ser texto.' };
    if (row.length > MAX_COLUMNS) return { ok: false, error: `La hoja puede tener máximo ${MAX_COLUMNS} columnas.` };
    cleanRows.push(row);
  }

  const tooLong = [...headers, ...cleanRows.flat()].some(cell => cell.length > MAX_CELL_LENGTH);
  if (tooLong) return { ok: false, error: `Una celda tiene más de ${MAX_CELL_LENGTH} caracteres.` };

  if (JSON.stringify({ headers, rows: cleanRows }).length > MAX_SHEET_BYTES) {
    return { ok: false, error: 'La hoja es demasiado grande para guardarse.' };
  }

  return { ok: true, value: { headers, rows: cleanRows } };
}
