import type { FileRecord } from "@/features/transactions/import/csv";
import { bitvavoFile } from "./bitvavo";
import { degiroFile } from "./degiro";
import { flexCsvFile, statementFile } from "./ibkr";
import type { BrokerFile, FileReader } from "./table";
import { tradeRepublicFile } from "./trade-republic";
import { trading212File } from "./trading212";

const READERS: readonly FileReader[] = [trading212File, tradeRepublicFile, bitvavoFile, degiroFile, statementFile, flexCsvFile];

/** De qué bróker son unas filas, por su cabecera, y lo que dicen. Null si no es de ninguno. */
export function readBroker(records: readonly FileRecord[]): BrokerFile | null {
  for (const read of READERS) {
    const file = read(records);
    if (file) return file;
  }
  return null;
}
