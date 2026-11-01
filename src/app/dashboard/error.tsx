'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';

// Se muestra dentro del menu cuando una pantalla falla al cargar (por ejemplo, si se cae la base de datos).
// En esta version de Next la funcion para volver a intentar se llama `retry`.
export default function DashboardError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error ? (error as Error & { digest?: string }).digest : undefined;

  useEffect(() => {
    // solo el identificador: sirve para buscar el detalle en los registros del servidor, sin datos de pacientes
    console.error('Error en pantalla', digest ?? '(sin identificador)');
  }, [digest]);

  return (
    <div className="mx-auto flex max-w-lg flex-col items-center gap-4 rounded-2xl border border-red-100 bg-white p-8 text-center shadow-sm">
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-red-50 text-red-500">
        <AlertTriangle className="h-7 w-7" aria-hidden="true" />
      </span>
      <h1 className="text-xl font-extrabold text-slate-800">Esta pantalla no pudo cargar</h1>
      <p className="text-sm text-slate-500">
        Puede ser un problema pasajero de conexión. Intenta de nuevo; si sigue igual, avisa a quien administra el sistema
        {digest ? ` y dile este código: ${digest}.` : '.'}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button onClick={() => retry()}>Reintentar</Button>
        <Link href="/dashboard/cobranza" className="inline-flex h-8 items-center rounded-lg border px-3 text-sm font-medium hover:bg-muted">
          Ir a Cobranza
        </Link>
      </div>
    </div>
  );
}
