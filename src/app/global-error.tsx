"use client";

import { useSyncExternalStore } from "react";
import { DEFAULT_LANG, LANG_COOKIE, isLang, langFromAcceptLanguage, translator, type Lang } from "@/lib/i18n";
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

const subscribeNever = () => () => undefined;

/** Aquí no hay contexto de idioma (falta el layout raíz): se mira la cookie y, si no, el navegador. */
function readLang(): Lang {
  const chosen = new RegExp(`(?:^|;\\s*)${LANG_COOKIE}=([a-z]+)`).exec(document.cookie)?.[1];
  return isLang(chosen) ? chosen : langFromAcceptLanguage(navigator.language);
}

export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const lang = useSyncExternalStore(subscribeNever, readLang, () => DEFAULT_LANG);
  const t = translator(lang);
  const digest =
    typeof error === "object" && error !== null && "digest" in error && typeof error.digest === "string"
      ? error.digest
      : null;

  return (
    <html lang={lang}>
      <head>
        <title>{`${t("Algo ha fallado", "Something went wrong")} · ${site.name}`}</title>
        <meta name="robots" content="noindex" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <style dangerouslySetInnerHTML={{ __html: css }} />
      </head>
      <body>
        <main>
          {/* eslint-disable-next-line @next/next/no-img-element -- sin layout ni optimizador: fichero estático propio */}
          <img src="/brand/velora-icon.svg" width="64" height="64" alt="" />
          <h1>{t("Algo ha fallado", "Something went wrong")}</h1>
          <p>
            {site.name}{" "}
            {t(
              "no ha podido cargar esta página. Tus datos están a salvo: no se ha perdido nada. Vuelve a intentarlo en unos segundos.",
              "couldn't load this page. Your data is safe: nothing has been lost. Try again in a few seconds.",
            )}
          </p>
          <div className="actions">
            <button type="button" onClick={() => retry()}>
              {t("Reintentar", "Try again")}
            </button>
            <a className="btn" href={routes.home}>
              {t("Ir al inicio", "Go to home")}
            </a>
          </div>
          {digest && <small>{t("Código de error:", "Error code:")} {digest}</small>}
        </main>
      </body>
    </html>
  );
}
