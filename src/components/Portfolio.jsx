import { useCallback, useEffect, useRef, useState } from 'react'
import { motion, useInView } from 'motion/react'
import CountUp from 'react-countup'
import { Section, SectionHeader } from './ui/Section'
import { Card } from './ui/Card'
import { FiTrendingUp, FiTrendingDown, FiRefreshCw } from './ui/icons'
import { cryptoPortfolio } from '../data/content'
import { fadeLeft, stagger, viewport, revealInitial } from '../lib/motion'

// Precios de respaldo por si CoinGecko no responde: cierre del 16-12-2026 en
// Binance, los mismos que usa el artículo top-5-criptos-2020.
const FALLBACK = { BTC: 44038.03, ETH: 1360.46, SOL: 54.21, BNB: 430.38, XRP: 0.7336 }
// Apertura del 1 de enero de 2026, para calcular la variación del año.
const YEAR_START = { BTC: 87648.21, ETH: 2971.65, SOL: 124.64, BNB: 864.31, XRP: 1.8424 }
const YEAR = 2026

const COINGECKO_IDS = { BTC: 'bitcoin', ETH: 'ethereum', SOL: 'solana', BNB: 'binancecoin', XRP: 'ripple' }

const T = {
  eyebrow: { es: 'Portfolio cripto', en: 'Crypto portfolio' },
  title:   { es: 'Cinco criptos desde 2020', en: 'Five cryptos since 2020' },
  sub: {
    es: 'Cómo han evolucionado BTC, ETH, SOL, BNB y XRP desde 2020 y en lo que va de 2026.',
    en: 'How BTC, ETH, SOL, BNB and XRP have performed since 2020 and so far in 2026.',
  },
  disclaimer: {
    es: 'Precios de partida: apertura en Binance del 1 de enero de 2020 (SOL, 11 de agosto de 2020) y del 1 de enero de 2026. Son cinco monedas que han sobrevivido: muchas otras de 2020 casi desaparecieron. Resultados pasados, no asesoramiento financiero.',
    en: 'Starting prices: Binance open on 1 January 2020 (SOL, 11 August 2020) and on 1 January 2026. These five coins survived: many others from 2020 all but disappeared. Past results, not financial advice.',
  },
  price:   { es: 'Precio actual', en: 'Current price' },
  since:   { es: 'Desde 2020', en: 'Since 2020' },
  bought:  { es: 'Precio 2020', en: '2020 price' },
  refresh: { es: 'Actualizar precios', en: 'Refresh prices' },
  updated: { es: 'Actualizado ahora', en: 'Updated just now' },
  recent:  { es: 'Precios del 16 dic 2026', en: 'Prices of 16 Dec 2026' },
  loading: { es: 'Actualizando…', en: 'Updating…' },
  up:      { es: 'sube', en: 'up' },
  down:    { es: 'baja', en: 'down' },
}

const fmtPrice = (n) =>
  n >= 1 ? n.toLocaleString('en-US', { maximumFractionDigits: 2 }) : n.toFixed(4)

