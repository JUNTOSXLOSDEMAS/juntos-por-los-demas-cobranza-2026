import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';
import readline from 'node:readline';
import { randomUUID } from 'node:crypto';

// Crea (o actualiza) un usuario de Sistemas (administra la configuracion y las cuentas; no cobra)
// pidiendo los datos en la terminal,
// para que ninguna contrasena quede escrita en un archivo.
// Uso: npx tsx prisma/create-admin.ts
// Con --sql no se conecta a la base: imprime el INSERT para pegarlo en el SQL Editor de Supabase.
// Uso: npx tsx prisma/create-admin.ts --sql

const sqlOnly = process.argv.includes('--sql');
const prisma = sqlOnly ? null : new PrismaClient();

const sqlText = (value: string) => `'${value.replace(/'/g, "''")}'`;

// una sola interfaz de lectura para todas las preguntas; asi tambien funciona si la entrada no es una terminal
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const lines = rl[Symbol.asyncIterator]();
let muted = false;
(rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s: string) => {
  if (!muted) process.stdout.write(s);
};

async function ask(question: string, hidden = false): Promise<string> {
  process.stdout.write(question);
  // la contrasena no se muestra al escribirla (solo si hay una terminal de verdad)
  muted = hidden && !!process.stdin.isTTY;
  const { value } = await lines.next();
  if (muted) process.stdout.write('\n');
  muted = false;
  return String(value ?? '').trim();
}

async function main() {
  const name = await ask('Nombre para mostrar: ');
  const username = await ask('Usuario (para iniciar sesion): ');
  const password = await ask('Contrasena (min. 10 caracteres): ', true);
  const confirm = await ask('Repite la contrasena: ', true);

  if (!name || !username) throw new Error('Nombre y usuario son obligatorios.');
  if (password.length < 10) throw new Error('La contrasena debe tener al menos 10 caracteres.');
  if (password !== confirm) throw new Error('Las contrasenas no coinciden.');

  const passwordHash = await bcrypt.hash(password, 10);

  if (!prisma) {
    console.log('\n-- Pega esto en el SQL Editor de Supabase y ejecutalo:\n');
    console.log(
      `INSERT INTO "User" ("id", "name", "username", "passwordHash", "role", "isActive")\n` +
      `VALUES (${sqlText(randomUUID())}, ${sqlText(name)}, ${sqlText(username)}, ${sqlText(passwordHash)}, 'SISTEMAS', true)\n` +
      `ON CONFLICT ("username") DO UPDATE SET "name" = EXCLUDED."name", ` +
      `"passwordHash" = EXCLUDED."passwordHash", "role" = 'SISTEMAS', "isActive" = true;`
    );
    return;
  }

  await prisma.user.upsert({
    where: { username },
    update: { name, passwordHash, role: 'SISTEMAS', isActive: true },
    create: { name, username, passwordHash, role: 'SISTEMAS', isActive: true },
  });

  console.log(`Usuario de Sistemas "${username}" listo. Desde Configuración crea las cuentas de los demás roles.`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(async () => {
    rl.close();
    await prisma?.$disconnect();
  });
