# Diseño: suscripción «Supporter» con Discord

Fecha: 2026-12-31. Estado: pendiente de aprobación. Tamaño: proyecto.

## Intención

Quien quiera apoyar de forma continua entra con Discord, paga **US$8.99 al mes** y recibe el
rol **Supporter** y sus canales exclusivos mientras la suscripción esté pagada. Al entrar por
primera vez, se le da la bienvenida en `#supporters-lounge`.

## Qué ve la persona

`/supporter`, enlazada desde la portada, en inglés como el resto del sitio:

```
sin sesión       [ Sign in with Discord ]
sin suscripción  fran          [ Subscribe · US$8.99/month ]   Sign out
activa           Supporter ✓   renueva el 31 ene               [ Cancel subscription ]
cancelada        Supporter ✓   hasta el 31 ene                 (sin botón para reactivar)
```

1. Entra con Discord.
2. Pulsa suscribirse y aprueba en PayPal.
3. Vuelve a `/supporter`: recibe el rol (y entra al servidor si no estaba) y el bot publica la
   bienvenida.

Los canales exclusivos no necesitan código: se abren al rol en los permisos de Discord.

## Reglas del rol

| Situación | Rol |
|---|---|
| Suscripción activa, con al menos un cobro confirmado | sí |
| Aprobada, sin cobro confirmado | no (la página lo dice) |
| Cobro fallido, PayPal reintentando | sí |
| Suspendida por PayPal (cobro fallido) | no, desde que termina lo pagado |
| Cancelada | sí, hasta que termine lo pagado |
| Reembolso o contracargo | no, de inmediato; se cancela la suscripción y se te avisa |

Una sola suscripción vigente por cuenta de Discord. Tras una cancelación se puede volver a
suscribir cuando termine el periodo pagado (una suspendida se cancela al crear la nueva).
Los intentos sin aprobar no cuentan y se dejan de revisar a los 3 días. Si por dos pestañas se
aprueban dos, se cancela la segunda y se te avisa para reembolsarla. El rol se quita solo si
ninguna suscripción de la persona lo da.

Ajustes tras la revisión del código: máximo 5 intentos sin aprobar al día; quien sale del
servidor no genera correo (recupera el rol al volver a entrar o en la revisión diaria); un
cambio de plan no afecta a quienes ya pagan.

## Enfoques

- **A. En el sitio, consultando a PayPal cada hora:** menos piezas; quitar el rol tarda hasta
  una hora.
- **B. En el sitio, con webhooks y una revisión de respaldo (elegido por ti):** los cambios se
  aplican casi al instante; hay que verificar firmas y registrar un webhook por ambiente.
- **C. Servicio externo (Patreon):** casi sin código, pero cobra comisión y no usa tu sitio.
- Descartado: las Server Subscriptions de Discord, lanzadas solo para dueños en EE. UU.

## Cómo funciona

El mismo Worker y la misma base D1.

**Una sola función, `sync(subscriptionId)`**, decide todo: lee la suscripción en PayPal,
actualiza la fila y pone o quita el rol. La usan el regreso de PayPal, el webhook, el botón de
cancelar, la visita a `/supporter` y la tarea programada. Así, un aviso repetido, desordenado o
perdido no deja un estado distinto del de PayPal.

**Endpoints**

| Ruta | Hace |
|---|---|
| `GET /api/auth/discord` | redirige a Discord con `state` en una cookie |
| `GET /api/auth/callback` | valida `state`, lee el usuario, une al servidor, crea la sesión |
| `POST /api/auth/logout` | borra la sesión |
| `GET /api/supporter` | estado de quien tiene la sesión (y sincroniza) |
| `POST /api/supporter/subscribe` | crea la suscripción con `custom_id` = ID de Discord y devuelve la URL de PayPal |
| `POST /api/supporter/cancel` | cancela en PayPal y sincroniza |
| `POST /api/paypal/webhook` | verifica la firma y sincroniza |

**Webhook:** la firma se comprueba con `verify-webhook-signature` de PayPal y el
`PAYPAL_WEBHOOK_ID` del ambiente. Del contenido solo se usa el ID de la suscripción. Eventos:
`BILLING.SUBSCRIPTION.*` (activada, actualizada, cancelada, suspendida, expirada, pago
fallido), `PAYMENT.SALE.COMPLETED`, `PAYMENT.SALE.REFUNDED` y `PAYMENT.SALE.REVERSED`. Si algo
falla, responde con error y PayPal reintenta.

