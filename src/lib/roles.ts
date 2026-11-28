// roles de la matriz "Permisos Cobranza Web" (noviembre de 2026)
export const ROLES = ['ATENCION', 'FINANZAS', 'COMERCIAL', 'DIRECCION', 'SISTEMAS'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  ATENCION: 'Atn. a Clientes',
  FINANZAS: 'Finanzas',
  COMERCIAL: 'Comercial',
  DIRECCION: 'Dirección',
  SISTEMAS: 'Sistemas',
};

// roles anteriores a la matriz y el rol nuevo que les toca. Mientras el SQL 014 no se corra, las
// cuentas siguen guardadas con estos valores; el sistema las trata como su rol nuevo para que nadie
// pierda permisos en el despliegue. Se quita cuando ninguna cuenta conserve un rol anterior.
const LEGACY_ROLES: Record<string, Role> = {
  ADMIN: 'DIRECCION',
  STAFF: 'ATENCION',
  CONTABILIDAD: 'FINANZAS',
};

const LEGACY_LABELS: Record<string, string> = {
  ADMIN: 'Administrador',
  STAFF: 'Staff',
  CONTABILIDAD: 'Contabilidad',
};

// solo los roles nuevos se pueden asignar al crear o editar una cuenta
export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value);
}

// rol vigente de un valor guardado: el mismo si es nuevo, su equivalente si es anterior, null si no existe
export function normalizeRole(value: string | null | undefined): Role | null {
  if (isRole(value)) return value;
  if (typeof value === 'string' && Object.hasOwn(LEGACY_ROLES, value)) return LEGACY_ROLES[value];
  return null;
}

export function roleLabel(role: string | null | undefined): string {
  if (isRole(role)) return ROLE_LABELS[role];
  if (typeof role === 'string' && Object.hasOwn(LEGACY_LABELS, role)) return LEGACY_LABELS[role];
  return role ?? '';
}
