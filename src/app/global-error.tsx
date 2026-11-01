'use client';

import './globals.css';

// Ultimo recurso: se muestra cuando falla el diseno principal de la aplicacion. Reemplaza al layout,
// por eso trae su propio <html> y <body>.
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="es-MX">
      <body className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-50 px-6 text-center">
        <title>Error | Sistema de Cobranza</title>
        <h1 className="text-2xl font-extrabold text-slate-800">El sistema no pudo cargar</h1>
        <p className="max-w-md text-sm text-slate-500">
          Intenta de nuevo en un momento. Si el problema sigue, avisa a quien administra el sistema.
        </p>
        <button
          type="button"
          onClick={() => retry()}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
        >
          Reintentar
        </button>
      </body>
    </html>
  );
}
