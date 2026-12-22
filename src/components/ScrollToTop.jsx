import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

// Resetea el scroll al cambiar de ruta (sin esto, react-router mantiene
// la posición de la página anterior y los artículos parecen abrirse "abajo").
// Si la dirección lleva un ancla (/#proyectos), va a su sección.
export default function ScrollToTop() {
  const { pathname, hash } = useLocation()
  useEffect(() => {
    const section = hash && document.getElementById(hash.slice(1))
    if (section) section.scrollIntoView()
    else window.scrollTo(0, 0)
    // Solo al cambiar de página: dentro de ella, las anclas las mueve el navegador.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname])
  return null
}
