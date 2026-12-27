import type { FileRecord } from "./csv";
import { isComplete, readRecords, type ReadTable } from "./detect";
import { FileError, type FileKind } from "./file-kind";

/** De los bytes de un Excel o un PDF a sus tablas de movimientos. Cada lector se descarga solo si hace falta. */

export interface NamedTable extends ReadTable {
  /** Nombre de la hoja; null si el archivo no se lo pone. */
  name: string | null;
}

interface Source {
  name: string | null;
  records: FileRecord[];
}

/** Sin conexión, la primera vez no se puede descargar el lector: no es culpa del archivo. */
const load = <T>(reader: Promise<T>) =>
  reader.catch((): never => {
    throw new FileError("no-reader");
  });

async function sourcesOf(bytes: Uint8Array, kind: FileKind): Promise<Source[]> {
  if (kind === "pdf") {
    const { readPdf } = await load(import("./pdf"));
    return (await readPdf(bytes)).map((records) => ({ name: null, records }));
  }
  const { readSheets } = await load(import("./spreadsheet"));
  return readSheets(bytes, kind);
}

/**
 * Las tablas en las que se reconocen movimientos, de más a menos filas. Si no hay ninguna completa, la
 * que más columnas tiene, para que la persona diga qué es cada una.
 */
export async function readTables(bytes: Uint8Array, kind: FileKind): Promise<NamedTable[]> {
  const tables = (await sourcesOf(bytes, kind)).flatMap(({ name, records }) => {
    const read = readRecords(records, { sheet: name });
    return read ? [{ ...read, name }] : [];
  });
  const complete = tables.filter((t) => isComplete(t.format.columns)).sort((a, b) => b.table.rows.length - a.table.rows.length);
  if (complete.length > 0) return complete;
  const [widest] = tables.sort((a, b) => b.table.columnCount - a.table.columnCount);
  if (!widest) throw new FileError("no-movements");
  return [widest];
}
