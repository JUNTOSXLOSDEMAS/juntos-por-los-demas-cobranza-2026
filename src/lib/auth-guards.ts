import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import type { Role } from '@/lib/roles';

export type AuthorizedUser = { id: string; name: string; role: string };

export type AuthResult =
  | { ok: true; user: AuthorizedUser }
  | { ok: false; error: string };

// las server actions son endpoints publicos: cada una valida sesion y rol aqui, sin lanzar
export async function authorize(...roles: Role[]): Promise<AuthResult> {
  const session = await auth();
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

// el middleware solo ve que exista la cookie; las paginas validan la sesion real
export async function requirePageUser() {
  if (process.env.DEMO_MODE === 'true') return null;
  const session = await auth();
  if (!session?.user?.id) redirect('/login');
  return session.user;
}
