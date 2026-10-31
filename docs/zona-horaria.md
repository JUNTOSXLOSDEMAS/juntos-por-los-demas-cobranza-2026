# Zona horaria: Ciudad de México y Todos Santos

## Qué hace hoy el sistema

Todo lo que depende de "qué día o qué mes es" (el color de pago, la mora, el mes de facturación, los límites de cada mes en los reportes y la generación de mensualidades) usa la hora de la **Ciudad de México**, que es **UTC-6 todo el año** (desde 2022 no hay horario de verano).

Todos Santos, BCS, está en la zona del **Pacífico (Mazatlán, UTC-7)**: su reloj va **una hora atrás** de la Ciudad de México.

## Cuándo se nota

Solo entre las **23:00 y las 24:00 hora de Todos Santos** (que ya son las 00:00 a 01:00 en la Ciudad de México). Lo que se cobre o consulte en esa hora cuenta como del **día siguiente**, y si es el último día del mes, como del **mes siguiente**.

Ejemplo: un cobro el **31 de octubre a las 23:30 en Todos Santos** se guarda con la fecha del 1 de noviembre (00:30 en la Ciudad de México). Para el sistema:

- el pago es de **noviembre**: sale en el reporte de Ingresos de noviembre y su "mes en que se factura" es noviembre (se puede cambiar a mano);
- si fuera una mensualidad con fecha límite, el conteo de días hábiles y la mora se calculan con el día de la Ciudad de México.

Fuera de esa hora nada cambia. Si el centro atiende de día, el efecto es **muy poco frecuente**.

## Dónde está en el código

| Qué | Dónde |
|---|---|
| Desfase de 6 horas para los límites de mes (consultas a la base) | `MEXICO_OFFSET_MS` en [src/lib/utils/financial-rules.ts](../src/lib/utils/financial-rules.ts) |
| `mexicoMonthRange`, `mexicoYearMonth` | mismo archivo |
| Hora local para el día del mes y los días hábiles | `toMexicoTime` y `nowInMexico` (usan la zona `America/Mexico_City`), mismo archivo |
| Mes de facturación por defecto | `currentMexicoMonth` en [src/lib/reports/params.ts](../src/lib/reports/params.ts) |
| Hora de las pantallas (hoja del CRM, usuarios bloqueados) | se muestra con `timeZone: 'America/Mexico_City'` |
| Cron de mensualidades | [vercel.json](../vercel.json): día 1 a las 7:00 UTC |
| Pruebas que fijan este comportamiento | [src/lib/utils/financial-rules.test.ts](../src/lib/utils/financial-rules.test.ts), [src/lib/reports/params.test.ts](../src/lib/reports/params.test.ts) |

## Propuesta (no aplicada)

Pasar todo a `America/Mazatlan` (UTC-7). Hay que tocar **a la vez**:

1. `MEXICO_OFFSET_MS` pasa de 6 a 7 horas, y los dos usos de `America/Mexico_City` pasan a `America/Mazatlan`.
2. Las pruebas de hora de México cambian a UTC-7 (fallarán a propósito hasta que se actualicen: es su función).
3. **Los datos históricos:** un pago hecho entre las 23:00 y las 24:00 de Todos Santos cambiaría de mes en los reportes. Conviene revisar los pagos de los últimos días de cada mes antes de cambiar.
4. El cron del día 1 a las 7:00 UTC queda a las 00:00 en Todos Santos (UTC-7): conviene dejarlo a las 8:00 UTC para que corra después de la medianoche local.

Se recomienda hacerlo con la fundación, con un respaldo reciente, y **a principios de un mes**, para que no haya pagos del cierre en juego. Si se decide, es un cambio pequeño con pruebas que lo respaldan.
