// Lee el texto que Excel o Google Sheets ponen en el portapapeles al copiar un rango:
// columnas separadas por tabulador y filas por salto de linea. Una celda con saltos de
// linea, tabuladores o comillas viene entre comillas, y las comillas internas se duplican ("").
export function parseClipboardTable(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  let cellStart = true; // solo una comilla al inicio de la celda abre un bloque entrecomillado

  const endCell = () => {
    row.push(cell);
    cell = '';
    cellStart = true;
  };
  const endRow = () => {
    endCell();
    rows.push(row);
    row = [];
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"' && cellStart) {
      inQuotes = true;
      cellStart = false;
    } else if (ch === '\t') {
      endCell();
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      endRow();
    } else if (ch === '\n') {
      endRow();
    } else {
      cell += ch;
      cellStart = false;
    }
  }

  // la ultima fila no lleva salto de linea; Excel siempre agrega uno al final y eso no es una fila mas
  if (cell !== '' || row.length > 0) endRow();

  return rows;
}

// true si el texto es un rango (varias celdas o filas) y no un valor suelto
export function isTabularText(text: string): boolean {
  return /[\t\r\n]/.test(text);
}
