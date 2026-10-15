import { cache } from 'react';
import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { isDemoMode } from '@/lib/demo-mode';
import type { Role } from '@/lib/roles';

export type AuthorizedUser = { id: string; name: string; role: string };

export type AuthResult =
  | { ok: true; user: AuthorizedUser }
  | { ok: false; error: string };

// una sola lectura de sesion (y del rol en la BD) por peticion
const getSession = cache(() => auth());

// las server actions son endpoints publicos: cada una valida sesion y rol aqui, sin lanzar
export async function authorize(...roles: Role[]): Promise<AuthResult> {
  const session = await getSession();
  const user = session?.user;
  if (!user?.id || !user.role) {
    return { ok: false, error: 'Tu sesión expiró. Vuelve a iniciar sesión.' };
  }
  if (roles.length > 0 && !(roles as string[]).includes(user.role)) {
    return { ok: false, error: 'No tienes permiso para realizar esta acción.' };
  }
  return { ok: true, user: { id: user.id, name: user.name || 'Sistema', role: user.role } };
}

// para lecturas exportadas desde archivos "use server": sin sesion valida no regresan datos
export async function assertAuthorized(...roles: Role[]): Promise<AuthorizedUser> {
  const result = await authorize(...roles);
  if (!result.ok) throw new Error(result.error);
  return result.user;
}

// el middleware solo ve que exista la cookie; las paginas validan la sesion real.
// el modo demo solo salta el login en paginas con datos de ejemplo (allowDemo): las demas
// leen con assertAuthorized, que siempre exige sesion, y sin ella truenan en vez de ir a /login
export async function requirePageUser({ allowDemo = false }: { allowDemo?: boolean } = {}) {
  if (allowDemo && isDemoMode()) return null;
  const session = await getSession();
  if (!session?.user?.id) redirect('/login');
  return session.user;
}
