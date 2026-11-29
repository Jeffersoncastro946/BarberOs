# Decisiones de arquitectura

Registro de decisiones tomadas donde el brief era ambiguo. Cada entrada: qué se decidió y por qué.

## Fase 1: Base

### Nombres de modelos en español, campos en inglés

Los modelos conservan los nombres del brief (`Barberia`, `Cita`, `Venta`…) y los campos que el brief nombra (`barberiaId`, `estadoSuscripcion`, `deletedAt`). El resto del código y los campos van en inglés. Así el esquema se puede contrastar 1:1 con el plan de negocios sin romper la convención "código en inglés".

### Un barbero es una `Membresia` con rol BARBER

No hay tabla `Barbero`. Horarios, citas, ventas y comisiones referencian `Membresia.id`. Un mismo usuario puede trabajar en varias barberías con roles distintos sin duplicar cuentas.

### Doble reserva bloqueada en PostgreSQL

Restricción `EXCLUDE USING gist` sobre `(barberId, tsrange(startsAt, endsAt))` para citas en PENDING, CONFIRMED o COMPLETED. Dos inserciones concurrentes del mismo espacio: una falla con `23P01` y la API responde 409. No depende de niveles de aislamiento ni de validaciones en código. Vive en la migración SQL inicial porque Prisma no puede expresarla.

### Una sola caja abierta por barbería

Índice único parcial `("barberiaId") WHERE status = 'OPEN'`. Abrir dos cajas a la vez es imposible incluso con dos pestañas.

### Sesión: access JWT de 15 min + refresh opaco de 30 días con rotación

- Access token en cookie `bos_at` (httpOnly, sameSite=lax, secure en producción).
- Refresh token aleatorio en cookie `bos_rt` limitada a `/api/auth`. En BD solo se guarda su HMAC-SHA256.
- Cada refresh revoca el anterior. Si llega un refresh ya revocado, se asume robo y se revocan todas las sesiones del usuario.
- La membresía se verifica en BD en cada petición: desactivar un barbero le quita el acceso al instante.

### Protección CSRF

`sameSite=lax` más la exigencia de `Content-Type: application/json` en toda petición que modifica datos. Un formulario HTML de otro sitio no puede enviar JSON sin preflight CORS.

### En desarrollo, el frontend usa proxy de Vite hacia la API

Mismo origen en desarrollo: las cookies funcionan sin configurar dominios cruzados. En producción se recomienda servir API y web bajo el mismo dominio (por ejemplo `/api` detrás del mismo proxy).

### Login con varias barberías

Si un usuario tiene varias membresías activas, entra a la de mayor rol (OWNER > BARBER > CLIENT) y luego a la más antigua. El selector de barbería queda fuera del MVP.

### Rol CLIENT

El cliente reserva sin cuenta desde `/b/:slug` y gestiona su cita con el enlace firmado del correo. El rol existe en el esquema para crecer, pero el MVP no exige que el cliente se registre.

### Comisiones

- Base de la comisión = total de la línea menos su parte proporcional del descuento de la venta.
- La propina no genera comisión; se reporta aparte y es íntegra del barbero.
- Excepción por servicio > regla general del barbero. Productos usan `productPercent` de la regla general (si es nulo, no hay comisión por producto).
- La comisión nunca supera el monto de la línea. Redondeo a centavos, mitad hacia arriba.
- Cada comisión guarda una copia de la regla aplicada (`ruleSnapshot`).

### Anulación de ventas

La venta original pasa a `VOIDED` y se crea una venta `REVERSAL` enlazada (`reversalOfId`) que documenta la reversa de caja, comisión y stock. Las ventas cobradas nunca se editan.

### Correlativo de ventas

Contador `ventaSeq` en `Barberia`, incrementado dentro de la misma transacción del cobro. Único por `(barberiaId, number)`.

### Horarios en minutos desde medianoche, hora local

