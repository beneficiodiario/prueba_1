import { ADS_ENABLED, ADSENSE, A_ADS } from '../config'
import { adsenseEnabled } from '../lib/partners'
import { useConsent } from '../lib/ConsentContext'
import PartnerUnit from './PartnerUnit'

const SIZES = {
  banner:    { w: 728, h: 90 },
  inArticle: { w: 300, h: 250 },
}

const LABEL = { es: 'Publicidad', en: 'Advertisement' }

export default function PartnerSlot({ slot = 'banner', lang = 'es', className = '' }) {
  const { consent } = useConsent()
  if (!ADS_ENABLED) return null

  const size = SIZES[slot] || SIZES.banner
  const adsenseSlot = ADSENSE?.slots?.[slot]
  const useAdsense = consent === 'accepted' && adsenseEnabled() && adsenseSlot
  // A-ADS no respeta el Consent Mode de Google: solo se carga si el usuario acepta.
  const aadsUnit = consent === 'accepted' && A_ADS?.[slot]

  // Sin anuncio que enseñar no se pinta nada, ni siquiera el hueco.
  if (!useAdsense && !aadsUnit) return null

  const label = LABEL[lang] || LABEL.es

  return (
    <aside aria-label={label} className={`partner-slot flex flex-col items-center gap-1.5 ${className}`}>
      <span className="font-body text-[9px] uppercase tracking-[0.18em] text-fg-subtle">
        {label}
      </span>

      {/* El alto mínimo reserva el hueco: el anuncio no empuja el texto al cargar */}
      <div
        className="relative flex items-center justify-center w-full"
        style={{ maxWidth: size.w, minHeight: size.h }}
      >
        {useAdsense ? (
          <div className="relative z-raised w-full">
            <PartnerUnit client={ADSENSE.client} slot={adsenseSlot} variant={slot} />
          </div>
        ) : (
          <iframe
            title={label}
            data-aa={aadsUnit}
            src={`https://acceptable.a-ads.com/${aadsUnit}/?size=Adaptive`}
            scrolling="no"
            className="relative z-raised"
            style={{ border: 0, width: '100%', height: size.h, overflow: 'hidden', margin: 'auto', background: 'transparent' }}
          />
        )}
      </div>
    </aside>
  )
}
