# Velora en Google Play

Nombre del paquete: **`com.beneficiodiario.controldiario`**

Es permanente: una vez creada la app en Play Console no se puede cambiar. Tiene que ser este, porque es el que usan los avisos (Firebase), los enlaces de invitación (`assetlinks.json`) y el enlace a la ficha que lleva la app. Que ponga «controldiario» no lo ve nadie salvo en la dirección de la ficha: el nombre visible es Velora.

Normas comprobadas en la ayuda de Google el 25 de diciembre de 2026. Los enlaces están al final.

## Antes de empezar

- **Cuenta de desarrollador**: 25 USD, un solo pago. Es el único coste.
- **Personal o de organización.** Google exige cuenta de organización (con número D-U-N-S) a las apps de «productos y servicios financieros»: banca, préstamos, bolsa, fondos, monederos y casas de cambio de criptomonedas. Velora solo lleva la cuenta de lo que apuntas y no hace ninguna de esas cosas, pero la norma no aclara el caso de los gestores de solo lectura. Con una cuenta personal existe el riesgo de que pidan pasar a una de organización.
- **Cuenta personal creada después del 13 de noviembre de 2023**: para pasar a producción hace falta una prueba cerrada con 12 personas apuntadas durante 14 días seguidos. La prueba interna no lo exige.

## Clave de firma

Google Play solo acepta actualizaciones firmadas con la misma clave de subida. Está fuera del repositorio, y `android/keystore.properties` (ignorado por git) dice dónde:

```properties
storeFile=<ruta del .p12, con barras normales>
storePassword=<contraseña>
keyAlias=<alias>
keyPassword=<contraseña>
```

Guarda una copia del `.p12` y de ese fichero en otro sitio. Si se pierden, con Play App Signing se puede pedir a Google el cambio de la clave de subida, pero mientras tanto no se puede actualizar la app.

## Compilar

Hacen falta el JDK 21, el SDK 37 de Android, `android/keystore.properties` y `android/app/google-services.json` ([notificaciones.md](notificaciones.md)). En PowerShell, desde la raíz:

```powershell
$env:ANDROID_HOME = "<ruta del SDK>"
node mobile/prepare-shell.mjs
npx cap sync android
cd android
.\gradlew bundleRelease
```

El paquete queda en `android/app/build/outputs/bundle/release/app-release.aab`. Comprueba antes que `CAP_SERVER_URL` no está definida: si lo está, la app abriría ese servidor.

Cada envío necesita un `versionCode` mayor que el anterior (`android/app/build.gradle`). Los cambios de la web no necesitan envío: la app carga la web desplegada. El bloqueo y los widgets sí: hasta que se instale una versión que los lleve, Ajustes dice que hay que actualizar la app. **Despliega la web y publica la versión el mismo día**, o ese texto mandará a la gente a una actualización que aún no está.

## Pasos en Play Console

