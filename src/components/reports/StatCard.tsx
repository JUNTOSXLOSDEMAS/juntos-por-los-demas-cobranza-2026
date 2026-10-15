import Link from 'next/link';

// clases fijas: Tailwind no detecta clases armadas con variables
const TONES = {
  red: 'border-l-red-500',
  green: 'border-l-emerald-500',
  blue: 'border-l-blue-500',
  orange: 'border-l-orange-500',
  teal: 'border-l-teal-500',
  slate: 'border-l-slate-400',
} as const;

type Props = {
  label: string;
  value: string;
  detail?: string;
  tone?: keyof typeof TONES;
  href?: string;
  hrefLabel?: string;
};

export function StatCard({ label, value, detail, tone = 'slate', href, hrefLabel }: Props) {
  return (
    <div className={`rounded-2xl border border-slate-100 bg-white p-6 shadow-sm border-l-4 ${TONES[tone]}`}>
      <p className="text-sm font-medium text-slate-500">{label}</p>
      <p className="text-3xl font-extrabold mt-2 text-slate-800">{value}</p>
      {detail && <p className="text-sm text-slate-500 mt-1">{detail}</p>}
      {href && (
        <Link href={href} className="text-sm font-medium text-primary hover:underline mt-3 inline-block">
          {hrefLabel ?? 'Ver detalle'}
        </Link>
      )}
    </div>
  );
}
