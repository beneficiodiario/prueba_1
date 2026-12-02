/** Serializa datos estructurados escapando `<` para que no puedan cerrar la etiqueta `<script>`. */
export function serializeJsonLd(data: object): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

/** Inserta un bloque JSON-LD (schema.org) en la página. */
export function JsonLd({ data }: { data: object | object[] }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }} />;
}
