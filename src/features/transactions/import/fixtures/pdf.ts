/** Fabrica PDF mínimos para las pruebas: páginas con textos sueltos en unas coordenadas, como en un extracto. */

export interface PdfText {
  x: number;
  /** Desde arriba. */
  y: number;
  text: string;
  size?: number;
  /** Letra de ancho fijo. */
  mono?: boolean;
}

const HEIGHT = 842;

const escapeText = (text: string) => text.replace(/[\\()]/g, "\\$&").replaceAll("€", "\x80");

export function makePdf(pages: readonly (readonly PdfText[])[], { locked = false } = {}): Uint8Array<ArrayBuffer> {
  const font = (name: string) => `<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`;
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", "", font("Helvetica"), font("Courier")];
  const kids: string[] = [];
  for (const texts of pages) {
    const stream = texts.map(({ x, y, text, size = 9, mono }) => `BT /${mono ? "F2" : "F1"} ${size} Tf ${x} ${HEIGHT - y} Td (${escapeText(text)}) Tj ET`).join("\n");
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 ${HEIGHT}] /Contents ${objects.length} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> >>`);
    kids.push(`${objects.length} 0 R`);
  }
  objects[1] = `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${kids.length} >>`;

  let out = "%PDF-1.4\n";
  const offsets = objects.map((body, i) => {
    const offset = out.length;
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return offset;
  });
  // Una clave que no abre nada: basta para que haya que pedir la contraseña.
  const encrypt = `/Encrypt << /Filter /Standard /V 1 /R 2 /P -4 /O <${"41".repeat(32)}> /U <${"42".repeat(32)}> >> /ID [<00> <00>]`;
  const start = out.length;
  const table = offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${table}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R ${locked ? encrypt : ""} >>\nstartxref\n${start}\n%%EOF`;
  return Uint8Array.from(out, (c) => c.charCodeAt(0));
}

/** Texto que termina en `x`, como los importes. El ancho de Helvetica, aproximado. */
export function rightAligned(x: number, y: number, text: string, size = 9): PdfText {
  const width = Array.from(text).reduce((sum, c) => sum + (/\d/.test(c) ? 0.556 : /[.,:\- ]/.test(c) ? 0.278 : 0.6), 0) * size;
  return { x: x - width, y, text, size };
}
