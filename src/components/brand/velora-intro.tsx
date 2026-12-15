import type { ReactNode } from "react";
import { legal } from "@/lib/site";
import { LETTERS, MARK_BOX, MARK_GRADIENTS, V_FOLD, V_LEFT, V_RIGHT, WAVE } from "./velora-geometry";

/**
 * Intro de 2 s: el logo se construye a pantalla completa, como una carga, al llegar a la portada
 * desde beneficiodiario.com.
 *
 * El HTML va siempre en la portada, oculto. `INTRO_SCRIPT` (en el <head>, antes del primer pintado)
 * decide si se enseña y el CSS de globals.css ("Intro de Velora") hace el resto, así que no espera
 * a React. Hasta que el logo está completo la portada no se pinta; luego se funde con ella. Entrando por otra vía, al recargar o al volver atrás no aparece.
 */
export const INTRO_SCRIPT = `(function(){try{
if(location.pathname!=="/"||!/^https:\\/\\/(www\\.)?beneficiodiario\\.com(\\/|$)/.test(document.referrer))return;
var n=performance.getEntriesByType("navigation")[0];if(n&&n.type!=="navigate")return;
var e=document.documentElement;e.setAttribute("data-velora-intro","construyendo");
setTimeout(function(){if(e.hasAttribute("data-velora-intro"))e.setAttribute("data-velora-intro","lista")},1600);
function end(){e.removeAttribute("data-velora-intro");removeEventListener("pointerdown",end,true);removeEventListener("keydown",end,true);document.removeEventListener("animationend",done)}
function done(a){if(a.animationName==="velora-out")end()}
addEventListener("pointerdown",end,true);addEventListener("keydown",end,true);document.addEventListener("animationend",done);
}catch(x){}})();`;

/** Los ids de los degradados son globales en la página: prefijo propio. */
const fill = (id: string) => `url(#intro-${id})`;

function Gradients() {
  return (
    <defs>
      {MARK_GRADIENTS.map(({ id, type, at, stops }) => {
        const children = stops.map(([offset, color, opacity]) => (
          <stop key={offset} offset={offset} stopColor={color} stopOpacity={opacity} />
        ));
        const common = { id: `intro-${id}`, gradientUnits: "userSpaceOnUse" as const };
        return type === "linear" ? (
          <linearGradient key={id} {...common} x1={at[0]} y1={at[1]} x2={at[2]} y2={at[3]}>
            {children}
          </linearGradient>
        ) : (
          <radialGradient key={id} {...common} cx={at[0]} cy={at[1]} r={at[2]}>
            {children}
          </radialGradient>
        );
      })}
    </defs>
  );
}

/** Zona del arte que ocupa el logo completo (símbolo y letras). */
const LOGO_BOX = [84, 195, 860, 636] as const;
const pct = (n: number) => `${(n * 100).toFixed(3)}%`;
const MARK_POSITION = {
  left: pct((MARK_BOX[0] - LOGO_BOX[0]) / LOGO_BOX[2]),
  top: pct((MARK_BOX[1] - LOGO_BOX[1]) / LOGO_BOX[3]),
  width: pct(MARK_BOX[2] / LOGO_BOX[2]),
  height: pct(MARK_BOX[3] / LOGO_BOX[3]),
};

/**
 * Descubre una pieza con una cortina: la ventana y el dibujo se mueven en sentidos opuestos. Solo
 * usa `transform`, que anima la tarjeta gráfica: no se para aunque la página esté arrancando.
 */
function Wipe({ from, children }: { from: "top" | "corner"; children: ReactNode }) {
  return (
    <div className="velora-intro-window" data-from={from}>
      <svg viewBox={MARK_BOX.join(" ")}>{children}</svg>
    </div>
  );
}

export function VeloraIntro() {
  return (
    <div className="velora-intro" aria-hidden="true">
      <svg width="0" height="0" className="absolute">
        <Gradients />
      </svg>
      <svg className="velora-intro-wave" viewBox="0 0 1024 1024" preserveAspectRatio="none">
        <path d={WAVE} />
      </svg>
      <div className="velora-intro-logo">
        <div className="velora-intro-mark" style={MARK_POSITION}>
          <Wipe from="top">
            <path d={V_LEFT} fill={fill("izq-g")} />
          </Wipe>
          <Wipe from="corner">
            <path d={V_RIGHT} fill={fill("der-g")} />
            <path d={V_RIGHT} fill={fill("der-turquesa")} />
            <path d={V_RIGHT} fill={fill("der-azul")} />
            <path d={V_FOLD} fill="#fff" fillOpacity={0.85} />
          </Wipe>
        </div>
        {LETTERS.map(({ id, d }, i) => (
          <svg key={id} className="velora-intro-letter" style={{ animationDelay: `${850 + i * 55}ms` }} viewBox={LOGO_BOX.join(" ")}>
            <path d={d} fill="#fff" fillRule="evenodd" />
          </svg>
        ))}
        <p className="velora-intro-by">
          By <strong>{legal.ownerName}</strong>
        </p>
        <span className="velora-intro-bar" />
      </div>
    </div>
  );
}
