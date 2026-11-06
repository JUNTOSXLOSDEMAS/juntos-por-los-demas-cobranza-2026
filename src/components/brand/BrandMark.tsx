import Image from 'next/image';

// marca del sistema: solo el simbolo (sin texto) en el login y en los menus; en la barra del celular,
// el simbolo con el nombre del sistema. El recibo impreso conserva su propio logo (el de la fundacion).
const LOGO_ALT = 'juntosxlosdemas, Sistema de Cobranza';

export function BrandMark({ variant = 'stacked' }: { variant?: 'stacked' | 'large' | 'inline' }) {
  if (variant === 'inline') {
    return (
      <span className="ml-2 flex items-center gap-2">
        <Image src="/logo-simbolo.png" alt="" width={36} height={36} className="h-9 w-9 rounded-lg" loading="eager" />
        <span className="text-sm font-extrabold tracking-tight text-slate-800">Sistema de Cobranza</span>
      </span>
    );
  }

  return (
    <Image
      src="/juntosxlosdemas_cuadrado_fondo_blanco.png"
      alt={LOGO_ALT}
      width={2048}
      height={2048}
      sizes={variant === 'large' ? '200px' : '150px'}
      loading="eager"
      className={variant === 'large' ? 'h-auto w-full max-w-[200px]' : 'h-auto w-full max-w-[150px]'}
    />
  );
}
