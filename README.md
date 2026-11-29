# BarberOS

Plataforma SaaS multiempresa para barberías: reservas, punto de venta, caja, gastos, comisiones, clientes e inventario.

Monorepo con pnpm:

| Paquete           | Qué es                                          |
| ----------------- | ----------------------------------------------- |
| `apps/api`        | Express + Prisma + PostgreSQL 16                |
| `apps/web`        | React 18 + Vite + Tailwind v4 + TanStack Query  |
| `packages/shared` | Esquemas Zod, enums y formateadores compartidos |

## Requisitos

- Node.js 20 o superior
- pnpm 9 (`npm i -g pnpm@9`)
- PostgreSQL 16: un proyecto de Supabase (recomendado) o Docker Desktop

## Instalación

```bash
pnpm install
cp .env.example .env          # pega tus URLs de Supabase y cambia los tres secretos
pnpm db:migrate               # aplica migraciones
pnpm db:seed                  # carga la barbería demo
pnpm dev                      # API en :4000, web en :5173
```

Abre http://localhost:5173.

Con Docker en vez de Supabase: usa las URLs comentadas en `.env.example` y corre `pnpm db:up` antes de migrar.

### Supabase

1. Project Settings > Database > Connection string > **Session pooler**. Es IPv4 y sirve para la API y las migraciones.
2. Usa esa URL en `DATABASE_URL` y `DIRECT_URL`; en `TEST_DATABASE_URL` la misma con `?schema=test`.
3. La migración activa la extensión `btree_gist` (Supabase la permite) para impedir citas solapadas.

## Usuarios demo

Contraseña de todos: `Barberos2026!`

| Rol         | Correo             |
| ----------- | ------------------ |
| Propietario | marvin@lacuadra.hn |
| Barbero     | kevin@lacuadra.hn  |
| Barbero     | oscar@lacuadra.hn  |

Página pública de reservas: http://localhost:5173/b/la-cuadra

## Variables de entorno

Todas se validan con Zod al arrancar; si falta una, la API no inicia y dice cuál.

| Variable                                                         | Uso                                                   |
| ---------------------------------------------------------------- | ----------------------------------------------------- |
| `DATABASE_URL`                                                   | Conexión a PostgreSQL                                 |
| `TEST_DATABASE_URL`                                              | Base desechable para pruebas de integración           |
| `PORT`                                                           | Puerto de la API (4000)                               |
| `CORS_ORIGIN`                                                    | Orígenes permitidos, separados por coma               |
| `APP_URL`                                                        | URL pública del frontend, para enlaces en correos     |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `BOOKING_LINK_SECRET` | Secretos, mínimo 32 caracteres                        |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`  | Correo (Mailpit en desarrollo: http://localhost:8025) |
| `REMINDERS_ENABLED`                                              | Activa los recordatorios programados                  |

## Scripts

| Comando                                 | Qué hace                                               |
| --------------------------------------- | ------------------------------------------------------ |
| `pnpm dev`                              | API y web en modo desarrollo                           |
| `pnpm build`                            | Compila todo                                           |
| `pnpm lint`                             | ESLint en el monorepo                                  |
| `pnpm typecheck`                        | TypeScript estricto en cada paquete                    |
| `pnpm test`                             | Unitarias + integración (requiere `TEST_DATABASE_URL`) |
| `pnpm --filter @barberos/api test:unit` | Solo unitarias, sin base de datos                      |
| `pnpm db:migrate` / `db:seed`           | Migraciones y datos demo                               |

Las pruebas de integración usan el esquema `test` de la misma base; se migra solo al correr `pnpm test`.

## Qué incluye

**Propietario**

- **Inicio:** ventas de hoy y del mes (comparadas con el mismo tramo del mes anterior), citas por estado, ingresos de 30 días, próximas citas, estado de la caja y stock bajo.
- **Agenda:** vista del día por barbero; crear, reprogramar, cancelar, confirmar y marcar inasistencia.
- **Punto de venta:** servicios y productos en una venta, barbero por línea, descuento, propina, pago dividido y ticket imprimible.
- **Ventas:** listado diario y anulación con reverso enlazado.
- **Caja:** apertura, movimientos, cierre con conteo e historial.
- **Reportes:** resultado del periodo (utilidad estimada), ventas por día, formas de pago, gastos por categoría, desempeño por barbero, servicios y productos más vendidos, citas e inasistencias. Se pueden imprimir.
- **Gastos, comisiones, clientes, servicios, productos, equipo y configuración.**

**Barbero:** su agenda, sus citas del día y sus comisiones.

**Cliente:** página pública `/b/:slug`, reserva sin cuenta y enlace para cancelar o reprogramar.

## Recordatorios

La API revisa cada 10 minutos las citas de las próximas 24 horas y envía un recordatorio por correo a los clientes que dejaron correo. Cada cita recibe uno solo (se marca antes de enviar) y vuelve a recibirlo si se reprograma. Las reservas hechas con menos de 3 horas de anticipación no se recuerdan, porque acaban de recibir la confirmación. Se desactiva con `REMINDERS_ENABLED=false`.

En desarrollo los correos llegan a Mailpit (`pnpm db:up` lo levanta con Docker, en http://localhost:8025). Sin servidor SMTP la app funciona igual y solo deja el error en el log.

## Estructura

```
apps/api/src
  modules/       un módulo por dominio (auth, agenda, sales, caja, reports, reminders…)
  middleware/    auth y roles, CSRF, límite de peticiones, errores
  lib/           prisma, hora de America/Tegucigalpa, tokens, correo
apps/api/prisma  esquema, migraciones (con restricciones SQL propias) y seed
apps/api/test    unitarias (disponibilidad, comisiones) e integración (aislamiento,
                 roles, concurrencia, cobro atómico, anulación, reportes, recordatorios)
apps/web/src
  features/      una carpeta por pantalla, cada una se carga por separado
  components/    UI base (botón, diálogo, campos, gráfica)
packages/shared  esquemas Zod, enums y formato de moneda y fecha
```

## Seguridad multiempresa

Cada consulta se filtra por el `barberiaId` de la sesión, nunca por uno que mande el navegador. Los roles se validan en la API en cada ruta; la interfaz solo oculta botones. Las pruebas de integración comprueban que una barbería no ve ni modifica datos de otra, que un barbero no entra a rutas del propietario, que de dos reservas simultáneas al mismo horario solo una gana y que cobrar y anular son atómicos.

## Decisiones

Ver [docs/decisiones.md](docs/decisiones.md).
