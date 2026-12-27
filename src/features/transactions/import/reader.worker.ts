import { FileError } from "./file-kind";
import type { ReaderReply, ReaderRequest } from "./read-file";
import { readTables } from "./read-tables";

/** Hilo que lee un Excel o un PDF. Atiende un solo archivo y responde por el puerto que llega con él. */
addEventListener("message", async ({ data, ports: [port] }: MessageEvent<ReaderRequest>) => {
  const reply: ReaderReply = await readTables(data.bytes, data.kind).then(
    (tables) => ({ tables }),
    // Los lectores lanzan sus propios errores cuando el archivo está a medias o mal formado.
    (error: unknown) => ({ problem: error instanceof FileError ? error.problem : "damaged" }),
  );
  port.postMessage(reply);
});
