const MXN = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });

export function formatMXN(amount: number): string {
  return MXN.format(amount);
}

export const MONTH_NAMES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

export function monthLabel(year: number, month: number): string {
  return `${MONTH_NAMES[month - 1]} ${year}`;
}

export function shortMonthLabel(year: number, month: number): string {
  return `${MONTH_NAMES[month - 1].slice(0, 3)} ${String(year).slice(-2)}`;
}

// valor vacio que se muestra en tablas y tarjetas (en lugar de "N/A")
export const EMPTY_VALUE = '—';

// Fechas con la hora de Mexico (el servidor corre en UTC): dd/MM/yyyy y dd/MM/yyyy HH:mm
const MX_TZ = 'America/Mexico_City';
const DATE_FORMAT = new Intl.DateTimeFormat('es-MX', { timeZone: MX_TZ, day: '2-digit', month: '2-digit', year: 'numeric' });
const DATE_TIME_FORMAT = new Intl.DateTimeFormat('es-MX', {
  timeZone: MX_TZ, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});

function dateParts(format: Intl.DateTimeFormat, date: Date | string | number): Record<string, string> {
  const parts: Record<string, string> = {};
  for (const part of format.formatToParts(new Date(date))) parts[part.type] = part.value;
  return parts;
}

export function formatDateMX(date: Date | string | number): string {
  const p = dateParts(DATE_FORMAT, date);
  return `${p.day}/${p.month}/${p.year}`;
}

export function formatDateTimeMX(date: Date | string | number): string {
  const p = dateParts(DATE_TIME_FORMAT, date);
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}
