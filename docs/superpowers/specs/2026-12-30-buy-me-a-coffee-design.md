# Diseño: «Buy me a coffee»

Fecha: 2026-12-30. Estado: pendiente de aprobación. Tamaño: proyecto.

## Intención

Reemplazar el enlace a PayPal.me por un sistema propio: quien visite la web invita uno o
varios cafés, puede dejar un mensaje en un muro y recibe una recompensa según el monto.

## Qué ve la persona

```
[ Buy me a coffee ]                     correo de PayPal -> no se pide en el formulario
  US$3   US$5   US$10   US$20   otro
  Nombre (opcional)        Mensaje (opcional, 280)
  Plugin para tu cupón     <- solo desde US$5
  [ Pay with PayPal ]
```

1. Envía el formulario y va a PayPal.
2. PayPal la devuelve a `/thanks`, donde se confirma el cobro.
3. `/thanks` muestra el agradecimiento y el cupón; además llega por correo.
4. Su mensaje aparece en el muro, bajo los enlaces de la portada.

## Recompensas

| Monto | Recibe |
|---|---|
| US$3 a 4.99 | correo de agradecimiento |
| US$5 a 19.99 | correo y cupón de 40 % |
| US$20 o más | correo y cupón de 80 % |

Un solo cupón por donación (el mayor que corresponda), para **un plugin elegido** por la
persona, de **un solo uso** (`max_uses: 1`). voxel.shop no ofrece fecha de expiración y no
baja el precio de un plugin de US$0.75.

## Fuera de alcance

Panel de administración, cuentas de usuario, suscripciones, otras monedas u otros medios de
pago, reembolsos automáticos y cupones de SpigotMC.

## Enfoques

**Cobro**
- **Redirección a PayPal con la Orders API (elegido):** el servidor crea la orden y la captura
  al volver. No carga scripts de PayPal y no necesita webhooks: si la persona no vuelve, no se
  captura y no se le cobra.
- Botones del SDK de PayPal: no sacan a la persona de la web, pero añaden un script externo y
  más código en el cliente.
- PayPal.me (actual): descartado, no permite confirmar el pago.

**Cupones** (elegido por ti)
- **La persona elige un plugin (elegido):** un código de un solo uso.
- Un mismo código en todos los plugins: podría usarse una vez en cada uno.

## Cómo funciona

- Vike + React pre-renderizado, servido como assets estáticos por un Cloudflare Worker que
  atiende `/api/*`. Ajuste del plan: sin `vike-photon`, no hace falta. El muro se carga desde
  el cliente.
- **D1**, una tabla `donations`: `order_id` (único), `status`, `amount_cents`, `name`,
  `message`, `resource_id`, `coupon_code`, `email`, `hidden`, `email_sent_at`, `created_at`.
- Endpoints:
  - `POST /api/coffee`: valida, crea la orden en PayPal y guarda la fila como `created`.
  - `POST /api/coffee/capture`: captura, comprueba monto y moneda contra la fila, marca
    `paid`, crea el cupón y envía el correo.
  - `GET /api/wall`: últimas 50 filas `paid` y no ocultas. Solo nombre, mensaje y fecha.
- **Repetible sin duplicar:** el código del cupón (aleatorio) se genera junto con la orden.
  Recargar `/thanks` reintenta lo que falte: `addCouponCode` con el mismo código no crea otro,
  y el correo se marca antes de enviarse (se desmarca si falla).
- **Correo:** Cloudflare Email Service, a la dirección que entrega PayPal.
- **Plugins:** lista `{ resourceId, name }` en un archivo de configuración.

## Validación y errores

- El servidor valida todo: monto de US$3 a US$500 con 2 decimales como máximo, nombre hasta 40
  caracteres, mensaje hasta 280, plugin dentro de la lista.
- El cupón nunca se muestra antes de que el pago esté `paid`.
- Pago rechazado o cancelado: se informa y no se guarda nada público.
- Pago `PENDING`: se muestra «en revisión», sin recompensa. Se resuelve a mano.
- Falla voxel.shop o el correo: la donación queda registrada, `/thanks` lo dice y se te envía
  un aviso con el `order_id`.

## Decisiones mías (cámbialas si quieres)

- El muro publica al instante, sin aprobación previa. Para ocultar un mensaje:
  `wrangler d1 execute` con `hidden = 1`.
- El muro muestra el monto de cada café y el total (cambio pedido el 2026-12-31). Sin nombre aparece «Anonymous».
- Textos de la web y del correo en inglés, como el sitio.
- Un reembolso se gestiona a mano: ocultar el mensaje y borrar el cupón.
- Bajo el formulario se avisa que el nombre y el mensaje serán públicos y el correo no.

## Secrets y configuración

`PAYPAL_CLIENT_ID`, `PAYPAL_SECRET`, `VOXEL_API_KEY` (permiso «Add & Edit Buyers»; da acceso a
toda la cuenta) como secrets del Worker y en `.dev.vars` local, ignorado por git. Como
variables: entorno de PayPal (sandbox o live), remitente y correo de avisos.

## Pruebas

- Unitarias: validación del monto y tramo de recompensa.
- Flujo completo en local con D1 local y PayPal sandbox, con voxel.shop y correo simulados.
- voxel.shop no tiene sandbox: una prueba real crea un cupón y lo borra, con tu visto bueno.

## Lo que necesito de ti (antes de publicar, no antes de programar)

- **Workers Paid:** sin él, Cloudflare solo envía correo a direcciones verificadas de tu cuenta.
- Un dominio en Cloudflare para el remitente.
- Cuenta PayPal Business con una app REST (sandbox y live).
- Los `resource_id` y nombres de tus plugins.

## También cambia

README, SECURITY y CONTRIBUTING (hoy dicen que el sitio es estático) y el CI.
