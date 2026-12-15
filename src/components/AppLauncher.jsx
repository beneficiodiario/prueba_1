import { useEffect, useState } from 'react'
import veloraSvg from '../assets/velora.svg?raw'
import { APP_LINKS } from '../config'
import { Button } from './ui/Button'
import { FiGlobe, SiAndroid, SiApple } from './ui/icons'

// ════════════════════════════════════════════════════════════════
//  Logo de Velora que se compone y da paso a los accesos a la app.
//  La coreografía es CSS puro (index.css, "Velora"): así corre fuera
//  del hilo principal, se ve sin JavaScript y, si la pestaña se abre
//  en segundo plano, termina igualmente con todo visible.
//
//  Para cambiar el logo basta con sustituir assets/velora.svg
//  respetando los ids de sus piezas.
// ════════════════════════════════════════════════════════════════

// El <title> del SVG duplicaría el de la página; el nombre ya va en aria-label.
const LOGO = veloraSvg.replace(/<title>.*?<\/title>/, '')

const T = {
  es: {
    group: 'Accede a Velora',
    soon: 'Próximamente',
    web: { label: 'Abrir en el navegador', hint: 'Sin instalar nada' },
    android: { label: 'Android', store: 'En Google Play', direct: 'Descargar APK' },
    ios: { label: 'iPhone y iPad', store: 'En el App Store', direct: 'Instalar' },
  },
  en: {
    group: 'Get Velora',
    soon: 'Coming soon',
    web: { label: 'Open in browser', hint: 'Nothing to install' },
    android: { label: 'Android', store: 'On Google Play', direct: 'Download APK' },
    ios: { label: 'iPhone & iPad', store: 'On the App Store', direct: 'Install' },
  },
}

const PLATFORMS = [
  { id: 'web', Icon: FiGlobe },
  { id: 'android', Icon: SiAndroid, store: 'https://play.google.com/' },
  { id: 'ios', Icon: SiApple, store: 'https://apps.apple.com/' },
]

function detectPlatform() {
  if (typeof navigator === 'undefined') return 'web'
  if (/android/i.test(navigator.userAgent)) return 'android'
  // El iPad se presenta como un Mac; lo delata la pantalla táctil.
  const isIPad = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1
  return isIPad || /iPhone|iPad|iPod/.test(navigator.userAgent) ? 'ios' : 'web'
}

/**
 * React sustituye el HTML prerenderizado al arrancar, y la animación
 * empezaría de cero. Se lee por dónde iba para seguir desde ahí.
 */
function elapsedInPrerender() {
  if (typeof document === 'undefined') return 0
  const tile = document.querySelector('#root .velora-tile')
  return Math.round(Number(tile?.getAnimations?.()[0]?.currentTime) || 0)
}

function hintFor({ id, store }, t) {
  const href = APP_LINKS[id]
  if (!href) return t.soon
  if (!store) return t[id].hint
  return href.startsWith(store) ? t[id].store : t[id].direct
}

const SHAPE = 'w-full !justify-start !gap-3 text-left'

function PlatformButton({ platform, primary, t }) {
  const { id, Icon } = platform
  const href = APP_LINKS[id]
  const content = (
    <>
      <Icon size={22} className="shrink-0" aria-hidden="true" />
      <span className="flex flex-col leading-tight">
        <span>{t[id].label}</span>
        <span className={`font-body font-medium text-xs mt-0.5 ${primary ? 'text-white' : 'text-fg-muted'}`}>
          {hintFor(platform, t)}
        </span>
      </span>
    </>
  )

  if (!href) {
    return (
      <div className={`${SHAPE} flex items-center min-h-[66px] px-5 rounded-2xl border border-dashed border-line-strong font-display font-bold text-[15px] text-fg-muted`}>
        {content}
      </div>
    )
  }
  return (
    <Button href={href} size="lg" variant={primary ? 'primary' : 'secondary'} className={`${SHAPE} min-h-[66px] !px-5`}>
      {content}
    </Button>
  )
}

/** Logo animado. Cualquier pulsación o tecla salta al final. */
export function VeloraIntro({ children }) {
  const [elapsed] = useState(elapsedInPrerender)
  const [skipped, setSkipped] = useState(false)

  useEffect(() => {
    const skip = () => setSkipped(true)
    window.addEventListener('pointerdown', skip, { once: true })
    window.addEventListener('keydown', skip, { once: true })
    return () => {
      window.removeEventListener('pointerdown', skip)
      window.removeEventListener('keydown', skip)
    }
  }, [])

  return (
    <div className="velora-intro" data-skipped={skipped || undefined} style={{ '--velora-elapsed': `${elapsed}ms` }}>
      <div className="velora-tile" dangerouslySetInnerHTML={{ __html: LOGO }} />
      {children}
    </div>
  )
}

export function AppLinks({ lang = 'es' }) {
  const t = T[lang] || T.es
  const [platform] = useState(detectPlatform)
  // Se destaca la del visitante; si aún no tiene enlace, la web.
  const highlighted = APP_LINKS[platform] ? platform : 'web'

  return (
    <ul aria-label={t.group} className="grid sm:grid-cols-3 gap-3 max-w-[44rem] mx-auto list-none">
      {PLATFORMS.map((item, index) => (
        <li key={item.id} className="velora-link" style={{ '--i': index }}>
          <PlatformButton platform={item} primary={item.id === highlighted} t={t} />
        </li>
      ))}
    </ul>
  )
}
