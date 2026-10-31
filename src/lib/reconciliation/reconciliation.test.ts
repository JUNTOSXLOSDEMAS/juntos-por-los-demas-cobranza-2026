import { describe, expect, it } from 'vitest';
import { isTabularText, parseClipboardTable } from './parse';
import {
  MAX_CELL_LENGTH,
  MAX_COLUMNS,
  MAX_ROWS,
  MAX_SHEET_BYTES,
  stripUnsafeChars,
  validateSheet,
} from './sheet-limits';

describe('parseClipboardTable (lo que Excel copia al portapapeles)', () => {
  it('lee un rango con el salto de linea final que agrega Excel', () => {
    expect(parseClipboardTable('a\tb\tc\r\n1\t2\t3\r\n')).toEqual([['a', 'b', 'c'], ['1', '2', '3']]);
  });

  it('acepta solo \\n y la ultima fila sin salto', () => {
    expect(parseClipboardTable('a\tb\n1\t2')).toEqual([['a', 'b'], ['1', '2']]);
  });

  it('respeta acentos, la ñ, montos con coma y celdas vacias', () => {
    expect(parseClipboardTable('Nombre\tMonto\nJosé Núñez\t$1,500.50\nMaría\t')).toEqual([
      ['Nombre', 'Monto'],
      ['José Núñez', '$1,500.50'],
      ['María', ''],
    ]);
  });

  it('conserva celdas y filas vacias en medio', () => {
    expect(parseClipboardTable('a\t\tc\n\t\t\nx\ty\tz')).toEqual([['a', '', 'c'], ['', '', ''], ['x', 'y', 'z']]);
  });

  it('una celda entrecomillada puede tener saltos de linea y tabuladores', () => {
    expect(parseClipboardTable('"hola\ncon salto"\tb\n1\t2')).toEqual([['hola\ncon salto', 'b'], ['1', '2']]);
    expect(parseClipboardTable('"a\tb"\tc')).toEqual([['a\tb', 'c']]);
  });

  it('las comillas dobles escapadas vuelven a ser comillas', () => {
    expect(parseClipboardTable('"dijo ""hola"""\tb')).toEqual([['dijo "hola"', 'b']]);
  });

  it('una comilla en medio de la celda no abre un bloque', () => {
    expect(parseClipboardTable('5" de largo\tb')).toEqual([['5" de largo', 'b']]);
  });

  it('texto vacio no es ninguna fila, un salto solo es una fila vacia', () => {
    expect(parseClipboardTable('')).toEqual([]);
    expect(parseClipboardTable('\n')).toEqual([['']]);
  });

  it('isTabularText distingue un rango de un valor suelto', () => {
    expect(isTabularText('hola')).toBe(false);
    expect(isTabularText('a\tb')).toBe(true);
    expect(isTabularText('a\nb')).toBe(true);
  });
});

describe('validateSheet (limites de la hoja)', () => {
  const rejects = (data: unknown, message: RegExp) => {
    const result = validateSheet(data);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(message);
  };

  it('acepta una hoja normal, con filas de distinto largo', () => {
    expect(validateSheet({ headers: ['A', 'B'], rows: [['1', '2'], ['3']] }).ok).toBe(true);
  });

  it('acepta tabuladores, saltos, acentos y emojis', () => {
    expect(validateSheet({ headers: [], rows: [['José\tPérez\nNúñez 😀']] }).ok).toBe(true);
  });

  it('rechaza lo que no tiene forma de hoja', () => {
    rejects(null, /formato/);
    rejects('texto', /formato/);
    rejects({ headers: 'x', rows: [] }, /formato/);
    rejects({ headers: [], rows: {} }, /formato/);
  });

  it('rechaza celdas que no son texto', () => {
    rejects({ headers: [], rows: [[1]] }, /texto/);
    rejects({ headers: [], rows: [['a', null]] }, /texto/);
    rejects({ headers: [1], rows: [] }, /texto/);
  });

  it('respeta los maximos de filas, columnas y largo de celda', () => {
    rejects({ headers: [], rows: Array.from({ length: MAX_ROWS + 1 }, () => ['x']) }, /filas/);
    rejects({ headers: [], rows: [Array.from({ length: MAX_COLUMNS + 1 }, () => 'x')] }, /columnas/);
    rejects({ headers: Array.from({ length: MAX_COLUMNS + 1 }, () => 'x'), rows: [] }, /columnas/);
    rejects({ headers: [], rows: [['x'.repeat(MAX_CELL_LENGTH + 1)]] }, /caracteres/);
    expect(validateSheet({ headers: [], rows: Array.from({ length: MAX_ROWS }, () => ['x']) }).ok).toBe(true);
  });

  it('el tamaño se mide en bytes, no en caracteres', () => {
    const cell = 'あ'.repeat(300); // 3 bytes por caracter
    const rows = Array.from({ length: 300 }, () => [cell, cell]);
    expect(JSON.stringify({ headers: [], rows }).length).toBeLessThan(MAX_SHEET_BYTES);
    rejects({ headers: [], rows }, /grande/);
  });

  it('rechaza caracteres de control y sustitutos sueltos', () => {
    rejects({ headers: ['a\u0000'], rows: [] }, /no válidos/);
    rejects({ headers: [], rows: [['x\u0007y']] }, /no válidos/);
    rejects({ headers: [], rows: [['x\uD800y']] }, /no válidos/);
  });

  it('stripUnsafeChars limpia lo peligroso y conserva los emojis', () => {
    expect(stripUnsafeChars('a\u0000b\u0007c\uD800d😀')).toBe('abcd😀');
  });
});
