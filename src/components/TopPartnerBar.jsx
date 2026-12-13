import { FiX } from './ui/icons'
import { ADS_ENABLED, ADSENSE, A_ADS, TOP_BAR_HEIGHT } from '../config'
import { adsenseEnabled } from '../lib/partners'
import { useConsent } from '../lib/ConsentContext'
import PartnerUnit from './PartnerUnit'

const T = {
  label: { es: 'Publicidad', en: 'Advertisement' },
  empty: { es: 'Tu anuncio aquí · 728 × 90', en: 'Your ad here · 728 × 90' },
  close: { es: 'Cerrar anuncio', en: 'Close ad' },
}

export default function TopPartnerBar({ lang = 'es', open = true, onClose }) {
  const { consent } = useConsent()
  if (!ADS_ENABLED || !open) return null

  const adsenseSlot = ADSENSE?.slots?.banner
  const useAdsense = consent === 'accepted' && adsenseEnabled() && adsenseSlot
  // A-ADS no respeta el Consent Mode de Google: solo se carga si el usuario acepta.
  const aadsUnit = consent === 'accepted' && A_ADS?.banner

  const t = (k) => T[k][lang] || T[k].es

  return (
    <aside
      aria-label={t('label')}
      // overflow-hidden es crítico: AdSense a veces responde con un
      // formato rectangular (p.ej. 664 × 280) en lugar del banner 728 × 90.
      // Sin el clip, el iframe se desborda y tapa los clicks del navbar.
      className="fixed top-0 inset-x-0 z-overlay flex items-center justify-center border-b border-line bg-surface-sunken overflow-hidden"
      style={{ height: TOP_BAR_HEIGHT }}
    >
      <span className="absolute left-3 top-1 font-body text-[8px] uppercase tracking-[0.18em] text-fg-subtle">
        {t('label')}
      </span>

      <div
        className="relative flex items-center justify-center w-full px-12 overflow-hidden"
        style={{ maxWidth: 760, height: TOP_BAR_HEIGHT }}
      >
        <span className="absolute z-0 font-body text-[11px] uppercase tracking-[0.15em] text-fg-subtle pointer-events-none">
          {t('empty')}
        </span>

        {useAdsense ? (
          <div
            className="relative z-raised w-full overflow-hidden"
            style={{ maxWidth: 728, height: TOP_BAR_HEIGHT }}
          >
            <PartnerUnit
              client={ADSENSE.client}
              slot={adsenseSlot}
              variant="topBanner"
            />
          </div>
        ) : aadsUnit ? (
          <iframe
            title={t('label')}
            data-aa={aadsUnit}
            src={`https://acceptable.a-ads.com/${aadsUnit}/?size=Adaptive`}
            scrolling="no"
            className="relative z-raised"
            style={{ border: 0, width: '100%', maxWidth: 728, height: 90, overflow: 'hidden', margin: 'auto', background: 'transparent' }}
          />
        ) : null}
      </div>

      <button
        type="button"
        onClick={onClose}
        aria-label={t('close')}
        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 min-w-[36px] min-h-[36px] flex items-center justify-center bg-surface border border-line text-fg-muted hover:text-fg hover:bg-surface-2 transition-colors duration-base"
      >
        <FiX size={16} aria-hidden="true" />
      </button>
    </aside>
  )
}
