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
- `public/.well-known/assetlinks.json`, con la huella SHA-256 del certificado que firma la APK. Hoy es la clave de depuración del equipo donde se compila la APK de prueba: una APK compilada en otro equipo no abrirá los enlaces.

Android comprueba `assetlinks.json` al instalar: despliega primero la web y después instala la APK. Para ver el resultado: `adb shell pm get-app-links com.beneficiodiario.controldiario` (tiene que decir `verified`).

En iOS no está configurado: las invitaciones se abren en Safari.

### Cambiar el identificador de la app

El identificador es `com.beneficiodiario.controldiario`. Si quieres uno propio (p. ej. `com.tuempresa.caudal`), cámbialo **antes de la primera publicación** (después ya no se puede):

1. `capacitor.config.ts` → `appId`.
2. Android: `android/app/build.gradle` (`namespace` y `applicationId`), `android/app/src/main/res/values/strings.xml` (`package_name`, `custom_url_scheme`) y mueve `MainActivity.java` a la carpeta del nuevo paquete (`android/app/src/main/java/com/tuempresa/caudal/`) cambiando su línea `package`.
3. iOS: en Xcode, target **App → Signing & Capabilities → Bundle Identifier**.
4. `npm run cap:sync`.

### Configuración nativa aplicada

- **Android** (`android/app/src/main/AndroidManifest.xml`): permiso `CAMERA` (se pide al pulsar Escanear) y `POST_NOTIFICATIONS` (se pide al activar los avisos en Ajustes), icono, color y canal de los avisos, Firebase sin registro automático ni analítica, `uses-feature` de cámara no obligatorio, `<queries>` para que el selector de ficheros encuentre la app de cámara (Android 11+), orientación vertical, `allowBackup="false"` (las cookies de sesión no se copian a la nube de Google).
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

Google Play (Play Console):

- [ ] **Avisos**: `android/app/google-services.json` en su sitio (sin él la compilación de publicación falla) y las claves en Vercel. Guía: [notificaciones.md](notificaciones.md).
- [ ] Versión: `versionCode` (entero que sube en cada envío) y `versionName` en `android/app/build.gradle`.
- [ ] Clave de firma: Android Studio → **Build → Generate Signed App Bundle** → crea un keystore (guárdalo fuera del repositorio con sus contraseñas: si lo pierdes no podrás actualizar) y activa **Play App Signing**.
- [ ] **Enlaces de invitación**: pon en `public/.well-known/assetlinks.json` la huella SHA-256 del certificado de firma de la app (Play Console → **Integridad de la app**) y quita la de depuración.
- [ ] Sube el `.aab` a una pista de prueba interna primero.
- [ ] **Seguridad de los datos**: declara datos personales (correo, nombre), información financiera (movimientos, inversiones introducidas por el usuario), fotos (tickets, solo si el usuario las sube), identificadores del dispositivo (el de los avisos, solo si el usuario los activa; finalidad: funciones de la app y comunicaciones del desarrollador); cifrados en tránsito; el usuario puede pedir su eliminación (borrar cuenta en Ajustes). Sin publicidad. Revisa con cuidado qué cuenta como «compartir»: la foto del ticket va a Anthropic si el usuario activa la lectura con IA, y las direcciones públicas de wallets se consultan en exploradores y nodos públicos de cada red.
- [ ] **Enlace web para eliminar la cuenta**: Google Play exige una URL donde pedir el borrado sin reinstalar la app. Puedes indicar `<APP_URL>/legal/privacidad#derechos` (explica cómo borrarla en Ajustes o por correo).
- [ ] Clasificación de contenido, público objetivo (los Términos permiten usarla desde los 14 años; elige los grupos de edad en coherencia), categoría **Finanzas**, permisos: cámara y notificaciones.
- [ ] Las apps financieras pueden requerir la declaración de **Funciones financieras** en Play Console: Velora es un gestor de finanzas personales sin préstamos ni operaciones.

App Store (App Store Connect, desde un Mac):

- [ ] Equipo de desarrollo en Xcode (**Signing & Capabilities**), `MARKETING_VERSION` y `CURRENT_PROJECT_VERSION`.
- [ ] **Product → Archive → Distribute App → App Store Connect**; prueba con TestFlight.
- [ ] **Etiquetas de privacidad**: Información de contacto (correo, nombre), Información financiera, Fotos (si el usuario sube tickets), Identificadores (id de usuario); vinculados al usuario, no usados para rastreo.
- [ ] URL de la política de privacidad y de soporte.
- [ ] **Inicio de sesión con Apple (guía 4.8)**: solo aplica si la app ofrece acceso con Google o X. Hoy no los ofrece (solo código por correo), así que no hace falta. Si se activan, habría que añadir también Iniciar sesión con Apple.
- [ ] Nota para revisión: explica que es una app de finanzas personales con cuenta propia, incluye la cuenta de prueba y menciona el escáner de tickets y las funciones de la app (Apple rechaza apps que sean “solo una web empaquetada”: la instalación, la cámara y la experiencia a pantalla completa ayudan, pero es una decisión de su revisión).
