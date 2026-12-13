import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { FiArrowRight } from './ui/icons'
import newsData from '../data/news.json'

// ════════════════════════════════════════════════════════════════
//  Barra fina de noticias destacadas del día.
//  Vive justo bajo el Navbar, con animación "marquee" continua.
//  Los datos los actualiza un GitHub Action desde scripts/update-news.mjs
//  cada día. Si news.json no trae items, no se pinta nada.
// ════════════════════════════════════════════════════════════════

const T = {
  live:      { es: 'EN DIRECTO', en: 'LIVE' },
  all:       { es: 'Todas', en: 'All' },
  ariaLabel: { es: 'Noticias destacadas del día', en: 'Top news of the day' },
  crypto:    { es: 'Cripto',   en: 'Crypto' },
  stocks:    { es: 'Bolsa',    en: 'Stocks' },
  ai:        { es: 'IA',       en: 'AI' },
  world:     { es: 'Mundo',    en: 'World' },
  mixed:     { es: 'Mercados', en: 'Markets' },
}

function label(cat, lang) {
  if (cat === 'crypto') return T.crypto[lang]
  if (cat === 'stocks') return T.stocks[lang]
  if (cat === 'ai')     return T.ai[lang]
  if (cat === 'world')  return T.world[lang]
  return T.mixed[lang]
}

function badgeTone(cat) {
  if (cat === 'crypto') return 'border-warning/40 text-warning-fg bg-warning/[0.08]'
  if (cat === 'stocks') return 'border-info/40 text-info-fg bg-info/[0.08]'
  if (cat === 'ai')     return 'border-violet-500/40 text-violet-500 bg-violet-500/[0.08]'
  if (cat === 'world')  return 'border-rose-500/40 text-rose-500 bg-rose-500/[0.08]'
  return 'border-line text-fg-muted bg-surface-2'
}

export default function NewsTicker({ lang = 'es' }) {
  const items = useMemo(() => (newsData?.items || []).slice(0, 8), [])

  if (!items.length) return null

  const newsHref = lang === 'en' ? '/en/news' : '/noticias'
  // Duplicamos los items para que el marquee sea continuo sin saltos.
  const ticker = [...items, ...items]

  return (
    <aside
      aria-label={T.ariaLabel[lang]}
      style={{ marginTop: 'var(--nav-h)' }}
      className="relative z-raised border-y border-line bg-bg-subtle/95 backdrop-blur-md overflow-hidden"
    >
      <div className="relative flex items-stretch h-11 sm:h-12">
        {/* Indicador EN DIRECTO */}
        <div className="shrink-0 flex items-center gap-1.5 px-3 sm:px-4 bg-danger/10 border-r border-danger/25 text-danger-fg">
          <span className="relative flex w-2 h-2" aria-hidden="true">
            <span className="absolute inline-flex w-full h-full rounded-full bg-danger opacity-60 animate-ping" />
            <span className="relative inline-flex w-2 h-2 rounded-full bg-danger" />
          </span>
          <span className="font-display font-bold text-[10px] tracking-[0.14em] hidden sm:inline">
            {T.live[lang]}
          </span>
        </div>

        {/* Ticker marquee */}
        <div className="flex-1 overflow-hidden relative">
          <div
            className="absolute inset-0 flex items-center whitespace-nowrap news-marquee"
            style={{ willChange: 'transform' }}
          >
            {ticker.map((item, idx) => {
              const title = item.title?.[lang] || item.title?.es
              const tone  = badgeTone(item.category)
              return (
                <Link
                  key={`${item.id}-${idx}`}
                  to={newsHref}
                  className="inline-flex items-center gap-2 px-4 font-body text-[13px] text-fg hover:text-brand-fg transition-colors"
                >
                  <span className={`shrink-0 inline-flex items-center rounded-full border px-2 py-0.5 font-display font-bold text-[9px] uppercase tracking-[0.1em] ${tone}`}>
                    {label(item.category, lang)}
                  </span>
                  <span className="truncate max-w-[56ch]">{title}</span>
                  {item.source?.name && (
                    <span className="text-fg-subtle text-[11px]">· {item.source.name}</span>
                  )}
                  <span aria-hidden="true" className="text-fg-subtle/40 ml-2">•</span>
                </Link>
              )
            })}
          </div>
        </div>

        {/* CTA "Todas" */}
        <Link
          to={newsHref}
          className="shrink-0 flex items-center gap-1.5 px-3 sm:px-4 bg-surface border-l border-line font-display font-bold text-[11px] text-brand-fg hover:text-brand-700 transition-colors"
        >
          <span className="hidden sm:inline">{T.all[lang]}</span>
          <FiArrowRight size={13} aria-hidden="true" />
        </Link>
      </div>
    </aside>
  )
}
