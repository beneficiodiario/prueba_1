# Anuncios de Google AdSense

El código está listo y apagado. Se enciende con una variable, `ADSENSE_SLOT`, cuando estén hechos los pasos de abajo.

## Dónde salen y dónde no

| Zona | Anuncios | Motivo |
|---|---|---|
| Guías públicas (`/control-de-gastos`, `/escanear-tickets`, `/seguimiento-de-inversiones`, `/dividir-gastos`) | Sí, un bloque entre dos apartados | Son páginas de lectura con contenido propio |
| Guías, con la sesión iniciada | No | El script de Google compartiría origen con los datos de la cuenta |
| Portada, acceso, textos legales, perfiles e invitaciones | No | Google no admite anuncios en pantallas sin contenido editorial, de navegación o de avisos |
| Zona privada `/app` | No | Igual, y son datos financieros de cada persona |
| Apps de Android y iPhone (Capacitor) | No | AdSense solo admite páginas web o un WebView registrado con el SDK de Google. Para la app nativa, la vía es AdMob |

Normas: [políticas del programa](https://support.google.com/adsense/answer/48182), [políticas para editores](https://support.google.com/adsense/answer/10502938) y [ubicación de anuncios](https://support.google.com/adsense/answer/1346295).

## Antes de encenderlos

1. **Dominio aprobado.** `app.beneficiodiario.com` no se puede dar de alta por separado: Google gestiona los subdominios [con su dominio principal](https://support.google.com/adsense/answer/12170421). Hace falta que `beneficiodiario.com` esté en «Listo» en AdSense → Sitios.
2. **Mensaje de consentimiento.** AdSense → Privacidad y mensajes → Normativa europea: publicar el mensaje para `beneficiodiario.com`, con «No consentir» en la primera pantalla. Google exige [una plataforma certificada](https://support.google.com/adsense/answer/13554116) para los anuncios personalizados en Europa, y la suya lo es. **Sin este mensaje publicado no enciendas los anuncios**: los textos legales prometen que se pide permiso antes.
3. **Titular identificado.** Con publicidad el sitio pasa a tener actividad económica, y el artículo 10 de la LSSI pide nombre, NIF y domicilio del titular. Hoy el aviso legal solo da un nombre y un correo (`legal` en `src/lib/site.ts`). Confírmalo con una gestoría.
4. **Plan de Vercel.** El plan Hobby es [solo para uso personal o no comercial](https://vercel.com/legal/terms).
5. **Bloque de anuncios.** AdSense → Anuncios → Por bloque → Display, adaptable. El número de `data-ad-slot` es el valor de `ADSENSE_SLOT`.
6. **Anuncios automáticos.** Si están activos para el dominio, también actuarán en las guías (viñetas incluidas). Para dejar solo el bloque, excluye las páginas de `app.beneficiodiario.com` en su configuración.
7. **Aviso a quien ya tiene cuenta.** Los términos y la política de privacidad prometen avisar de los cambios relevantes con antelación.

## Encender y apagar

En Vercel → Settings → Environment Variables, añade `ADSENSE_SLOT` solo en **Production** y vuelve a desplegar. Para apagarlos, bórrala y vuelve a desplegar.

Después, abre una guía en una ventana privada y comprueba que:

- sale el mensaje de consentimiento, con la opción de rechazar, y no el aviso de cookies propio;
- «Preferencias de cookies», en el pie, permite cambiar la elección;
- no hay errores de `Content-Security-Policy` en la consola;
- con la sesión iniciada no hay ninguna petición a `googlesyndication.com`.

## Cómo está hecho

- `src/lib/ads.ts`: identificador del editor, páginas con anuncios e interruptor.
- `src/proxy.ts`: decide en cada visita si la guía lleva anuncios y le pone su política de seguridad. Google solo admite [una CSP con nonce y `strict-dynamic`](https://support.google.com/adsense/answer/16283098); el resto de la app conserva la suya, sin terceros.
- `src/components/marketing/guide-unit.tsx`: el bloque, con el rótulo «Anuncios» (Google solo admite ese o «Enlaces patrocinados»).
- `src/components/marketing/guide-navigation.tsx`: entrar o salir de una guía recarga el documento, para que el script no siga vivo en el acceso o en la app.
- `public/ads.txt`: la misma línea que en `beneficiodiario.com`.

Los nombres de los componentes evitan «ad» y «ads»: los bloqueadores filtran por nombre de archivo.
