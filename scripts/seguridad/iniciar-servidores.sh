#!/bin/bash
# Levanta dos servidores de PRODUCCION locales para las pruebas de seguridad (pentest.mjs):
#   3200: normal (DEMO_MODE=false)      3201: con DEMO_MODE=true, para comprobar que produccion lo ignora
# Se conectan a la base desechable cobranza_pentest en localhost, nunca a la real.
# Uso (desde la raiz del proyecto, despues de `npm run build` y de `pentest.mjs preparar`):
#   bash scripts/seguridad/iniciar-servidores.sh <carpeta-salida>
set -e
SAL="$1"
[ -f "$SAL/entorno.env" ] || { echo "Falta $SAL/entorno.env: corre primero pentest.mjs preparar"; exit 1; }

for p in 3200 3201; do
  if netstat -ano 2>/dev/null | grep -q ":$p .*LISTENING"; then
    echo "El puerto $p ya esta ocupado: no se arranca (no se detiene nada ajeno)"; exit 1
  fi
done

set -a; . "$SAL/entorno.env"; set +a
unset AUTH_URL NEXTAUTH_URL
export DATABASE_URL="postgresql://postgres@localhost:5432/cobranza_pentest"
export DIRECT_URL="$DATABASE_URL" AUTH_TRUST_HOST=true NODE_ENV=production

(DEMO_MODE=false nohup npx next start -p 3200 > "$SAL/servidor-3200.log" 2>&1 &)
(DEMO_MODE=true nohup npx next start -p 3201 > "$SAL/servidor-3201.log" 2>&1 &)
sleep 7
curl -s -o /dev/null -w "3200:%{http_code} " http://localhost:3200/api/auth/csrf
curl -s -o /dev/null -w "3201:%{http_code}\n" http://localhost:3201/api/auth/csrf
