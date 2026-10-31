import NextAuth from "next-auth"
import CredentialsProvider from "next-auth/providers/credentials"
import prisma from '@/lib/prisma';
import bcrypt from 'bcrypt'
import { isDemoMode } from '@/lib/demo-mode';
import {
  DUMMY_PASSWORD_HASH,
  isAttemptAllowed,
  isLocked,
  lockExpiry,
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
        if (!credentials?.username || !credentials?.password) return null;

        const password = credentials.password as string;
        const user = await prisma.user.findUnique({
          where: { username: credentials.username as string }
        });

        // un usuario que no existe tarda lo mismo que uno que si: no se puede averiguar quien tiene cuenta
        if (!user) {
          await bcrypt.compare(password, DUMMY_PASSWORD_HASH);
          return null;
        }
        if (!user.isActive) return null;

        // cuenta bloqueada: ni siquiera se compara la contraseña
        const now = new Date();
        if (isLocked(user.lockedUntil, now)) return null;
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
          await prisma.user.updateMany({
            where: { id: user.id, lockedUntil: null },
            data: { lockedUntil: lockExpiry(new Date()) }
          });
          return null;
        }

        const isValid = await bcrypt.compare(password, user.passwordHash);
        if (!isValid) {
          if (shouldLockAfterFailure(attempt)) {
            await prisma.user.update({ where: { id: user.id }, data: { lockedUntil: lockExpiry(new Date()) } });
          }
          return null;
        }

        await prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null } });

        return { 
          id: user.id, 
          name: user.name, 
          role: user.role 
        };
      }
    })
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.role = user.role
        return token
      }
      if (!token.sub) return null
      // el rol se relee en cada peticion: un cambio de rol o una desactivacion aplica de inmediato
      try {
        const dbUser = await prisma.user.findUnique({
          where: { id: token.sub },
          select: { name: true, role: true, isActive: true }
        });
        if (!dbUser || !dbUser.isActive) return null
        token.role = dbUser.role
        token.name = dbUser.name
      } catch (error) {
        // si la BD no responde se conserva el rol del token para no cerrar todas las sesiones
        console.error('No se pudo refrescar el rol de la sesion:', error)
      }
      return token
    },
    session({ session, token }) {
      if (session.user) {
        session.user.id = token.sub as string;
        session.user.role = token.role as string;
      }
      return session
    }
  },
  pages: {
    signIn: '/login',
  }
})
