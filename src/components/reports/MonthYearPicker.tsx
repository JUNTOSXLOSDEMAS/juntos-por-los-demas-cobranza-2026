import { MONTH_NAMES } from '@/lib/utils/format';

type Props = {
  year: number;
  years: number[];
  // undefined: solo se elige el año; null: mes opcional con "Todo el año"; numero: mes elegido
  month?: number | null;
  // parametros que se conservan al enviar el formulario (p. ej. la pestaña abierta)
  hidden?: Record<string, string>;
};

const selectClass = 'h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-700';

// formulario GET sin JavaScript: cambia ?m= y ?y= en la URL
export function MonthYearPicker({ year, years, month, hidden }: Props) {
  return (
    <form method="get" className="flex flex-wrap items-end gap-2">
      {Object.entries(hidden ?? {}).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {month !== undefined && (
        <label className="flex flex-col gap-1 text-xs font-medium text-slate-500">
          Mes
          <select name="m" defaultValue={month ?? ''} className={selectClass}>
            {month === null && <option value="">Todo el año</option>}
            {MONTH_NAMES.map((name, i) => (
              <option key={name} value={i + 1}>{name}</option>
            ))}
          </select>
        </label>
      )}
      <label className="flex flex-col gap-1 text-xs font-medium text-slate-500">
        Año
        <select name="y" defaultValue={year} className={selectClass}>
          {years.map(y => (
            <option key={y} value={y}>{y}</option>
          ))}
        </select>
      </label>
      <button type="submit" className="h-9 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">
        Ver
      </button>
    </form>
  );
}
