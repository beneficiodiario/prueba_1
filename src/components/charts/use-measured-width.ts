"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

/**
 * Mide el ancho de un elemento con ResizeObserver (0 hasta el primer pintado). Lo que se dibuje con
 * ese ancho debe ir en posición absoluta: si no, sujeta al elemento y ya no encoge con la ventana.
 */
export function useMeasuredWidth<T extends HTMLElement>(): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = Math.round(entries[0]?.contentRect.width ?? 0);
      setWidth((prev) => (prev === w ? prev : w));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}
