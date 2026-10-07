import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';
import readline from 'node:readline';

// Crea (o actualiza) un usuario ADMIN pidiendo los datos en la terminal,
// para que ninguna contrasena quede escrita en un archivo.
// Uso: npx tsx prisma/create-admin.ts

const prisma = new PrismaClient();

function ask(question: string, hidden = false): Promise<string> {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      // Oculta lo que se escribe reemplazando la salida por nada
      const write = (rl as unknown as { _writeToOutput: (s: string) => void });
      write._writeToOutput = (s: string) => {
        if (s.includes(question)) process.stdout.write(s);
      };
    }
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write('\n');
      resolve(answer.trim());
    });
  });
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

  await prisma.user.upsert({
    where: { username },
    update: { name, passwordHash, role: 'ADMIN', isActive: true },
    create: { name, username, passwordHash, role: 'ADMIN', isActive: true },
  });

  console.log(`Administrador "${username}" listo.`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
