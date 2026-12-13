import { useEffect, useRef } from 'react'

// Bloque de anuncio de Google AdSense.
// variant = 'banner'    → display responsive (zonas internas de la web)
// variant = 'topBanner' → banner fijo 728 × 90 para la barra superior.
//   Importante: aquí NO usamos data-full-width-responsive porque entonces
//   AdSense elige libremente la altura y a veces responde con formatos
//   rectangulares (300 × 250) que se salen de la barra y tapan el navbar.
// variant = 'inArticle' → formato "in-article" fluido para dentro del
//   cuerpo de un artículo (data-ad-layout="in-article", format="fluid").
export default function PartnerUnit({ client, slot, variant = 'banner' }) {
  const pushed = useRef(false)
  useEffect(() => {
    if (pushed.current) return
    pushed.current = true
    try { (window.adsbygoogle = window.adsbygoogle || []).push({}) } catch (e) { /* noop */ }
  }, [])

  if (variant === 'inArticle') {
    return (
      <ins className="adsbygoogle"
        style={{ display: 'block', textAlign: 'center' }}
        data-ad-layout="in-article"
        data-ad-format="fluid"
        data-ad-client={client}
        data-ad-slot={slot} />
    )
  }

  if (variant === 'topBanner') {
    return (
      <ins className="adsbygoogle"
        style={{ display: 'inline-block', width: 728, height: 90 }}
        data-ad-client={client}
        data-ad-slot={slot} />
    )
  }

  return (
    <ins className="adsbygoogle"
      style={{ display: 'block', width: '100%' }}
      data-ad-client={client}
      data-ad-slot={slot}
      data-ad-format="auto"
      data-full-width-responsive="true" />
  )
}
