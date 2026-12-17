import { INDEXABLE_ROUTES } from '../data/routes.js'

// AdSense no admite anuncios en páginas sin contenido propio: titulares de otros medios, avisos
// legales, contacto, páginas de error o la presentación de la app. Solo portada, artículos y guías.
const AD_PATHS = new Set(INDEXABLE_ROUTES
  .filter(page => page.path === '/' || page.path === '/en' || page.type === 'article')
  .map(page => page.path))

export const adsAllowed = pathname => AD_PATHS.has(pathname)
