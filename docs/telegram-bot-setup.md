# Bot de Telegram para BeneficioDiario

Guía paso a paso para activar el bot que publica automáticamente las
noticias diarias del `NewsTicker` en tu canal.

---

## 1) Crear el bot en Telegram (2 min)

1. Abre Telegram y busca **@BotFather**.
2. Escríbele `/newbot`.
3. Nombre que aparecerá: por ejemplo **BeneficioDiario News Bot**.
4. Username único terminado en `bot`: por ejemplo **beneficiodiario_news_bot**.
5. BotFather te responde con un **token** de la forma
   `123456789:ABC-DEF1234ghIkl-zyx57W2v1u123ew11`.
6. **NO** pegues el token en el chat con Claude. Lo usarás solo en el
   siguiente paso (Secrets de GitHub). Si por error lo compartes,
   escribe a BotFather `/revoke` y crea otro.

## 2) Crear el canal (si no lo tienes)

1. En Telegram: menú → **Nuevo canal** → nombre
   **BeneficioDiario**.
2. Elige si es **público** (con usuario del tipo `@BeneficioDiarioES`)
   o privado. Para empezar, público es más fácil: la gente te
   encuentra buscando el nombre.

## 3) Añadir el bot al canal como administrador

1. Abre el canal → su nombre arriba → **Administradores** → **Añadir
   administrador** → busca tu bot por su username y añádelo.
2. Al asignar permisos, deja solo marcado **Publicar mensajes**. Lo
   demás (editar, borrar, invitar) no hace falta.

## 4) Averiguar el chat ID del canal

- **Canal público**: el chat ID es simplemente `@tuUsuario` (con la
  arroba). Ejemplo: `@BeneficioDiarioES`.
- **Canal privado**: envía un mensaje cualquiera al canal, luego
  reenvíalo a **@getidsbot** o **@userinfobot** y te devuelve el id
  del canal, que será un número negativo del tipo `-1001234567890`.

## 5) Guardar los secrets en GitHub

1. Abre el repositorio en GitHub → **Settings** → **Secrets and
   variables** → **Actions** → **New repository secret**.
2. Crea dos secrets:

   | Nombre | Valor |
   | --- | --- |
   | `TELEGRAM_BOT_TOKEN` | el token que te dio BotFather |
   | `TELEGRAM_CHAT_ID`   | `@TuCanal` o `-100…` |

   Opcional:

   | `TELEGRAM_TOPIC_ID` | id del tema si tu canal es un supergroup con topics (p.ej. "Noticias") |

3. Guarda. GitHub oculta estos valores incluso para ti; si los pierdes,
   tienes que crearlos de nuevo.

## 6) Lanzar una prueba manual

1. Ve a **Actions** en tu repo → **Update daily news** → **Run
   workflow** → confirma.
2. En 1-2 minutos: el workflow buscará noticias, publicará las nuevas
   en el canal y commiteará los cambios. Mira el canal para
   comprobarlo.

A partir de ahora corre automáticamente todos los días a las
**07:00 UTC** (08:00 hora española en invierno, 09:00 en verano). Puedes
modificar el cron en `.github/workflows/update-news.yml` si prefieres
otro horario.

---

## Preguntas frecuentes

**¿Y si una noticia sale dos días seguidos en el RSS?**
No se publica dos veces. `scripts/telegram-sent.json` guarda los ids
de todas las noticias ya enviadas y se commitea tras cada envío.

**¿Puedo lanzarlo yo a mano sin esperar?**
Sí, desde Actions → **Run workflow**, o localmente:

```bash
TELEGRAM_BOT_TOKEN=xxx TELEGRAM_CHAT_ID=@TuCanal node scripts/post-to-telegram.mjs
```

Para probar sin publicar: añade `--dry-run` y ve qué enviaría.

**¿Cuántas noticias envía por tirada?**
4 por defecto, para no inundar el canal. Se cambia con la variable
`TELEGRAM_MAX_ITEMS` (o editando el workflow).

**¿Puedo publicar con otro formato (imagen grande, enlace sin preview)?**
Sí, ambos están preparados en el script. Por defecto se envía como
tarjeta de texto con dos botones ("Leer en la fuente" y "Todas las
noticias"). Si quieres imagen de portada, dímelo y lo cambio.

**¿Qué hacer si el bot deja de publicar?**
Mira la última ejecución en **Actions**. Los errores más comunes:
- `Bot was blocked by the user`: añade el bot al canal otra vez como
  admin.
- `Forbidden: bot is not a member of the channel chat`: idem.
- `Too Many Requests`: Telegram limita 20 mensajes/min a canales; baja
  `TELEGRAM_MAX_ITEMS`.
