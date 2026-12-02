import "server-only";
import pkg from "../../../package.json";

/** Versión de la aplicación (de package.json). */
export const appVersion: string = typeof pkg.version === "string" ? pkg.version : "0.0.0";
