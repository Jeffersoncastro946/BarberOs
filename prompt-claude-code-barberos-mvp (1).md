## Rol y objetivo

Actúa como arquitecto y desarrollador full-stack senior. Construye un MVP funcional, limpio y listo para probar de **BarberOS**: una plataforma SaaS multiempresa para barberías (reservaciones, punto de venta, caja, gastos, comisiones, clientes e inventario).

Trabaja de forma modular. Al terminar cada módulo: ejecuta lint y typecheck, corrige errores y resume lo hecho antes de continuar. No dejes TODOs, mocks permanentes ni código roto.

Si hay una decisión ambigua, elige la opción más simple y robusta, anótala en `docs/decisiones.md` y continúa sin detenerte a preguntar.

## Contexto

- Idioma de la interfaz: español (Honduras). Código, variables y commits en inglés.
- Moneda: lempiras (HNL, "L"). Zona horaria: America/Tegucigalpa. Formato de fecha dd/MM/yyyy, hora 12 h.
- Enfoque: mobile-first para la reserva pública; escritorio y tableta para administración y POS.

## Stack tecnológico

**Monorepo:** pnpm workspaces → `apps/web`, `apps/api`, `packages/shared` (tipos y esquemas Zod).

**Frontend**

- React 18 + Vite + TypeScript (strict)
- React Router v6
- TanStack Query + React Hook Form + Zod
- Tailwind CSS + shadcn/ui + lucide-react
- Zustand (estado global mínimo)
- FullCalendar o vista de agenda adaptada con date-fns
- Recharts (gráficas básicas del dashboard)
- Sonner (notificaciones toast)

**Backend**

- Node.js 20 LTS + Express + TypeScript (strict)
- Prisma ORM + PostgreSQL 16 (Neon o Supabase)
- Zod para validación de entradas (body, query y params)
- Autenticación: JWT en cookies `httpOnly`, `secure`, `sameSite=lax`; argon2 para contraseñas
- helmet, cors (origen configurable), express-rate-limit, cookie-parser, compression
- Comprobantes: impresión nativa del navegador (`window.print()`) con CSS `@media print`, sin librerías de PDF en backend
- Correo: nodemailer (en desarrollo, Mailpit)
- Tareas programadas: node-cron (recordatorios de citas)

**Calidad y pruebas**

- Vitest para pruebas unitarias críticas.
- Supertest para pruebas de integración de la API.
- ESLint + Prettier.
- Sin Playwright ni E2E en esta fase.

**Infraestructura**

- Docker Compose local solo para base de datos y Mailpit (opcional si se usan servicios cloud).
- Variables de entorno validadas con Zod al arrancar y `.env.example` completo.
- `README.md` con instalación, variables, scripts y usuarios demo.

## Arquitectura multiempresa (regla central)

- Cada fila de negocio lleva `barberiaId`.
- Un middleware resuelve la barbería del usuario autenticado y **toda consulta se filtra por `barberiaId`**. Nunca confíes en IDs enviados por el cliente.
- La página pública de reservas se resuelve por slug: `/b/:slug`.
- Autorización (RBAC) verificada en el backend, no solo ocultando botones.
- Roles: **OWNER** (acceso total a su barbería), **BARBER** (su propia agenda y comisiones), **CLIENT** (reservas y mis citas).
- Superadmin omitido por ahora, pero `Barberia` incluye los campos `plan` y `estadoSuscripcion` (simulados), con una pantalla mínima de lectura en la configuración del propietario, para sostener el modelo de ingresos del plan de negocios.

## Módulos funcionales del MVP

### 1. Autenticación y multiempresa

- Registro de barbería (crea barbería + propietario), login, logout y sesión por cookies.

### 2. Propietario / Administrador

- **Dashboard:** ingresos del día y del mes, citas por estado.
- **Agenda:** vista por barbero; crear, reprogramar y cancelar citas. Estados: PENDING, CONFIRMED, COMPLETED, CANCELLED (NO_SHOW si es sencillo).
- **Punto de venta (POS):** cobrar citas completadas o ventas directas sin cita; servicios y productos en una misma venta; métodos de pago (efectivo, tarjeta, transferencia); descuento y propina; ticket imprimible.
- **Caja:** apertura con fondo inicial, ingresos y egresos del turno, cierre con arqueo (esperado vs contado y diferencia).
- **Gastos y comisiones:** registro simple de gastos; comisión calculada automáticamente al cobrar una venta.
- **Clientes y catálogo:** listado de clientes con historial, gestión de servicios y productos con stock básico.
- **Equipo y horarios:** alta de barberos, horario semanal y descansos.
- **Configuración:** datos de la barbería, slug público, horario general, política de cancelación (horas mínimas) y vista del plan actual.