1. **Crear app**: nombre, paquete, idioma español (España), **App**, **Gratis**, correo de contacto y declaraciones. Una app publicada como gratis no puede pasar a ser de pago.
2. **Prueba interna → Crear versión**: acepta Play App Signing con la clave que genera Google, sube el `.aab` y añade tu correo como tester. Instálala desde el enlace y prueba el acceso, el escáner, los avisos y una invitación antes de seguir.
3. **Contenido de la app**: las [declaraciones](#declaraciones) de abajo.
4. **Ficha principal**: los [textos](#ficha) y los [gráficos](#gráficos). Añade la traducción al inglés.
5. **Prueba cerrada** con los 12 testers si tu cuenta la necesita, y después **Producción**.
6. **Enlaces de invitación**: `public/.well-known/assetlinks.json` ya lleva las tres huellas SHA-256 con las que firma Google Play. Si cambias la clave de firma, copia el JSON nuevo de **Aumentar usuarios → Enlaces profundos**. Una APK que no venga de Google Play abre las invitaciones en el navegador.

Si al registrar el paquete pide demostrar que es tuyo (pasa cuando la app ya se instaló fuera de Google Play), da un texto: guárdalo en `android/app/src/main/assets/adi-registration.properties`, ejecuta `.\gradlew assembleRelease`, sube la APK y borra el fichero.

## Ficha

Categoría **Finanzas**. Correo de contacto `beneficiodiarioficial@gmail.com`. Sitio web `https://app.beneficiodiario.com`.

### Español (es-ES)

Nombre (máximo 30):

```text
Velora: gastos e inversiones
```

Descripción corta (máximo 80):

```text
Apunta gastos, escanea tickets y sigue tus inversiones y wallets en un sitio.
```

Descripción completa (máximo 4000):

```text
Velora junta en un solo sitio lo que gastas, lo que ingresas y lo que tienes invertido.

APUNTA EN SEGUNDOS
• Haz una foto al ticket: Velora lee el comercio, la fecha y el importe, y tú lo revisas antes de guardar.
• Apunta gastos e ingresos a mano, o importa el extracto que descargas de tu banco (CSV, Excel o PDF).
• Lleva varias cuentas: banco, ahorro, efectivo o tarjeta. Los saldos los pones tú; Velora no se conecta a tu banco.

ENTIENDE EN QUÉ SE VA
• Mira cada mes cuánto entra, cuánto sale y en qué categorías.
• Pon un límite mensual a cada tipo de gasto y ve cuánto te queda.
• Ten a la vista los recibos fijos: alquiler, préstamos, seguros y suscripciones.

COMPARTE GASTOS
• Divide una cena o un viaje y apunta quién te ha pagado ya.
• Comparte una cuenta con tu pareja o tu piso y apuntad los dos.

SIGUE TUS INVERSIONES
• Registra tus compras de acciones, ETF, fondos y criptomonedas y mira cuánto valen hoy.
• Añade una wallet con su dirección pública y consulta su saldo. Es solo lectura: Velora nunca pide claves privadas ni frases semilla y no puede mover tus fondos.

TUS DATOS SON TUYOS
• El texto del ticket se lee en tu móvil. La foto se guarda cuando guardas el gasto, sin la ubicación.
• No vendemos tus datos y no hay analítica de terceros dentro de la app.
• Descarga todo en Excel, CSV o JSON, o elimina tu cuenta, cuando quieras desde Ajustes.

GRATIS
El plan gratis no tiene límites mientras seguimos construyendo Velora y no pide tarjeta. Se mantiene con anuncios y con enlaces de invitación a otros servicios, por los que BeneficioDiario puede recibir una comisión sin coste para ti.

Entras con un código que te enviamos por correo, sin contraseña que recordar. Está en español y en inglés, y necesita conexión a internet.

Velora no es un banco ni un bróker: no guarda dinero, no ejecuta órdenes y no da asesoramiento financiero. Los precios son orientativos y pueden llegar con retraso.
```

### Inglés (en-GB)

Nombre:

```text
Velora: budget & investments
```

Descripción corta:

```text
Log expenses, scan receipts and follow your investments and wallets in one app.
```

Descripción completa:

```text
Velora brings what you spend, what you earn and what you have invested into one place.

LOG IT IN SECONDS
• Take a photo of the receipt: Velora reads the shop, the date and the total, and you check it before saving.
• Add expenses and income by hand, or import the statement you download from your bank (CSV, Excel or PDF).
• Keep several accounts: bank, savings, cash or card. You enter the balances; Velora does not connect to your bank.

SEE WHERE IT GOES
• See what comes in, what goes out and in which categories every month.
• Set a monthly limit for each type of expense and see how much is left.
• Keep fixed payments in view: rent, loans, insurance and subscriptions.

SHARE EXPENSES
• Split a dinner or a trip and note who has already paid you.
• Share an account with your partner or flatmates so you can both add to it.

FOLLOW YOUR INVESTMENTS
• Record your purchases of shares, ETFs, funds and cryptocurrencies and see what they are worth today.
• Add a wallet by its public address and check its balance. It is read-only: Velora never asks for private keys or seed phrases and cannot move your funds.

YOUR DATA IS YOURS
• Receipt text is read on your phone. The photo is stored when you save the expense, without its location.
• We do not sell your data and there are no third-party analytics inside the app.
• Download everything as Excel, CSV or JSON, or delete your account, at any time from Settings.

FREE
The free plan has no limits while we keep building Velora and does not ask for a card. It is supported by ads and by referral links to other services, for which BeneficioDiario may earn a commission at no cost to you.

You sign in with a code we email you, with no password to remember. It is available in Spanish and English, and needs an internet connection.

Velora is not a bank or a broker: it does not hold money, place orders or give financial advice. Prices are for reference and may be delayed.
```

## Gráficos

En [`docs/marca/tienda/`](marca/tienda/):

| Campo | Fichero |
| --- | --- |
| Icono (512 × 512) | `google-play-icono-512.png` |
| Gráfico de funciones (1024 × 500) | `google-play-grafico-1024x500.png` |
| Capturas de teléfono (1080 × 1920) | `google-play-capturas/es` y `google-play-capturas/en`, en el orden de su número |

Las capturas son de la app real con datos inventados. Las de tablet son opcionales.

## Declaraciones

Responde con lo que hace la app el día del envío. Si cambia algo de esta sección, hay que actualizarlo en Play Console.

### Política de privacidad

`https://app.beneficiodiario.com/legal/privacidad`

### Acceso a la app

**Todo o parte de la funcionalidad está restringida.** Quien revisa no puede recibir el código por correo, así que necesita una cuenta con contraseña: créala en **Crear cuenta → Prefiero usar contraseña** con un correo tuyo, añade movimientos y una inversión de ejemplo y no la borres. Instrucciones, en inglés:

```text
1. Open the app and tap "Entrar" (Sign in).
2. Tap "Entrar con contraseña" (Sign in with a password).
3. Enter the email and password provided here. No code is needed.
Tap "EN" at the top to switch to English.
Velora is a personal finance tracker. Users type in or scan their own data. It does not connect to banks, hold money, place orders or sign crypto transactions. Wallets are read-only: only public addresses are accepted.
```

### Anuncios

**Sí, contiene anuncios.** La portada dice que el plan gratis se mantiene con anuncios, y «Links de interés» tiene enlaces patrocinados con comisión. Google no aclara si los enlaces de afiliado cuentan, y declarar que no cuando los hay puede acabar en suspensión. La única consecuencia de decir que sí es la etiqueta «Contiene anuncios» en la ficha. AdSense no se carga dentro de la app ([adsense.md](adsense.md)).

### Público objetivo

**18 años o más**, solo ese grupo. Los términos admiten cuentas desde los 14, pero incluir 13-15 o 16-17 puede activar las normas para familias, y la app enlaza a servicios de inversión.

### Clasificación de contenido

Categoría de utilidades o similar, no juego ni red social. Violencia, sexo, drogas y apuestas: no. Los usuarios pueden mostrar contenido a otros: **sí** (nombre y foto del perfil público, y cuentas compartidas). Hay cómo denunciar un perfil (formulario «Denunciar este perfil»), bloquear a una persona y retirar un perfil (`scripts/moderar-perfil.mjs`). No comparte la ubicación.

La norma de contenido de usuarios exige denunciar y bloquear dentro de la app. Los dos botones están al pie de cada perfil público (`/u/<dirección>`); bloquear pide tener cuenta. En una cuenta compartida se puede denunciar a alguien, salir o quitarle el acceso. Las denuncias llegan al correo de contacto: hay que mirarlas y actuar. A quien se ha bloqueado se le desbloquea en «Mi perfil».

### Funciones financieras

Marca **Otro** y describe la app con el último párrafo de «Acceso a la app». No marques «Stock trading and portfolio management»: Google rechazó el envío del 25 de diciembre de 2026 por llevarla en una cuenta personal, porque pide una de organización, y ese mismo día lo aprobó con «Otro». Tampoco préstamos, pagos, casa de cambio, monedero de criptomonedas ni asesoramiento: Velora no hace ninguna.

### Seguridad de los datos

- ¿Recopila o comparte datos? **Sí**
- ¿Cifrados en tránsito? **Sí**
- Creación de cuenta: con correo y código de un solo uso; la contraseña es opcional.
- Enlace para eliminar la cuenta: `https://app.beneficiodiario.com/legal/eliminar-cuenta`
- ¿Se pueden eliminar datos sin eliminar la cuenta? **Sí**, desde cada pantalla.

Datos recopilados. Ninguno es efímero:

| Tipo | Obligatorio | Finalidad | Qué es |
| --- | --- | --- | --- |
| Nombre | No | Funciones de la app, gestión de la cuenta | Nombre de la cuenta y del perfil |
| Dirección de correo | Sí | Funciones de la app, gestión de la cuenta | Acceso |
| Identificadores de usuario | Sí | Funciones de la app, gestión de la cuenta | Identificador de la cuenta y dirección del perfil |
| Historial de compras | No | Funciones de la app | Gastos que apunta, importa o [llegan de Google Wallet](#pagos-con-el-móvil) |
| Otra información financiera | No | Funciones de la app | Ingresos, saldos, inversiones y wallets |
| Fotos | No | Funciones de la app | Tickets guardados y foto de perfil |
| Otro contenido generado por el usuario | No | Funciones de la app | Notas, categorías y gastos compartidos |
| Identificadores de dispositivo u otros | Sí | Funciones de la app; prevención del fraude y seguridad; comunicaciones del desarrollador | IP y navegador de cada sesión, y el identificador de avisos si los activa |

**No se comparte ninguno**, según la definición de Google, que excluye a los proveedores que tratan datos por cuenta del desarrollador (Vercel, Upstash, Brevo, Firebase) y lo que se envía por una acción del usuario. Entran en el segundo caso la dirección pública de una wallet, que se consulta en servicios de su red, y el perfil que alguien hace público.

La lectura de tickets con IA manda la foto a Anthropic como proveedor, solo si la persona la activa.

**El bloqueo y los widgets no cambian nada de esta sección**: Google solo cuenta como recopilado lo que sale del móvil, y el ajuste, el idioma y lo que enseña el widget se quedan en él. La huella y la cara las comprueba Android, que solo dice a Velora si es la persona; no se declaran datos biométricos.

### Resto

Noticias, salud, gobierno: no. Identificador de publicidad: **no** (la app no pide el permiso `AD_ID`).

La app lleva los permisos `USE_BIOMETRIC` y `USE_FINGERPRINT`, para el bloqueo opcional. Son normales: Android no pregunta a la persona y Google Play no pide declaración.

## Lo que no se puede encender sin revisar la app de Android

- **`PLANS_PAYMENTS` y `LINKS_PAYMENTS`**: cobran con Stripe. Google Play exige su propio sistema de pago para lo digital que se vende dentro de la app, así que antes hay que integrarlo u ocultar la compra en Android.
- **`DAILY_ENABLED`**: guarda los días de entrada y usa la zona horaria de la conexión. Hay que añadir «Interacciones con la app» a la seguridad de los datos y revisar si procede «Ubicación aproximada».
- **Anuncios dentro de la app**: AdSense no vale en Android; la vía es AdMob, y cambia la seguridad de los datos.

## Pagos con el móvil

Desde la versión que lo lleve, la app declara un servicio con acceso a las notificaciones (`BIND_NOTIFICATION_LISTENER_SERVICE`) para leer los avisos de pago de Google Wallet. Cómo funciona: [movil.md](movil.md#pagos-con-el-móvil). Lo que sigue se ha comprobado en la ayuda de Google el 27 de diciembre de 2026.

### Qué riesgo tiene para la ficha

- **No está prohibido ni tiene formulario propio.** Las páginas de permisos, datos de usuario, seguridad de los datos y abuso de dispositivos no nombran el acceso a las notificaciones, y no figura entre los permisos que piden declaración (SMS, llamadas, accesibilidad, todas las aplicaciones, ubicación, fotos…).
- **Aun así es un permiso especial**, y las normas dicen que lo que se lee con ellos son datos personales y sensibles: solo se admite si es necesario para una función principal **que se anuncie en la ficha**, con explicación previa dentro de la app y consentimiento expreso. La decisión es de quien revisa.
- Si rechazan la actualización, la versión anterior sigue en la tienda y la cuenta de desarrollador no se resiente. Los rechazos o retiradas repetidos sí pueden acabar en una suspensión, que quita la app y cuenta como falta para la cuenta: ante un segundo rechazo, mejor quitarlo que insistir.

Súbela primero a la prueba interna y a la cerrada, sola, sin mezclarla con otros cambios que corran prisa.

### Qué hay que cambiar en Play Console

1. **Ficha**, en la misma actualización y nunca antes. En «APUNTA EN SEGUNDOS» y en «LOG IT IN SECONDS»:

   ```text
   • Paga con Google Wallet y confirma el gasto en Velora. Si lo activas, Velora lee los avisos de pago de Google Wallet y te lo deja apuntado a falta de tu visto bueno.
   ```

   ```text
   • Pay with Google Wallet and confirm the expense in Velora. If you turn it on, Velora reads Google Wallet's payment notifications and has the expense ready for your approval.
   ```

2. **Acceso a la app**: añade a las instrucciones, en inglés:

   ```text
   Notification access (optional, off by default): Movimientos (Transactions) > Pagos con el móvil (Phone payments) > Activar (Turn on). A screen explains what is read before Android's settings open. Velora only reads payment notifications from Google Wallet, sends the amount, merchant and date to the user's own account, and never stores or sends the notification text. Notifications from any other app are discarded without being read.
   ```

3. **Seguridad de los datos**: sigue siendo «Historial de compras», opcional y para funciones de la app, que ya está declarado. No hay un tipo de dato para notificaciones. Como ahora también se recoge con la app cerrada, repasa el formulario al enviar.
4. **Política de privacidad**: ya lo cuenta, en «Pagos con el móvil».

Si piden un vídeo o una explicación, enseña el recorrido completo: la explicación, el permiso, un pago y la bandeja.

### Cómo quitarlo si no lo aprueban

La parte nativa está aislada. Para sacar una versión sin ella:

1. Borra las carpetas `payments/` de `android/app/src/main/java/com/beneficiodiario/controldiario/` y de `android/app/src/test/java/com/beneficiodiario/controldiario/`, y `src/features/captures/android.test.ts`.
2. Quita el `<service>` de `AndroidManifest.xml` y, de `MainActivity.java`, el `import` y la línea `registerPlugin(PhonePaymentsPlugin.class);`.

La web sigue funcionando y el iPhone no se entera: la app sin esa parte se trata como una versión antigua. Si es para siempre, cambia también el texto de `android-panel.tsx`, que pide actualizar, y quita Google Wallet de la política de privacidad.

## Fuentes

- [Crear y configurar una app](https://support.google.com/googleplay/android-developer/answer/9859152)
- [Registro del nombre de paquete](https://support.google.com/googleplay/android-developer/answer/16984799)
- [Prueba cerrada para cuentas personales nuevas](https://support.google.com/googleplay/android-developer/answer/14151465)
- [Tipos de cuenta de desarrollador](https://support.google.com/googleplay/android-developer/answer/13634885)
- [Declaración de funciones financieras](https://support.google.com/googleplay/android-developer/answer/13849271)
- [Nivel de API objetivo](https://support.google.com/googleplay/android-developer/answer/11926878)
- [Gráficos de la ficha](https://support.google.com/googleplay/android-developer/answer/9866151)
- [Contenido de la app y acceso para la revisión](https://support.google.com/googleplay/android-developer/answer/9859455)
- [Eliminación de cuentas](https://support.google.com/googleplay/android-developer/answer/13327111)
- [Seguridad de los datos](https://support.google.com/googleplay/android-developer/answer/10787469)
- [Público objetivo](https://support.google.com/googleplay/android-developer/answer/9867159)
- [Contenido generado por usuarios](https://support.google.com/googleplay/android-developer/answer/9876937)
- [Permisos y API que acceden a información sensible](https://support.google.com/googleplay/android-developer/answer/16558241)
- [Datos de usuario](https://support.google.com/googleplay/android-developer/answer/10144311)
- [Qué pasa si se incumple una norma](https://support.google.com/googleplay/android-developer/answer/9899234)
- [Declaración de permisos](https://support.google.com/googleplay/android-developer/answer/9214102)
- [Avisos de Play Protect al instalar fuera de la tienda](https://developers.google.com/android/play-protect/warning-dev-guidance)
