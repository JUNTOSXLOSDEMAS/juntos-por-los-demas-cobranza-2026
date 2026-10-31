// Arma la tabla "antes / despues" de las pruebas de seguridad a partir de los JSON que escribe pentest.mjs
// y la inserta entre las marcas <!-- RESULTADOS:INICIO --> y <!-- RESULTADOS:FIN --> de un documento.
//
//   node scripts/seguridad/informe.mjs <antes.json> <despues.json> <documento.md>

import { readFileSync, writeFileSync } from 'node:fs';

const [antesPath, despuesPath, docPath] = process.argv.slice(2);
if (!antesPath || !despuesPath || !docPath) {
  console.error('Uso: informe.mjs <antes.json> <despues.json> <documento.md>');
  process.exit(2);
}

const antes = JSON.parse(readFileSync(antesPath, 'utf8'));
const despues = JSON.parse(readFileSync(despuesPath, 'utf8'));
const porId = new Map(antes.filas.map((f) => [f.id, f]));

const icono = { PASA: '✅ Pasa', FALLA: '❌ Falla', ERROR: '⚠️ Error', OMITIDA: '➖ Omitida' };
const celda = (texto) => String(texto ?? '').replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();

const AREAS = {
  AUT: 'Autenticación y sesiones', AUZ: 'Autorización por rol', NEG: 'Lógica de dinero y concurrencia',
  VAL: 'Validación de entradas', XSS: 'XSS', CSRF: 'CSRF', CRON: 'Cron', CAB: 'Cabeceras HTTP', SEC: 'Secretos y dependencias',
};

const lineas = [];
const cuenta = (corrida) => corrida.filas.reduce((acc, f) => ({ ...acc, [f.estado]: (acc[f.estado] ?? 0) + 1 }), {});
const resumen = (c) => `${c.PASA ?? 0} pasan, ${c.FALLA ?? 0} fallan${c.ERROR ? `, ${c.ERROR} con error` : ''}${c.OMITIDA ? `, ${c.OMITIDA} omitidas` : ''}`;
lineas.push(`**Corrida «antes»** (${antes.fecha.slice(0, 10)}, código sin correcciones): ${resumen(cuenta(antes))} de ${antes.filas.length}.`);
lineas.push(`**Corrida «después»** (${despues.fecha.slice(0, 10)}, código corregido): ${resumen(cuenta(despues))} de ${despues.filas.length}.`);
lineas.push('');

for (const [area, titulo] of Object.entries(AREAS)) {
  const filas = despues.filas.filter((f) => f.area === area);
  if (!filas.length) continue;
  lineas.push(`#### ${titulo}`, '', '| ID | Prueba | Esperado | Antes | Después | Evidencia (después) |', '|---|---|---|---|---|---|');
  for (const f of filas) {
    const a = porId.get(f.id);
    const antesTxt = a ? icono[a.estado] : '— (prueba nueva)';
    const evidencia = a && a.estado === 'FALLA' && f.estado === 'PASA' ? `Antes: ${a.detalle}` : f.detalle;
    lineas.push(`| ${f.id} | ${celda(f.titulo)} | ${celda(f.esperado)} | ${antesTxt} | ${icono[f.estado]} | ${celda(evidencia).slice(0, 220)} |`);
  }
  lineas.push('');
}

const doc = readFileSync(docPath, 'utf8');
const nl = doc.includes('\r\n') ? '\r\n' : '\n';
const inicio = '<!-- RESULTADOS:INICIO -->';
const fin = '<!-- RESULTADOS:FIN -->';
const i = doc.indexOf(inicio);
const j = doc.indexOf(fin);
if (i < 0 || j < i) {
  console.error(`Faltan las marcas ${inicio} y ${fin} en ${docPath}`);
  process.exit(2);
}
writeFileSync(docPath, doc.slice(0, i + inicio.length) + nl + nl + lineas.join(nl) + nl + doc.slice(j));
console.log(`Tabla escrita en ${docPath}: ${despues.filas.length} pruebas`);
