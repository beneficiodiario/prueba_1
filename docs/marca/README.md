# Marca Velora

Todo sale de una sola geometría (`src/components/brand/velora-geometry.ts`). Para regenerarlo: `npm run icons`. No edites a mano los SVG ni los PNG: se sobrescriben.

## SVG (`public/brand/`, públicos en `https://app.beneficiodiario.com/brand/…`)

| Fichero | Uso |
|---|---|
| `velora.svg` | **Maestro**: icono con símbolo y nombre. Piezas con `id`: `fondo`, `onda`, `sombra`, `v-izquierda`, `v-derecha` y `letra-v/e/l/o/r/a` dentro de `wordmark` |
| `velora-icon.svg` | Icono sin nombre: cabeceras, favicon, cualquier tamaño por debajo de unos 100 px |
| `velora-mark.svg` / `velora-mark-on-light.svg` | Símbolo a color para fondo oscuro / claro |
| `velora-mark-white.svg` / `velora-mark-black.svg` | Símbolo a una tinta: marca de agua en vídeo, sellos, impresión |
| `velora-horizontal-on-dark.svg` / `velora-horizontal-on-light.svg` | Símbolo y nombre en línea |
| `velora-wordmark-white.svg` / `velora-wordmark-navy.svg` | Solo el nombre |

## Listos para subir (esta carpeta)

- `redes/`: avatar (se recorta bien en círculo), publicaciones, historia y cabeceras de X, Facebook, LinkedIn y YouTube.
- `tienda/`: icono, gráfico y capturas de Google Play (español e inglés), icono de App Store.
- `media/`: PNG de 2048 px; los símbolos y las versiones horizontales, con fondo transparente.

## Reglas

- El icono de la app no lleva el nombre: a 48 px no se lee y el móvil ya lo escribe debajo.
- El símbolo original tiene un trazo blanco: sobre blanco usa siempre la versión `on-light`.
- Azul marino `#012a6c` · azul `#00529f` · turquesa `#14d0ca` · menta `#66f7e8`.
- Los textos legales y la firma siguen siendo de BeneficioDiario, con su propio logo (`logo-bd.png`).
