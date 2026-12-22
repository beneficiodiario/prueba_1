import type { Translate } from "@/lib/i18n";

/**
 * Descarga un fichero de la propia API desde el navegador, con el nombre que da el servidor.
 * Devuelve el mensaje de error, o null si ha ido bien (con un enlace normal, el error se descargaría como fichero).
 */
export async function downloadFile(url: string, fallbackName: string, t: Translate): Promise<string | null> {
  let response: Response;
  try {
    response = await fetch(url, { cache: "no-store", credentials: "same-origin" });
  } catch {
    return t("No hay conexión con el servidor. Comprueba tu conexión a internet e inténtalo de nuevo.", "We can't reach the server. Check your internet connection and try again.");
  }
  if (!response.ok) {
    try {
      const body: unknown = await response.json();
      if (body && typeof body === "object" && "error" in body && typeof body.error === "string") return body.error;
    } catch {
      /* respuesta sin JSON */
    }
    return t("No hemos podido preparar la descarga. Inténtalo de nuevo.", "We couldn't prepare the download. Please try again.");
  }
  const disposition = response.headers.get("Content-Disposition") ?? "";
  const objectUrl = URL.createObjectURL(await response.blob());
  const a = document.createElement("a");
  a.href = objectUrl;
  a.download = /filename="([^"]+)"/.exec(disposition)?.[1] ?? fallbackName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
  return null;
}
