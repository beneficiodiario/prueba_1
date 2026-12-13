import { GA4_MEASUREMENT_ID } from '../config'

// ════════════════════════════════════════════════════════════════
//  Google Analytics 4 — carga condicional con consentimiento.
//  Solo se inyecta el script cuando hay un ID configurado Y el usuario
//  ha aceptado la categoría de analítica. Vive aparte de Vercel Analytics
//  (que también sigue vivo y no choca: Vercel usa /_vercel/insights y
//  no crea cookies; GA4 usa google-analytics.com y pide consentimiento).
// ════════════════════════════════════════════════════════════════

export const ga4Enabled = () => typeof GA4_MEASUREMENT_ID === 'string'
  && /^G-[A-Z0-9]{6,}$/i.test(GA4_MEASUREMENT_ID)

export function initGa4() {
  if (!ga4Enabled()) return
  if (typeof window === 'undefined' || window.__ga4Loaded) return
  window.__ga4Loaded = true

  // Stub de dataLayer y gtag(). Lo creamos nosotros antes del script para
  // no perder el config si otra parte de la app llama a gtag() pronto.
  window.dataLayer = window.dataLayer || []
  function gtag(){ window.dataLayer.push(arguments) }
  window.gtag = gtag

  // Consent Mode v2: Analytics aceptado, publicidad decidida por el banner
  // (si el usuario no la aceptó, AdSense tampoco se ha cargado).
  gtag('consent', 'default', {
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    analytics_storage: 'granted',
    wait_for_update: 500,
  })

  gtag('js', new Date())
  gtag('config', GA4_MEASUREMENT_ID, {
    anonymize_ip: true,
    cookie_flags: 'SameSite=Lax;Secure',
  })

  const s = document.createElement('script')
  s.async = true
  s.src = `https://www.googletagmanager.com/gtag/js?id=${GA4_MEASUREMENT_ID}`
  document.head.appendChild(s)
}

// Para reportar el cambio de ruta en la SPA: no basta con el config inicial
// porque React Router no recarga la página.
export function trackPageview(path, title) {
  if (!ga4Enabled() || typeof window === 'undefined' || !window.gtag) return
  window.gtag('event', 'page_view', {
    page_path: path,
    page_title: title,
    page_location: window.location.href,
  })
}

// Permite que advertising active ad_storage si AdSense se consiente después.
export function updateAdConsent(granted) {
  if (!ga4Enabled() || typeof window === 'undefined' || !window.gtag) return
  window.gtag('consent', 'update', {
    ad_storage: granted ? 'granted' : 'denied',
    ad_user_data: granted ? 'granted' : 'denied',
    ad_personalization: granted ? 'granted' : 'denied',
  })
}
