import { normalizeRole, ROLES, type Role } from '@/lib/roles';

// Unico lugar donde se decide que puede hacer cada rol. Sale de la hoja "Permisos Cobranza Web"
// (noviembre de 2026) y de lo acordado para lo que la hoja no cubre. Las server actions lo revisan
// con authorize(permiso) y las pantallas reciben solo los si/no ya calculados en el servidor.
//
// Finanzas tiene los mismos permisos que tenia Contabilidad: consulta todo y no cobra, no edita
// pacientes ni cargos y no configura; ademas tiene lo que la hoja le da (candados y conciliar).
const ALL = ROLES;

export const PERMISSIONS = {
  // "Aplicar Cobro": cobrar, cargo extra (y quitar uno pendiente), consulta medica, sesiones y mes del servicio
  'charge.apply': ['ATENCION', 'COMERCIAL', 'DIRECCION'],
  // "Nuevo Paciente"
  'patient.create': ALL,
  // corregir datos de un paciente (nombre, tarifa); el folio no lo edita nadie
  'patient.edit': ['ATENCION', 'COMERCIAL', 'DIRECCION', 'SISTEMAS'],
  // un precio por debajo del de lista (beca o descuento pactado)
  'patient.specialPrice': ['DIRECCION', 'SISTEMAS'],
  // "Inhabilitar Folio"
  'patient.disable': ['DIRECCION', 'SISTEMAS'],
  // "Solicitar Baja de Paciente"
  'baja.request': ['ATENCION', 'DIRECCION', 'SISTEMAS'],
  'patient.reactivate': ['ATENCION', 'DIRECCION', 'SISTEMAS'],
  // "Abrir candado para Baja de Paciente": Finanzas verifica el CRM y Comercial el Drive
  'baja.verifyCrm': ['FINANZAS'],
  'baja.verifyDrive': ['COMERCIAL'],
  // "Solicitar eliminar un cobro" y "Abrir candado para Eliminar Cobro"
  'payment.voidRequest': ['ATENCION', 'DIRECCION', 'SISTEMAS'],
  'payment.voidKey': ['FINANZAS', 'COMERCIAL'],
  // "Autorizo eliminar mora" (cronograma del 26 de noviembre)
  'lateFee.key': ['FINANZAS', 'COMERCIAL'],
  // "Permiso para Conciliar": transferencias pendientes y hoja del CRM
  'conciliation.manage': ['FINANZAS', 'DIRECCION'],
  // "Rollback a consolidaciones"
  'conciliation.rollback': ['SISTEMAS'],
  // "Recibo de efectivo verificado" (cronograma del 1 de diciembre)
  'cash.verify': ['FINANZAS'],
  // Configuracion: catalogo, reglas, cuentas, ajuste de sesiones y forzar la generacion del mes
  'settings.manage': ['DIRECCION', 'SISTEMAS'],
  // descuento extra sin el tope de 50% (nunca cubre la mora)
  'discount.uncapped': ['DIRECCION'],
  // TEMPORALES, hasta que existan los candados de mora y de anulacion: mientras tanto se hacen
  // directo, solo con los roles que hoy equivalen al administrador
  'lateFee.waiveDirect': ['DIRECCION'],
  'payment.voidDirect': ['DIRECCION', 'SISTEMAS'],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function isPermission(value: unknown): value is Permission {
  return typeof value === 'string' && Object.hasOwn(PERMISSIONS, value);
}

// acepta el rol guardado tal cual (tambien uno anterior a la matriz); un rol desconocido no puede nada
export function hasPermission(role: string | null | undefined, permission: Permission): boolean {
  const current = normalizeRole(role);
  return current !== null && (PERMISSIONS[permission] as readonly Role[]).includes(current);
}

// si/no que las pantallas usan para mostrar u ocultar botones; el servidor vuelve a revisar cada accion
export function capabilitiesFor(role: string | null | undefined) {
  return {
    applyCharge: hasPermission(role, 'charge.apply'),
    createPatient: hasPermission(role, 'patient.create'),
    editPatient: hasPermission(role, 'patient.edit'),
    requestBaja: hasPermission(role, 'baja.request'),
    manageConciliation: hasPermission(role, 'conciliation.manage'),
    manageSettings: hasPermission(role, 'settings.manage'),
    waiveLateFee: hasPermission(role, 'lateFee.waiveDirect'),
    voidPayments: hasPermission(role, 'payment.voidDirect'),
  };
}

export type Capabilities = ReturnType<typeof capabilitiesFor>;

// el modo demo no tiene sesion: muestra las acciones de operacion, no las de administracion
export const DEMO_CAPABILITIES: Capabilities = {
  applyCharge: true,
  createPatient: true,
  editPatient: true,
  requestBaja: true,
  manageConciliation: true,
  manageSettings: false,
  waiveLateFee: false,
  voidPayments: false,
};
