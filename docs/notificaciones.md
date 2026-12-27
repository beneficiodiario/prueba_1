# Avisos en la web y en la app de Android

Velora envía avisos push y vienen **activados de serie**: al entrar, cada dispositivo propone activarlos con un toque, y quien acepta los recibe todos. No hay interruptores por tipo; **Ajustes → Avisos** solo tiene el general, uno por dispositivo. Sin las claves de esta guía, la sección no aparece y no se envía nada.

| Aviso | Cuándo sale |
| --- | --- |
| Cargos recurrentes | El día antes del cobro. Los ingresos no avisan |
| Recurrentes por confirmar | En la revisión diaria del día que toca, solo los que piden confirmación. Los que se apuntan solos no avisan: la misma tarea los apunta justo antes |
| Cuentas compartidas | Al momento: alguien se une o apunta un movimiento |
| Gastos divididos | Al momento: alguien pulsa «Ya he pagado» en el enlace de un reparto. Queda pendiente hasta que lo confirmas |
| Presupuestos | En la revisión diaria: al llegar al 85 % y al pasarse, una vez al mes cada uno |
| Cierre del mes | El día 1 (hasta el 3 si algún día falló, o si para la persona aún no ha empezado el mes), una vez por mes y solo si hubo movimientos. Abre `/app/cierre` con el mes que ha terminado (`src/features/month-review/notice.ts`) |
| Cerrar el día de ayer | **Apagado** mientras `DAILY_ENABLED` (`src/lib/site.ts`) sea `false`. En la revisión diaria, a quien usa las metas diarias y aún no ha entrado ese día; tras tres seguidos sin entrar, silencio hasta que vuelva |
| Recordatorio para apuntar | A los 7 días sin apuntar nada y a los 14; después, silencio hasta que se apunte algo |
| Investor | En la revisión diaria: alertas de precio, reparto fuera de tu margen y modelo 721. Solo lo ve quien tiene el plan |
| Novedades de Velora | Cuando un administrador las envía |

**Ningún aviso lleva importes, saldos ni totales**: se ven con la pantalla bloqueada. Es una promesa de la Política de privacidad; no la rompas al añadir uno nuevo (`src/features/notifications/messages.ts`).

La revisión diaria es una tarea de Vercel (`crons` en `vercel.json`): llama a `/api/cron/avisos` a las 8:00 UTC (las 9:00 en invierno y las 10:00 en verano, hora de Madrid). El plan gratuito solo permite una al día y puede retrasarla hasta una hora.

## Cuándo se proponen

Ni la web ni Android dejan activar avisos sin el permiso de cada persona, y Safari exige además un toque. Por eso se pregunta en vez de activarlos en silencio; ese toque es también el consentimiento que cita la Política de privacidad.

| Situación | Qué pasa |
| --- | --- |
| Entra por primera vez en ese dispositivo | Sale la hoja «Activa los avisos» |
| Pulsa **Ahora no**, cierra la hoja o niega el permiso | Se propone otra vez a los 30 días, si no está bloqueado |
| Los apaga en Ajustes | No se le vuelve a proponer en ese dispositivo |
| Cierra sesión y vuelve a entrar | Se reactivan solos si el permiso sigue dado |
| Entra otra persona en el mismo dispositivo | Se le pregunta a ella |
| iPhone en Safari, sin instalar | No se puede: Ajustes explica cómo añadirla a la pantalla de inicio |

**El interruptor general no se puede quitar**: retirar el consentimiento tiene que ser tan fácil como darlo (art. 7.3 del RGPD).

## Puesta en marcha

Hay que hacerlo una vez. Todo es gratis: Firebase Cloud Messaging no tiene coste en el plan Spark, y los avisos de la web usan los servidores de cada navegador.

### 1. Crear el proyecto de Firebase (solo para Android)

Si solo quieres avisos en la web, salta al paso 2 y omite `--firebase`.

1. Entra en <https://console.firebase.google.com> con la cuenta de Google de BeneficioDiario y crea un proyecto. **Google Analytics no hace falta: déjalo apagado** (la Política de privacidad dice que no hay analítica).
2. En el proyecto, añade una app **Android** con el paquete `com.beneficiodiario.controldiario`.
3. Descarga `google-services.json` y guárdalo en `android/app/google-services.json`. Git lo ignora. Puedes saltarte el resto de pasos del asistente: el código ya está puesto.
4. **Configuración del proyecto → Cuentas de servicio → Generar nueva clave privada**. Descarga otro JSON: **es un secreto**. Déjalo fuera del repositorio.

### 2. Generar las claves

```bash
npm run avisos:claves -- --firebase "C:\ruta\a\la-clave-descargada.json" --admin tu-correo@ejemplo.com
```

