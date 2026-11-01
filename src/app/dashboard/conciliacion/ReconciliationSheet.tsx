"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ClipboardPaste, Columns3, Plus, Save, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { isTabularText, parseClipboardTable } from '@/lib/reconciliation/parse';
import { MAX_CELL_LENGTH, MAX_COLUMNS, MAX_ROWS, stripUnsafeChars, validateSheet } from '@/lib/reconciliation/sheet-limits';
import { saveReconciliationSheet, type ReconciliationSheetResult } from '@/lib/actions/reconciliation.actions';
import { useConfirm } from '@/components/ui/confirm-dialog';

type Props = {
  year: number;
  month: number;
  initial: ReconciliationSheetResult;
  canEdit: boolean;
};

const BLANK_ROWS = 8;
const BLANK_COLUMNS = 6;
const cellClass =
  'block w-44 min-w-32 bg-transparent px-2 py-1.5 text-sm text-slate-800 outline-none focus:bg-blue-50 focus:ring-2 focus:ring-inset focus:ring-blue-400 read-only:cursor-default';

const columnLetter = (index: number) => {
  let n = index;
  let letters = '';
  do {
    letters = String.fromCharCode(65 + (n % 26)) + letters;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return letters;
};

const blankRow = (columns: number) => Array.from({ length: columns }, () => '');

const formatStamp = (ms: number) =>
  new Date(ms).toLocaleString('es-MX', { timeZone: 'America/Mexico_City', dateStyle: 'medium', timeStyle: 'short' });

// recorta filas y columnas vacias del final y deja todas las filas del mismo ancho
function compact(headers: string[], rows: string[][]): { headers: string[]; rows: string[][] } {
  let lastRow = rows.length - 1;
  while (lastRow >= 0 && rows[lastRow].every(c => c === '')) lastRow--;
  const kept = rows.slice(0, lastRow + 1);

  let width = Math.max(headers.length, ...kept.map(r => r.length), 0);
  const isEmptyColumn = (c: number) => (headers[c] ?? '') === '' && kept.every(r => (r[c] ?? '') === '');
  while (width > 0 && isEmptyColumn(width - 1)) width--;

  const fit = (row: string[]) => Array.from({ length: width }, (_, c) => row[c] ?? '');
  return { headers: headers.length > 0 ? fit(headers) : [], rows: kept.map(fit) };
}

type RowProps = {
  index: number;
  cells: string[];
  columns: number;
  readOnly: boolean;
  onChange: (row: number, col: number, value: string) => void;
  onPaste: (row: number, col: number, e: React.ClipboardEvent<HTMLInputElement>) => void;
  onRemove: (row: number) => void;
};

// una fila solo se vuelve a pintar si cambian sus celdas: con cientos de filas escribir sigue fluido
const GridRow = memo(function GridRow({ index, cells, columns, readOnly, onChange, onPaste, onRemove }: RowProps) {
  return (
    <tr className="group border-b border-slate-100 hover:bg-slate-50/60">
      <td className="sticky left-0 z-10 w-10 border-r border-slate-200 bg-slate-50 px-2 text-center text-xs text-slate-400 tabular-nums">
        {index + 1}
      </td>
      {Array.from({ length: columns }, (_, c) => (
        <td key={c} className="border-r border-slate-100 p-0">
          <input
            value={cells[c] ?? ''}
            readOnly={readOnly}
            maxLength={MAX_CELL_LENGTH}
            aria-label={`Fila ${index + 1}, columna ${columnLetter(c)}`}
            className={cellClass}
            onChange={(e) => onChange(index, c, e.target.value)}
            onPaste={(e) => onPaste(index, c, e)}
          />
        </td>
      ))}
      {!readOnly && (
        <td className="w-10 px-1 text-center">
          <button
            type="button"
            onClick={() => onRemove(index)}
            title="Borrar fila"
            aria-label={`Borrar fila ${index + 1}`}
            className="rounded p-1 text-slate-300 hover:bg-red-50 hover:text-red-600 focus-visible:text-red-600"
          >
            <X className="size-3.5" />
          </button>
        </td>
      )}
    </tr>
  );
});

export function ReconciliationSheet({ year, month, initial, canEdit }: Props) {
  const confirm = useConfirm();
  const startsBlank = initial.rows.length === 0 && initial.headers.length === 0;
  const [headers, setHeaders] = useState<string[]>(initial.headers);
  const [rows, setRows] = useState<string[][]>(
    startsBlank ? Array.from({ length: canEdit ? BLANK_ROWS : 0 }, () => blankRow(BLANK_COLUMNS)) : initial.rows
  );
  const [version, setVersion] = useState<number | null>(initial.updatedAt);
  const [savedBy, setSavedBy] = useState<string | null>(initial.updatedBy);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  // copia de las filas para leerlas en handlers estables sin volver a crearlos en cada cambio
  const rowsRef = useRef(rows);
  useEffect(() => { rowsRef.current = rows; }, [rows]);

  const columns = Math.max(headers.length, ...rows.map(r => r.length), startsBlank ? BLANK_COLUMNS : 1);
  const hasHeaders = headers.length > 0;

  // avisa antes de cerrar o recargar la pagina con cambios sin guardar
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const touch = useCallback(() => {
    setDirty(true);
    setMessage(null);
  }, []);

  const handleCellChange = useCallback((row: number, col: number, value: string) => {
    setRows(prev => {
      const next = [...prev];
      const updated = [...(next[row] ?? [])];
      while (updated.length <= col) updated.push('');
      updated[col] = value;
      next[row] = updated;
      return next;
    });
    touch();
  }, [touch]);

  // pegar un rango desde Excel llena desde la celda activa y hace crecer la hoja; un valor suelto se pega normal
  const handlePaste = useCallback((row: number, col: number, e: React.ClipboardEvent<HTMLInputElement>) => {
    if (!canEdit) return;
    const text = e.clipboardData.getData('text');
    if (!isTabularText(text)) return;
    e.preventDefault();

    // la celda es un campo de una linea: un salto dentro de una celda de Excel pasa a ser un espacio
    const pasted = parseClipboardTable(text).map(line => line.map(value => stripUnsafeChars(value).replace(/\s*[\r\n]+\s*/g, ' ')));
    if (pasted.length === 0) return;

    const next = rowsRef.current.map(r => [...r]);
    const pastedWidth = Math.max(...pasted.map(r => r.length));
    if (row + pasted.length > MAX_ROWS || col + pastedWidth > MAX_COLUMNS) {
      return setMessage({ kind: 'error', text: `Lo pegado no cabe: la hoja admite ${MAX_ROWS} filas y ${MAX_COLUMNS} columnas.` });
    }
    if (pasted.some(r => r.some(c => c.length > MAX_CELL_LENGTH))) {
      return setMessage({ kind: 'error', text: `Una celda pegada tiene más de ${MAX_CELL_LENGTH} caracteres.` });
    }
    pasted.forEach((line, i) => {
      const target = row + i;
      while (next.length <= target) next.push([]);
      line.forEach((value, j) => {
        while (next[target].length <= col + j) next[target].push('');
        next[target][col + j] = value;
      });
    });
    setRows(next);
    setDirty(true);
    setMessage({ kind: 'ok', text: `Se pegaron ${pasted.length} ${pasted.length === 1 ? 'fila' : 'filas'}.` });
  }, [canEdit]);

  const removeRow = useCallback((row: number) => {
    setRows(prev => prev.filter((_, i) => i !== row));
    touch();
  }, [touch]);

  const addRow = () => {
    if (rows.length >= MAX_ROWS) return setMessage({ kind: 'error', text: `La hoja admite máximo ${MAX_ROWS} filas.` });
    setRows(prev => [...prev, blankRow(columns)]);
    touch();
  };

  const addColumn = () => {
    if (columns >= MAX_COLUMNS) return setMessage({ kind: 'error', text: `La hoja admite máximo ${MAX_COLUMNS} columnas.` });
    setRows(prev => prev.map(r => [...r, ...blankRow(columns + 1 - r.length)]));
    if (hasHeaders) setHeaders(prev => [...prev, ...blankRow(columns + 1 - prev.length)]);
    touch();
  };

  const removeColumn = async (col: number) => {
    const confirmed = await confirm({
      title: 'Borrar columna',
      description: `¿Borrar la columna ${columnLetter(col)} con todo su contenido?`,
      confirmLabel: 'Borrar',
      destructive: true
    });
    if (!confirmed) return;
    setRows(prev => prev.map(r => r.filter((_, c) => c !== col)));
    setHeaders(prev => prev.filter((_, c) => c !== col));
    touch();
  };

  // la primera fila puede ser la de encabezados; se puede deshacer
  const toggleHeaders = () => {
    if (hasHeaders) {
      setRows(prev => [headers, ...prev]);
      setHeaders([]);
    } else if (rows.length > 0) {
      setHeaders(Array.from({ length: columns }, (_, c) => rows[0][c] ?? ''));
      setRows(prev => prev.slice(1));
    }
    touch();
  };

  const clearSheet = async () => {
    const confirmed = await confirm({
      title: 'Limpiar la hoja',
      description: 'Se borra lo que ves; hasta que guardes no se pierde lo ya guardado.',
      confirmLabel: 'Limpiar',
      destructive: true
    });
    if (!confirmed) return;
    setHeaders([]);
    setRows(Array.from({ length: BLANK_ROWS }, () => blankRow(BLANK_COLUMNS)));
    touch();
  };

  const handleSave = async () => {
    const data = compact(headers, rows);
    const checked = validateSheet(data);
    if (!checked.ok) return setMessage({ kind: 'error', text: checked.error });

    setSaving(true);
    let res: Awaited<ReturnType<typeof saveReconciliationSheet>>;
    try {
      res = await saveReconciliationSheet({ year, month, headers: data.headers, rows: data.rows, expectedUpdatedAt: version });
    } catch {
      // sin red o con una peticion que el servidor rechaza antes de ejecutar nada: la hoja en pantalla no se pierde
      return setMessage({ kind: 'error', text: 'No se pudo guardar: revisa tu conexión o reduce el tamaño de la hoja. Lo que escribiste sigue en pantalla.' });
    } finally {
      setSaving(false);
    }
    if (!res.success) return setMessage({ kind: 'error', text: res.error });

    setHeaders(data.headers);
    setRows(data.rows.length > 0 ? data.rows : Array.from({ length: BLANK_ROWS }, () => blankRow(BLANK_COLUMNS)));
    setVersion(res.updatedAt);
    setSavedBy(res.updatedBy);
    setDirty(false);
    setMessage({ kind: 'ok', text: 'Hoja guardada.' });
  };

  const stamp = useMemo(() => (version ? formatStamp(version) : null), [version]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-100 bg-white p-3 shadow-sm sm:p-4">
        <div className="text-sm text-slate-600">
          {stamp ? (
            <span>Última versión guardada: <span className="font-medium text-slate-800">{stamp}</span>{savedBy ? ` por ${savedBy}` : ''}</span>
          ) : (
            <span>Esta hoja todavía no se ha guardado.</span>
          )}
          {dirty && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-700">Cambios sin guardar</span>}
        </div>
        {canEdit ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={addRow}><Plus className="size-4" /> Fila</Button>
            <Button variant="outline" size="sm" onClick={addColumn}><Columns3 className="size-4" /> Columna</Button>
            <Button variant="outline" size="sm" onClick={toggleHeaders}>
              {hasHeaders ? 'Quitar encabezados' : 'Primera fila = encabezados'}
            </Button>
            <Button variant="outline" size="sm" onClick={clearSheet}><Trash2 className="size-4" /> Limpiar</Button>
            <Button size="sm" onClick={handleSave} disabled={!dirty || saving}>
              <Save className="size-4" /> {saving ? 'Guardando...' : 'Guardar'}
            </Button>
          </div>
        ) : (
          <span className="text-xs font-medium text-slate-400">Solo lectura</span>
        )}
      </div>

      {canEdit && (
        <p className="flex items-center gap-2 text-sm text-slate-500">
          <ClipboardPaste className="size-4 shrink-0" />
          Copia el rango en Excel, haz clic en la celda donde debe empezar y pega (Ctrl+V). La hoja crece sola.
        </p>
      )}

      {message && (
        <p role="status" className={`rounded-lg px-3 py-2 text-sm ${message.kind === 'ok' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
          {message.text}
        </p>
      )}

      <div className="max-h-[65vh] overflow-auto rounded-2xl border border-slate-100 bg-white shadow-xl shadow-blue-900/5">
        {rows.length === 0 && !hasHeaders ? (
          <p className="p-10 text-center text-slate-500">No hay datos en la hoja de este mes.</p>
        ) : (
          <table className="border-collapse">
            <thead className="sticky top-0 z-20 bg-slate-100">
              <tr className="border-b border-slate-200">
                <th className="sticky left-0 z-30 w-10 border-r border-slate-200 bg-slate-100" />
                {Array.from({ length: columns }, (_, c) => (
                  <th key={c} className="border-r border-slate-200 p-0 text-left font-medium text-slate-600">
                    {hasHeaders ? (
                      <input
                        value={headers[c] ?? ''}
                        readOnly={!canEdit}
                        maxLength={MAX_CELL_LENGTH}
                        aria-label={`Encabezado de la columna ${columnLetter(c)}`}
                        className={`${cellClass} font-semibold`}
                        onChange={(e) => {
                          const value = e.target.value;
                          setHeaders(prev => Array.from({ length: columns }, (_, i) => (i === c ? value : prev[i] ?? '')));
                          touch();
                        }}
                      />
                    ) : (
                      <div className="flex items-center justify-between px-2 py-1.5 text-xs">
                        {columnLetter(c)}
                        {canEdit && (
                          <button type="button" onClick={() => removeColumn(c)} title={`Borrar columna ${columnLetter(c)}`} aria-label={`Borrar columna ${columnLetter(c)}`} className="rounded p-0.5 text-slate-300 hover:bg-red-50 hover:text-red-600">
                            <X className="size-3" />
                          </button>
                        )}
                      </div>
                    )}
                  </th>
                ))}
                {canEdit && <th className="w-10" />}
              </tr>
            </thead>
            <tbody>
              {rows.map((cells, i) => (
                <GridRow
                  key={i}
                  index={i}
                  cells={cells}
                  columns={columns}
                  readOnly={!canEdit}
                  onChange={handleCellChange}
                  onPaste={handlePaste}
                  onRemove={removeRow}
                />
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
