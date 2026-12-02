import type { KeyboardEvent } from "react";

/**
 * Teclado del patrón ARIA "radiogroup" con tabindex itinerante: las flechas mueven el foco
 * y eligen la opción; Inicio/Fin van a la primera/última. `step` permite rejillas en
 * columnas (p. ej. dos filas: ↑/↓ = ±1, ←/→ = ±2).
 */
export function radioGroupKeyDown(
  e: KeyboardEvent<HTMLElement>,
  onPick: (index: number) => void,
  step: { horizontal: number; vertical: number } = { horizontal: 1, vertical: 1 },
): void {
  const radios = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')];
  const current = radios.findIndex((r) => r === document.activeElement);
  if (current === -1) return;
  const last = radios.length - 1;
  const moves: Record<string, number> = {
    ArrowRight: step.horizontal,
    ArrowLeft: -step.horizontal,
    ArrowDown: step.vertical,
    ArrowUp: -step.vertical,
  };
  let next: number | null = null;
  if (e.key in moves) next = Math.min(last, Math.max(0, current + moves[e.key]));
  else if (e.key === "Home") next = 0;
  else if (e.key === "End") next = last;
  if (next === null) return;
  e.preventDefault();
  if (next === current) return;
  radios[next].focus();
  onPick(next);
}

/** Solo la opción elegida (o la primera si no hay ninguna) entra en el orden de tabulación. */
export function radioTabIndex(index: number, selectedIndex: number): 0 | -1 {
  return index === (selectedIndex === -1 ? 0 : selectedIndex) ? 0 : -1;
}
