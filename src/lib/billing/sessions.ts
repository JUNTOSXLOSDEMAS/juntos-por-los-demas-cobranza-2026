// Reglas del saldo de sesiones (servicios de pago unico). Sin dependencias de servidor:
// las usan tanto los componentes como las server actions.

export const SESSION_MOVEMENT_TYPES = ['PURCHASE', 'USE', 'ADJUSTMENT'] as const;
export type SessionMovementType = (typeof SESSION_MOVEMENT_TYPES)[number];

export const SESSION_MOVEMENT_LABELS: Record<SessionMovementType, string> = {
  PURCHASE: 'Compra',
  USE: 'Sesión tomada',
  ADJUSTMENT: 'Ajuste',
};

export const MAX_SESSION_NOTE_LENGTH = 200;

// tope de un ajuste manual; evita capturas absurdas por error
export const MAX_SESSION_ADJUSTMENT = 500;

// en Fisioterapia a domicilio la sesion que se resta es una visita que no se pudo cobrar, no una sesion tomada
const HOME_SERVICE_USE_LABEL = 'Imposibilidad de Pago';

function isHomeService(serviceName: string | undefined): boolean {
  return !!serviceName && serviceName.toLowerCase().includes('domicilio');
}

export function sessionMovementLabel(type: string, serviceName?: string): string {
  if (type === 'USE' && isHomeService(serviceName)) return HOME_SERVICE_USE_LABEL;
  return SESSION_MOVEMENT_LABELS[type as SessionMovementType] ?? type;
}

export function isValidAdjustment(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value !== 0 &&
    Math.abs(value) <= MAX_SESSION_ADJUSTMENT
  );
}

export function sessionsText(count: number): string {
  return count === 1 ? '1 sesión' : `${count} sesiones`;
}

export type SessionBalance = { available: number; pending: number };
