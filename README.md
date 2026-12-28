# Velora

Velora es una aplicación de finanzas personales en español para llevar **gastos, ingresos e inversiones** en un solo sitio. Escaneas un ticket con la cámara y se convierte en un gasto; sigues en tiempo real tus criptomonedas, acciones y ETF; y consultas el saldo de tus wallets en modo **solo lectura** (nunca se piden ni guardan claves privadas).

Producción: <https://app.beneficiodiario.com>. Titular: BeneficioDiario (portal online). Contacto: beneficiodiarioficial@gmail.com.

- **Web/PWA**: Next.js 16 (App Router), React 19, Tailwind CSS 4.
- **Datos**: Upstash Redis (el almacén gratuito de Vercel). Sin SQL.
- **Acceso**: better-auth con **código de 6 cifras por correo** (enviado con Brevo). Google y X son opcionales y están apagados.
- **Alojamiento**: Vercel (funciones en Frankfurt, `vercel.json`).
- **Móvil**: instalable como PWA y empaquetada para tiendas con Capacitor (Android e iOS).

---

## Demo local en 2 minutos

Requisitos: **Node.js 24** o superior.

```bash
npm install
npm run dev
```

1. Abre <http://localhost:3000> y pulsa **Crear cuenta**.
2. Escribe cualquier correo y pulsa **Enviar código**.
3. Pulsa **Ver mi código**: en modo demo no se envía ningún correo; el código se rellena solo en pantalla (también sale en la consola del servidor) y ya estás dentro.

En este equipo ya existe `.env.local` con las credenciales de Upstash, `KV_PREFIX=caudal:local` (los datos locales no se mezclan con los de producción en la misma base de datos), `MAIL_TRANSPORT=log` y `DEMO_OUTBOX=1`. Es un fichero con secretos: no se sube a git y no se copia a ningún sitio.

Sin `.env.local` la app también arranca: usa un almacén en fichero (`./data/kv.json`), un secreto de sesión local (`./data/.auth-secret`) y el mismo modo demo. El OCR de tickets funciona en el propio dispositivo.

---

## Qué hace

