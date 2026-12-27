import { FileError } from "@/features/transactions/import/file-kind";
import type { ReaderReply, ReaderRequest } from "@/features/transactions/import/read-file";
import { readBroker } from "./index";
import type { BrokerFile } from "./table";

/** Hilo que lee un Excel de un bróker. Atiende un solo archivo y responde por el puerto que llega con él. */

async function read({ bytes, kind }: ReaderRequest): Promise<BrokerFile> {
  const { readSheets } = await import("@/features/transactions/import/spreadsheet").catch((): never => {
    throw new FileError("no-reader");
  });
  for (const { records } of readSheets(bytes, kind)) {
    const file = readBroker(records);
    if (file) return file;
  }
  throw new FileError("no-movements");
}

addEventListener("message", async ({ data, ports: [port] }: MessageEvent<ReaderRequest>) => {
  const reply: ReaderReply<BrokerFile> = await read(data).catch((error: unknown) => ({ problem: error instanceof FileError ? error.problem : "damaged" }));
  port.postMessage(reply);
});
