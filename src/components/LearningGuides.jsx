import { Link } from 'react-router-dom'
import { DOCUMENT_PAGES, guidesFor } from '../data/routes'
import { Section, SectionHeader } from './ui/Section'

const GUIDES = {
  es: guidesFor('es'),
  // La guía general de airdrops aún no está traducida: se ofrece avisando del idioma.
  en: [...guidesFor('en'), DOCUMENT_PAGES.find(page => page.path === '/airdrops')],
}

export default function LearningGuides({ lang }) {
  const en = lang === 'en'
  return <Section id="guias" tone="base" width="content" compact>
    <SectionHeader eyebrow={en ? 'Start with the basics' : 'Empieza por entenderlo'} title={en ? 'Learn before you choose' : 'Información antes de decidir'}
      subtitle={en ? 'Free guides to budgeting, fees, airdrops, perp DEXes, wallets and taxes in Spain. No account required.' : 'Guías gratuitas sobre presupuesto, comisiones, airdrops, perp DEX, wallets e impuestos. Sin cuenta ni registro.'} size="display-3" />
    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {GUIDES[lang].map((page, index) => {
        const foreign = (page.lang || 'es') !== lang
        return <Link key={page.path} to={page.path} hrefLang={foreign ? 'es' : undefined} className="group rounded-card border border-line p-6 bg-surface hover:border-brand-500/50 transition-colors">
          <span className="font-mono text-xs text-brand-fg">{String(index + 1).padStart(2, '0')} / {en ? (foreign ? 'GUIDE IN SPANISH' : 'GUIDE') : 'GUÍA'}</span>
          <h3 className="font-display font-bold text-xl mt-5 mb-3">{page.label}</h3>
          <p className="font-body text-sm leading-relaxed text-fg-muted">{page.description}</p>
          <span className="inline-block font-body text-sm font-semibold text-brand-fg mt-5">{en ? `Read guide${foreign ? ' (ES)' : ''}` : 'Leer la guía'} <span aria-hidden="true">↗</span></span>
        </Link>
      })}
    </div>
  </Section>
}