`HorarioBarbero` y el horario general guardan minutos (0 a 1440) en hora de Tegucigalpa. Las citas guardan instantes UTC. Honduras no usa horario de verano, pero la conversión pasa por `date-fns-tz` para no depender de eso.

### Un descanso por día

`HorarioBarbero` admite un descanso por día (`breakStartMin`, `breakEndMin`). Cubre el almuerzo, que es el caso real.

### Íconos

El brief pide `lucide-react` explícitamente; se usa esa familia en toda la app con `strokeWidth` 1.75.

### Dirección visual

Neutros fríos más un solo acento naranja quemado (`#c2410c` claro, `#ee6a32` oscuro), usado solo para la acción principal, el estado activo y el foco. Geist y Geist Mono auto-hospedadas; todo monto en lempiras usa mono con cifras tabulares. Radios: 6 px en controles, 10 px en paneles. Modo claro y oscuro según el sistema.

### Supabase como base de datos

Se usa el **Session pooler** de Supabase (IPv4, puerto 5432) tanto para la API como para migraciones: la conexión directa de Supabase es solo IPv6 y el Transaction pooler no soporta sentencias preparadas de Prisma sin ajustes. `directUrl` queda declarado en el esquema por si luego se cambia a Transaction pooler. `pnpm db:migrate` usa `prisma migrate deploy` (no necesita base sombra); `db:migrate:dev` queda para crear migraciones nuevas.

### Pruebas de integración en un esquema aparte

Supabase da una sola base por proyecto, así que las pruebas usan el esquema `test` de la misma base (`?schema=test`). Nunca tocan `public`. Cada archivo de prueba crea sus propias barberías con identificadores aleatorios, por lo que no hace falta vaciar tablas entre corridas.

## Fase 2: Operación

### Disponibilidad

- Intervalos de 15 minutos alineados desde medianoche. Una hora se ofrece si el servicio completo cabe dentro del turno del barbero **y** del horario general de la barbería, sin tocar su descanso ni sus citas activas (PENDING, CONFIRMED, COMPLETED).
- Anticipación mínima de 30 minutos para reservas públicas; el calendario se abre 45 días hacia adelante.
- Solo los miembros con rol BARBER atienden. Si el propietario también corta, se le crea una membresía de barbero con otro correo.
- "Cualquiera" asigna al barbero libre con menos citas ese día, para repartir el trabajo.
- La disponibilidad se recalcula en el backend al reservar; la restricción de la base de datos es la última palabra si dos personas llegan a la vez.

### Clientes desde la reserva pública

Se identifica al cliente por teléfono (solo dígitos) y, si no hay coincidencia, por correo. Si existe, se actualiza su nombre; si no, se crea. El correo es opcional porque en Honduras el canal principal es WhatsApp; sin correo, la pantalla de confirmación muestra el enlace para gestionar la cita.

### Enlace para cancelar o reprogramar

JWT firmado con `BOOKING_LINK_SECRET`, audiencia `booking-link`, 60 días de vida, con la versión `linkVersion` de la cita. Reprogramar incrementa la versión y deja inválido el enlace anterior (el correo nuevo trae el vigente). Cancelar no lo invalida, para que el cliente vea "Cancelada". Ambas acciones respetan las horas mínimas de la política.

### Correo

Envío sin bloquear: si el SMTP falla, la reserva igual se guarda y el error queda en el log. En pruebas no se envía nada.

### Alta de barberos

El propietario crea la cuenta del barbero con una contraseña inicial. Arranca con el horario general de la barbería y una regla de comisión por porcentaje. Si el correo ya existe en BarberOS se rechaza (vincular cuentas existentes queda fuera del MVP).

### Catálogo

Servicios y productos se eliminan de forma lógica (`deletedAt`). El ajuste de stock es relativo (entrada o salida) y la base de datos impide que quede negativo. Los barberos ven el catálogo activo pero no el costo de los productos.

## Fase 3: operación diaria

### Cobro atómico

