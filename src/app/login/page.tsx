import Link from 'next/link';
import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/auth/LoginForm';
import { auth } from '@/auth';
import { BrandMark } from '@/components/brand/BrandMark';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Iniciar sesión' };

export default async function LoginPage() {
  const session = await auth();
  if (session?.user?.id) redirect('/dashboard/cobranza');

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-12 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md flex flex-col items-center">
        <div className="mb-6">
          <BrandMark variant="large" />
        </div>
        <p className="mt-2 text-center text-sm text-slate-500 max-w-sm">
          Plataforma de gestión administrativa y seguimiento de pagos.
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white py-8 px-4 shadow-xl shadow-blue-900/5 sm:rounded-2xl sm:px-10 border border-slate-100">
          <LoginForm />
          <p className="mt-6 text-center text-xs text-slate-400">
            Por seguridad, después de 5 intentos fallidos la cuenta se bloquea 15 minutos.
          </p>
          <p className="mt-2 text-center text-xs">
            <Link href="/privacidad" className="text-slate-500 underline hover:text-slate-700">Aviso de privacidad</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
