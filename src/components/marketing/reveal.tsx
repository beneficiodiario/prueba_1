"use client";

import type { ReactNode } from "react";
import { motion } from "motion/react";
import { useReducedMotion } from "@/components/motion";

const HIDDEN = { opacity: 0, y: 24 };
const SHOWN = { opacity: 1, y: 0 };

/** Aparición suave y única al entrar en pantalla. Sin movimiento si se pide reducirlo. */
export function Reveal({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduced ? false : HIDDEN}
      // El servidor siempre lo manda oculto: con movimiento reducido se enseña ya, sin esperar a que entre en pantalla.
      animate={reduced ? SHOWN : undefined}
      whileInView={SHOWN}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.8, delay, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </motion.div>
  );
}