Una venta se registra en una sola transacción: venta, líneas, pagos, comisiones, descuento de stock, movimiento de caja y cierre de la cita. Si un paso falla (stock insuficiente, pagos que no suman el total, caja cerrada con pago en efectivo) no queda nada guardado, ni siquiera el correlativo. Los precios siempre los pone el servidor; el servicio de una cita se cobra al precio con que se reservó aunque el catálogo haya cambiado.

### Descuento y propina

El descuento se reparte entre las líneas en proporción a su monto (con el residuo en la última) y la comisión se calcula sobre el monto ya descontado. La propina no genera comisión y no se reparte entre barberos en el MVP.

### Anulación

Las ventas no se editan. Anular marca la venta como anulada y crea una venta de reverso enlazada con montos negativos (sin pagos ni líneas propias). Se devuelve el efectivo desde la caja abierta, se anulan las comisiones, vuelve el stock y la cita queda otra vez por cobrar. No se puede anular si la comisión ya se le pagó al barbero.

### Caja

Una sola caja abierta por barbería (índice único parcial). Esperado = fondo inicial + entradas − salidas en efectivo. Solo el efectivo pasa por la caja; tarjeta y transferencia no. Los gastos en efectivo exigen caja abierta y se descuentan de ella; eliminar un gasto con su caja ya cerrada no se permite, para no alterar un cierre.

### Comisiones

Lo pendiente se muestra a la fecha (lo que se debe hoy); generado y pagado siguen el mes elegido. Pagar marca como pagadas las comisiones pendientes hasta hoy; no mueve la caja, porque el pago al barbero puede ser por transferencia (si es en efectivo se registra como movimiento manual).

### Agenda del personal

El propietario agenda sin la anticipación mínima de la reserva pública. Marcar inasistencia solo se permite cuando ya pasó la hora; deshacerla puede chocar con una cita nueva en ese espacio y la base de datos lo decide. El barbero solo ve y opera su propia columna; el backend fuerza su `barberId`.

### Sesión ante fallas de red

Si el servidor no responde al validar la sesión, la app reintenta y muestra "No pudimos conectar" en lugar de mandar al inicio de sesión. Solo un 401 cierra la sesión.

## Fase 4: cierre

### Qué cuenta como ingreso

Dashboard y reportes cuentan solo ventas válidas: tipo venta y estado pagada, por fecha de cobro. Una venta anulada sale de todas las cifras aunque se haya anulado otro día; así ingresos, formas de pago y rankings siempre cuadran entre sí. La lista diaria de Ventas, en cambio, muestra el neto del día con reversos incluidos, porque ahí se concilia la caja.

### Utilidad estimada

Ventas − propinas − comisiones − costo de productos vendidos − gastos. Las propinas se restan porque son del barbero. El costo de productos usa el costo actual del catálogo (las líneas de venta no guardan el costo en el MVP); si el costo cambia, el reporte de meses anteriores cambia con él. Por eso se llama "estimada".

### Comparación mensual

El mes en curso se compara con el mismo tramo del mes anterior (del 1 al mismo día), no con el mes completo, para que el porcentaje no salga siempre negativo a mitad de mes.

### Recordatorios

node-cron cada 10 minutos dentro del proceso de la API. Cada cita se reclama con una actualización condicional antes de enviar, así dos ejecuciones o dos instancias no mandan doble correo. La marca se guarda aunque se omita el envío (reserva hecha con menos de 3 h), para no reevaluar la cita cada 10 minutos. Con varias instancias en producción conviene dejar el cron en una sola (`REMINDERS_ENABLED=false` en las demás).

### Carga por pantalla

Cada pantalla es un bloque aparte que se descarga la primera vez que se visita (rutas `lazy` de React Router). El paquete inicial quedó en unos 400 kB y desapareció la advertencia de tamaño del build.

### Periodo máximo de reportes

Un año, para que una consulta no recorra toda la historia de la barbería.
