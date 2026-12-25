import "server-only";
import { translator, type Lang } from "@/lib/i18n";
import { PRODUCTION_URL, legal, site, social } from "@/lib/site";

/**
 * Plantilla de los correos de Velora: logo de la app, contenido y firma de BeneficioDiario.
 * HTML de tablas y estilos en línea (lo que entienden los clientes de correo). Las imágenes
 * se cargan siempre del dominio publicado: en un correo no sirve una dirección local.
 */

const LOGO_URL = `${PRODUCTION_URL}/brand/velora-email.png`;
const OWNER_LOGO_URL = `${PRODUCTION_URL}/brand/logo-bd-email.png`;
const FONT_TITLE = "'Outfit','Inter Tight',-apple-system,'Segoe UI',Arial,sans-serif";
const FONT_BODY = "'Inter Tight',-apple-system,'Segoe UI',Arial,sans-serif";

export function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const wordmark = (size: number) =>
  `<span style="font-family:${FONT_TITLE};font-size:${size}px;font-weight:700;color:#0f172a">${escapeHtml(site.name)}</span>`;

const link = (href: string, label: string) => `<a href="${href}" style="color:#0077b6;text-decoration:none">${label}</a>`;

/** Firma en texto plano (la misma información que la del HTML). */
export function mailSignatureText(lang: Lang = "es"): string {
  const t = translator(lang);
  return [
    "-- ",
    `${site.name} · ${t("una app de", "an app by")} ${legal.ownerName}`,
    PRODUCTION_URL,
    legal.ownerUrl,
    `Telegram: ${social.telegram}`,
    `Instagram: ${social.instagram}`,
    `YouTube: ${social.youtube}`,
    `${t("Contacto", "Contact")}: ${legal.email}`,
    `© ${new Date().getFullYear()} ${legal.ownerName}. ${t("Todos los derechos reservados.", "All rights reserved.")}`,
  ].join("\n");
}

/** Documento completo: cabecera con logo, `content` (filas <tr>) y firma. */
export function mailHtml(preheader: string, content: string, lang: Lang = "es"): string {
  const t = translator(lang);
  const year = new Date().getFullYear();
  return `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<link href="https://fonts.googleapis.com/css2?family=Inter+Tight:wght@400;600&family=Outfit:wght@700;800&display=swap" rel="stylesheet">
<title>${escapeHtml(site.name)}</title></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:${FONT_BODY};color:#0f172a">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:460px;background:#ffffff;border-radius:24px">
<tr><td style="padding:28px 32px 4px">
  <table role="presentation" cellpadding="0" cellspacing="0"><tr>
    <td style="padding-right:12px"><img src="${LOGO_URL}" width="44" height="44" alt="" style="display:block;border:0"></td>
    <td>${wordmark(22)}</td>
  </tr></table>
</td></tr>
<tr><td style="padding:16px 32px 28px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${content}</table></td></tr>
<tr><td style="padding:20px 32px 28px;border-top:1px solid #e2e8f0;font-size:12px;line-height:20px;color:#64748b">
  <table role="presentation" cellpadding="0" cellspacing="0"><tr>
    <td style="padding-right:10px"><img src="${OWNER_LOGO_URL}" width="28" height="20" alt="" style="display:block;border:0"></td>
    <td style="font-family:${FONT_TITLE};font-size:15px;font-weight:700;color:#0f172a">Beneficio<span style="color:#0077b6">Diario</span></td>
  </tr></table>
  <div style="padding-top:10px">${escapeHtml(site.name)} ${t("es una app de", "is an app by")} ${link(legal.ownerUrl, legal.ownerName)}.</div>
  <div style="padding-top:6px">${link(PRODUCTION_URL, t("Abrir la app", "Open the app"))} &middot; ${link(social.telegram, "Telegram")} &middot; ${link(social.instagram, "Instagram")} &middot; ${link(social.youtube, "YouTube")}</div>
  <div style="padding-top:6px">${t("Contacto", "Contact")}: ${link(`mailto:${legal.email}`, legal.email)}</div>
  <div style="padding-top:10px;color:#94a3b8">&copy; ${year} ${legal.ownerName}. ${t("Todos los derechos reservados.", "All rights reserved.")}</div>
</td></tr>
</table></td></tr></table></body></html>`;
}

const paragraph = (html: string, style = "font-size:16px;line-height:24px;color:#475569;padding-bottom:20px") =>
  `<tr><td style="${style}">${html}</td></tr>`;

const SMALL = "font-size:14px;line-height:22px;color:#64748b;padding-top:20px";

/** Cuerpo del correo con el código de 6 cifras. */
export function codeContent(what: string, code: string, lang: Lang = "es"): string {
  const t = translator(lang);
  return (
    paragraph(`${t("Tu código para", "Your code to")} ${escapeHtml(what)}:`) +
    `<tr><td align="center" style="background:#ecfeff;border-radius:16px;padding:20px;font-family:${FONT_TITLE};font-size:36px;font-weight:800;letter-spacing:8px;color:#0077b6">${escapeHtml(code)}</td></tr>` +
    paragraph(
      t(
        "Caduca en 10 minutos y solo sirve una vez. Si no lo has pedido tú, ignora este mensaje: nadie puede entrar sin el código.",
        "It expires in 10 minutes and works only once. If you didn't request it, ignore this message: nobody can sign in without the code.",
      ),
      SMALL,
    )
  );
}

/** Cuerpo de un aviso sin botón: un texto principal y otro más pequeño. */
export function noticeContent(intro: string, note: string): string {
  return paragraph(escapeHtml(intro)) + paragraph(escapeHtml(note), SMALL);
}

/** Cuerpo de un correo con un botón (p. ej. restablecer la contraseña). */
export function actionContent(intro: string, label: string, url: string, note: string, lang: Lang = "es"): string {
  const t = translator(lang);
  const href = escapeHtml(url);
  return (
    paragraph(escapeHtml(intro)) +
    `<tr><td align="center"><a href="${href}" style="display:inline-block;background:#0077b6;color:#ffffff;text-decoration:none;font-family:${FONT_TITLE};font-weight:700;font-size:16px;padding:14px 28px;border-radius:18px">${escapeHtml(label)}</a></td></tr>` +
    paragraph(`${t("Si el botón no funciona, copia esta dirección:", "If the button doesn't work, copy this address:")} <a href="${href}" style="color:#0077b6;word-break:break-all">${href}</a>`, SMALL) +
    paragraph(escapeHtml(note), SMALL)
  );
}
