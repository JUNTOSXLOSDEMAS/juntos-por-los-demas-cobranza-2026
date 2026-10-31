# Pendientes y preguntas para la fundación

Cosas que el sistema no puede decidir solo. Ninguna bloquea el uso, pero conviene resolverlas en la capacitación.

## Precios y servicios

1. **Natación grupal 2x:** en la lista de precios 2026, el horario B cuesta **$1,295** y el A **$1,210** (el más tarde cuesta más). El sistema aplicó los precios tal como dice el Excel. ¿Es correcto?
2. **Inscripción de $400:** se cobra en Natación individual y grupal. ¿Cubre también **Natación especial**? Hoy Natación especial usa la inscripción general.
3. **Fisioterapia a domicilio:** el catálogo en la base tiene **$500** por sesión y la lista de precios 2026 dice **$935**. El cambio **no se aplicó solo** (es un servicio de pago único) y se hace a mano en Configuración → Catálogo de Tarifas, si la fundación lo confirma. Solo afecta a cobros nuevos.
4. **EMT:** la lista de precios dice "20 sesiones" pero en el sistema está como mensualidad. ¿Debe ser un paquete de pago único?
5. **Paquetes "convenio" de Fisioterapia** ($2,400 y $4,800): cualquier persona de recepción los puede elegir. El catálogo no distingue a quién le corresponde el convenio. ¿Debe restringirse a administración?

## Bajas y reportes

6. **Motivos de baja:** la lista del cronograma tiene "Complicación por distancia". Las bajas anteriores con "Cambio de ciudad o domicilio" se siguen contando por separado. ¿Se juntan en un solo motivo?
7. **Mes en que se factura:** la columna muestra el pago **más reciente** del paciente. Si paga una inscripción o un cargo extra después de la mensualidad, la celda muestra y edita ese pago. ¿Debe mostrar siempre el de la mensualidad?
8. **Transferencias de padrinos:** los donativos de padrinos por transferencia se registran como confirmados y no pasan por la cola de Conciliación. Hoy ninguna pantalla los captura, pero ¿deben pasar por conciliación cuando se agregue?

## Zona horaria

9. El sistema usa la hora de la Ciudad de México (UTC-6); Todos Santos va una hora atrás. Entre las 23:00 y las 24:00 locales, un cobro cuenta como del día (y mes) siguiente. Ver [zona-horaria.md](zona-horaria.md). ¿Se quiere cambiar?

## Operación

10. **Dos administradores:** conviene tener al menos dos cuentas de administrador, por si una se bloquea o se olvida la contraseña.
11. **Despliegue:** el 31 de octubre Vercel bloqueaba los despliegues porque el usuario de GitHub con el que se publican los cambios no estaba ligado a la cuenta de Vercel. Ya se resolvió y los cambios se publican solos. Si algún día vuelve a aparecer el aviso "Deployment was blocked" en GitHub, lo fusionado no llega a producción hasta revisarlo con quien administra Vercel.
12. **Respaldos:** confirmar la frecuencia de los respaldos de Supabase y quién los revisa.
13. **Vista en celular:** hoy las tablas se deslizan hacia los lados en el teléfono. Si la recepción va a cobrar desde el celular, vale la pena una vista de tarjetas.
