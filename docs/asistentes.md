# Asistentes (MCP)

Cada persona puede conectar Claude, ChatGPT u otro cliente compatible con [MCP](https://modelcontextprotocol.io) y preguntarle por sus datos o, si lo permite, apuntar gastos e ingresos. Pantalla: `/app/asistentes`, enlazada desde Ajustes. Código: `src/features/assistants`.

## Direcciones

| Dirección | Qué es |
| --- | --- |
| `/mcp` | El servidor MCP. Es la que se pega en el asistente. |
| `/.well-known/oauth-protected-resource/mcp` | Dice quién autoriza y qué permisos hay (RFC 9728). |
| `/.well-known/oauth-authorization-server` | Datos del servidor de autorización (RFC 8414). |
| `/oauth2/authorize`, `/token`, `/register`, `/revoke` | Autorización: OAuth 2.1 con PKCE. |
| `/app/asistentes/autorizar` | Pantalla en la que la persona marca los permisos. |

El dominio sale de `BETTER_AUTH_URL`. Es también el destinatario de los tokens: si cambia, hay que volver a conectar los asistentes. No hacen falta variables de entorno nuevas.

## Piezas

- Servidor MCP: el SDK oficial (`@modelcontextprotocol/server`). Sin sesiones: atiende la versión 2026-07-28 y las anteriores.
- Autorización: los plugins de better-auth (`@better-auth/mcp`, `@better-auth/oauth-provider` y `@better-auth/cimd`), en una instancia distinta de la que se usa para entrar en la aplicación. Solo existen las rutas de la tabla.
- Un programa se identifica con la dirección de su ficha pública (CIMD) o se registra al conectar (DCR). Siempre es un cliente público.

## Permisos y herramientas

| Permiso | Herramientas |
| --- | --- |
| `summary:read` | `get_overview` |
| `transactions:read` | `list_transactions`, `get_spending` |
| `recurring:read` | `list_recurring` |
| `goals:read` | `list_goals` |
| `investments:read` | `get_investments` |
| `transactions:write` | `add_transaction`, la única que escribe |

Ninguno viene marcado. Si a una llamada le falta el permiso, la respuesta es un 403 que dice cuál, para que el asistente vuelva a pedirlo.

Para añadir una herramienta: defínela en `tools.ts` con su permiso, reutiliza el servicio de su sección y no la hagas depender de un parámetro que identifique a una persona. No debe devolver nombres ni correos de terceros, ni nada que dependa de un plan.

## Seguridad

- Códigos y tokens se guardan solo como hash. El de acceso dura 1 hora; el de renovación, 30 días, y cambia en cada uso. Si se reutiliza uno ya cambiado, se corta la conexión.
- Todo token cuelga del permiso guardado en `tables.assistantGrants`. Al borrar esa fila (retirar el acceso, cambiar o restablecer la contraseña, darse de baja) deja de valer en ese instante.
- Un token de asistente no abre la aplicación, y la cookie de la aplicación no abre `/mcp`.
- Mientras la persona no decide, nunca se la envía a la web del programa, ni siquiera con un error.
- Direcciones de retorno admitidas: https, el propio ordenador y el esquema de una aplicación con forma de dominio al revés (`com.ejemplo.app:`) o de la lista de `clients.ts`. Los demás esquemas se rechazan: algunos abren una web cualquiera y parecería un programa del dispositivo.
- La ficha de un programa desconocido solo se descarga al autorizar, y como mucho 20 al día por IP y 2.000 en total.
- Límites: 60 llamadas por minuto y asistente, 2.000 al día por persona, 60 apuntes por hora, 20 asistentes por persona, 64 KB por petición y 2.000 registros de programas al día en total.

## Pruebas

`src/features/assistants/*.test.ts` recorre la autorización con el cliente oficial y los casos de abuso. `e2e/asistentes.spec.ts` hace lo mismo con un navegador y el servidor compilado.

Con Claude y ChatGPT de verdad solo se puede probar en un servidor público con HTTPS. Comprueba antes que la protección contra robots del alojamiento no bloquea `/mcp`, `/oauth2/*` ni `/.well-known/*`: las llamadas llegan de los servidores del asistente, no del navegador de la persona. Desde un ordenador:

```
npx @modelcontextprotocol/inspector
```
