export const ROLES = ['ADMIN', 'STAFF', 'CONTABILIDAD'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: 'Administrador',
  STAFF: 'Staff',
  CONTABILIDAD: 'Contabilidad',
};

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value);
}

// contabilidad solo consulta; cualquier rol que escriba datos va aqui
export function canWrite(role: string | null | undefined): boolean {
  return role === 'ADMIN' || role === 'STAFF';
}

export function roleLabel(role: string | null | undefined): string {
  return isRole(role) ? ROLE_LABELS[role] : role ?? '';
}
