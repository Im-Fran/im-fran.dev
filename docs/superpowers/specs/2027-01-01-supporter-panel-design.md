# Diseño: panel de Supporter y accesos a plugins `Super`

Fecha: 2027-01-01. Estado: pendiente de aprobación. Tamaño: proyecto.
Amplía [la suscripción Supporter](2026-12-31-supporter-subscription-design.md).

## Intención

Dar a quien se suscribe algo que conserva: por cada mes pagado, un acceso de por vida a un
plugin `Super`. Más adelante habrá otros beneficios (p. ej. descuentos en otras categorías).

## Reglas

| Situación | Efecto |
|---|---|
| Cobro confirmado (el primero y cada renovación) | 1 acceso y un correo |
| Plugin desbloqueado | de por vida, aunque cancele |
| Cancela con accesos sin usar | los conserva y puede canjearlos después (propuesta mía) |
| Reembolso o contracargo | pierde rol y soporte prioritario; conserva lo desbloqueado; si el acceso de ese cobro estaba sin usar, se anula |
| No quedan plugins por desbloquear | el acceso queda guardado y el correo lo dice |
| Soporte prioritario | mientras dure el rol de Supporter (sus canales de Discord); sin plazo de respuesta garantizado |

Catálogo inicial: SuperAuth y SuperManager, los de `shared/plugins.ts` que empiezan por
`Super`. Quien lleve más de dos meses acumulará accesos; se le dice en la página.

## Qué ve la persona

`/supporter`, en inglés como el resto del sitio.

- **Sin cobros registrados:** la página actual para entrar y suscribirse, añadiendo el nuevo
  beneficio.
- **Con al menos un cobro (aunque haya cancelado):** el panel. Pestañas a la izquierda en
  escritorio y arriba en móvil. La pestaña va en el `#` de la URL, para que el correo lleve a
  Accesos.

| Pestaña | Contenido |
|---|---|
| Account | Discord conectado, estado del rol, «Re-Check Status», cerrar sesión; nombre en el sitio (por defecto el de Discord); correo de contacto (por defecto el de PayPal); cuenta de Voxel.Shop |
| Subscription | precio, beneficios, renovación o fin, cancelar (diálogo actual), volver a suscribirse |
| Access | accesos disponibles y una tarjeta por plugin: icono, nombre, tagline y botón **Unlock** o **Unlocked** |

Sin cuenta de Voxel o sin accesos disponibles, **Unlock** está desactivado y la tarjeta dice por qué.
Antes de desbloquear se confirma: «SuperAuth se añadirá a la cuenta de Voxel *usuario*».

No hay pausa ni suspensión voluntaria.

## Voxel.Shop

- **Vincular:** la persona escribe su usuario (lo ve en `https://voxel.shop/account/settings`);
  `getUserId` da su ID, que se guarda. No demuestra que la cuenta sea suya: solo puede gastar
  sus propios accesos, y por eso se muestra el usuario antes de desbloquear. Se puede cambiar;
  lo ya desbloqueado se queda en la cuenta anterior.
- **Ya lo tiene:** se busca con `listBuyers` (permiso «list resources & buyers»). La tarjeta lo
  muestra como suyo, sin botón, solo a quien tiene un acceso libre.
- **Desbloquear:** si la cuenta ya tiene el plugin, se marca como desbloqueado sin gastar el
  acceso. Si no, se reserva el acceso en D1 y se llama a `addBuyer`;
  si falla, se libera y se te avisa.
- En sandbox no se llama a `addBuyer` (misma guarda que los cupones, `SANDBOX_COUPONS`):
  dinero de prueba no entrega plugins reales.

## Datos (D1, migración `0003`)

- `accounts`: `discord_id` (PK), `display_name`, `email`, `voxel_user_id`, `voxel_username`.
- `payments`: `subscription_id` y `paid_at` (PK), `discord_id`, `resource_id` (el plugin
  canjeado, vacío si está libre), `voxel_user_id` (la cuenta para la que se canjeó), `unlocked_at`
  (vacío mientras Voxel no lo confirme), `voided_at`, `emailed_at`.
  Único por `(discord_id, resource_id)`.

Un acceso disponible es una fila sin `resource_id` ni `voided_at`.

## Cómo funciona

- `sync()` registra el cobro que PayPal informa (`billing_info.last_payment.time`). Insertar
  dos veces no hace nada, así que webhook, visita y cron no duplican accesos ni correos.
- Un reembolso anula el cobro más reciente de esa suscripción, si su acceso está libre.
- **Correo:** cuando hay un cobro nuevo, con cuántos accesos tiene y el enlace a
  `/supporter#access`. Se marca antes de enviar y se desmarca si falla; el cron reintenta.
- Quien ya está suscrito recibe el acceso de su último cobro en la primera revisión.
- Rutas nuevas, con sesión y el mismo `Origin`: `POST /api/supporter/account`, `/voxel` y
  `/unlock`. `GET /api/supporter` devuelve además cuenta, accesos y plugins.
- El servidor valida el correo, la longitud de los textos y que el plugin sea `Super`.
- Tagline e icono van en `shared/plugins.ts` (sin consultar a Voxel en cada visita).
- Pestañas con `Tabs` de `react-aria-components`, que ya está instalado.

## Textos legales

Términos (secciones 7 y 9): un acceso por mes pagado, de por vida; soporte prioritario;
efecto de un reembolso. Privacidad: correo, nombre en el sitio, usuario e ID de Voxel, y que
Voxel.Shop recibe ese ID.

## Pruebas

Unitarias y del Worker con PayPal, Voxel y correo simulados: un acceso y un correo por cobro
aunque se repita el aviso; doble clic en Unlock; fallo de `addBuyer`; reembolso; cuenta que
ya tiene el plugin; sandbox sin `addBuyer`; plugin que no es `Super`.

## Antes de publicar

- **Prueba real de `addBuyer`** con una cuenta de Voxel de prueba tuya: la documentación no
  dice si el acceso queda gratis. Si no lo hace, este diseño se revisa.
- Confirmar que `VOXEL_API_KEY` tiene «Add & Edit Buyers» en desarrollo y producción.

## Enfoques

- **A. Ampliar el Worker y D1 (elegido):** reutiliza `sync()`, el correo y la sesión.
- **B. Calcular los accesos desde el historial de transacciones de PayPal en cada visita:**
  sin tabla de cobros, pero más lento y sin forma de saber qué correo ya se envió.
- **C. Entregar los accesos a mano:** sin código, pero depende de ti cada mes.

## Fuera de alcance

Pausa o suspensión, descuentos en otras categorías, quitar compradores en Voxel, panel de
administración y verificar el correo o la cuenta de Voxel.

## Queda a criterio de quien lo construya

Textos exactos, estilos del panel (siguiendo los de `pages/style.css`) y nombres internos.
