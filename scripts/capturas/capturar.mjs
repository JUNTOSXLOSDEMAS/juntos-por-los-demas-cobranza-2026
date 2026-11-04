// Capturas de pantalla para la guia de uso, tomadas recorriendo los casos de practica de punta a punta.
// Hace cobros y altas de verdad, asi que SOLO corre contra un servidor local con la base de la guia
// (prisma/capacitacion.ts cargado). Antes de cada corrida completa, vuelve a cargar los casos.
//
//   node scripts/capturas/capturar.mjs --base http://localhost:3200 --usuarios <entorno.json> --salida <carpeta>
//        [--solo escena,escena] [--medida escritorio|tablet|celular]
//
// entorno.json: { "direccion": {"password": …}, "recepcion": {…}, "contabilidad": {…} } (usuarios de la base local)

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launchChrome, Page } from './cdp.mjs';
import { SCENES } from './escenas.mjs';

const argv = process.argv.slice(2);
const opt = (name, def) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : def; };
const base = (opt('base') ?? '').replace(/\/$/, '');
const salida = opt('salida');
const usuariosPath = opt('usuarios');
const solo = opt('solo')?.split(',');
const confirmoLocal = argv.includes('--base-desechable');
const medidaFiltro = opt('medida');

if (!base || !salida || !usuariosPath) {
  console.error('Uso: capturar.mjs --base http://localhost:3200 --usuarios <entorno.json> --salida <carpeta> [--solo a,b] [--medida escritorio]');
  process.exit(2);
}
if (!['localhost', '127.0.0.1'].includes(new URL(base).hostname)) {
  console.error('ABORTADO: las capturas hacen cobros de verdad; solo corren contra un servidor local.');
  process.exit(2);
}
// que el servidor sea local no basta: puede estar conectado a la base real (.env.local). Hay que decir, con
// esta bandera, que su base es la desechable de la guia; y ademas se revisa que no traiga pacientes reales.
if (!confirmoLocal) {
  console.error('ABORTADO: agrega --base-desechable para confirmar que el servidor usa la base local de la guia (no la real).');
  process.exit(2);
}

const MEDIDAS = {
  escritorio: { width: 1440, height: 900, mobile: false },
  tablet: { width: 820, height: 1180, mobile: true },
  celular: { width: 390, height: 844, mobile: true },
};

const usuarios = JSON.parse(readFileSync(usuariosPath, 'utf8'));

async function login(username) {
  const password = usuarios[username]?.password;
  if (!password) throw new Error(`No hay contraseña para ${username} en ${usuariosPath}`);
  const rCsrf = await fetch(`${base}/api/auth/csrf`);
  const { csrfToken } = await rCsrf.json();
  const csrfCookie = rCsrf.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  const res = await fetch(`${base}/api/auth/callback/credentials`, {
    method: 'POST', redirect: 'manual',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: csrfCookie },
    body: new URLSearchParams({ csrfToken, username, password, callbackUrl: `${base}/` }),
  });
  const cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).filter((c) => /session-token/.test(c)).join('; ');
  if (!cookie) throw new Error(`No se pudo iniciar sesión como ${username}`);
  return cookie;
}

// la base desechable solo trae pacientes MOCK-, CAP- y PRUEBA; si aparece cualquier otro folio, se detiene
{
  const cookie = await login('recepcion');
  const res = await fetch(`${base}/dashboard/pacientes`, { headers: { Cookie: cookie } });
  const html = await res.text();
  const folios = [...new Set([...html.matchAll(/\b([A-Z]{2,5})-\d{3,4}\b/g)].map((m) => m[1]))];
  const ajenos = folios.filter((f) => !['MOCK', 'CAP', 'MOCK2'].includes(f));
  if (ajenos.length) {
    console.error(`ABORTADO: el servidor muestra folios que no son de la base de la guia (${ajenos.join(', ')}): parece una base con pacientes reales.`);
    process.exit(2);
  }
}

const { cdp, close } = await launchChrome({ chrome: opt('chrome') });
const page = new Page(cdp, base);
await page.init();

const manifest = [];
const sessions = {};
let errores = 0;

// contexto que reciben las escenas
const ctx = {
  page,
  async as(username) {
    sessions[username] ??= await login(username);
    await page.setCookie(sessions[username]);
  },
  async anonymous() {
    await cdp.send('Network.clearBrowserCookies');
  },
  async shot(name, title) {
    const file = join(salida, ctx.medida, `${name}.png`);
    writeFileSync(file, await page.screenshot());
    manifest.push({ medida: ctx.medida, name, title, file });
    await page.clearHighlights();
    console.log(`  ✓ ${ctx.medida}/${name}  ${title}`);
  },
  usuarios,
};

try {
  for (const [medida, size] of Object.entries(MEDIDAS)) {
    if (medidaFiltro && medidaFiltro !== medida) continue;
    const scenes = SCENES.filter((s) => s.medidas.includes(medida) && (!solo || solo.includes(s.id)));
    if (!scenes.length) continue;
    mkdirSync(join(salida, medida), { recursive: true });
    ctx.medida = medida;
    await page.viewport(size.width, size.height, size.mobile);
    console.log(`\n== ${medida} (${size.width}x${size.height})`);
    for (const scene of scenes) {
      console.log(`- ${scene.id}: ${scene.titulo}`);
      try {
        await scene.run(ctx, medida);
      } catch (e) {
        errores++;
        console.log(`  ✗ ${e.message}`);
        const file = join(salida, medida, `ERROR-${scene.id}.png`);
        writeFileSync(file, await page.screenshot());
        console.log(`    (captura del error: ${file})`);
        await page.pressEscape().catch(() => {});
      }
    }
  }
} finally {
  writeFileSync(join(salida, 'manifiesto.json'), JSON.stringify(manifest, null, 2));
  await close();
}

console.log(`\n${manifest.length} capturas, ${errores} escena(s) con error. Manifiesto: ${join(salida, 'manifiesto.json')}`);
process.exitCode = errores ? 1 : 0;
