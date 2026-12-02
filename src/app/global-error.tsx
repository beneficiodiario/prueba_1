"use client";

import { routes, site } from "@/lib/site";

/**
 * Último recurso si falla el layout raíz. Sustituye al documento completo, así que
 * no recibe los estilos globales: todo va en línea y el tema sigue al sistema.
 */
const css = `
:root{--bg:#ffffff;--fg:#0f172a;--muted:#475569;--line:#e2e8f0;color-scheme:light}
@media (prefers-color-scheme:dark){:root{--bg:#080c18;--fg:#f1f5f9;--muted:#94a3b8;--line:#222e46;color-scheme:dark}}
*{box-sizing:border-box}
body{margin:0;min-height:100dvh;display:flex;align-items:center;justify-content:center;padding:24px;background:var(--bg);color:var(--fg);font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:440px;text-align:center}
h1{font-size:30px;line-height:1.15;letter-spacing:-0.03em;margin:24px 0 10px}
p{color:var(--muted);line-height:1.6;margin:0 0 6px}
.actions{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;margin-top:26px}
button,a.btn{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:0 22px;border-radius:16px;font:600 15px/1 system-ui,sans-serif;text-decoration:none;cursor:pointer}
button{border:0;color:#fff;background:linear-gradient(135deg,#00b4d8,#0077b6);box-shadow:0 8px 28px -6px rgb(0 180 216/.42)}
a.btn{color:var(--fg);border:1px solid var(--line);background:transparent}
button:focus-visible,a.btn:focus-visible{outline:2px solid #00b4d8;outline-offset:2px}
small{display:block;margin-top:18px;color:var(--muted);font-size:12px}
`;

export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest =
    typeof error === "object" && error !== null && "digest" in error && typeof error.digest === "string"
      ? error.digest
      : null;

  return (
    <html lang="es">
      <head>
        <title>{`Algo ha fallado · ${site.name}`}</title>
        <meta name="robots" content="noindex" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <style dangerouslySetInnerHTML={{ __html: css }} />
      </head>
      <body>
        <main>
          <svg width="64" height="64" viewBox="0 0 40 40" aria-hidden="true">
            <defs>
              <linearGradient id="ge-g" x1="4" y1="3" x2="36" y2="37" gradientUnits="userSpaceOnUse">
                <stop stopColor="#22d3ee" />
                <stop offset="0.55" stopColor="#00b4d8" />
                <stop offset="1" stopColor="#0077b6" />
              </linearGradient>
            </defs>
            <path
              d="M20 1.5c7.4 0 12.6 1.3 15.4 4.1S39.5 12.6 39.5 20s-1.3 11.6-4.1 14.4S27.4 38.5 20 38.5 7.4 37.2 4.6 34.4.5 27.4.5 20 1.8 8.4 4.6 5.6 12.6 1.5 20 1.5Z"
              fill="url(#ge-g)"
            />
            <path d="M9.5 16.2c3.5-3.2 7-3.2 10.5 0s7 3.2 10.5 0" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" fill="none" />
            <path
              d="M9.5 24.4c3.5-3.2 7-3.2 10.5 0s7 3.2 10.5 0"
              stroke="#fff"
              strokeOpacity="0.68"
              strokeWidth="3.2"
              strokeLinecap="round"
              fill="none"
            />
          </svg>
          <h1>Algo ha fallado</h1>
          <p>
            {site.name} no ha podido cargar esta página. Tus datos están a salvo: no se ha perdido nada. Vuelve a intentarlo
            en unos segundos.
          </p>
          <div className="actions">
            <button type="button" onClick={() => retry()}>
              Reintentar
            </button>
            <a className="btn" href={routes.home}>
              Ir al inicio
            </a>
          </div>
          {digest && <small>Código de error: {digest}</small>}
        </main>
      </body>
    </html>
  );
}
