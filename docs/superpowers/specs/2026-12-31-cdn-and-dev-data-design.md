# Diseño: CDN en R2 y refresco de datos de desarrollo

Fecha: 2026-12-31. Estado: pendiente de aprobación. Tamaño: cambio acotado.

## Intención

Servir los archivos estáticos (imágenes, fuentes) desde una CDN en R2, y poder probar en
desarrollo con datos reales sin exponer datos de personas.

## CDN

| Entorno | Bucket | Dominio |
| --- | --- | --- |
| development | `im-fran-cdn-dev` | `cdn-dev.im-fran.dev` |
| production | `im-fran-cdn` | `cdn.im-fran.dev` |

- A la CDN van imágenes (avatar, favicon), fuentes y otros estáticos. **El JS y el CSS de
  Vike/Vite siguen en el Worker.**
- Los archivos se importan desde el código, así Vite les pone un hash en el nombre. Se suben con
  `Cache-Control: immutable` y nunca quedan desfasados.
- El deploy compila con la URL de la CDN de su entorno, sube los archivos y solo después publica
  el Worker. Sin esa URL (local y CI) se sirven las copias del propio build.
- Space Grotesk y JetBrains Mono (OFL, `.woff2`) pasan a estar en el repo; se deja de usar
  Google Fonts.
- Cada bucket necesita CORS para el origen de su sitio (las fuentes lo exigen).

## Refresco de datos de desarrollo

Workflow `Refresh dev data`, solo manual, desde `dev` y escribiendo `refresh-dev` para confirmar.
Un script, como el de `Im-Fran/api.franciscosolis.cl`:

1. `wrangler d1 export` de `im-fran` y de `im-fran-dev`.
2. Carga ambos en `node:sqlite` en memoria y anonimiza ahí.
3. Genera un SQL que borra las tablas de desarrollo y crea el esquema, los índices y las filas
   de producción (incluida `d1_migrations`).
4. Lo ensaya sobre la copia de desarrollo; si falla, no se escribe nada.
5. Lo importa en `im-fran-dev` y aplica las migraciones pendientes.
6. Copia los objetos de `im-fran-cdn` a `im-fran-cdn-dev`, sin borrar los que solo estén en
   desarrollo.

Lo que hubiera en la base de desarrollo se pierde, incluidas las suscripciones de prueba. El
export bloquea la base de producción mientras dura (segundos con el tamaño actual). El
repositorio es público, así que los logs solo muestran nombres de tablas y conteos.

### Anonimización

Toda tabla y columna está clasificada; si aparece una sin clasificar, el script se detiene, y un
test en CI lo detecta antes.

| Tabla | Se anonimiza | Se copia tal cual |
| --- | --- | --- |
| `donations` | `order_id`, `name`, `message`, `email`, `coupon_code` | montos, estados, fechas, `resource_id`, `hidden` |
| `subscriptions` | `id`, `discord_id`; `has_role` queda en 0 | estados y fechas |

Los correos pasan a `@example.com`. Los `discord_id` falsos y `has_role = 0` importan porque
desarrollo usa hoy el mismo servidor y rol de Discord que producción.

## Configuración (una vez)

- Crear los dos buckets, sus dominios y su CORS.
- El token de cada environment de deploy necesita además Workers R2 Storage: Edit.
- Nuevo environment de GitHub `refresh-dev`, limitado a la rama `dev`, con un token D1: Edit y
  R2: Edit. Los environments actuales solo aceptan tags `v*`.

## Alternativas consideradas

- **Todo a la CDN** (`baseAssets` de Vike): una línea, pero el sitio entero dependería de R2.
- **Carpeta `cdn/` con nombres fijos y workflow propio**: simple, pero con caché desfasada y sin
  orden respecto del deploy.
- **Importar en desarrollo y anonimizar allí con SQL**: menos código, pero los datos reales
  quedarían un momento en desarrollo.

## Fuera de alcance

Separar el rol de Discord de desarrollo y producción.
