// Armado de archivos CSV. Sin dependencias de servidor.
//
// Una celda de texto que empieza con = + - @ (o con tabulador o retorno) la interpreta Excel como una
// formula: un nombre o un comentario capturado como "=HYPERLINK(...)" se ejecutaria al abrir el archivo.
// Por eso esas celdas llevan un apostrofo al inicio, que Excel muestra como texto.

export type CsvValue = string | number | null | undefined;

const FORMULA_START = /^\s*[=+\-@]|^[\t\r]/;

export function toCsvCell(value: CsvValue): string {
  if (value === null || value === undefined) return '""';
  // los numeros no son texto: van sin comillas y sin apostrofo (un monto negativo es un numero valido)
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '""';

  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function toCsv(headers: string[], rows: CsvValue[][]): string {
  return [headers.map(h => toCsvCell(h)).join(','), ...rows.map(row => row.map(toCsvCell).join(','))].join('\n');
}
