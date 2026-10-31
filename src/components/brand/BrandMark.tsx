import Image from 'next/image';

// marca del sistema: logo horizontal en el login y en los menus; en la barra del celular, solo el
// simbolo con el nombre. El recibo impreso conserva su propio logo (el de la fundacion).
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
      src="/nuevo_logo_jpld.png"
      alt={LOGO_ALT}
      width={1468}
      height={464}
      sizes={variant === 'large' ? '320px' : '220px'}
      loading="eager"
      className={variant === 'large' ? 'h-auto w-full max-w-[320px]' : 'h-auto w-full max-w-[220px]'}
    />
  );
}