Escribe `.env.avisos` (ignorado por git) sin enseñar su contenido. `--admin` es el correo con el que entras en Velora; esa cuenta podrá enviar avisos a todo el mundo. Para varios, edita el fichero y sepáralos con comas.

Se puede repetir para añadir algo: conserva las claves que ya existan. **No generes unas claves VAPID nuevas con la app en marcha**: quien ya recibe avisos en el navegador dejaría de recibirlos hasta apagarlos y volver a activarlos.

### 3. Llevarlas a Vercel

1. Proyecto `beneficiodiario-app` → **Settings → Environment Variables → Import .env** → elige `.env.avisos`.
2. Marca **solo Production**. Las vistas previas no deben enviar avisos.
3. Vuelve a desplegar (**Deployments → ⋯ → Redeploy**): las variables solo valen para despliegues nuevos.
4. Guarda `.env.avisos` en tu gestor de contraseñas y borra del disco los dos ficheros con secretos (`.env.avisos` y la clave de la cuenta de servicio).

### 4. Comprobar

- **Settings → Cron Jobs** muestra `/api/cron/avisos`. Con **Run** se lanza a mano; en los registros sale una línea con cuántas cuentas ha revisado y cuántos avisos ha enviado.
- Entra en la app, acepta los avisos y, en **Ajustes → Avisos**, pulsa **Enviar un aviso de prueba**.
- Entra en `https://app.beneficiodiario.com/api/cron/avisos` sin más: tiene que responder `401`.

## App de Android

Los avisos necesitan la versión 1.2 de la app (`versionCode` 3) o posterior: van en el plugin nativo, no en la web. En una app anterior, Ajustes pide actualizarla.

- Antes de compilar tiene que estar `android/app/google-services.json`. Sin él, **la compilación de publicación falla a propósito**: la app se cerraría al activar los avisos. La de depuración compila, pero no actives los avisos en ella.
- El icono (`ic_stat_velora`) y el color salen de `npm run icons`.
- El canal se llama `avisos` en `AndroidManifest.xml`, `fcm.ts` y `push-client.ts`; lo comprueba `src/test/android-notifications.test.ts`.
- La app no contacta con Firebase hasta que alguien activa los avisos (`firebase_messaging_auto_init_enabled` en `false`) y no lleva analítica.

## Avisos de administrador

**Ajustes → Avisos → Panel de administrador**. Solo lo ven los correos de `PUSH_ADMIN_EMAILS`, con la sesión iniciada y el correo verificado; para los demás la página no existe, y el servidor lo vuelve a comprobar en cada envío.

- **Probar un aviso**: el texto que quieras, a uno o a todos tus dispositivos. Hasta 20 por hora. No llega a nadie más.
- **Enviar un aviso a todos**: pide el texto en español y en inglés, la pantalla que abre y a quién va: todos, web o Android. Para avisar de una versión nueva de la app, elige **Android** y **Google Play**. **Probar en mis dispositivos** lo envía solo a los tuyos.

Es para novedades de Velora. La Política de privacidad promete que nunca se usan para promocionar a otras empresas: hacerlo exigiría pedir otro consentimiento.

## Dónde funcionan

| Dónde | Funciona |
| --- | --- |
| Chrome, Edge, Firefox y Opera (ordenador y Android) | Sí |
| Safari en Mac | Sí |
| **iPhone y iPad** | Solo con Velora añadida a la pantalla de inicio (iOS 16.4 o posterior). En el navegador, Ajustes lo explica |
| **Brave** | Solo con **Usar los servicios de Google para la mensajería push** activado en `brave://settings/privacy`. Viene apagado; Ajustes lo explica |
| App de Android | Sí, desde la versión 1.2 |
| App de iOS | No: necesita cuenta de desarrollador de Apple |

## Cómo está hecho

Todo vive en `src/features/notifications/`:

- `catalog.ts`, `messages.ts`: destinos y textos (es/en).
- `devices.ts`: dispositivos de cada cuenta. Una dirección de envío pertenece a una sola cuenta, la última que la activa; se quita al apagar los avisos, al cerrar sesión, al borrar la cuenta y cuando el servicio de avisos dice que ya no existe.
- `send.ts`, `fcm.ts`: envío por Web Push y por Firebase (HTTP v1).
- `daily.ts`: la revisión diaria. Anota lo que da por enviado **antes** de enviarlo: si algo falla, se pierde un aviso, pero nunca llega dos veces.
- `shared.ts`, `broadcast.ts`: cuentas compartidas y avisos de administrador.
- `push-client.ts`: permiso y registro en el dispositivo, y cuándo proponerlos (`pushToOffer`). La hoja es `components/push-offer.tsx`. En la web los pinta `src/components/pwa/sw.js`.
