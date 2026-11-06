import { Badge } from '@/components/ui/badge';
import { PatientStatus } from '@prisma/client';

type Props = {
  status: PatientStatus;
  hasPendingTransfer: boolean;
  hasLateFee: boolean;
  isSuspended: boolean;
  paymentColor?: string;
};

// la etiqueta cabe en un renglon; si el espacio se acaba (celular) se parte en dos en lugar de cortarse
const BADGE_FIT = 'h-auto whitespace-normal py-0.5 text-center leading-tight';

const colorStyles: Record<string, { bg: string, text: string }> = {
  green: { bg: 'bg-emerald-700 hover:bg-emerald-800 text-white', text: 'Pagado (Mes Anterior)' },
  yellow: { bg: 'bg-yellow-400 hover:bg-yellow-500 text-slate-800', text: 'Pagado (1ra Sem)' },
  pink: { bg: 'bg-pink-700 hover:bg-pink-800 text-white', text: 'Pagado (2da Sem)' },
  blue: { bg: 'bg-blue-700 hover:bg-blue-800 text-white', text: 'Pagado (3ra Sem)' },
  purple: { bg: 'bg-purple-700 hover:bg-purple-800 text-white', text: 'Pagado (4ta Sem)' },
  // atraso del mes actual: la misma escala de colores que los pagados, por semana del mes
  lateYellow: { bg: 'bg-yellow-400 hover:bg-yellow-500 text-slate-800', text: 'Atraso (1ra Sem)' },
  latePink: { bg: 'bg-pink-700 hover:bg-pink-800 text-white', text: 'Atraso (2da Sem)' },
  lateBlue: { bg: 'bg-blue-700 hover:bg-blue-800 text-white', text: 'Atraso (3ra Sem)' },
  latePurple: { bg: 'bg-purple-700 hover:bg-purple-800 text-white', text: 'Atraso (4ta Sem)' },
  lateOrange: { bg: 'bg-orange-700 hover:bg-orange-800 text-white', text: 'Atraso (>4 Semanas)' },
  oneTime: { bg: 'bg-teal-700 hover:bg-teal-800 text-white', text: 'Al Corriente (Pago Único)' },
  gray: { bg: 'bg-slate-600 hover:bg-slate-700 text-white', text: 'Sin Registro / Al Corriente' },
  // baja definitiva: ya no se le cobra, aunque conserve cargos pendientes de antes
  inactive: { bg: 'bg-slate-400 hover:bg-slate-500 text-white', text: 'Baja Definitiva' }
};

// del que mas urgencia tiene al que menos; sirve para ordenar la columna de estado
const URGENCY: string[] = [
  'suspended', 'pending',
  'lateOrange', 'latePurple', 'lateBlue', 'latePink', 'lateYellow',
  'purple', 'blue', 'pink', 'yellow', 'green', 'oneTime', 'gray', 'inactive',
];

function statusKey({ status, hasPendingTransfer, isSuspended, paymentColor }: Props): string {
  // la baja real manda; una transferencia por validar va antes que el adeudo calculado, para que
  // quien ya transfirio no aparezca como suspendido
  if (isSuspended || status === 'SUSPENDED') return 'suspended';
  if (hasPendingTransfer) return 'pending';
  // una baja definitiva no es un adeudo vivo: no se muestra como suspendida ni con colores de atraso
  if (status === 'INACTIVE') return 'inactive';
  if (paymentColor === 'suspended') return 'suspended';
  return paymentColor && colorStyles[paymentColor] ? paymentColor : 'gray';
}

// texto del estado, el mismo que muestra la insignia
export function paymentStatusLabel(props: Props): string {
  const key = statusKey(props);
  if (key === 'suspended') return 'Suspendido (Adeudo)';
  if (key === 'pending') return 'Pendiente Validar';
  return colorStyles[key].text;
}

export function paymentStatusUrgency(props: Props): number {
  return URGENCY.indexOf(statusKey(props));
}

export function PaymentStatusBadge(props: Props) {
  const key = statusKey(props);
  if (key === 'suspended') return <Badge variant="destructive" className={BADGE_FIT}>{paymentStatusLabel(props)}</Badge>;
  if (key === 'pending') return <Badge className={`${BADGE_FIT} bg-cyan-600 hover:bg-cyan-700 text-white`}>{paymentStatusLabel(props)}</Badge>;
  return <Badge className={`${BADGE_FIT} ${colorStyles[key].bg}`}>{colorStyles[key].text}</Badge>;
}
