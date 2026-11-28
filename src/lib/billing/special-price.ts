// Un precio por debajo del de lista (beca o descuento pactado) solo lo ponen Direccion y Sistemas:
// ademas de cobrar menos, un precio menor al de lista deja al paciente exento de mora.
// Los demas pueden conservar el precio que el paciente ya tiene, pero solo en la MISMA tarifa
// (por ejemplo, al corregir su nombre); cambiar de tarifa con el precio viejo seria un descuento nuevo.

type Rate = { serviceId: string; frequency: number; scheduleType: string };

export const SPECIAL_PRICE_DENIED = 'No tienes permiso para poner un precio menor al de lista; lo autorizan Dirección o Sistemas.';

export function specialPriceError(args: {
  price: number; // precio pactado que se quiere guardar
  listPrice: number; // precio de lista de la tarifa elegida
  canSpecialPrice: boolean;
  target: Rate; // tarifa elegida
  current?: (Rate & { agreedPrice: number }) | null; // tarifa y precio que el paciente ya tiene, si existe
}): string | null {
  const { price, listPrice, canSpecialPrice, target, current } = args;
  if (price >= listPrice || canSpecialPrice) return null;
  const sameRate = !!current
    && current.serviceId === target.serviceId
    && current.frequency === target.frequency
    && current.scheduleType === target.scheduleType;
  if (sameRate && price === current.agreedPrice) return null;
  return SPECIAL_PRICE_DENIED;
}
