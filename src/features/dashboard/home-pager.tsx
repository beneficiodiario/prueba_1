"use client";

import { useRef, useState, type PointerEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { animate, motion, useDragControls, useMotionValue, type PanInfo } from "motion/react";
import { useReducedMotion } from "@/components/motion";
import { useI18n } from "@/components/i18n/provider";
import { cn } from "@/lib/cn";

type View = "home" | "netWorth";

/** Separación entre las dos vistas: los márgenes de la página, para que la vecina empiece fuera de la pantalla. */
const GAP = 48;
const COMMIT_RATIO = 0.28;
const COMMIT_VELOCITY = 450;
const DESKTOP = "(min-width: 1024px)";

/** Vecina que asoma mientras se desliza: a qué lado está y a qué altura, para que entre por arriba aunque se haya bajado. */
interface Peek {
  side: 1 | -1;
  top: number;
}

/**
 * Las dos vistas del inicio en el móvil: el panel y el patrimonio total. Se cambia deslizando con el
 * dedo hacia cualquier lado o con los puntos. En escritorio solo existe el panel.
 * Lo que se arrastra en horizontal por su cuenta se excluye con `data-no-swipe`.
 */
export function HomePager({ home, netWorth }: { home: ReactNode; netWorth: ReactNode }) {
  const { t } = useI18n();
  const reduced = useReducedMotion();
  const track = useRef<HTMLDivElement>(null);
  const x = useMotionValue(0);
  const controls = useDragControls();
  const settling = useRef(false);
  const [view, setView] = useState<View>("home");
  const [peek, setPeek] = useState<Peek | null>(null);
  // El patrimonio pide la serie de inversiones: no se monta hasta que se va a ver.
  const [visited, setVisited] = useState(false);

  const showPeek = (side: Peek["side"]) => {
    setVisited(true);
    setPeek((prev) => (prev?.side === side ? prev : { side, top: prev?.top ?? window.scrollY }));
  };

  const settle = async (commitTo: Peek["side"] | null) => {
    settling.current = true;
    const width = track.current?.offsetWidth ?? 0;
    const target = commitTo === null ? 0 : -commitTo * (width + GAP);
    if (reduced) x.jump(target);
    else await animate(x, target, { type: "spring", stiffness: 420, damping: 42, mass: 0.9 });
    // Todo en el mismo fotograma: cambia la vista, la pista vuelve a su sitio y la página, arriba.
    flushSync(() => {
      if (commitTo !== null) setView((v) => (v === "home" ? "netWorth" : "home"));
      setPeek(null);
    });
    x.jump(0);
    if (track.current) track.current.style.transform = "none";
    if (commitTo !== null) window.scrollTo({ top: 0, behavior: "instant" });
    settling.current = false;
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (settling.current || e.pointerType === "mouse" || !e.isPrimary || window.matchMedia(DESKTOP).matches) return;
    if (e.target instanceof Element && e.target.closest("[data-no-swipe]")) return;
    controls.start(e);
  };

  const onDrag = () => {
    const offset = x.get();
    if (offset !== 0) showPeek(offset < 0 ? 1 : -1);
  };

  const onDragEnd = (_: unknown, info: PanInfo) => {
    const offset = x.get();
    if (offset === 0) {
      setPeek(null);
      return;
    }
    const side = offset < 0 ? 1 : -1;
    const width = track.current?.offsetWidth ?? 1;
    const flung = Math.abs(info.velocity.x) > COMMIT_VELOCITY && Math.sign(info.velocity.x) === Math.sign(offset);
    void settle(flung || Math.abs(offset) > width * COMMIT_RATIO ? side : null);
  };

  const goTo = (next: View) => {
    if (next === view || settling.current) return;
    const side = next === "netWorth" ? 1 : -1;
    flushSync(() => showPeek(side));
    void settle(side);
  };

  const dots: { id: View; label: string }[] = [
    { id: "home", label: t("Resumen", "Overview") },
    { id: "netWorth", label: t("Patrimonio total", "Total net worth") },
  ];

  const panel = (id: View) => {
    const active = id === view;
    return {
      inert: !active && peek !== null,
      className: cn(
        active ? (id === "netWorth" ? "lg:hidden" : undefined) : peek ? "absolute inset-x-0" : id === "home" ? "hidden lg:block" : "hidden",
      ),
      style: !active && peek ? { top: peek.top, transform: `translateX(calc(${peek.side} * (100% + ${GAP}px)))` } : undefined,
    };
  };

  return (
    <div className={cn("-mx-4 px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0", peek && "overflow-x-clip")}>
      <nav aria-label={t("Vistas del inicio", "Home views")} className="-mt-3 mb-1 flex justify-center lg:hidden">
        {dots.map((dot) => (
          <button
            key={dot.id}
            type="button"
            aria-label={dot.label}
            aria-current={dot.id === view ? "true" : undefined}
            onClick={() => goTo(dot.id)}
            className="group grid h-6 w-9 place-items-center rounded-pill"
          >
            <span
              className={cn(
                "h-1.5 rounded-pill transition-[width,background-color] duration-300 ease-out-quart",
                dot.id === view ? "w-5 bg-brand-fg" : "w-1.5 bg-line-strong group-hover:bg-fg-subtle",
              )}
            />
          </button>
        ))}
      </nav>
      <motion.div
        ref={track}
        drag="x"
        dragControls={controls}
        dragListener={false}
        dragDirectionLock
        dragMomentum={false}
        onPointerDown={onPointerDown}
        onDrag={onDrag}
        onDragEnd={onDragEnd}
        style={{ x }}
        className="relative max-lg:[touch-action:pan-y_pinch-zoom]"
      >
        <div data-view="home" {...panel("home")}>
          {home}
        </div>
        {visited ? (
          <div data-view="net-worth" {...panel("netWorth")}>
            {netWorth}
          </div>
        ) : null}
      </motion.div>
    </div>
  );
}
