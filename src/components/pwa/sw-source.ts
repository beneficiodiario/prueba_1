/**
 * El navegador solo avisa de una versión nueva si cambia el contenido de `/sw.js`, así que cada
 * despliegue lleva su commit dentro. Sin Vercel (en local) es fijo: no hay despliegues que avisar.
 */
export function stampServiceWorker(source: string, commit: string | undefined): string {
  return `// Despliegue: ${commit?.trim() || "local"}\n${source}`;
}
