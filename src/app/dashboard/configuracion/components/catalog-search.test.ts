import { describe, expect, it } from 'vitest';
import { filterCatalog } from './catalog-search';

const price = (id: string, frequency: number, scheduleType: string, monthlyPrice: number, label: string | null = null) => ({
  id,
  frequency,
  scheduleType,
  monthlyPrice,
  label,
});

const services = [
  { id: 's1', name: 'EQUITACIÓN', isOneTime: false, prices: [price('p1', 1, 'A', 1800), price('p2', 2, 'B', 3200)] },
  { id: 's2', name: 'FISIOTERAPIA', isOneTime: true, prices: [price('p3', 5, 'A', 2500, 'Bloque convenio')] },
  { id: 's3', name: 'NATACIÓN', isOneTime: false, prices: [] },
];

const ids = (result: typeof services) => result.flatMap(s => s.prices.map(p => p.id));

describe('filterCatalog', () => {
  it('sin busqueda deja todo como esta, en el mismo orden', () => {
    expect(filterCatalog(services, '  ')).toEqual(services);
  });

  it('por nombre de servicio se ven todas sus tarifas, sin importar acentos ni mayusculas', () => {
    for (const query of ['equitacion', 'EQUITACIÓN', 'equi']) {
      const result = filterCatalog(services, query);
      expect(result.map(s => s.id)).toEqual(['s1']);
      expect(ids(result)).toEqual(['p1', 'p2']);
    }
  });

  it('encuentra un servicio sin tarifas por su nombre', () => {
    expect(filterCatalog(services, 'natacion').map(s => s.id)).toEqual(['s3']);
  });

  it('por tarifa deja solo esa tarifa dentro de su servicio', () => {
    expect(ids(filterCatalog(services, 'horario b'))).toEqual(['p2']);
    expect(ids(filterCatalog(services, '2x'))).toEqual(['p2']);
    expect(ids(filterCatalog(services, 'convenio'))).toEqual(['p3']);
    expect(ids(filterCatalog(services, '5 sesiones'))).toEqual(['p3']);
  });

  it('una letra suelta no coincide con letras dentro de otras palabras', () => {
    const caballo = [{ id: 's4', name: 'CONOCIENDO MI CABALLO', isOneTime: false, prices: [price('a', 1, 'A', 900), price('b', 1, 'B', 950)] }];
    expect(ids(filterCatalog(caballo, 'horario b'))).toEqual(['b']);
    expect(ids(filterCatalog(caballo, 'horario a'))).toEqual(['a']);
  });

  it('combina una parte del nombre del servicio con la tarifa', () => {
    expect(ids(filterCatalog(services, 'tacion 3200'))).toEqual(['p2']);
  });

  it('busca el precio con o sin formato', () => {
    expect(ids(filterCatalog(services, '1800'))).toEqual(['p1']);
    expect(ids(filterCatalog(services, '$3,200.00'))).toEqual(['p2']);
  });

  it('combina el nombre del servicio con los datos de la tarifa', () => {
    expect(ids(filterCatalog(services, 'equitacion 3200'))).toEqual(['p2']);
    expect(filterCatalog(services, 'natacion 3200')).toEqual([]);
  });

  it('sin coincidencias regresa una lista vacia y no toca la lista original', () => {
    expect(filterCatalog(services, 'zzz')).toEqual([]);
    filterCatalog(services, 'horario b');
    expect(services[0].prices).toHaveLength(2);
  });
});
