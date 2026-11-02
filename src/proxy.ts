import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { isDemoMode } from '@/lib/demo-mode';

// chequeo optimista: solo ve si existe la cookie; cada pagina y accion valida la sesion real
export async function proxy(request: NextRequest) {
  const token = request.cookies.get('authjs.session-token')?.value || request.cookies.get('__Secure-authjs.session-token')?.value || request.cookies.get('next-auth.session-token')?.value || request.cookies.get('__Secure-next-auth.session-token')?.value;
  const hasSessionCookie = !!token;

  // paginas que se pueden abrir sin iniciar sesion: el login y el aviso de privacidad
  const { pathname } = request.nextUrl;
  const isPublicPage = pathname.startsWith('/login') || pathname.startsWith('/privacidad');

  // /login nunca redirige aqui: con una cookie invalida o de un usuario desactivado
  // se formaria un ciclo; la pagina de login revisa la sesion real
  if (!isDemoMode() && !hasSessionCookie && !isPublicPage) {
    return NextResponse.redirect(new URL('/login', request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|webmanifest)$).*)'],
};
