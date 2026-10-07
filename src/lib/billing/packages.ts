// Reglas de los servicios de pago unico (paquetes de sesiones). Sin dependencias de servidor:
// las usan tanto los formularios como las server actions.

export const MAX_PACKAGE_QUANTITY = 50;

// tope para cualquier precio capturado; evita totales infinitos o absurdos por error o manipulacion
export const MAX_PRICE = 1_000_000;

export function isValidPrice(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= MAX_PRICE;
}

type PackagePrice = { frequency: number; label?: string | null };

export function roundMoney(amount: number): number {
  return Math.round(amount * 100) / 100;
}

export function packageTotal(unitPrice: number, quantity: number): number {
  return roundMoney(unitPrice * quantity);
}

export function isValidQuantity(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MAX_PACKAGE_QUANTITY;
}

export function packageLabel(price: PackagePrice): string {
  return price.label?.trim() || `${price.frequency} sesión(es)`;
}

// en un paquete de 1 sesion la cantidad son sesiones; en un bloque son paquetes
export function quantityLabel(packageSessions: number): string {
  return packageSessions === 1 ? 'Sesiones' : 'Cantidad de paquetes';
}

export function buildPackageConcept(serviceName: string, price: PackagePrice, quantity: number): string {
  if (price.frequency === 1) return `${serviceName} - ${quantity} sesión(es)`;
  const base = `${serviceName} - ${packageLabel(price)}`;
  return quantity > 1 ? `${base} x${quantity}` : base;
}

export function formatModality(service: {
  isOneTime?: boolean;
  frequency: number;
  quantity?: number;
  scheduleType: string;
}): string {
  if (service.isOneTime) {
    return `Pago único · ${service.frequency * (service.quantity ?? 1)} sesión(es)`;
  }
  return `${service.frequency}x - ${service.scheduleType}`;
}
