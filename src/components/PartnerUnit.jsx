import { useEffect, useRef } from 'react'

// Bloque de anuncio de Google AdSense.
// variant = 'banner'   → display responsive (home, barra superior, /noticias)
// variant = 'inArticle' → formato "in-article" fluido para dentro del cuerpo
//   de un artículo. Lo que pega AdSense en su panel para ese formato trae
//   data-ad-layout="in-article" y data-ad-format="fluid"; aquí replicamos
//   exactamente eso para que el anuncio se integre con el ritmo del texto.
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

  return (
    <ins className="adsbygoogle"
      style={{ display: 'block', width: '100%' }}
      data-ad-client={client}
      data-ad-slot={slot}
      data-ad-format="auto"
      data-full-width-responsive="true" />
  )
}
