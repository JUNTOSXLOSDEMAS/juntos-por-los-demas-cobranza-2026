import NextAuth from "next-auth"
import CredentialsProvider from "next-auth/providers/credentials"
import prisma from '@/lib/prisma';
import bcrypt from 'bcrypt'
import { isDemoMode } from '@/lib/demo-mode';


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

        const user = await prisma.user.findUnique({
          where: { username: credentials.username as string }
        });

        if (!user || !user.isActive) return null;

        const isValid = await bcrypt.compare(credentials.password as string, user.passwordHash);
        if (!isValid) return null;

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