### 3. Barbero

- Su propia agenda y sus comisiones acumuladas (pagadas y pendientes). Sin acceso a finanzas globales ni a datos de otros barberos.

### 4. Cliente (página pública `/b/:slug`)

- Landing de la barbería con servicios, precios y barberos.
- Reserva en 3 pasos: servicio → barbero (o "cualquiera") y fecha/hora libre → datos de contacto.
- Correo de confirmación con enlace seguro para cancelar o reprogramar, con token firmado y expiración.

## Modelo de datos esencial (Prisma)

Tablas: `Barberia`, `Usuario`, `Membresia`, `Servicio`, `Producto`, `HorarioBarbero`, `Cliente`, `Cita`, `Venta`, `VentaItem`, `Pago`, `Caja`, `MovimientoCaja`, `Gasto`, `ReglaComision`, `Comision`, `RefreshToken`.

- `Decimal` para dinero, nunca `Float`.
- Cita e item de venta guardan una **copia del precio y la duración aplicados**; cambiar el catálogo no altera registros pasados.
- Cita y venta son entidades distintas: una cita cancelada no es ingreso y debe existir la venta directa.
- Borrado lógico (`deletedAt`) en catálogos y clientes.
- `barberiaId` indexado en todas las tablas de negocio.
- Seed con 1 barbería de prueba completa, 2 barberos, servicios, clientes y un historial reciente de citas y ventas.

## Reglas de negocio críticas

- **Disponibilidad:** se calcula en el backend con intervalos de 15 minutos, según horario del barbero, descansos y citas existentes, respetando la duración configurable de cada servicio y la hora de cierre. No se permite solapamiento para el mismo barbero; barberos distintos pueden atender a la vez.
- **Doble reserva:** debe impedirse a nivel de base de datos (transacción serializable o restricción de rango de tiempo), no solo con una validación en el código. Si dos clientes reservan el mismo espacio a la vez, solo uno lo consigue.
- **Cobro atómico:** al cobrar se guardan en una sola transacción la venta, sus items, los pagos, el movimiento de caja (si es efectivo), la comisión del barbero y el descuento de stock. Si algo falla, no se guarda nada.
- **Caja:** no se permiten cobros en efectivo con la caja cerrada. Esperado al cierre = fondo inicial + ingresos en efectivo − egresos.
- **Ventas cobradas:** no se editan. Se anulan con un registro de reversa que revierte caja, comisión y stock.
- **Comisiones:** regla por barbero con porcentaje, monto fijo o mixto, y excepción por servicio. Se registra el detalle por venta.
- **Cancelaciones:** sujetas a la política de horas mínimas de la barbería.
- Una cita pasa a COMPLETED solo cuando se cobra.

## Seguridad

- Rate limit más estricto en login y en las rutas públicas de reserva.
- Contraseñas con argon2 y refresh seguro de sesión.
- Validación de todas las entradas con Zod; solo consultas parametrizadas (Prisma).
- Token firmado con expiración para cancelar o reprogramar por correo.
- Secretos únicamente por variables de entorno.

## Pruebas obligatorias

- **Unitarias (Vitest):** cálculo de disponibilidad de horarios y cálculo de comisiones.
- **Integración (Supertest):**
  - La barbería A no puede leer ni modificar datos de la barbería B.
  - Un BARBER no accede a rutas de OWNER.
  - Dos reservas simultáneas del mismo espacio: solo una se acepta.
  - El cobro es atómico y la anulación revierte caja, comisión y stock.

## Fases de ejecución

1. **Base:** monorepo, Prisma, esquema de BD, seed, autenticación segura con cookies, multiempresa por `barberiaId`, RBAC.
2. **Operación:** catálogo de servicios y productos, equipo, horarios, motor de disponibilidad y página pública `/b/:slug`.
3. **Transacciones:** agenda del administrador, flujo de atención, POS, caja, gastos y comisiones.
4. **Cierre:** dashboard, reportes en pantalla, pruebas, pulido de UI/UX y documentación (`README.md`, `docs/decisiones.md`).

Confirma el plan con un resumen breve de la arquitectura y comienza directamente con la Fase 1.
