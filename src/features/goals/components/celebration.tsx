"use client";

import { useEffect, useRef } from "react";
import { motion } from "motion/react";
import { CHART_COLORS } from "@/components/charts";
import { useAction } from "@/components/host/host";
import { useI18n } from "@/components/i18n/provider";
import { useReducedMotion } from "@/components/motion";
import { toast } from "@/components/ui";
import { markGoalCelebratedAction } from "../actions";

const PIECES = 36;
/** Reparto fijo pero irregular: el mismo en el servidor y en el navegador. */
const spread = (i: number, step: number): number => ((i * step) % 100) / 100;

const CONFETTI = Array.from({ length: PIECES }, (_, i) => ({
  color: CHART_COLORS[i % CHART_COLORS.length],
  left: `${4 + spread(i, 37) * 92}%`,
  size: 7 + spread(i, 53) * 6,
  round: i % 3 === 0,
  drift: (spread(i, 71) - 0.5) * 160,
  spin: (spread(i, 29) - 0.5) * 900,
  fall: 55 + spread(i, 43) * 40,
  delay: spread(i, 61) * 0.35,
}));

/**
 * Celebración de un objetivo conseguido: un aviso y, si no se ha pedido «reducir movimiento», confeti
 * durante dos segundos. Se anota al salir para que no se repita. Móntala con `key={goal.id}`.
 */
export function GoalCelebration({ goal }: { goal: { id: string; name: string } }) {
  const markGoalCelebrated = useAction(markGoalCelebratedAction);
  const { t } = useI18n();
  const reduced = useReducedMotion();
  const done = useRef(false);

  useEffect(() => {
    if (done.current) return;
    done.current = true;
    toast.success(t("¡Objetivo conseguido!", "Goal reached!"), { description: goal.name });
    // Si no se puede anotar (sin conexión), se celebrará otra vez en la próxima visita.
    void markGoalCelebrated(goal.id).catch(() => undefined);
  }, [goal, markGoalCelebrated, t]);

  if (reduced) return null;
  return (
    <div aria-hidden data-testid="confeti" className="pointer-events-none fixed inset-0 z-[60] overflow-hidden">
      {CONFETTI.map((piece, i) => (
        <motion.span
          key={i}
          className="absolute -top-4"
          style={{ left: piece.left, width: piece.size, height: piece.round ? piece.size : piece.size * 1.6, backgroundColor: piece.color, borderRadius: piece.round ? "50%" : 2 }}
          initial={{ y: 0, x: 0, rotate: 0, opacity: 0 }}
          animate={{ y: `${piece.fall}vh`, x: piece.drift, rotate: piece.spin, opacity: [0, 1, 1, 0] }}
          transition={{ duration: 1.7, delay: piece.delay, ease: [0.25, 0.6, 0.5, 1], opacity: { duration: 1.7, delay: piece.delay, times: [0, 0.08, 0.7, 1] } }}
        />
      ))}
    </div>
  );
}
