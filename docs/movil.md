# Velora en el móvil

Hay dos formas de tener Velora como app. Las dos usan el mismo código y el mismo servidor: <https://app.beneficiodiario.com>.

| | PWA (instalada desde el navegador) | App nativa (Capacitor) |
| --- | --- | --- |
| Dónde se consigue | Desde la web, sin tiendas | Google Play y App Store |
| Actualizaciones | Al instante | Al instante (la app carga la web desplegada) |
| Cámara para tickets | Sí | Sí |
| Avisos | Sí (en iPhone, solo instalada) | Android sí; iOS no |
| Acceso | Código de 6 cifras por correo | Código de 6 cifras por correo |
| Coste | Ninguno | Cuentas de desarrollador (Google 25 USD una vez; Apple 99 USD/año) |

---

## 1. PWA

Ya está lista: manifiesto (`src/app/manifest.ts`), iconos (`public/icons`), service worker (`src/components/pwa/sw.js`) y página sin conexión (`public/offline.html`).

- **iPhone/iPad**: Safari → **Compartir** → **Añadir a pantalla de inicio** → **Añadir**. (En iOS solo Safari muestra estos pasos dentro de la app.)
- **Android**: Chrome muestra la tarjeta **Instala Velora en tu móvil** unos segundos después de entrar en la app, o menú ⋮ → **Instalar aplicación**.
- Si alguien pulsa **Ahora no**, la invitación no vuelve a salir en 30 días en ese dispositivo.

Qué guarda el service worker en el dispositivo: solo JavaScript/CSS versionado de Next, iconos, fuentes y el motor de OCR (`/tesseract`). **Nunca** HTML de la app, respuestas de `/api`, fotos de tickets ni nada con cookies. Sin conexión, cualquier página muestra “Estás sin conexión” con un botón **Reintentar**.

El service worker solo se registra en producción (`npm run build && npm start`). En desarrollo se desregistra solo. Para probarlo en local: `NEXT_PUBLIC_ENABLE_SW=1`.

---

## 2. Apps nativas con Capacitor

### Cómo funciona

Velora se renderiza en el servidor (sesiones, base de datos, API), así que no se puede exportar a ficheros estáticos. La app nativa es una **carcasa fina** que abre la web desplegada (`server.url` en `capacitor.config.ts`). Dentro del paquete solo van:

- `mobile/www/index.html`: pantalla de arranque.
- `mobile/www/offline.html`: se muestra si el servidor no responde (`server.errorPath`), con **Reintentar**.

Ambas se generan con `node mobile/prepare-shell.mjs` (incluido en `npm run cap:sync`) a partir de `mobile/shell/index.html` y `public/offline.html`, con la URL de `CAP_SERVER_URL` (o, si no está, `https://app.beneficiodiario.com`) incrustada.

La web sabe que está dentro de la app nativa porque el user agent termina en `ControlDiarioApp` (y por `window.Capacitor`); `isNativeShell()` de `@/components/pwa` lo comprueba.

### Requisitos

- **Android**: Android Studio reciente con el SDK 37 (Android 8.0 / API 26 como mínimo en el dispositivo). Funciona en Windows, macOS y Linux.
- **iOS**: un **Mac** con **Xcode 16 o posterior**. El proyecto usa Swift Package Manager (no hace falta CocoaPods). No se puede compilar ni firmar iOS desde Windows.

### Primer uso

```bash
# 1. Sincronizar. Por defecto apunta a https://app.beneficiodiario.com
npm run cap:sync
#    Con otra URL https (bash/zsh):
CAP_SERVER_URL=https://otro.dominio.com npm run cap:sync
#    PowerShell:
$env:CAP_SERVER_URL="https://otro.dominio.com"; npm run cap:sync

# 2. Abrir el IDE nativo
npm run cap:android      # Android Studio
npm run cap:ios          # Xcode (en un Mac)
```

