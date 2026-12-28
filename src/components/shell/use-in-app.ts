"use client";

import { useSelectedLayoutSegment } from "next/navigation";

/**
 * ¿Está abierta la aplicación? Por la dirección no se sabe: sin sesión, muchas de `/app/…` enseñan su resumen público
 * (`src/proxy.ts`). Solo vale en lo que cuelga del diseño raíz.
 */
export const useInApp = (): boolean => useSelectedLayoutSegment() === "(app)";
