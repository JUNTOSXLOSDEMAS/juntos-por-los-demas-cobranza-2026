// Textos en espanol para los valores internos (lo que se guarda en la base) que ve el usuario.
// Si llega un valor que no esta en la lista se muestra tal cual, para no esconder datos.

const lookup = (map: Record<string, string>, value: string) => map[value] ?? value;

const PAYMENT_METHODS: Record<string, string> = {
  CASH: 'Efectivo',
  CARD: 'Tarjeta',
  TRANSFER: 'Transferencia',
  TC: 'Tarjeta / Plataforma',
  DEPOSITO: 'Depósito',
  ESPECIE: 'Especie',
};

// estado de un pago
const PAYMENT_STATUSES: Record<string, string> = {
  COMPLETED: 'Pagado',
  PENDING: 'Pendiente de validar',
  CANCELLED: 'Anulado',
};

// estado de un cargo
const CHARGE_STATUSES: Record<string, string> = {
  PAID: 'Pagado',
  PENDING: 'Pendiente',
  CANCELLED: 'Cancelado',
};

const CATEGORIES: Record<string, string> = {
  FUNDACION: 'Fundación',
  PARTICULAR: 'Particular',
};

export const paymentMethodLabel = (value: string) => lookup(PAYMENT_METHODS, value);
export const paymentStatusText = (value: string) => lookup(PAYMENT_STATUSES, value);
export const chargeStatusText = (value: string) => lookup(CHARGE_STATUSES, value);
export const categoryLabel = (value: string) => lookup(CATEGORIES, value);