function CoinRow({ coin, price, lang }) {
  const ref = useRef(null)
  const inView = useInView(ref, { once: true, amount: 0.4 })

  const ytd   = (price / YEAR_START[coin.symbol] - 1) * 100
  const isUp  = ytd >= 0
  const roi   = (price / coin.buyPrice2020 - 1) * 100

  const Trend = isUp ? FiTrendingUp : FiTrendingDown

  return (
    <motion.li ref={ref} variants={fadeLeft}>
      <Card
        interactive
        tone="glass"
        className="flex items-center gap-4 p-4 sm:p-5 !rounded-2xl"
      >
        <img
          src={coin.image}
          alt=""
          width="40" height="40"
          loading="lazy"
          className="w-9 h-9 sm:w-10 sm:h-10 rounded-full shrink-0"
          onError={(e) => { e.currentTarget.style.visibility = 'hidden' }}
        />

        <div className="min-w-0 flex-1">
          <div className="font-display font-bold text-sm sm:text-base text-fg">{coin.symbol}</div>
          <div className="font-body text-[11px] text-fg-subtle truncate">{coin.name}</div>
        </div>

        <div className="text-right hidden sm:block">
          <div className="font-mono font-semibold text-sm text-fg tabular">${fmtPrice(price)}</div>
          <div className="font-body text-[10px] text-fg-subtle">{T.price[lang]}</div>
        </div>

        <div className="text-right min-w-[74px]">
          {/* El icono acompaña al signo: la variación no se comunica solo con color */}
          <div className={`font-mono font-bold text-sm flex items-center justify-end gap-1 tabular ${isUp ? 'text-success-fg' : 'text-danger-fg'}`}>
            <Trend size={13} aria-hidden="true" />
            <span>
              <span className="sr-only">{isUp ? T.up[lang] : T.down[lang]} </span>
              {isUp ? '+' : ''}{ytd.toFixed(1)}%
            </span>
          </div>
          <div className="font-body text-[10px] text-fg-subtle">YTD {YEAR}</div>
        </div>

        <div className="text-right min-w-[88px] hidden md:block">
          <div className="font-mono font-bold text-sm text-success-fg tabular">
            {inView
              ? <CountUp end={Math.round(roi)} duration={1.8} separator="." prefix="+" suffix="%" />
              : '+0%'}
          </div>
          <div className="font-body text-[10px] text-fg-subtle">{T.since[lang]}</div>
        </div>

        <div className="text-right min-w-[68px] hidden lg:block">
          <div className="font-mono text-xs text-fg-muted tabular">
            ${coin.buyPrice2020 >= 1 ? coin.buyPrice2020.toLocaleString('en-US') : coin.buyPrice2020}
          </div>
          <div className="font-body text-[10px] text-fg-subtle">{T.bought[lang]}</div>
        </div>
      </Card>
    </motion.li>
  )
}

export default function Portfolio({ lang }) {
  const [prices, setPrices] = useState(FALLBACK)
  const [loading, setLoading] = useState(false)
  const [fresh, setFresh] = useState(false)

  const fetchPrices = useCallback(async (signal) => {
    setLoading(true)
    try {
      const ids = Object.values(COINGECKO_IDS).join(',')
      const res = await fetch(
        `https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=usd`,
        { signal },
      )
      if (!res.ok) throw new Error(String(res.status))
      const data = await res.json()

      setPrices((prev) =>
        Object.fromEntries(
          Object.entries(COINGECKO_IDS).map(([sym, id]) => [
            sym,
            data[id]?.usd ?? prev[sym],
          ]),
        ),
      )
      setFresh(true)
    } catch {
      // Se mantienen los precios de respaldo; no hay nada que avisar.
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [])

  useEffect(() => {
    const ctrl = new AbortController()
    fetchPrices(ctrl.signal)
    return () => ctrl.abort()
  }, [fetchPrices])

  const status = loading ? T.loading[lang] : fresh ? T.updated[lang] : T.recent[lang]

  return (
    <Section id="portfolio" tone="base" width="prose">
      <SectionHeader
        eyebrow={T.eyebrow[lang]}
        title={T.title[lang]}
        subtitle={T.sub[lang]}
        className="!mb-8"
      />

      <div className="flex justify-center mb-10">
        <button
          type="button"
          onClick={() => fetchPrices()}
          disabled={loading}
          className="inline-flex items-center gap-2 min-h-[40px] px-4 rounded-pill border border-line bg-surface font-body text-xs text-fg-muted hover:text-brand-fg hover:border-brand-500/40 transition-colors duration-base disabled:opacity-60"
        >
          <FiRefreshCw size={13} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
          <span>{T.refresh[lang]}</span>
          <span className="text-fg-subtle">·</span>
          <span aria-live="polite">{status}</span>
        </button>
      </div>

      <motion.ul
        variants={stagger(0.06)}
        initial={revealInitial}
        whileInView="visible"
        viewport={viewport}
        className="flex flex-col gap-3 list-none"
      >
        {cryptoPortfolio.map((coin) => (
          <CoinRow key={coin.symbol} coin={coin} price={prices[coin.symbol]} lang={lang} />
        ))}
      </motion.ul>

      <p className="font-body text-[11px] leading-relaxed text-center text-fg-subtle mt-8 max-w-[46ch] mx-auto">
        {T.disclaimer[lang]}
      </p>
    </Section>
  )
}
