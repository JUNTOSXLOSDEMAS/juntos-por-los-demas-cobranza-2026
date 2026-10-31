import { describe, expect, it } from 'vitest';
import { toCsv, toCsvCell } from './csv';

describe('toCsvCell', () => {
  it('el texto va entre comillas y las comillas internas se duplican', () => {
    expect(toCsvCell('Ana')).toBe('"Ana"');
    expect(toCsvCell('dijo "hola"')).toBe('"dijo ""hola"""');
  });

  it('una coma o un salto de linea dentro del texto no rompe la fila', () => {
    expect(toCsvCell('Perez, Ana')).toBe('"Perez, Ana"');
    expect(toCsvCell('linea 1\nlinea 2')).toBe('"linea 1\nlinea 2"');
  });

  it('los numeros van sin comillas, tambien los negativos y el cero', () => {
    expect(toCsvCell(1500.5)).toBe('1500.5');
    expect(toCsvCell(0)).toBe('0');
    expect(toCsvCell(-200)).toBe('-200');
  });

  it('un numero no valido sale vacio', () => {
    expect(toCsvCell(Number.NaN)).toBe('""');
    expect(toCsvCell(Infinity)).toBe('""');
  });

  it('vacio y nulo salen como celda vacia', () => {
    expect(toCsvCell('')).toBe('""');
    expect(toCsvCell(null)).toBe('""');
    expect(toCsvCell(undefined)).toBe('""');
  });

  it('el texto que parece una formula lleva apostrofo al inicio', () => {
    expect(toCsvCell('=1+1')).toBe(`"'=1+1"`);
    expect(toCsvCell('+52 612 123 4567')).toBe(`"'+52 612 123 4567"`);
    expect(toCsvCell('-cancelado')).toBe(`"'-cancelado"`);
    expect(toCsvCell('@usuario')).toBe(`"'@usuario"`);
    expect(toCsvCell('=HYPERLINK("http://malo.example","clic")')).toBe(`"'=HYPERLINK(""http://malo.example"",""clic"")"`);
  });

  it('tambien se detecta con espacios o tabulador antes', () => {
    expect(toCsvCell('  =SUM(A1)')).toBe(`"'  =SUM(A1)"`);
    expect(toCsvCell('\t=1+1')).toBe(`"'\t=1+1"`);
    expect(toCsvCell('\r=1+1')).toBe(`"'\r=1+1"`);
  });

  it('un signo en medio del texto no se toca', () => {
    expect(toCsvCell('Pago 2-3 meses')).toBe('"Pago 2-3 meses"');
    expect(toCsvCell('a=b')).toBe('"a=b"');
    expect(toCsvCell('correo@dominio.com')).toBe('"correo@dominio.com"');
  });
});

describe('toCsv', () => {
  it('arma encabezados y filas', () => {
    expect(toCsv(['Nombre', 'Monto'], [['Ana', 100], ['=Mal', 5.5]])).toBe('"Nombre","Monto"\n"Ana",100\n"\'=Mal",5.5');
  });

  it('sin filas deja solo los encabezados', () => {
    expect(toCsv(['A'], [])).toBe('"A"');
  });
});