| Área | Qué puedes hacer |
| --- | --- |
| Inicio | Saldo del mes, flujo de ingresos y gastos, gráficas y accesos rápidos. |
| Movimientos | Añadir, editar y borrar gastos e ingresos con categorías, etiquetas, filtros y búsqueda. Reglas que ponen categoría, etiquetas y nombre de comercio solas. |
| Cierre del mes | Un repaso de cada mes terminado: qué ha cambiado frente al anterior, qué ha pasado con las suscripciones y qué queda por revisar. |
| Importar extractos | Excel, CSV o PDF del banco, leídos en el dispositivo: reconoce los bancos más comunes, avisa de lo que ya estaba apuntado y se puede deshacer. |
| Pagos con el móvil | Google Wallet en Android y Apple Pay con la app Atajos en iPhone, o un gasto dictado a Siri: llegan a una bandeja y se confirman, corrigen o descartan ([cómo funciona](docs/movil.md#pagos-con-el-móvil)). |
| Exportar | Un Excel con una hoja por tema, de todo o de un periodo, o solo los movimientos filtrados. También en CSV y JSON. |
| Cuentas | Banco, ahorro, efectivo o tarjeta, con saldos y traspasos. Se comparten con permisos y porcentajes, y dice quién debe a quién. |
| Recurrentes y agenda | Suscripciones, seguros, nómina, hipotecas y préstamos, que se pueden apuntar solos. La agenda reúne lo que viene y cómo quedará el saldo. |
| Objetivos | Metas de ahorro con cifra y fecha, ligadas a una cuenta o con aportaciones a mano. |
| Dividir gastos | Reparto de una cena o un viaje, con un enlace para que cada persona vea su parte sin registrarse. |
| Calculadoras | Páginas públicas en `/calculadoras`, sin cuenta: funcionan en el navegador y no guardan nada. |
| Bancos, comparativas y guías | Páginas públicas en `/bancos` (la lista sale del importador), `/comparativas`, `/modelo-720` y `/modelo-721`, con sus fuentes. Los datos fiscales se comprueban antes de cada campaña. |
| Escanear ticket | Foto con la cámara (o desde la galería) → importe, fecha, hora y comercio leídos por OCR en el dispositivo (Tesseract, gratis y privado); opcionalmente con Claude (IA) si configuras la clave. |
| Inmuebles | Valor (el tuyo o una estimación con el índice de precios del INE), hipoteca, parte ya tuya y rentabilidad del alquiler. Suman al patrimonio y las deudas restan ([criterios](docs/inmuebles.md)). |
| Asistentes | Consultar tus datos desde Claude, ChatGPT u otro cliente MCP y, si lo permites, apuntar gastos e ingresos, con permisos uno a uno ([detalles](docs/asistentes.md)). |
| Inversiones | Cripto, acciones, ETF y fondos con precio en vivo, rentabilidad y evolución. También planes de pensiones, crowdfunding, depósitos, letras y bonos, opciones y metales físicos, y los dividendos e intereses que cobras. |
| Carteras | Saldo de wallets (Bitcoin, redes EVM, Solana, XRP, Tron…) a partir de la dirección o xpub pública. Solo lectura: la app bloquea cualquier frase semilla o clave privada. |

---

## Desplegar en Vercel (resumen)

Guía completa, con Brevo, rotación de claves, límites y lista de comprobación: [docs/despliegue.md](docs/despliegue.md).

1. Vercel → **Add New → Project** → importa este repositorio como un proyecto **nuevo** (el proyecto `beneficiodiario` existente aloja el portal).
2. **Storage** → conecta el almacén `BeneficioDiario_upstash_database` a este proyecto con el prefijo personalizado **`BD_DB`**. Vercel crea `BD_DB_KV_REST_API_URL`, `BD_DB_KV_REST_API_TOKEN`, etc.
3. **Settings → Environment Variables**: `BREVO_API_KEY` (necesaria para enviar los códigos; sin ella la app funciona, pero solo con correo y contraseña y sin poder restablecerla), `BETTER_AUTH_SECRET` (recomendada) y, si quieres, `MAIL_FROM`. No hace falta nada más.
4. **Deploy**.
5. **Settings → Domains** → añade `app.beneficiodiario.com` y crea en tu DNS el registro CNAME que Vercel indique.
6. Comprueba con la lista de [docs/despliegue.md](docs/despliegue.md#6-comprobaciones-tras-desplegar).

No definas `KV_PREFIX` en Vercel (por defecto, `caudal` en producción y `caudal:preview` en vistas previas) ni `DEMO_OUTBOX` (allí se ignora siempre).

HTTPS es obligatorio: la cámara, la instalación como app, el service worker y las cookies seguras solo funcionan en un origen https (Vercel lo da).

---

## Variables de entorno

Plantilla comentada: [`.env.example`](.env.example). Cópiala como `.env.local` para desarrollo. Tras cambiar variables, reinicia `npm run dev`. Las `NEXT_PUBLIC_*` se incrustan al compilar: si las cambias en producción, vuelve a desplegar.

Columnas: **Vercel** = qué hay que hacer allí; **Local** = en tu equipo.

### Base de datos

| Variable | Qué hace | Vercel | Local |
| --- | --- | --- | --- |
| `BD_DB_KV_REST_API_URL` / `BD_DB_KV_REST_API_TOKEN` | Conexión con Upstash Redis. También se aceptan sin `BD_DB_` (`KV_REST_API_*`) o como `UPSTASH_REDIS_REST_URL` / `_TOKEN`. | La crea la integración | Opcional (`.env.local`) |
| `KV_DRIVER` | `upstash`, `file` o `memory`. Por defecto: `upstash` si hay credenciales; si no, `file`. | No | No |
| `KV_PREFIX` | Prefijo de todas las claves. Separa entornos que comparten base de datos. Por defecto `caudal` en producción y `caudal:preview` en las vistas previas de Vercel. | **No definir** | `caudal:local` |
| `KV_FILE` | Fichero del almacén local. Por defecto `./data/kv.json`. | No | No |

En Vercel el modo `file` está bloqueado (no hay disco persistente): sin credenciales de Upstash la app falla con un mensaje claro.

### Direcciones

| Variable | Qué hace | Vercel | Local |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_APP_URL` | URL pública sin barra final (enlaces de correos, SEO, manifiesto). Por defecto: `https://app.beneficiodiario.com` en producción y `http://localhost:3000` en desarrollo. | No hace falta | No hace falta |
| `BETTER_AUTH_URL` | Base del servidor de acceso. Por defecto, la URL pública (en vistas previas de Vercel, la de la vista previa). | No hace falta | No |
| `TRUSTED_ORIGINS` | Orígenes extra autorizados para el acceso, separados por comas. Vercel ya añade `VERCEL_URL`, `VERCEL_BRANCH_URL` y `VERCEL_PROJECT_PRODUCTION_URL`. | No | No |
| `NEXT_PUBLIC_APP_TIME_ZONE` | Huso IANA con el que la app decide qué día es «hoy». Por defecto `Europe/Madrid`. Se incrusta al compilar. | Solo si no es Madrid | Ídem |

### Acceso

| Variable | Qué hace | Vercel | Local |
| --- | --- | --- | --- |
| `BETTER_AUTH_SECRET` | Firma de sesiones. Si falta y hay Upstash, se **deriva del token de la base de datos** (rotar el token cierra todas las sesiones). Genera uno con `npx @better-auth/cli secret`. | **Recomendada** | No |
| `ALLOW_LOCAL_SECRET` | Con `1`, permite `npm start` sin `BETTER_AUTH_SECRET` y sin Upstash usando `./data/.auth-secret`. Nunca en un servidor público. | No | Solo para pruebas |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Activa «Continuar con Google» (extra, apagado por defecto). | No | No |
| `X_CLIENT_ID` / `X_CLIENT_SECRET` | Activa «Continuar con X» (extra, apagado por defecto). | No | No |

### Correo

| Variable | Qué hace | Vercel | Local |
| --- | --- | --- | --- |
| `MAIL_TRANSPORT` | `brevo`, `smtp` o `log`. Por defecto: `brevo` si hay `BREVO_API_KEY`; si no, `smtp` si hay `SMTP_URL`; si no, `log`. | No | `log` |
| `BREVO_API_KEY` | Clave de API de Brevo (permiso de correo transaccional). Sin ella no hay código por correo: la app ofrece solo correo y contraseña. | **Necesaria para los códigos** | No |
| `MAIL_FROM` | Remitente (`Velora <correo@dominio>`). Con Brevo, si falta o no está verificado se usa un remitente verificado de la cuenta. | Opcional | No |
| `SMTP_URL` | Solo con `MAIL_TRANSPORT=smtp`: `smtp://usuario:clave@servidor:587`. | No | No |
| `MAIL_DAILY_LIMIT` | Tope de correos reales al día (UTC). Por defecto 280, por debajo de los 300 gratuitos de Brevo. Además (fijo en el código): 5 correos cada 15 minutos y 12 al día por dirección y conexión, 30 al día por dirección en total y 30 al día por conexión. | Solo si amplías Brevo | No |
| `DEMO_OUTBOX` | Modo demo: el código se muestra en pantalla («Ver mi código»). Encendido por defecto en desarrollo (`npm run dev`) sin correo real; `0` lo apaga. Nunca funciona en Vercel ni con Brevo/SMTP; con `npm start` solo con `1`, una URL de `localhost` y el almacén en fichero (es lo que usan las pruebas e2e). | **No definir** | `1` |

### Ficheros (fotos de tickets)

| Variable | Qué hace | Vercel | Local |
| --- | --- | --- | --- |
| `STORAGE_DRIVER` | `kv` (por defecto: la foto va a la base de datos) o `disk` (carpeta local; solo servidor propio con volumen). | No | No |
| `UPLOADS_DIR` | Carpeta del modo `disk`. Por defecto `./data/uploads`. | No | No |
| `PHOTO_STORAGE_BUDGET_MB` | Espacio máximo para las fotos de todos los usuarios juntos (por defecto 150, pensado para los 250 MB del plan gratuito). Al llenarse, solo se rechazan fotos nuevas. | Solo si cambias de plan | No |

Cupos por persona (fijos en el código): 120 tickets con foto y 20 MB de fotos, 400 KB por foto ya recomprimida y 5.000 movimientos.

### Tickets con IA (opcional)

| Variable | Qué hace | Vercel | Local |
| --- | --- | --- | --- |
| `ANTHROPIC_API_KEY` | Activa la lectura de tickets con Claude; cada usuario la acepta en **Ajustes**. | Opcional | No |
| `RECEIPTS_AI_MODEL` | Modelo de Claude para leer tickets. Por defecto `claude-haiku-5-5`. | No | No |

Por defecto el ticket se lee en el dispositivo con Tesseract y la foto solo llega al servidor al guardar el gasto. Con la clave y el consentimiento del usuario, la foto (sin metadatos) pasa por el servidor y se envía a Anthropic.

### Precios

| Variable | Qué hace | Vercel | Local |
| --- | --- | --- | --- |
| `COINGECKO_API_KEY` | Clave «demo» gratuita de CoinGecko para ampliar el límite de peticiones. | Opcional | No |

### Conexiones con brókers y exchanges

| Variable | Qué hace | Vercel | Local |
| --- | --- | --- | --- |
| `CONNECTIONS_KEY` | Clave maestra que cifra (AES-256-GCM) las claves de solo lectura de cada persona. Sin ella, la pantalla de conexiones no aparece; importar el archivo de un bróker funciona igual. Cómo generarla y rotarla: [docs/despliegue.md](docs/despliegue.md#conexiones-con-brókers-y-exchanges). | Para ofrecer conexiones | Solo para probarlas |

La lectura diaria va dentro de `/api/cron/avisos`, así que también necesita `CRON_SECRET`.

### Avisos push

Las genera `npm run avisos:claves`. Guía: [docs/notificaciones.md](docs/notificaciones.md).

| Variable | Qué hace | Vercel | Local |
| --- | --- | --- | --- |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | Avisos en el navegador. Sin ellas no se ofrecen. | Para avisos en la web | No |
| `FIREBASE_SERVICE_ACCOUNT` | Avisos en la app de Android (cuenta de servicio de Firebase, JSON o base64). | Para avisos en Android | No |
| `CRON_SECRET` | Autoriza a Vercel a lanzar la revisión diaria (`/api/cron/avisos`). | Con cualquiera de los dos | No |
| `PUSH_ADMIN_EMAILS` | Correos que pueden enviar un aviso a todo el mundo, separados por comas. | Opcional | No |

### Detrás de un proxy propio

| Variable | Qué hace | Vercel | Local |
| --- | --- | --- | --- |
| `TRUSTED_PROXIES` | IPs o CIDR de tus proxies, separados por comas, para distinguir la IP real en el límite de intentos. | No | No |
| `IP_ADDRESS_HEADERS` | Cabecera(s) de la que leer la IP del cliente (`cf-connecting-ip`, `x-real-ip`…). En Vercel se usa `x-vercel-forwarded-for` automáticamente. | No | No |

### Pruebas y móvil

| Variable | Qué hace |
| --- | --- |
| `E2E_PORT` / `E2E_BASE_URL` | Puerto (3100 por defecto) o URL ya desplegada para `npm run e2e`. |
| `LIVE` | `1` activa las pruebas contra la base real (ver Arquitectura). |
| `NEXT_PUBLIC_ENABLE_SW` | `1` registra el service worker también en desarrollo. |
| `CAP_SERVER_URL` | URL que abre la app nativa; se lee en `npm run cap:sync`. Por defecto `https://app.beneficiodiario.com`. |

### Google y X (extras, apagados)

No hacen falta para usar la app. Los botones solo aparecen si defines ID y secreto.

**Google.** En <https://console.cloud.google.com/> crea un ID de cliente OAuth de tipo *Aplicación web*. Origen autorizado: `https://app.beneficiodiario.com` (y `http://localhost:3000`). URI de redirección: `https://app.beneficiodiario.com/api/auth/callback/google` (y `http://localhost:3000/api/auth/callback/google`). Pantalla de consentimiento con ámbitos `openid`, `email`, `profile`, política `/legal/privacidad` y términos `/legal/terminos`. Copia ID y secreto en `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`.

**X.** Requiere cuenta de desarrollador aprobada. En <https://developer.x.com/en/portal/dashboard>: app Web con OAuth 2.0 (cliente confidencial), permisos *Read* y *Request email from users*. Callback: `https://app.beneficiodiario.com/api/auth/callback/twitter` (y `http://localhost:3000/api/auth/callback/twitter`). Ámbitos que pide Velora: `users.read`, `tweet.read`, `users.email`, `offline.access`. Copia el *OAuth 2.0 Client ID/Secret* (no la API Key de OAuth 1.0a) en `X_CLIENT_ID` y `X_CLIENT_SECRET`.

Con cualquiera de los dos, la app nativa de iOS tendría que ofrecer también Inicio de sesión con Apple (ver [docs/movil.md](docs/movil.md)).

---

## Marca

Nombre visible: **Velora**, una app de BeneficioDiario. Logo en `public/brand/` (maestro: `velora.svg`; guía en `docs/marca/README.md`); `npm run icons` regenera SVG, iconos y piezas para redes. Pie y firma: `src/components/legal/site-footer.tsx`; correos: `src/server/mail-template.ts`; etiquetas para redes: `src/lib/social-meta.ts`. Algunas claves internas conservan los nombres antiguos (`caudal:` en la base de datos; `controldiario` en la cookie de sesión, las cachés y el identificador de las apps): no las cambies o se perderían los datos.

---

## Primer uso

- **«Por dónde empezar»** (`src/features/onboarding`): en una cuenta vacía es lo primero del inicio, con «Apuntar un gasto» como acción principal y sin cifras a cero. Con algo ya apuntado encoge y marca lo hecho. Se va al completar los tres pasos (gasto, inversión y wallet) o al ocultarla, y queda guardado en `onboardingDone`.
- Las cuentas anteriores a `GUIDE_SINCE` (`guide.ts`) solo la ven si están vacías.
- **Vista de ejemplo** (`/app/ejemplo`): datos inventados en `sample-book.ts`, que se calculan al pintar. No lee ni escribe en la cuenta.
- **Demo pública** (`/demo`, `src/features/demo`): los mismos datos, sin cuenta y con las pantallas de verdad. Lo que se toca vive en la memoria de la página y al recargar vuelve al principio. Las pantallas no llaman por su cuenta al servidor: `src/components/host` les da los enlaces (`Link`, `useRouter`), las acciones (`useAction`) y las lecturas (`useReader`), y la demo responde en su lugar. Una acción sin su manejador en `demo/actions.ts` contesta que en la demo no se puede. `src/proxy.ts` quita la sesión de la petición.
- `parity.test.ts` compara cada pantalla de la demo con la de la aplicación e `isolation.test.ts` falla si alguna llama al servidor directamente.
- **Resúmenes públicos** (`/app/movimientos`, `/app/conexiones`…): sin sesión, la dirección de una pantalla enseña qué se puede hacer en ella, con un ejemplo inventado y sus propios metadatos; con sesión es la pantalla de siempre. `src/proxy.ts` elige cuál, `src/lib/public-features.ts` tiene la lista y `src/components/marketing/features.ts` (y `features-en.ts`), los textos. De ahí salen también la portada, `sitemap.xml`, `robots.txt`, `llms.txt`, los datos estructurados y las imágenes para compartir (`/compartir/…`, generadas al compilar). Al añadir una pantalla que se pueda compartir basta con añadirla a la lista y escribir su texto: `features.test.tsx` avisa de lo que falte.

---

## Metas diarias

> **Ocultas desde el 25 de diciembre de 2026.** Se vuelven a enseñar con `DAILY_ENABLED = true` en `src/lib/site.ts`. Mientras tanto no salen la tarjeta, el aviso ni los marcos por nivel; lo que cada persona ya tenía se conserva.

Tarjeta del inicio (`src/features/daily`). Cada día se cierra el anterior con un botón, se cobra la experiencia y salen dos metas: la de Velora, distinta para cada persona, y la propia, si ha elegido una.

- **Nada suma durante el día.** Al cerrar se dan 10 XP, más 15 por la meta de Velora y 10 por la propia; si no salen, 5 cada una. La experiencia solo da niveles y tres marcos (niveles 5, 10 y 20).
- **Cuenta la hora de la compra**, no la de apuntarla. Si falta y decide una meta, se pide; sin ella no se da por buena. Si en los 7 días siguientes aparece un gasto que la rompe, se descuenta la diferencia.
- **No cuentan** la vivienda, los suministros, la salud, los seguros, los impuestos, la educación, las suscripciones, lo domiciliado ni lo que apuntan otras personas en una cuenta compartida (`EXEMPT_CATEGORIES`, en `rules.ts`).
- **Metas propias**: `personal-goals.ts`, por grupos y con palabras para el buscador.
- **Metas de Velora**: `velora-goals.ts` tiene los retos y `velora-pairs.ts` las 1.240 parejas. Se guarda su **posición**: solo se puede añadir al final. Para quitar un reto, `retired: true`.

Cuántas veces sale y se consigue cada una (solo lee y no dice de quién):

```powershell
npx tsx scripts/contar-metas.mjs --prefix caudal
```

---

## Perfil, marcos e invitaciones

- **Mi perfil** (`/app/perfil`): foto, marco, nombre y dirección pública, hitos y enlace de invitación.
- **Perfil público** (`/u/<dirección>`): apagado por defecto. Solo enseña nombre, foto, marco, hitos y desde cuándo se usa la app.
- **Invitaciones** (`/r/<código>`): cuentan cuando la persona invitada apunta su primer movimiento. Sin cookies.
- **Catálogo** de marcos e hitos: `src/features/profile/catalog.ts`. Las fechas de los eventos se cambian ahí. Los marcos de tienda aparecen como «Próximamente»: no hay pagos. Mientras `FRAME_UNLOCKS_OPEN` sea `false` en ese archivo, también los de hitos, eventos y regalos: solo se pueden usar los gratis y los de nivel, que se consiguen con las metas diarias.

Comandos de administración (usan las credenciales de `.env.local`). **En este equipo `.env.local` apunta a los datos de pruebas: para actuar sobre producción añade `--prefix caudal`.** Prueba primero con `--dry-run`.

```powershell
node scripts/grant-reward.mjs correo@ejemplo.com fundador --prefix caudal --dry-run
```

```powershell
node scripts/moderar-perfil.mjs direccion --ocultar --prefix caudal --dry-run
```

`--ocultar` retira el perfil y la foto y no deja volver a publicarlo; `--restaurar` quita esa marca.

**Cuántas cuentas hay y cuántas se usan.** Solo lee y solo imprime totales (altas, visitas de los últimos 7 y 30 días, funciones usadas y clics en cada link de interés):

```powershell
node scripts/contar-usuarios.mjs --prefix caudal
```

Para este basta el *Readonly Token* de la consola de Upstash: ponlo en `.env.local` como `BD_DB_KV_REST_API_READ_ONLY_TOKEN`, junto a `BD_DB_KV_REST_API_URL`. No puede escribir, pero sí leer los datos de todo el mundo: trátalo como un secreto.

---

## Cuentas compartidas

Desde una cuenta propia, **Compartir** crea un enlace (`/unirse/<código>`) para que otra persona vea esa cuenta, y solo esa, con el permiso y el porcentaje que se elijan al invitarla.

- La cuenta y sus movimientos no se mueven ni se duplican: siguen en los datos de su titular. Quien se une recibe una membresía (`mbr`, en los datos del titular, que es la que manda) y un puntero (`shm`, en los suyos).
- `src/features/accounts/sharing.ts` es la **única** puerta a datos de otra persona. Comprueba la membresía bajo el cerrojo del titular y nunca devuelve nombres de otras cuentas, categorías propias que la cuenta no usa, tickets ni ids de usuario. Si añades algo a esa pantalla, pásalo por ahí y amplía el test de fugas de `sharing.test.ts`.
- El enlace vale una vez, caduca a los 7 días y solo se guarda su hash. Uno pendiente por cuenta, 5 personas por cuenta y 20 cuentas ajenas por persona.
- **Permisos** (`permissions.ts`): solo ver, ver y apuntar (cambia solo lo suyo) y gestionar (también lo de los demás). Invitar, quitar a alguien, cambiar permisos o porcentajes y borrar la cuenta es siempre del titular. Se leen de la fila del titular en cada lectura y cada escritura; una fila sin permiso es de antes de que los hubiera y vale como «gestionar», que es lo que se podía hacer. Cada nivel se prueba en `sharing-permissions.test.ts`, también llamando directamente a las acciones.
- **Porcentajes** (`shares.ts`): opcionales, en centésimas de punto; suman 100 como mucho, contando la invitación pendiente, y lo que falta es del titular. Con ellos, `getAccountsOverview` y `getAccountsHistory` suman solo su parte (`partCents`; el saldo entero sigue en `balanceCents`). Quien se une decide si suma la suya en su total (`inTotal`, en su puntero): sin eso, el saldo de una cuenta ajena no suma en sus totales. Nunca entra en sus presupuestos ni en sus gráficos de gastos.
- **Quién debe a quién** (`sharing-balance.ts`): cada gasto cuenta como pagado por quien lo apunta y se reparte con el porcentaje de su día. La fila `asp` del titular guarda desde cuándo se cuenta, los porcentajes de cada periodo y los pagos marcados, que no son gastos, ingresos ni traspasos.

---

## Enlace de un gasto dividido

Desde **Dividir gastos**, **Enlace** crea una página pública (`/reparto/<código>`) que cualquiera abre sin registrarse para ver su parte y avisar de que ya ha pagado. Es un enlace por reparto: se manda una vez al grupo y cada persona elige su nombre.

- `src/features/splits/share.ts` es la **única** puerta pública a un reparto. `openSplitLink` solo devuelve concepto, fecha, nombres, el nombre y la nota escritos para el enlace y la parte de la persona elegida. Si añades algo a esa página, pásalo por ahí y amplía el test de fugas de `share.test.ts`.
- «Ya he pagado» no marca nada: deja un aviso (`claim`) que confirma o rechaza quien creó el reparto. El ingreso se apunta al confirmar, bajo su cerrojo y una sola vez.
- El código solo se guarda como hash, caduca a los 30 días y deja de valer al anularlo, al crear otro y al borrar el reparto o la cuenta. Un enlace caducado, anulado o inventado responde lo mismo.
- La página es `noindex`, no envía `Referer`, tiene límite por IP y por enlace (`src/server/public-limit.ts`) y su vista previa en mensajería es siempre la misma, sin nombres ni importes.

---

## Arquitectura

- **Redis, sin SQL.** Todo vive en Upstash Redis. Cada usuario tiene sus propias claves (`u:<userId>:tx`, `:cat`, `:bud`, `:rcp`, `:ast`, `:ops`, `:wal`, `:wbal`, `:settings`, y las fotos en `:img:<fichero>` con su índice `:imgs`): hashes `id → fila`, de modo que una consulta nunca puede tocar datos de otra persona (salvo en una cuenta compartida, a través de `src/features/accounts/sharing.ts`). Hay claves globales para cuentas y sesiones (`ba:*`), caché de precios (`pc:*`), límites de uso (`rl:*`), cerrojos (`lock:*`), el contador de espacio de fotos (`stats:img:bytes`), los clics en los links de interés por enlace y día, sin quién pulsa (`links:clicks`) y el buzón del modo demo (`outbox:*`). Todas llevan delante `KV_PREFIX`.
- **Por qué no SQL.** Un usuario tiene como mucho unos miles de filas: cada tabla se lee entera de una vez (una sola orden a Redis) y se filtra, ordena y agrega en memoria. Evita migraciones y un servicio más, y encaja con el almacén gratuito de Vercel. Detalle de claves y API: `src/lib/db/index.ts`; capa de almacenamiento y drivers: `src/lib/kv/`.
- **Drivers del almacén.** `upstash` (producción), `file` (local, `./data/kv.json`) y `memory` (tests).
- **Tests.** `npm test` ejecuta Vitest con el almacén **en memoria**: no tocan ninguna base de datos. `npm run e2e` compila la app y la ejecuta con Playwright (Microsoft Edge del sistema) en el puerto 3100, con su propio almacén en fichero (`./data/e2e/kv.json`) y el modo demo: tampoco toca Upstash, aunque `.env.local` tenga las credenciales. Pruebas contra la base real de Upstash (solo cuando quieras comprobar la conexión):

  ```bash
  LIVE=1 npx vitest run src/lib/kv/kv.live.test.ts
  ```

  En PowerShell: `$env:LIVE="1"; npx vitest run src/lib/kv/kv.live.test.ts`.

---

## Scripts

| Script | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo en <http://localhost:3000>. Solo escucha en este equipo (`127.0.0.1`). |
| `npm run dev:lan` | Igual, pero accesible desde la red local (para probar en el móvil). En modo demo, cualquiera de esa red podría ver los códigos: solo en redes de confianza. |
| `npm run movil` | Sirve la app compilada solo en tu Wi‑Fi para probarla desde el móvil (escribe la dirección que hay que abrir). Entrada con correo y contraseña; es http sin cifrar: solo para pruebas con datos ficticios. |
| `npm run build` | Compilación de producción (antes, `prebuild` copia el motor de OCR a `public/tesseract`). |
| `npm start` | Arranca la versión compilada. |
| `postinstall` / `prebuild` | Automáticos: `scripts/tesseract-assets.mjs` copia el motor y los idiomas de Tesseract a `public/tesseract` (la CSP no permite CDN). |
| `npm run lint` | ESLint. |
| `npm test` | Tests unitarios e integración (Vitest, almacén en memoria). |
| `npm run test:watch` | Vitest en modo vigilancia. |
| `npm run typecheck` | Comprobación de tipos (TypeScript). |
| `npm run e2e` | Compila y ejecuta los tests de extremo a extremo (Playwright, con el Edge instalado). |
| `npm run avisos:claves` | Genera las claves de los avisos push en `.env.avisos`, para importarlas en Vercel. |
| `npm run icons` | Regenera todos los iconos y splash desde el símbolo de marca. |
| `npm run cap:sync` | Prepara la carcasa móvil y sincroniza Android e iOS. |
| `npm run cap:android` / `npm run cap:ios` | Abre el proyecto en Android Studio / Xcode. |

---

## Estructura

```
src/
  app/                 Rutas (App Router): landing, acceso, /app/*, /legal/*, /api/*
    (app)/app/         Pantallas privadas: inicio, movimientos, escanear, inversiones, carteras, ajustes
    api/               Endpoints (auth, tickets, mercado, carteras…)
  components/          ui/, charts/, shell/, pwa/
  features/            Lógica por funcionalidad (auth, transactions, receipts, investments, settings…)
  lib/                 Compartido: site.ts (marca, rutas, legal), kv/ (almacén), db/ (tablas), auth, dinero, fechas
  server/              Solo servidor: mailer, storage, sesión, API, mercado, cadenas
public/                offline.html, icons/, tesseract/ (motor OCR)
mobile/                Carcasa de Capacitor (www/, assets/, shell/)
android/, ios/         Proyectos nativos generados por Capacitor
scripts/               generate-icons.mjs, tesseract-assets.mjs
docs/                  Guías largas (despliegue, móvil, avisos)
data/                  (local, ignorado por git) almacén en fichero y secreto local
vercel.json            Región de las funciones (Frankfurt) y revisión diaria de los avisos
```

Nombre de la app, rutas y datos del titular: `src/lib/site.ts`.

---

## Móvil

Guía detallada: [docs/movil.md](docs/movil.md). Para publicar en Google Play: [docs/google-play.md](docs/google-play.md).

- **PWA** (sin tiendas): iPhone/iPad (Safari) **Compartir → Añadir a pantalla de inicio**; Android (Chrome) **Instalar** o menú ⋮ → **Instalar aplicación**; o **Ajustes → Instalar la app**. Por privacidad no se guardan datos financieros en el dispositivo: solo código estático y el motor de OCR.
- **Apps nativas** (Capacitor): carcasa fina que carga `https://app.beneficiodiario.com` (cambiable con `CAP_SERVER_URL`). El acceso con código por correo funciona dentro de la app. Android necesita Android Studio; iOS necesita un Mac con Xcode 16 o posterior.

```bash
npm run cap:sync      # PowerShell: igual; con otra URL: $env:CAP_SERVER_URL="https://..."; npm run cap:sync
npm run cap:android
npm run cap:ios       # solo en un Mac
```

---

## Seguridad y privacidad

- Cada consulta filtra por el usuario de la sesión; nunca por ids que lleguen del navegador. Únicas excepciones, las [cuentas compartidas](#cuentas-compartidas) y el [enlace de un gasto dividido](#enlace-de-un-gasto-dividido).
- Sesiones en cookies `HttpOnly` y `Secure` (en https); códigos de acceso guardados con hash, caducan a los 10 minutos y mueren a los 5 fallos; límite de uso por IP en Redis, común a todas las funciones.
- Topes contra el abuso: 5 correos cada 15 minutos y 12 al día por dirección y conexión, 30 al día por conexión y 280 al día en total; 120 tickets con foto y 20 MB por persona, 150 MB de fotos en total; una sola cuenta por correo aunque dos altas lleguen a la vez.
- El modo demo («Ver mi código») solo existe en local: nunca en Vercel, ni con correo real, ni en un servidor con dirección pública o con la base de datos en la nube en modo producción.
- Al borrar una cuenta se eliminan sus datos, sus fotos, sus sesiones y sus credenciales; un segundo barrido recoge cualquier escritura que estuviera en marcha.
- Cabeceras estrictas: CSP solo del propio origen, sin scripts ni analítica de terceros (única excepción, las guías públicas si se encienden los anuncios: [docs/adsense.md](docs/adsense.md)), HSTS, `frame-ancestors 'none'`, `Permissions-Policy` (solo cámara).
- Las llamadas externas (precios, cadenas, IA opcional, Brevo) las hace el servidor y solo envían lo imprescindible.
- Wallets en solo lectura: la app detecta y bloquea frases semilla y claves privadas.
- El service worker nunca guarda HTML, datos de la API ni nada privado.
- El usuario puede exportar sus datos y borrar su cuenta (con sus fotos) desde Ajustes.

Los textos de `/legal/*` están completos: titular BeneficioDiario (portal online sin personalidad jurídica propia) y `beneficiodiarioficial@gmail.com` como único contacto. Se generan a partir de `src/lib/site.ts` y `src/components/legal/legal-data.ts`; qué afirman y cuándo hay que tocarlos: [docs/despliegue.md](docs/despliegue.md#textos-legales-qué-afirman-y-cuándo-tocarlos).

---

## Problemas frecuentes

- **No llega el código por correo**: mira el registro de arranque de Vercel (`[correo] …`) y la sección Brevo de [docs/despliegue.md](docs/despliegue.md#2-brevo-correo-de-los-códigos).
- **Carpeta sincronizada con OneDrive/Dropbox**: bloquea ficheros de `node_modules` y `.next` (`EPERM`, `EBUSY`). Mejor trabaja fuera (p. ej. `C:\dev\caudal`) o pausa la sincronización. Si ya pasó: cierra `npm run dev`, borra `.next` y arranca de nuevo.
- **El puerto 3000 está ocupado**: `npm run dev -- -p 3001`. Quién lo usa en Windows: `netstat -ano | findstr :3000`.
- **Empezar de cero en local**: con el almacén en fichero, para el servidor y borra `data/`. Con Upstash y `KV_PREFIX=caudal:local`, los datos locales son solo las claves `caudal:local:*` de la base.
- **«Falta la conexión con la base de datos»** o error de configuración en Vercel: el almacén no está conectado a este proyecto o falta el prefijo `BD_DB`. Reconéctalo y redespliega.
- **La cámara no se abre**: exige https (o `localhost`) y el permiso del navegador.
- **Tras desplegar se ve una versión antigua**: la app avisa con «Hay una versión nueva» y un botón **Actualizar** en cada despliegue (`/sw.js` lleva dentro el commit). El aviso es de la web: la APK no se actualiza sola.
- **Al actualizar `tesseract.js`**: sube `CACHE_VERSION` en `src/components/pwa/sw.js`; los ficheros de `public/tesseract/` no llevan versión en el nombre y las apps instaladas seguirían con el motor anterior.
