# Cómo se añade una función

Varias funciones se desarrollan a la vez, cada una en su rama, y se juntan en `claude/velora-paridad` antes de ir a `App`.

## Reparto de ficheros

- Cada función vive en `src/features/<función>` y su página en `src/app/(app)/app/<ruta>`. Las rutas ya están en `src/lib/site.ts`.
- Las tablas nuevas ya están registradas en `src/lib/db/index.ts`. Los campos se completan en el fichero de esquema de la función (`src/lib/db/schema/*.ts`), sin tocar los de otras.
- En ficheros comunes (`app-shell.tsx`, inicio, ajustes, exportación, README) solo se añaden las líneas imprescindibles, sin reordenar ni reformatear lo que haya.

## Datos

- Un campo nuevo en una fila que ya existe es opcional: los datos guardados antes no lo tienen y no hay migraciones.
- Importes en céntimos, fechas civiles `YYYY-MM-DD`, marcas de tiempo en milisegundos.
- Toda acción o ruta comprueba la sesión, valida la entrada con zod en el servidor y trabaja solo con las claves de esa persona.
- Lo que lea y escriba a la vez va dentro de `withUserLock`. Dentro no se llama a terceros.
- Lo guardado se borra al eliminar la cuenta y sale en la exportación.

## Interfaz

- Cada texto, en español y en inglés, con `t("…", "…")` o `tr("…", "…")`.
- Componentes de `src/components/ui`, colores por token y claro y oscuro. Móvil primero: 390 px sin desplazamiento lateral.
- Estados vacío, cargando y error, y todo manejable con teclado.
- En las pantallas que también enseña la demo, `Link` y `useRouter` de `@/components/host`, y las acciones del servidor con `useAction(accion)`. Si un botón abre un formulario, antes `allows(accion)` de `useAllows()`.

## Antes de dar algo por hecho

1. En una copia recién creada: `npm ci` y `npx next typegen` (sin los tipos de rutas, `typecheck` falla).
2. `npm run typecheck`, `npm run lint` y `npm test` sin errores.
3. Tests de los cálculos y de los permisos (que nadie lea lo de otra persona).
4. Una prueba en `e2e/` del recorrido principal, en móvil y escritorio, con `E2E_PORT` propio.
5. Mirarla en el navegador, en claro y oscuro.
