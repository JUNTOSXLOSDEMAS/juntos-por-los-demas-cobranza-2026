import type { Metadata } from 'next';
import Link from 'next/link';
import { SearchX } from 'lucide-react';

export const metadata: Metadata = { title: 'Página no encontrada' };

// pantalla de "no existe" para cualquier direccion o recibo que no se encuentre
export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-50 px-6 text-center">
      <span className="flex h-16 w-16 items-center justify-center rounded-full bg-slate-100 text-slate-400">
        <SearchX className="h-8 w-8" aria-hidden="true" />
      </span>
      <h1 className="text-2xl font-extrabold text-slate-800">No encontramos esa página</h1>
      <p className="max-w-md text-sm text-slate-500">
        La dirección no existe o el comprobante ya no está disponible. Revisa que esté bien escrita o regresa al inicio.
      </p>
      <Link
        href="/dashboard/cobranza"
        className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
      >
        Ir a Cobranza
      </Link>
    </main>
  );
}