Si las carpetas `android/` o `ios/` no existieran (p. ej. las borraste), se recrean con `npx cap add android` / `npx cap add ios` y después hay que volver a aplicar los cambios nativos de la sección [Configuración nativa aplicada](#configuración-nativa-aplicada) y ejecutar `npm run icons`.

### Probar contra tu ordenador (solo desarrollo)

```bash
npm run dev:lan                                             # como `npm run dev`, pero accesible desde tu red local
CAP_SERVER_URL=http://10.0.2.2:3000 npm run cap:sync        # emulador de Android
CAP_SERVER_URL=http://192.168.1.50:3000 npm run cap:sync    # móvil real en tu wifi (IP de tu PC)
```

Con una URL `http://` la configuración activa `cleartext` (tráfico sin cifrar) y la depuración del WebView (`chrome://inspect` en Android, Safari → Desarrollo en iOS). Añade esa URL a `TRUSTED_ORIGINS` en `.env.local` para que el acceso la acepte. En local, sin correo real, el código aparece en pantalla («Ver mi código»). Ojo: `npm run dev` solo escucha en tu propio equipo (`127.0.0.1`); con `npm run dev:lan` cualquiera conectado a tu misma red puede abrir la app y, en modo demo, ver el código de cualquier correo. Úsalo solo en una red de confianza y el tiempo justo. **Nunca publiques una compilación hecha así**: vuelve a ejecutar `cap:sync` con la URL https antes de compilar para tiendas.

### APK de prueba (`apk/velora-prueba.apk`)

Compilación de depuración que abre `https://app.beneficiodiario.com` (identificador `com.beneficiodiario.controldiario`). Se compila fuera de OneDrive, sobre una copia de `android/` en `%LOCALAPPDATA%caudal-androiduild`, junto al JDK y el SDK. No sirve para las tiendas (está firmada con la clave de depuración).

### Las invitaciones se abren en la app (Android App Links)

Los enlaces `https://app.beneficiodiario.com/unirse/<código>` se abren en la app si está instalada, y en el navegador si no. Intervienen tres piezas, que tienen que coincidir (lo comprueba `src/test/android-app-links.test.ts`):

- El `intent-filter` con `autoVerify` de `AndroidManifest.xml`, solo para `/unirse/`.
- `MainActivity.java` e `InviteLink.java`, que abren el enlace en el WebView. Solo aceptan invitaciones del servidor de la app.
- `public/.well-known/assetlinks.json`, con las huellas SHA-256 de los certificados con los que Google Play firma la app (Play Console → **Aumentar usuarios → Enlaces profundos** da el JSON). Una APK compilada a mano no las lleva: en ella las invitaciones se abren en el navegador.

Android comprueba `assetlinks.json` al instalar: despliega primero la web y después instala la APK. Para ver el resultado: `adb shell pm get-app-links com.beneficiodiario.controldiario` (tiene que decir `verified`).

En iOS no está configurado: las invitaciones se abren en Safari.

### Pagos con el móvil

En `/app/pagos-movil`. Los pagos **nunca se apuntan solos**: llegan a una bandeja, con la categoría que propongan las reglas, y se confirman, corrigen o descartan. El código está en `src/features/captures`.

**La dirección.** `POST /api/public/pagos`, la misma para Android y para Atajos:

```http
Authorization: Bearer <código del móvil>
Content-Type: application/json

{ "amount": "12,50 €", "merchant": "Café Inventado", "at": "2026-12-27T10:22:05+01:00", "id": "k3x9" }
```

- `amount` es lo único obligatorio (número o texto; sin moneda se usa la principal). `merchant` lleva el comercio; en un gasto dictado va `concept` en su lugar. `at` e `id` son opcionales: sin fecha es el momento en que llega, y un `id` repetido no crea otro pago. Cualquier otro campo se rechaza.
- Responde 202 sin decir nada más. Un código que falta, inventado o retirado da siempre el mismo 401.
- El código tiene 256 bits, se enseña una vez y se guarda solo su hash. Sirve para dejar pagos en la bandeja y para nada más. Hay uno por móvil y se retira desde la pantalla.
- Límites: 60 envíos cada 10 minutos por móvil, 200 pagos por confirmar y 10 móviles.
- Dos avisos del mismo importe y comercio en menos de 2 minutos son un solo pago, y la bandeja lo dice. Un pago confirmado se reconoce al importar después el extracto del banco.

**Android.** En `android/app/src/main/java/com/beneficiodiario/controldiario/payments/`:

| Fichero | Qué hace |
| --- | --- |
| `PaymentListener` | Servicio que recibe las notificaciones. Lista cerrada: solo `com.google.android.apps.walletnfcrel` (Google Wallet); las demás se descartan sin mirar su contenido. |
| `PaymentNotice` | Lee el aviso. Una devolución, un pago rechazado o una oferta se ignoran; lo que no se entiende entero no se envía, y la pantalla dice cuántos van. |
| `PaymentStore` | Código y pagos por enviar, cifrados con una clave del almacén de Android (AES-GCM). |
| `PaymentSender` | Envía y reintenta (de 1 minuto a 1 hora). Lo que el servidor no admite cuenta como no leído. Con un 401 se apaga y lo borra todo. |
| `PaymentCapture` | Enciende y apaga el servicio, que en el manifiesto viene con `enabled="false"`. |
| `PhonePaymentsPlugin` | Lo que puede pedir la web: `status`, `enable`, `disable` y `openAccessSettings`. |

Hacen falta dos pasos de la persona: aceptar la explicación en Velora y encender Velora en el **acceso a las notificaciones** de Android, que no se puede pedir con un diálogo. La web se actualiza sola y la app no: si la instalada es anterior, la pantalla dice que hay que actualizarla.

Google no documenta el texto de los avisos de Google Wallet. El lector sale de los que describen proyectos de código abierto (título = comercio, texto = «1,70 € con Visa ••1234») y se prueba con textos inventados (`PaymentNoticeTest`). **Antes de publicar hay que probarlo con un pago de verdad.**

Para probarlo:

1. Compila e instala la APK, entra en Velora y ve a **Movimientos → Pagos con el móvil → Activar**.
2. Si se instala desde el navegador o un chat, Play Protect puede bloquearla en algunos países solo por declarar este permiso, y desde Android 13 puede hacer falta **Ajustes → Aplicaciones → Velora → ⋮ → Permitir ajustes restringidos**. Con la prueba interna de Google Play se evitan las dos cosas.
3. Paga algo pequeño con Google Wallet. Tiene que salir en la bandeja en unos segundos. Prueba también sin conexión, y una devolución si puedes.

`./gradlew testDebugUnitTest` ejecuta los tests de Java, y `src/features/captures/android.test.ts` comprueba que la web, el manifiesto y Java dicen lo mismo.

**iPhone.** No necesita la app: la persona crea una automatización **Transacción** en Atajos que llama a la dirección de arriba, y un atajo aparte para Siri. La guía está en la propia pantalla, con los nombres de la ayuda de Apple en español y en inglés (27 de diciembre de 2026). Apple no documenta las cabeceras de «Obtener contenido de URL» ni qué datos da cada transacción, y hay quien cuenta que la automatización salta también con pagos rechazados o sin comercio: por eso todo pasa por la bandeja. Falta recorrerla en un iPhone.

### Cambiar el identificador de la app

El identificador es `com.beneficiodiario.controldiario`. Si quieres uno propio (p. ej. `com.tuempresa.caudal`), cámbialo **antes de la primera publicación** (después ya no se puede):

1. `capacitor.config.ts` → `appId`.
2. Android: `android/app/build.gradle` (`namespace` y `applicationId`), `android/app/src/main/res/values/strings.xml` (`package_name`, `custom_url_scheme`) y mueve `MainActivity.java` a la carpeta del nuevo paquete (`android/app/src/main/java/com/tuempresa/caudal/`) cambiando su línea `package`.
3. iOS: en Xcode, target **App → Signing & Capabilities → Bundle Identifier**.
4. `npm run cap:sync`.

### Configuración nativa aplicada

- **Android** (`android/app/src/main/AndroidManifest.xml`): permiso `CAMERA` (se pide al pulsar Escanear) y `POST_NOTIFICATIONS` (se pide al activar los avisos en Ajustes), icono, color y canal de los avisos, Firebase sin registro automático ni analítica, `uses-feature` de cámara no obligatorio, `<queries>` para que el selector de ficheros encuentre la app de cámara (Android 11+), orientación vertical, `allowBackup="false"` (las cookies de sesión no se copian a la nube de Google), y el servicio que lee los avisos de Google Wallet, apagado hasta que la persona lo activa ([Pagos con el móvil](#pagos-con-el-móvil)).
- **iOS** (`ios/App/App/Info.plist`): `NSCameraUsageDescription` y `NSPhotoLibraryUsageDescription` en español, región de desarrollo `es`, orientación vertical en iPhone, `ITSAppUsesNonExemptEncryption = false` (solo usa el cifrado estándar de HTTPS).
- **Iconos y splash**: generados por `npm run icons` (icono adaptativo de Android con degradado de marca y capa monocroma para iconos temáticos; splash claro y oscuro en Android e iOS). Si prefieres la herramienta oficial, los originales están en `mobile/assets/` y se usan con `npx @capacitor/assets generate --assetPath mobile/assets` (requiere instalar `@capacitor/assets`).

### Acceso dentro de la app nativa

El acceso es el **código de 6 cifras por correo**: se escribe el correo, llega el código (Brevo) y se introduce. Funciona dentro del WebView sin OAuth, así que no hay nada especial que hacer. El acceso social (Google, X) **no está habilitado**. Si algún día se activa, Google bloquea su OAuth en WebViews (`403 disallowed_useragent`), por eso `capacitor.config.ts` no incluye sus dominios en `allowNavigation`, y haría falta un flujo con el navegador del sistema.

### Publicar en las tiendas: checklist

Común:

- [ ] Web desplegada en https y estable (<https://app.beneficiodiario.com>); `cap:sync` hecho sin `CAP_SERVER_URL` o con una URL https.
- [ ] Política de privacidad accesible en `<APP_URL>/legal/privacidad` (titular: BeneficioDiario, contacto `beneficiodiarioficial@gmail.com`).
- [ ] Cuenta de prueba con datos de ejemplo para los revisores. Los revisores no pueden recibir un código en una bandeja que no controlan, así que dales una cuenta **con contraseña**: créala en **Crear cuenta → Prefiero usar contraseña** con un correo tuyo, añade unos movimientos de ejemplo y pásales el correo y la contraseña; entran desde **Entrar → Entrar con contraseña**.
- [ ] Capturas de pantalla del móvil (Inicio, Escanear, Inversiones, Carteras), icono 512/1024 (`public/icons/icon-512.png`, `mobile/assets/icon.png`), descripción en español.

Google Play: la clave de firma, la compilación, los textos de la ficha y las respuestas a las declaraciones están en [google-play.md](google-play.md).

App Store (App Store Connect, desde un Mac):

- [ ] Equipo de desarrollo en Xcode (**Signing & Capabilities**), `MARKETING_VERSION` y `CURRENT_PROJECT_VERSION`.
- [ ] **Product → Archive → Distribute App → App Store Connect**; prueba con TestFlight.
- [ ] **Etiquetas de privacidad**: Información de contacto (correo, nombre), Información financiera, Fotos (si el usuario sube tickets), Identificadores (id de usuario); vinculados al usuario, no usados para rastreo.
- [ ] URL de la política de privacidad y de soporte.
- [ ] **Inicio de sesión con Apple (guía 4.8)**: solo aplica si la app ofrece acceso con Google o X. Hoy no los ofrece (solo código por correo), así que no hace falta. Si se activan, habría que añadir también Iniciar sesión con Apple.
- [ ] Nota para revisión: explica que es una app de finanzas personales con cuenta propia, incluye la cuenta de prueba y menciona el escáner de tickets y las funciones de la app (Apple rechaza apps que sean “solo una web empaquetada”: la instalación, la cámara y la experiencia a pantalla completa ayudan, pero es una decisión de su revisión).
