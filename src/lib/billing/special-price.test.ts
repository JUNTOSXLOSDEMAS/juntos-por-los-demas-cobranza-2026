import { describe, expect, it } from 'vitest';
import { SPECIAL_PRICE_DENIED, specialPriceError } from './special-price';

const equino1x = { serviceId: 'equino', frequency: 1, scheduleType: 'A' };
const equino3x = { serviceId: 'equino', frequency: 3, scheduleType: 'A' };

describe('precio por debajo del de lista', () => {
  it('el precio de lista o uno mayor lo pone cualquiera que edite', () => {
    expect(specialPriceError({ price: 500, listPrice: 500, canSpecialPrice: false, target: equino1x })).toBeNull();
    expect(specialPriceError({ price: 600, listPrice: 500, canSpecialPrice: false, target: equino1x })).toBeNull();
  });

  it('un precio menor al de lista en un alta solo lo ponen Direccion y Sistemas', () => {
    expect(specialPriceError({ price: 400, listPrice: 500, canSpecialPrice: false, target: equino1x })).toBe(SPECIAL_PRICE_DENIED);
    expect(specialPriceError({ price: 0, listPrice: 500, canSpecialPrice: false, target: equino1x })).toBe(SPECIAL_PRICE_DENIED);
    expect(specialPriceError({ price: 0, listPrice: 500, canSpecialPrice: true, target: equino1x })).toBeNull();
  });

  it('sin permiso se conserva el precio que ya tiene el paciente en la misma tarifa (ej. al corregir su nombre)', () => {
    const current = { ...equino1x, agreedPrice: 400 };
    expect(specialPriceError({ price: 400, listPrice: 500, canSpecialPrice: false, target: equino1x, current })).toBeNull();
    // bajarlo mas ya es un descuento nuevo
    expect(specialPriceError({ price: 300, listPrice: 500, canSpecialPrice: false, target: equino1x, current })).toBe(SPECIAL_PRICE_DENIED);
  });

  it('al cambiar de tarifa no se puede arrastrar el precio viejo si queda por debajo de la nueva lista', () => {
    // paga 500 en 1x (su lista); pasarlo a 3x (lista 1400) con 500 seria un descuento sin autorizacion
    const current = { ...equino1x, agreedPrice: 500 };
    expect(specialPriceError({ price: 500, listPrice: 1400, canSpecialPrice: false, target: equino3x, current })).toBe(SPECIAL_PRICE_DENIED);
    expect(specialPriceError({ price: 500, listPrice: 1400, canSpecialPrice: true, target: equino3x, current })).toBeNull();
    // ni a otro servicio con el mismo numero de sesiones
    expect(specialPriceError({ price: 0, listPrice: 700, canSpecialPrice: false, target: { ...equino1x, serviceId: 'otro' }, current: { ...equino1x, agreedPrice: 0 } })).toBe(SPECIAL_PRICE_DENIED);
  });
});
