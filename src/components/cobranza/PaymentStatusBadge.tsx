import { Badge } from '@/components/ui/badge';
import { PatientStatus } from '@prisma/client';

type Props = {
  status: PatientStatus;
  hasPendingTransfer: boolean;
  hasLateFee: boolean;
  isSuspended: boolean;
  paymentColor?: string;
};

const colorStyles: Record<string, { bg: string, text: string }> = {
  green: { bg: 'bg-emerald-500 hover:bg-emerald-600 text-white', text: 'Pagado (Mes Anterior)' },
  yellow: { bg: 'bg-yellow-400 hover:bg-yellow-500 text-slate-800', text: 'Pagado (1ra Sem)' },
  pink: { bg: 'bg-pink-400 hover:bg-pink-500 text-white', text: 'Pagado (2da Sem)' },
  blue: { bg: 'bg-blue-500 hover:bg-blue-600 text-white', text: 'Pagado (3ra Sem)' },
  purple: { bg: 'bg-purple-500 hover:bg-purple-600 text-white', text: 'Pagado (4ta Sem)' },
  orange: { bg: 'bg-orange-500 hover:bg-orange-600 text-white', text: 'Atraso (>4 Semanas)' },
  red: { bg: 'bg-red-500 hover:bg-red-600 text-white', text: 'Atraso (Mes Actual)' },
  oneTime: { bg: 'bg-teal-500 hover:bg-teal-600 text-white', text: 'Al Corriente (Pago Único)' },
  gray: { bg: 'bg-slate-400 hover:bg-slate-500 text-white', text: 'Sin Registro / Al Corriente' }
};

// del que mas urgencia tiene al que menos; sirve para ordenar la columna de estado
const URGENCY: string[] = ['suspended', 'pending', 'orange', 'red', 'purple', 'blue', 'pink', 'yellow', 'green', 'oneTime', 'gray'];

function statusKey({ status, hasPendingTransfer, isSuspended, paymentColor }: Props): string {
  if (isSuspended || status === 'SUSPENDED') return 'suspended';
  if (hasPendingTransfer) return 'pending';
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
  if (key === 'suspended') return <Badge variant="destructive">{paymentStatusLabel(props)}</Badge>;
  if (key === 'pending') return <Badge className="bg-yellow-500 hover:bg-yellow-600">{paymentStatusLabel(props)}</Badge>;
  return <Badge className={colorStyles[key].bg}>{colorStyles[key].text}</Badge>;
}
