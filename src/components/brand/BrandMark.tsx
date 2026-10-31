import { Receipt } from 'lucide-react';

// marca del sistema: texto neutro con un icono, sin el logo de la fundacion
// (el recibo impreso conserva su propio logo)
export function BrandMark({ variant = 'stacked' }: { variant?: 'stacked' | 'inline' }) {
  if (variant === 'inline') {
    return (
      <span className="ml-2 flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Receipt className="h-4 w-4" />
        </span>
        <span className="text-sm font-extrabold tracking-tight text-slate-800">Sistema de Cobranza</span>
      </span>
    );
  }

  return (
    <div className="flex flex-col items-center gap-3">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary shadow-sm">
        <Receipt className="h-7 w-7" />
      </span>
      <span className="text-xl font-extrabold tracking-tight text-slate-800">Sistema de Cobranza</span>
    </div>
  );
}
