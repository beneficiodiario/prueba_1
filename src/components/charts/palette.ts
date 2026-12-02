/**
 * Colores de categoría para gráficos: tonos medios que se leen sobre superficies
 * claras y oscuras. Acompaña siempre el color con etiqueta o leyenda.
 */
export const CHART_COLORS: readonly string[] = [
  "#00B4D8", // cian de marca
  "#0077B6", // azul océano
  "#10B981", // esmeralda
  "#F59E0B", // ámbar
  "#6366F1", // índigo
  "#F43F5E", // rosa
  "#8B5CF6", // violeta
  "#14B8A6", // verde azulado
  "#F97316", // naranja
  "#7B8BA3", // pizarra
];

/** Color de categoría por índice (cíclico, admite negativos). */
export function colorAt(i: number): string {
  const n = CHART_COLORS.length;
  return CHART_COLORS[((Math.trunc(i) % n) + n) % n];
}
