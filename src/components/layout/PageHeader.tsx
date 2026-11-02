import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type Props = {
  title: string;
  subtitle?: React.ReactNode;
  // si se pone, aparece una flecha para regresar a esa pantalla
  backHref?: string;
  // lo que va a la derecha: filtros, botones de accion
  children?: React.ReactNode;
};

// Encabezado de pantalla: mismo estilo en todas y en el celular se acomoda en columna
export function PageHeader({ title, subtitle, backHref, children }: Props) {
  return (
    <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center bg-white p-4 sm:p-6 rounded-2xl shadow-sm border border-slate-100 gap-4">
      <div className="flex items-center gap-4 min-w-0">
        {backHref && (
          <Link href={backHref} aria-label="Regresar" className={cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'shrink-0')}>
            <ArrowLeft className="w-5 h-5" aria-hidden="true" />
          </Link>
        )}
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-800">{title}</h1>
          {subtitle && <p className="text-slate-500 mt-1">{subtitle}</p>}
        </div>
      </div>
      {children && <div className="flex flex-wrap items-end gap-3">{children}</div>}
    </div>
  );
}
