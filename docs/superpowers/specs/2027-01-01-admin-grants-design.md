# Diseño: panel de admin para otorgar suscripciones

Fecha: 2027-01-01. Estado: pendiente de aprobación. Tamaño: cambio pequeño.
Amplía [el panel de Supporter](2027-01-01-supporter-panel-design.md).

## Intención

Dar Supporter a quien paga en efectivo, o regalarlo, sin pasar por PayPal.

## Qué ve el dueño

`/admin`, sin enlaces desde el sitio, usable desde el móvil, con la misma sesión de Discord.

- **Otorgar:** ID de Discord (17 a 20 dígitos), meses (1 a 24), nota («efectivo», «regalo») y
  correo opcional.
- **Lista:** cada suscripción otorgada con ID, nombre si lo hay, fecha de término y nota, y un
  botón **End now** con confirmación.

Solo entra la cuenta cuyo ID está en el secreto `ADMIN_DISCORD_ID` (el repositorio es público,
por eso no va en el código). Sin el secreto, o con otra cuenta, la API responde 404.

## Reglas

| Situación | Efecto |
|---|---|
| Suscripción otorgada | rol y soporte prioritario hasta su fecha de término; se quitan solos |
| Cada mes otorgado | un acceso a plugin, al empezar ese mes (se entrega en la revisión diaria) |
| Ya tenía una otorgada vigente | la nueva empieza cuando esa termine |
| Tiene además PayPal activo | se superponen: suma accesos, no alarga el rol mientras pague |
| Quiere pagar por PayPal | puede cuando termine la otorgada (la regla actual tras cancelar) |
| **End now** | pierde rol y accesos futuros; conserva los ya entregados |
| No está en el servidor de Discord | recibe el rol cuando entre (al iniciar sesión en el sitio) |

La persona ve el panel normal, con «Supporter until *fecha*» y sin botón de cancelar. Recibe
el correo de cada acceso si hay un correo (el de PayPal, el suyo o el que pongas al otorgar) y
la bienvenida de Discord una sola vez.

## Cómo

- Una fila en `subscriptions` con `id` `M-<uuid>` y `status` `GRANT`; migración `0004` añade
  `note`, clasificada en `scripts/refresh-dev-data.mjs`.
- `sync()` no consulta PayPal para esas filas: registra en `payments` los meses ya empezados
  (insertar dos veces no hace nada) y aplica el rol. El cron deja de revisarlas al terminar.
- Rutas `GET/POST /api/admin/grants` y `POST /api/admin/grants/end`, con sesión de admin y el
  mismo `Origin`.
- Privacidad: se añade lo que se guarda de una suscripción otorgada.

## Pruebas

Acceso denegado a otra cuenta y sin el secreto; validaciones; un acceso por mes sin duplicar;
el rol se quita al vencer y con **End now**; dos otorgadas seguidas; PayPal no se consulta.

## Enfoques

- Comando en terminal: lo más simple, pero solo desde tu equipo.
- **Panel de admin (elegido por ti):** sirve desde el móvil; más código y una ruta que proteger.
- Códigos de regalo: no pide el ID, pero es lo más largo.

## Fuera de alcance

Códigos de regalo, varios admins, registrar montos y administrar suscripciones de PayPal.

## Lo que necesito de ti

Cargar `ADMIN_DISCORD_ID` (tu ID de Discord) en desarrollo y producción.
