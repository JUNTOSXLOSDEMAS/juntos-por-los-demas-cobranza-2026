import NextAuth from "next-auth"
import CredentialsProvider from "next-auth/providers/credentials"
import prisma from '@/lib/prisma';
import bcrypt from 'bcrypt'
import { isDemoMode } from '@/lib/demo-mode';
import { logActionError } from '@/lib/utils/errors';
import { normalizeRole } from '@/lib/roles';
import {
  DUMMY_PASSWORD_HASH,
  isAttemptAllowed,
  isLocked,
  lockExpiry,
  MAX_FAILED_LOGINS,
  shouldLockAfterFailure,
} from '@/lib/auth/lockout';


export const {
  handlers: { GET, POST },
  auth,
  signIn,
  signOut,
} = NextAuth({
  secret: process.env.AUTH_SECRET || (isDemoMode() ? 'local-only-demo-secret-change-me' : undefined),
  // la sesion dura una jornada: una computadora de recepcion olvidada no queda abierta por semanas
  session: { strategy: 'jwt', maxAge: 12 * 60 * 60 },
  providers: [
    CredentialsProvider({
      name: 'Credentials',
      credentials: {
        username: { label: "Username", type: "text", placeholder: "admin" },
        password: { label: "Password", type: "password" }
      },
      async authorize(credentials) {
        // Auth.js tambien acepta cuerpos JSON: usuario y contraseña pueden llegar como numero u objeto,
        // y bcrypt lanzaria una excepcion (otra respuesta que delata si la cuenta existe y cuenta un intento)
        const { username, password } = credentials ?? {};
        if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) return null;

        const user = await prisma.user.findUnique({ where: { username } });

        // un usuario que no existe tarda lo mismo que uno que si: no se puede averiguar quien tiene cuenta
        if (!user) {
          await bcrypt.compare(password, DUMMY_PASSWORD_HASH);
          return null;
        }
        // una cuenta desactivada tambien tarda lo mismo que una activa
        if (!user.isActive) {
          await bcrypt.compare(password, DUMMY_PASSWORD_HASH);
          return null;
        }

        // cuenta bloqueada: no se cuentan intentos, pero tarda lo mismo que una activa para que el tiempo
        // de respuesta no delate que la cuenta existe y esta bloqueada
        const now = new Date();
        if (isLocked(user.lockedUntil, now)) {
          await bcrypt.compare(password, DUMMY_PASSWORD_HASH);
          return null;
        }
        // un bloqueo que ya vencio se limpia antes de contar
        if (user.lockedUntil) {
          await prisma.user.updateMany({
            where: { id: user.id, lockedUntil: { lte: now } },
            data: { failedLogins: 0, lockedUntil: null }
          });
        }

        // el intento se cuenta ANTES de comparar y de forma atomica: con muchas peticiones a la vez
        // cada una recibe un numero distinto y solo las primeras llegan a comparar la contraseña
        const { failedLogins: attempt } = await prisma.user.update({
          where: { id: user.id },
          data: { failedLogins: { increment: 1 } },
          select: { failedLogins: true }
        });
        if (!isAttemptAllowed(attempt)) {
          // si por una falla no quedo fecha de fin, se pone aqui para que el bloqueo nunca sea permanente
          // (solo si el contador sigue arriba del limite: si un login correcto ya lo reinicio, no se bloquea)
          await prisma.user.updateMany({
            where: { id: user.id, lockedUntil: null, failedLogins: { gt: MAX_FAILED_LOGINS } },
            data: { lockedUntil: lockExpiry(new Date()) }
          });
          await bcrypt.compare(password, DUMMY_PASSWORD_HASH);
          return null;
        }

        const isValid = await bcrypt.compare(password, user.passwordHash);
        if (!isValid) {
          if (shouldLockAfterFailure(attempt)) {
            await prisma.user.update({ where: { id: user.id }, data: { lockedUntil: lockExpiry(new Date()) } });
            // rastro en el registro del servidor para notar un ataque o a alguien que olvido su contraseña
            console.warn(`Cuenta bloqueada por intentos fallidos: ${user.username}`);
          }
          return null;
        }

        await prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null } });

        return { 
          id: user.id, 
          name: user.name, 
          role: user.role,
          sessionVersion: user.sessionVersion
        };
      }
    })
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.role = user.role
        // version de sesion con la que se emitio el token: si cambia en la base, el token deja de valer
        token.sv = user.sessionVersion ?? 0
        return token
      }
      if (!token.sub) return null
      // el rol se relee en cada peticion: un cambio de rol o una desactivacion aplica de inmediato
      try {
        const dbUser = await prisma.user.findUnique({
          where: { id: token.sub },
          select: { name: true, role: true, isActive: true, sessionVersion: true }
        });
        if (!dbUser || !dbUser.isActive) return null
        // cambiar la contraseña o desactivar la cuenta sube la version: las sesiones anteriores se cierran
        // (un token emitido antes de existir la version cuenta como 0, igual que la base al crear la columna)
        if ((token.sv ?? 0) !== dbUser.sessionVersion) return null
        token.role = dbUser.role
        token.name = dbUser.name
      } catch (error) {
        // si la BD no responde se conserva el rol del token para no cerrar todas las sesiones
        logActionError('No se pudo refrescar el rol de la sesion', error)
      }
      return token
    },
    session({ session, token }) {
      if (session.user) {
        session.user.id = token.sub as string;
        // las pantallas ven siempre el rol vigente, aunque la cuenta conserve uno anterior a la matriz
        session.user.role = normalizeRole(typeof token.role === 'string' ? token.role : null) ?? '';
      }
      return session
    }
  },
  pages: {
    signIn: '/login',
  }
})