**Respaldo:** un cron cada hora revisa como máximo 10 suscripciones: primero las que tienen rol
y ya pasaron su fecha pagada (una cancelación no genera ningún aviso al terminar el periodo) y
después las no revisadas en 24 h. Alcanza para unas 240 suscripciones; con más, habrá que
subir el límite por tanda.

**Sesión:** cookie firmada con HMAC (`HttpOnly`, `Secure`, `SameSite=Lax`), 30 días, con el ID
y el nombre de Discord. Sin tabla de sesiones. Los `POST` de sesión exigen el mismo `Origin`.

**Discord:** solo API REST, sin conexión permanente. Permisos de OAuth: `identify` y
`guilds.join`. No se pide el correo. El bot necesita crear invitaciones (para unir), gestionar
roles y escribir en el canal; su rol debe estar por encima de Supporter.

**D1, tabla `subscriptions`:** `id` (de PayPal), `discord_id`, `status`, `paid_until`,
`has_role`, `revoked_at` (reembolso o contracargo), `welcomed_at`, `checked_at`, `created_at`.

**`paid_until`:** fecha del último cobro más un mes. No sirve la próxima fecha de cobro, que
desaparece al cancelar. Con `revoked_at`, la fila no da rol aunque el cobro figure como reciente.

**Bienvenida:** «Welcome <@id>, our newest Supporter! ☕», una vez por persona. Se marca antes
de enviar y se desmarca si falla. Renovar o volver a suscribirse no la repite.

## Errores

- Discord rechaza el rol (jerarquía, permisos, bot fuera): la suscripción queda registrada, la
  página lo dice, se te envía un correo y el cron reintenta.
- La persona no vuelve de PayPal: el webhook la activa igual.
- Sale del servidor y vuelve: recupera el rol al visitar `/supporter` o en la revisión diaria.
- Cierra el pago sin aprobar: no se le cobra ni recibe nada.

## Ambientes

Desarrollo cobra con dinero de prueba, así que usa **un rol y un canal de prueba**, nunca los
reales. Cada ambiente tiene su plan y su webhook. En local se prueba con respuestas simuladas;
los webhooks se prueban en `dev.im-fran.dev`.

- Variables: `DISCORD_CLIENT_ID`, `DISCORD_GUILD_ID`, `DISCORD_SUPPORTER_ROLE_ID`,
  `DISCORD_SUPPORTER_CHANNEL_ID`, `PAYPAL_PLAN_ID`, `PAYPAL_WEBHOOK_ID`.
- Secrets: `DISCORD_CLIENT_SECRET`, `DISCORD_BOT_TOKEN`, `SESSION_SECRET`.
- `scripts/paypal-setup.mjs` crea el producto, el plan de US$8.99 (suspende al primer cobro que
  agote los reintentos) y el webhook, y muestra sus IDs. Lo corres tú con tus credenciales.

## Textos legales

- **Términos:** US$8.99 al mes con renovación automática, cancelación cuando quieras, acceso
  hasta el final de lo pagado, sin reembolsos salvo lo que exija la ley, y el rol puede
  retirarse por incumplir las reglas del servidor.
- **Privacidad:** se guardan el ID de Discord, el ID de la suscripción, su estado y fechas; hay
  una cookie de sesión propia; Discord se suma a los proveedores.

## Pruebas

- Unitarias: reglas del rol, `paid_until`, sesión firmada (alterada, vencida).
- Del Worker, con PayPal y Discord simulados: ida y vuelta de OAuth, `state` inválido, firma de
  webhook inválida, aviso repetido, cancelación, reembolso, bienvenida única, fallo de Discord.
- Sandbox en `dev.im-fran.dev`: suscribirse, cancelar y comprobar rol y bienvenida.

## Fuera de alcance

Varios niveles, pago anual, otras formas de pago, panel de administración y otros beneficios.

## Decisiones mías (cámbialas si quieres)

- El reembolso o contracargo quita el rol de inmediato.
- La bienvenida va en inglés y con el texto de arriba.
- No se pide el correo: PayPal ya envía los recibos.
- Tus suscriptores no aparecen en el sitio.

## Por confirmar en sandbox

- Que tu cuenta de PayPal pueda vender suscripciones (y con compradores de qué países).
- Qué ID de suscripción traen los eventos `PAYMENT.SALE.*`.

## Lo que necesito de ti

1. Una aplicación en el portal de desarrolladores de Discord, con su bot, invitado al servidor.
2. Los roles y canales (reales y de prueba) y sus IDs.
3. Cargar los secrets y correr el script de PayPal.
