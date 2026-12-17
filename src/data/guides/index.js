// ════════════════════════════════════════════════════════════════
//  Guías en español e inglés. Cada una genera dos páginas enlazadas
//  entre sí (hreflang). Cambia `updated` solo cuando cambie el texto.
// ════════════════════════════════════════════════════════════════
import { PERP_DEX, FUNDING } from './trading.js'
import { FAKE_AIRDROPS, WALLETS } from './security.js'
import { TAXES } from './taxes.js'
import { AUTHORISED, BUDGET, FEES } from './money.js'

const GUIDES = [PERP_DEX, FUNDING, FAKE_AIRDROPS, WALLETS, TAXES, FEES, AUTHORISED, BUDGET]
const FIRST_PUBLISHED = '2026-12-15'
const COMMON_RELATED = { es: ['/airdrops', '/glosario-cripto', '/aviso-de-riesgos'], en: [] }
const pathOf = (id, lang) => GUIDES.find(guide => guide.id === id)[lang].path

/** Una página por guía e idioma, con la misma forma que INFORMATION_PAGES. */
export const BILINGUAL_GUIDE_PAGES = GUIDES.flatMap(({ id, updated, published = FIRST_PUBLISHED, related, es, en }) =>
  Object.entries({ es, en }).map(([lang, page]) => ({
    ...page, lang, updated, published, kind: 'guide',
    alternates: { es: es.path, en: en.path },
    related: [...related.map(other => pathOf(other, lang)), ...COMMON_RELATED[lang]],
  })))
