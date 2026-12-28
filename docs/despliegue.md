# Despliegue de Velora

Producción: **Vercel** (proyecto nuevo) + **Upstash Redis** (base de datos, almacén gratuito de Vercel) + **Brevo** (correo del código de acceso). Dirección: <https://app.beneficiodiario.com>.

Orden recomendado: [1 Vercel](#1-desplegar-en-vercel) → [2 Brevo](#2-brevo-correo-de-los-códigos) → [3 Rotar claves](#3-rotar-las-claves-de-la-base-de-datos) (cuando toque) → [4 Límites](#4-límites-del-plan-gratuito) → [5 Variables](#5-variables-en-vercel) → [6 Comprobaciones](#6-comprobaciones-tras-desplegar). Alternativa con servidor propio: [7 Docker](#7-servidor-propio-docker-vía-secundaria).

---

## 0. Dónde está el código

Repositorio `beneficiodiario/prueba_1` de GitHub, rama **`App`**. Esa rama no comparte historial con `main` (que es el portal): **no las mezcles** ni abras un *pull request* de una a otra. El repositorio es público: no subas nunca `.env.local` ni ninguna clave.

## 1. Desplegar en Vercel

1. En Vercel: **Add New… → Project** e importa `beneficiodiario/prueba_1` como un proyecto **nuevo** (por ejemplo `beneficiodiario-app`). El proyecto que ya existe aloja el portal: no lo reutilices. En **Framework Preset** debe salir Next.js; no cambies el comando de compilación.
   - Vercel toma `main` por defecto: en **Settings → Environments → Production → Branch Tracking** pon `App` y despliega esa rama (un *commit* nuevo en `App`, o **Deployments → Create Deployment → App**). El primer despliegue automático desde `main` fallará o mostrará el portal: es normal, ignóralo.
   - En **Settings → Git → Ignored Build Step** del proyecto nuevo, usa `[ "$VERCEL_GIT_COMMIT_REF" != "App" ]` para que no intente compilar el portal. En el proyecto del portal, `[ "$VERCEL_GIT_COMMIT_REF" = "App" ]` para que no intente compilar la app.
2. **Storage** (en el proyecto) → conecta el almacén ya existente `BeneficioDiario_upstash_database`. Cuando pida el **prefijo personalizado**, escribe `BD_DB`. Vercel crea solo `BD_DB_KV_REST_API_URL`, `BD_DB_KV_REST_API_TOKEN` y las demás variables de la integración, en todos los entornos que marques (Production y Preview como mínimo).
3. **Settings → Environment Variables**: añade
   - `BREVO_API_KEY` (necesaria para que lleguen los códigos; ver [Brevo](#2-brevo-correo-de-los-códigos)).
   - `BETTER_AUTH_SECRET` (recomendada; genera el valor con `npx @better-auth/cli secret`).
   - `MAIL_FROM` (opcional).

   No hace falta nada más. **No definas `KV_PREFIX`** (por defecto es `caudal` en producción y `caudal:preview` en las vistas previas) ni `DEMO_OUTBOX`: en Vercel el código lo ignora siempre, en producción y en vistas previas.
4. **Deploy**.
5. **Settings → Domains** → añade `app.beneficiodiario.com`. Vercel muestra el registro DNS que necesita: crea en el DNS de `beneficiodiario.com` un **CNAME** de `app` con el valor que indique (normalmente `cname.vercel-dns.com` o el valor propio del proyecto; usa el que muestre Vercel). Espera a que el dominio aparezca como válido.
6. Recorre la [lista de comprobación](#6-comprobaciones-tras-desplegar).

Región de las funciones: `vercel.json` fija `"regions": ["fra1"]` (Frankfurt), junto a la base de datos. Si tu almacén está en otra región, cámbiala por la más cercana.

Si no defines `NEXT_PUBLIC_APP_URL`, en producción la app usa `https://app.beneficiodiario.com`. Las vistas previas de Vercel (ramas) aceptan su propia dirección para el acceso, así que se pueden probar sin tocar el dominio. Usan la misma base de datos pero con otro prefijo de claves (`caudal:preview`) y otro secreto de sesión: no ven las cuentas ni los datos de producción, y una sesión de una vista previa no vale en producción. Sí comparten los cupos del plan (espacio y comandos).

---

## Acceso para el equipo de QA

- **Usar la app**: el dominio de producción (`app.beneficiodiario.com`) es público; cada persona crea su cuenta. No necesitan cuenta de Vercel ni de GitHub. Con Brevo configurado entran con código por correo; sin él, con correo y contraseña. Las vistas previas de Vercel, en cambio, piden iniciar sesión en Vercel.
- **Código en GitHub**: la lectura ya es pública. Para que puedan subir cambios: repositorio → **Settings → Collaborators → Add people** (el acceso alcanza a todo el repositorio, portal incluido).
- **Panel de Vercel** (registros, variables): el plan gratuito no admite miembros de equipo; hace falta un plan de pago.

---

## 2. Brevo (correo de los códigos)

Brevo envía el código de 6 cifras. El plan gratuito permite unos **300 correos al día**. No hace falta dominio propio.

1. Crea una cuenta gratuita en <https://www.brevo.com/>.
2. **Remitente**: en **Remitentes, dominios e IP dedicadas → Remitentes** añade `beneficiodiarioficial@gmail.com` y verifícalo con el enlace que llega a esa bandeja. Un Gmail se puede verificar como remitente sin tener dominio.
3. Brevo pide **verificar el teléfono por SMS** antes de dejar crear claves de API.
4. **SMTP y API → Claves de API → Generar una nueva clave** (con permiso de correo transaccional). Cópiala: solo se muestra una vez.
5. En Vercel, pégala como `BREVO_API_KEY` y redespliega.
6. En Brevo, **Seguridad → Direcciones IP autorizadas**: deja el bloqueo por IP **desactivado** para la API. Las funciones de Vercel cambian de IP y, si hay lista blanca, Brevo rechazaría los envíos.
7. `MAIL_FROM` es opcional. Si no lo defines, se usa un remitente verificado de la cuenta, con preferencia por los de un dominio autenticado. Si lo defines y Brevo no lo tiene verificado, se ignora y queda un aviso en el registro. Formato: `Velora <info@beneficiodiario.com>`.
8. **Autentica el dominio** (recomendado): con un remitente de Gmail el correo no puede ir firmado por un dominio propio y es fácil que acabe en spam o rechazado. En Brevo, **Remitentes, dominios e IP dedicadas → Dominios** añade `beneficiodiario.com`, copia en el DNS de IONOS los registros que indique y crea el remitente `info@beneficiodiario.com`. La app lo usa sola en cuanto aparece autenticado (tarda hasta 10 minutos).

Si un código no llega, busca en Vercel → Logs la línea `[correo] aceptado por Brevo: <identificador>; remitente <correo>` y ese envío en Brevo → **Transaccional → Registros**: ahí dice si se entregó, rebotó o se bloqueó. «Aceptado» no significa «entregado».

Al arrancar, el servidor escribe una línea en el registro (Vercel → Logs):

- `[correo] brevo: clave válida; …; remitente <correo>`: todo bien.
- `[correo] brevo NO FUNCIONA: <motivo>`: clave mal copiada, sin remitente verificado, bloqueo por IP, etc.
- `[correo] SIN CONFIGURAR: define BREVO_API_KEY…`: falta la variable.

En producción el contenido de los correos nunca se escribe en los registros.

**Topes de envío** (protegen el cupo gratuito y evitan que alguien bombardee una dirección):

- Desde una misma conexión (IP), cada dirección recibe como mucho **5 correos cada 15 minutos y 12 al día**, exista o no la cuenta. Sumando todas las conexiones, un buzón no recibe más de 10 cada 15 minutos ni 30 al día: así nadie puede dejar a otra persona sin códigos desde una sola conexión, ni inundarle el buzón.
- Una misma conexión no puede provocar más de **30 correos al día** en total, para que nadie agote el cupo de todos pidiendo códigos para direcciones inventadas.
- En total, **280 correos al día** (`MAIL_DAILY_LIMIT`, día UTC), algo por debajo de los 300 de Brevo. Al llegar, la pantalla lo dice («Hoy ya no podemos enviar más correos…») y quien tenga contraseña sigue entrando con ella; queda un aviso en el registro (`[correo] AVISO: alcanzado el tope diario…`). Si contratas un plan mayor de Brevo, sube `MAIL_DAILY_LIMIT`.
- Si Brevo falla al enviar un código (clave caducada, remitente sin verificar…), la pantalla de acceso muestra un error en vez de «código enviado».

**Sin `BREVO_API_KEY`** la app funciona igual, pero solo con correo y contraseña: no ofrece códigos ni restablecer la contraseña por correo.

---

## 3. Rotar las claves de la base de datos

1. Vercel → **Storage** → el almacén de Upstash → rota o restablece las credenciales (también puedes hacerlo desde la consola de Upstash).
2. Actualiza el proyecto: la integración suele refrescar las variables `BD_DB_*` sola; si no, copia los dos valores nuevos a Vercel (`BD_DB_KV_REST_API_URL`, `BD_DB_KV_REST_API_TOKEN`).
3. **Redespliega** el proyecto (las variables nuevas solo valen para despliegues nuevos).
4. En tu equipo, actualiza `.env.local`: ejecuta `vercel env pull .env.local` o pega a mano los dos valores nuevos. Si usas `vercel env pull`, comprueba después que `KV_PREFIX=caudal:local`, `MAIL_TRANSPORT=log` y `DEMO_OUTBOX=1` siguen en el fichero (el comando lo sobrescribe y no los trae de Vercel).

**Efecto**: si no has definido `BETTER_AUTH_SECRET`, el secreto de sesión se deriva del token (y del prefijo de claves, para que cada entorno tenga el suyo), y al rotarlo **todo el mundo se desconecta una vez** (los datos no se pierden). Con `BETTER_AUTH_SECRET` fijado, la rotación no afecta a las sesiones. Por eso conviene fijarlo antes de abrir al público.

Guarda el valor de `BETTER_AUTH_SECRET` en un gestor de contraseñas: si lo cambias, también se cierran todas las sesiones.

---

## 4. Límites del plan gratuito

**Upstash Redis (gratuito)**: 250 MB de datos y 500.000 comandos al mes.

- Una visita a una pantalla cuesta unos pocos comandos (sesión, límites de uso y las tablas que lea). Con uso personal o de un grupo pequeño sobra; más usuarios activos consumen comandos en proporción.
- **Las fotos de tickets son lo primero que llena la base**: se guardan dentro de Redis, ya recomprimidas (cada una, ~100–300 KB; tope de 400 KB por fichero). Para que nadie pueda llenar la base y dejar el servicio sin espacio para sesiones y datos, hay tres cupos:
  - **Por persona**: 120 tickets con foto **y** 20 MB de fotos (lo que llegue antes), y 5.000 movimientos. Al llegar al tope, el gasto se guarda sin la foto y la app sugiere borrar tickets antiguos.
  - **Global**: las fotos de todos los usuarios no pueden pasar de **150 MB** (`PHOTO_STORAGE_BUDGET_MB`, por si cambias de plan). Con el cupo global lleno la app sigue funcionando: los gastos escaneados se guardan sin la foto. 150 MB son del orden de 500–1.100 fotos sumando a todos.
  - El contador global vive en la clave `stats:img:bytes`; baja solo al borrar tickets o cuentas.
- **Comandos**: preguntar por la sesión cuesta 2 comandos; una pantalla de la app, entre 5 y 12; entrar con un código, unos 17 entre pedirlo y comprobarlo. Una visita anónima a la portada no cuesta ninguno. 500.000 al mes dan para del orden de 1.500–2.500 pantallas al día entre todos los usuarios.
- **Abuso**: los límites de intentos de las rutas de acceso se cuentan en Redis, pero quien ya está bloqueado deja de gastar comandos (se frena en memoria), y el resto de rutas de `/api/auth` se limitan solo en memoria. Un ataque repartido entre muchas IP sí podría consumir comandos: si ves tráfico anómalo, activa en Vercel **Firewall → Attack Challenge Mode** o añade una regla de límite de peticiones para `/api/auth/*` (según lo que permita tu plan).
- **Al llegar al límite**, las peticiones a la base de datos fallan (la app deja de funcionar, o de guardar) hasta que empieza el mes siguiente (comandos) o hasta que liberes espacio o cambies de plan (datos).
- **Cómo vigilarlo**: consola de Upstash (<https://console.upstash.com/>) → tu base de datos → pestaña de uso/`Usage`: tamaño de datos y comandos del mes. Revísalo de vez en cuando; Upstash también puede avisar por correo al acercarse al límite.

**Vercel Hobby**: las funciones tienen un tiempo máximo de ejecución más corto que en planes de pago (la lectura de tickets con IA declara `maxDuration = 40` s) y el cuerpo de una petición no puede pasar de **4,5 MB**. La app ya lo tiene en cuenta: las fotos se reducen en el navegador antes de subirse. El plan Hobby es para uso no comercial; si el proyecto pasara a ser comercial, Vercel exige un plan de pago.

---

## 5. Variables en Vercel

Resumen de lo que hay que tocar a mano. La tabla completa está en el [README](../README.md#variables-de-entorno) y en [`.env.example`](../.env.example).

| Variable | Necesaria | Notas |
| --- | --- | --- |
| `BD_DB_KV_REST_API_URL`, `BD_DB_KV_REST_API_TOKEN` | Sí | Las crea la integración (prefijo `BD_DB`). |
| `BREVO_API_KEY` | Sí, para correos reales | Sin ella nadie recibe el código. |
| `BETTER_AUTH_SECRET` | Recomendada | Sin ella se deriva del token de la base de datos. |
| `MAIL_FROM` | No | Por defecto, un remitente verificado de Brevo (antes los de un dominio autenticado). |
| `ANTHROPIC_API_KEY` | No | Lectura de tickets con IA. |
| `COINGECKO_API_KEY` | No | Más límite de precios. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `CRON_SECRET`, `FIREBASE_SERVICE_ACCOUNT`, `PUSH_ADMIN_EMAILS` | No | Avisos push, solo en Production: [notificaciones.md](notificaciones.md). |
| `CONNECTIONS_KEY` | No | Conexiones con brókers y exchanges: [cómo generarla](#conexiones-con-brókers-y-exchanges). |
| `MAIL_DAILY_LIMIT` | No | Tope de correos al día (280). Súbelo si amplías el plan de Brevo. |
| `PHOTO_STORAGE_BUDGET_MB` | No | Espacio para fotos de todos los usuarios (150). Súbelo si amplías el plan de Upstash. |
| `KV_PREFIX` | **No definir** | `caudal` en producción, `caudal:preview` en vistas previas. |
| `DEMO_OUTBOX` | **No definir** | Solo local; en Vercel se ignora siempre. |

---

## 6. Comprobaciones tras desplegar

- [ ] El despliegue termina sin errores y <https://app.beneficiodiario.com> carga con candado (https).
- [ ] Registro de arranque: `[correo] brevo: clave válida…`.
- [ ] **Crear cuenta** con un correo tuyo → llega el código de 6 cifras → entras. En pantalla **no** aparece «Ver mi código».
- [ ] Cierra sesión y vuelve a entrar con otro código.
- [ ] Crea un gasto y recarga: sigue ahí.
- [ ] Escanea una foto de un ticket y guárdala: la foto se ve después en el movimiento.
- [ ] Inversiones: aparecen precios.
- [ ] `/legal/privacidad` y `/legal/aviso-legal` muestran BeneficioDiario y `beneficiodiarioficial@gmail.com`.
- [ ] En la consola de Upstash se ven las claves con prefijo `caudal:` (no `caudal:local:`).
- [ ] Desde el móvil: se puede instalar como app (PWA).
- [ ] En una ventana privada, `/app/asistentes` enseña su resumen, y al mandar el enlace por WhatsApp sale con su título y su imagen.

---

## 7. Servidor propio (Docker, vía secundaria)

El `Dockerfile` hace tres etapas (dependencias → compilación → ejecución), usa `node:24-bookworm-slim`, corre como el usuario sin privilegios `node`, expone el puerto 3000, declara el volumen `/app/data` y tiene *healthcheck*. En la imagen vienen fijados `KV_FILE=/app/data/kv.json`, `STORAGE_DRIVER=disk` y `UPLOADS_DIR=/app/data/uploads`.

```bash
docker build -t caudal --build-arg NEXT_PUBLIC_APP_URL=https://caudal.tudominio.com .
```

Dos formas de ejecutarlo, con un `.env.production` (en el servidor, nunca en git):

**A) Con Upstash Redis** (sin estado en la base de datos):

```
BD_DB_KV_REST_API_URL=...
BD_DB_KV_REST_API_TOKEN=...
BETTER_AUTH_URL=https://caudal.tudominio.com
BREVO_API_KEY=...
```

```bash
docker run -d --name caudal --restart unless-stopped -p 127.0.0.1:3000:3000 \
  -v caudal-data:/app/data --env-file .env.production caudal
```

El volumen solo guarda las fotos (`STORAGE_DRIVER=disk`). Si prefieres que vayan también a Redis, añade `STORAGE_DRIVER=kv` y quita el volumen.

**B) Almacén local en fichero** (una sola instancia, no escala): no pongas credenciales de Upstash. `.env.production` lleva `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` y el correo (`BREVO_API_KEY`, o `SMTP_URL` con `MAIL_TRANSPORT=smtp`). `BETTER_AUTH_SECRET` es obligatorio: en producción sin Upstash la app no arranca sin él. Datos en `/app/data/kv.json`, fotos en `/app/data/uploads`; conserva el volumen. No ejecutes varias réplicas con este modo.

Copia de seguridad del volumen: `docker run --rm -v caudal-data:/data -v "$PWD":/out alpine tar czf /out/caudal-data.tgz -C /data .` Con Upstash, los datos están en Upstash (usa sus copias o exportaciones).

HTTPS con un proxy: Caddy (certificado automático)

```
caudal.tudominio.com {
  reverse_proxy 127.0.0.1:3000
  request_body {
    max_size 10MB
  }
}
```

o Nginx (`client_max_body_size 10m;`, `proxy_set_header Host $host;`, `X-Forwarded-For`, `X-Forwarded-Proto https`). Detrás de un proxy, define `TRUSTED_PROXIES` con sus IPs (o `IP_ADDRESS_HEADERS` con la cabecera que fije tu proxy) para que el límite de intentos distinga a cada visitante; si falta, el servidor lo avisa al arrancar (`[acceso] AVISO…`). No expongas el puerto 3000 directamente a internet: sin proxy, la IP del visitante se puede falsificar.

El modo demo («Ver mi código») no funciona en un servidor público: en producción solo se enciende con `DEMO_OUTBOX=1`, una URL de `localhost` y el almacén en fichero (nunca con la base de datos de Upstash). Aunque alguien copie al servidor un `.env.local` de desarrollo, sigue apagado.

Sin Docker: `npm ci && npm run build && NODE_ENV=production npm start`, con systemd o pm2.

---

## Conexiones con brókers y exchanges

Cada persona puede conectar Interactive Brokers, Trading 212, Indexa Capital, Bitvavo y Bit2Me con una clave de solo lectura. La función aparece cuando el servidor tiene `CONNECTIONS_KEY`, la clave maestra que cifra las demás.

**Para encenderla:**

1. Genera la clave maestra en tu equipo:

   ```bash
   node -e "console.log('k1:'+require('crypto').randomBytes(32).toString('base64'))"
   ```

2. Guárdala en un gestor de contraseñas. Si se pierde, lo ya conectado no se puede volver a leer y cada persona tendría que poner su clave otra vez.
3. Ponla en Vercel como `CONNECTIONS_KEY`, marcada como «Sensitive» y solo en Production, y vuelve a desplegar. Para las vistas previas usa otra distinta.
4. Comprueba que está también `CRON_SECRET`: la lectura diaria va dentro de `/api/cron/avisos`.
5. Conecta primero una cuenta tuya de cada proveedor y compara con lo que enseña su web. Los adaptadores están probados con respuestas simuladas a partir de la documentación oficial, no con cuentas reales.

**Para cambiarla**, pon la nueva delante y la anterior detrás, con otro nombre y separadas por una coma (`k2:…,k1:…`), y vuelve a desplegar. Cada conexión se cifra con la nueva en su siguiente lectura: deja pasar unos días antes de quitar la anterior. Las que fallan porque su clave ha caducado o ya no vale no se vuelven a cifrar hasta que la persona la cambie; al quitar la anterior, esas piden la clave otra vez.

**Para apagarla**, borra la variable, quita `routes.connections` de `FEATURE_PATHS` (`src/lib/public-features.ts`), que es lo que la anuncia a quien no tiene cuenta, y vuelve a desplegar. Las operaciones ya traídas se quedan y las claves siguen cifradas en la base de datos, sin nadie que pueda leerlas, hasta que se borre la cuenta o se vuelva a encender.

La lectura diaria revisa hasta 40 cuentas en 45 segundos, empezando por las que llevan más tiempo sin leerse. Los límites están en `src/features/connections/server/daily.ts`.

---

## Planes de pago

Investor está construido entero, pero no se vende. Hay dos fases y un solo interruptor:

| | Ahora (por defecto) | A la venta |
| --- | --- | --- |
| Quién usa Investor | Los correos de `PLANS_PREVIEW_EMAILS` | Quien lo paga, y esos correos |
| Límites del plan gratis | Ninguno | 10 cuentas, 10 wallets e inversiones, 35 fotos de tickets al mes; sin compartir cuentas ni CSV |
| Web y pantalla «Planes» | Investor y Autónomo difuminados. Ni sus precios ni sus ventajas llegan al navegador | Investor con su precio y sus ventajas; Autónomo sigue difuminado |

**Para probarlo:** añade en Vercel `PLANS_PREVIEW_EMAILS` con los correos separados por comas y vuelve a desplegar. Solo vale para cuentas con el correo verificado.

**Para venderlo**, por este orden:

1. **Requisitos fuera del código.** Quien cobra tiene que identificarse con nombre, NIF y domicilio (art. 10 de la LSSI) y tributar por ello: el aviso legal de hoy no sirve para vender. El plan gratuito de Vercel no admite uso comercial. Tampoco lo admiten Yahoo Finance ni el plan gratuito de CoinGecko, de donde salen los precios.
2. **Espacio para las fotos.** Investor ofrece 100 tickets con foto al mes y gratis 35, pero hoy caben 120 fotos por persona en total y 150 MB entre todos (apartado 4). Hay que ampliar la base de datos o llevar las fotos a otro almacén, y subir después los topes de `src/features/receipts/server/service.ts` y `PHOTO_STORAGE_BUDGET_MB`.
3. **Textos.** Los términos y la privacidad añaden solos lo de los planes al encenderlo (`src/components/legal/paid-plans.tsx`), incluida la devolución a 14 días: revísalo antes. Cambia a mano la pregunta «¿Es gratis?» (`src/components/marketing/content.ts` y `content-i18n.ts`), las guías (`guides.ts` y `guides-en.ts`) y el apartado «Precio» de `llms.ts`: hoy dicen que los planes de pago llegarán más adelante.
4. **Stripe.** Crea el webhook hacia `https://app.beneficiodiario.com/api/links/webhook` con los eventos `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `charge.refunded` y `charge.dispute.closed`. Pon en Vercel `STRIPE_SECRET_KEY` y `STRIPE_WEBHOOK_SECRET`. Prueba primero con las claves de prueba, pero en una vista previa (guarda sus datos aparte) y con las variables puestas solo en «Preview»: en producción, cualquiera compraría con una tarjeta de prueba.
5. **Interruptor.** `PLANS_PAYMENTS=on` y vuelve a desplegar. Desde ese momento se vende y se aplican los límites. Nadie pierde nada: quien ya tenga más de lo que cabe lo conserva, pero no puede añadir.

Los precios están en `src/features/plans/prices.ts` y los límites en `src/features/plans/rules.ts`. Es un pago único de 12 meses: no se renueva solo. La revisión diaria (`/api/cron/avisos`) avisa por correo 15 días antes de que acabe; para eso necesita `CRON_SECRET`, aunque no haya claves de avisos push. Para devolver un pago, hazlo entero desde Stripe: el plan se quita solo, igual que si el banco da la razón a quien reclama el cobro. Una devolución parcial no lo quita. Si alguien paga dos veces el informe del mismo ejercicio, el segundo cobro se devuelve solo.

---

## Textos legales: qué afirman y cuándo tocarlos

Los textos de `/legal/*` están completos y se generan a partir de dos ficheros, sin marcadores por rellenar:

- **Quién está detrás** (`legal` en `src/lib/site.ts`): BeneficioDiario, portal online sin personalidad jurídica propia, con `beneficiodiarioficial@gmail.com` como único dato de contacto. No se publican teléfono ni dirección postal.
- **Qué se hace con los datos** (`src/components/legal/legal-data.ts`): plazos (`retention`), proveedores (`infrastructureProviders`: Vercel, Upstash y Brevo; `aiProvider`: Anthropic, solo si se activa la lectura con IA), datos guardados (`storedData`), fuentes de precios y de cadenas, y el inventario de cookies.

Lo que afirman y debe seguir siendo cierto:

- **Plazos**: código de acceso, 10 minutos; sesión, 30 días sin uso; enlace de contraseña, 1 hora. Un test (`legal-data.test.ts`) los compara con `src/lib/auth.ts`: si cambias uno, falla hasta que cambies el otro.
- **Conservación**: los datos viven mientras exista la cuenta y se borran al eliminarla (Ajustes → Eliminar cuenta, o por correo). La app no promete copias de seguridad ni guarda registros propios: los registros técnicos son los de Vercel, Upstash y Brevo, con sus plazos.
- **Ubicación**: funciones y base de datos en Fráncfort (`vercel.json` → `fra1`; almacén de Upstash en `fra1`). Si mueves cualquiera de los dos, actualiza `location` en `infrastructureProviders`.
- **Proveedores nuevos**: si añades otro servicio que reciba datos personales (analítica, otro correo, otro almacén), añádelo a `legal-data.ts` antes de desplegar; la política, la landing y `/llms-full.txt` se actualizan solas.
- **`public/.well-known/security.txt`**: ya apunta a `beneficiodiarioficial@gmail.com`. Renueva `Expires:` antes del 1 de diciembre de 2027 (el estándar pide como máximo un año).

Si el proyecto cambiara de naturaleza (una empresa detrás, planes de pago), hay que revisar los textos: están escritos para un portal sin ánimo comercial (ver [Planes de pago](#planes-de-pago)). La publicidad de las guías ya está descrita, pero encenderla exige además identificar al titular: [adsense.md](adsense.md).
