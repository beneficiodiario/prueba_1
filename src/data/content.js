import { DELTA, TOP5 } from './articles/market.js'
import { GRVT, KAST, NUEVOS, TXFLOW_CAMPAIGN, VOID } from './articles/projects.js'

// ── Projects ──
export const projects = [
  {
    id: 'void',
    title: 'VOID Network',
    tag: 'EARLY STAGE',
    tagColor: '#6366f1',
    emoji: '🌌',
    desc: {
      es: 'VOID Network es una app gratuita de participación en fase temprana. Entras dos veces al día (una cada 12 horas) y acumulas VOID, una unidad interna que mide tu actividad.\n\nImportante: según la propia web del proyecto, VOID no es un token negociable, no tiene valor monetario ni cotización y no se puede transferir. El paso a una blockchain se plantea solo como una posibilidad futura. No cuesta dinero, pero sí tiempo y algunos datos personales: cuenta con que puede no llegar a valer nada.',
      en: 'VOID Network is a free, early-stage participation app. You open it twice a day (once every 12 hours) and collect VOID, an internal unit that measures your activity.\n\nImportant: according to the project’s own website, VOID is not a tradable token, has no monetary value or market price and cannot be transferred. Moving to a blockchain is only mentioned as a future possibility. It costs no money, but it does take time and some personal data: assume it may never be worth anything.',
    },
    features: {
      es: [
        'Dos visitas al día, sin inversión económica',
        'VOID es una unidad interna: sin precio, no negociable ni transferible',
        'No hay minado real: el propio proyecto aclara que no hay proceso computacional',
        'La migración a blockchain es una posibilidad, sin fecha ni garantía',
        'Disponible en web, como PWA en iPhone y en Google Play',
        'Riesgo principal: dedicar tiempo a algo que no llegue a tener valor',
      ],
      en: [
        'Two visits a day, no financial investment',
        'VOID is an internal unit: no price, not tradable or transferable',
        'No real mining: the project itself says there is no computation involved',
        'Moving to a blockchain is a possibility, with no date or guarantee',
        'Available on the web, as a PWA on iPhone and on Google Play',
        'Main risk: spending time on something that may never have value',
      ],
    },
    stats: {
      es: { roi: 'Variable', risk: 'Bajo', time: 'Diario', min: '€0' },
      en: { roi: 'Variable', risk: 'Low', time: 'Daily', min: '€0' },
    },
    gradient: 'linear-gradient(135deg, #1e1b4b, #4f46e5)',
    image: '/void-cover.png',
    link: 'https://app.voidnetwork.app/auth?ref=6FFB3B1B',
    refCode: '6FFB3B1B',
    videoUrl: 'https://www.youtube.com/watch?v=sXkPZHqYbVo',
    featured: true,
    featuredRow: 3,
  },
  {
    id: 'grvt',
    title: 'GRVT',
    tag: 'TRADING DEX',
    tagColor: '#00b4d8',
    emoji: '⚡',
    desc: {
      es: 'GRVT (Gravity) es una plataforma de trading descentralizado que va más allá del concepto tradicional de exchange*. Están construyendo lo que llaman un brokerage on-chain*: un entorno donde tu capital no está parado, sino generando rendimiento mientras operas.\n\nEl airdrop* ya se ha cerrado y repartido: nuestra asignación fue de 452,76 GRVT, unos 106 $ al cambio del reparto. No se libera de golpe, va por tramos (vesting*): el primero llegó el 30 de julio de 2026 y el siguiente estaba previsto para el 30 de noviembre. La plataforma sigue operativa para hacer trading.',
      en: 'GRVT (Gravity) is a decentralized trading platform that goes beyond the traditional exchange* concept. They are building what they call a brokerage on-chain*: an environment where your capital is not idle, but generating yield while you trade.\n\nThe airdrop* is now closed and distributed: our allocation was 452.76 GRVT, around $106 at distribution rates. It is not released all at once but in tranches (vesting*): the first landed on 30 July 2026 and the next was scheduled for 30 November. The platform remains live for trading.',
    },
    features: {
      es: [
        'Balance "composable": tu capital genera yield* mientras tradeas*',
        'Depósitos con rendimiento de hasta 11% APY*',
        'Privacidad ZK* y autocustodia* de fondos',
        '+20% de puntos extra de airdrop* por referido',
        'Niveles VIP con mejores condiciones y rebates* de fees',
        'Equipo con background en Goldman Sachs, DBS Bank y Meta',
      ],
      en: [
        '"Composable" balance: your capital generates yield* while you trade*',
        'Deposits with up to 11% APY* yield',
        'ZK* privacy and self-custody* of funds',
        '+20% extra airdrop* points per referral',
        'VIP levels with better conditions and fee rebates*',
        'Team with background at Goldman Sachs, DBS Bank and Meta',
      ],
    },
    // El airdrop está cerrado, pero la plataforma sigue operativa: la
    // frecuencia se refiere al trading, no al reparto.
    stats: {
      es: { roi: '106 $', risk: 'Medio', time: 'Activo', min: 'Variable' },
      en: { roi: '$106', risk: 'Medium', time: 'Active', min: 'Variable' },
    },
    // Resultado real del airdrop, con las cifras del panel de GRVT.
    // Se muestra tal cual: es la prueba de que lo que publicamos lo usamos.
    airdrop: {
      status: 'closed',
      label:      { es: 'Airdrop cerrado', en: 'Airdrop closed' },
      totalUsd:   106,
      token:      'GRVT',
      allocation: 452.764752,
      claimed:    22.638237,
      nextUnlock: { amount: 45.276475, date: '2026-11-30' },
      lastClaim:  '2026-07-30',
      rows: {
        es: [
          { label: 'Asignación total', value: '452,764752 GRVT' },
          { label: 'Ya reclamado',     value: '22,638237 GRVT' },
          { label: 'Próximo tramo',    value: '45,276475 GRVT · 30 nov 2026' },
        ],
        en: [
          { label: 'Total allocation', value: '452.764752 GRVT' },
          { label: 'Already claimed',  value: '22.638237 GRVT' },
          { label: 'Next tranche',     value: '45.276475 GRVT · 30 Nov 2026' },
        ],
      },
      note: {
        es: 'Cifras reales de nuestra cuenta. El reparto es por tramos, no se cobra todo de golpe.',
        en: 'Real figures from our own account. Distribution is in tranches, not paid out all at once.',
      },
      // Capturas de prueba. Si el archivo no existe, el bloque no se muestra.
      proof: [
        { src: '/grvt-airdrop-allocation.png', alt: { es: 'Panel de GRVT con la asignación del airdrop', en: 'GRVT panel showing the airdrop allocation' } },
        { src: '/grvt-airdrop-claim.png',      alt: { es: 'Correo de GRVT confirmando el tramo reclamado', en: 'GRVT email confirming the claimed tranche' } },
      ],
    },
    gradient: 'linear-gradient(135deg, #0f3460, #00b4d8)',
    image: '/grvt-cover.png',
    link: 'https://grvt.io/?ref=QUE4FO5',
    refCode: 'QUE4FO5',
    videoUrl: 'https://youtu.be/Z6N7A9qE0qM?si=wk7JMO1srFiMJK12',
    featured: true,
    featuredRow: 3,
  },
  {
    id: 'risex', title: 'RISEx', tag: 'PERP DEX · RISE L2', tagColor: '#7c5cff', emoji: '📊', isNew: true,
    desc: {
      es: 'RISEx es un exchange descentralizado de contratos perpetuos construido sobre RISE, una red de capa 2. Su programa RISE Points Season 1: Ignite distribuye puntos semanalmente según la actividad elegible. Los puntos pueden ayudar a posicionarse ante futuras recompensas, pero el valor, reparto y fecha de un posible airdrop no están garantizados ni definidos públicamente. Conecta tu wallet, revisa las reglas y costes antes de operar. El apalancamiento puede provocar pérdidas rápidas: no operes solo para acumular puntos.',
      en: 'RISEx is a decentralized perpetuals exchange built on RISE, a Layer 2 network. Its RISE Points Season 1: Ignite program distributes points weekly based on eligible activity. Points may help qualify for future rewards, but the value, allocation and date of any potential airdrop are not guaranteed or publicly defined. Connect your wallet and review rules and fees before trading. Leverage can cause rapid losses, so do not trade solely to accumulate points.'
    },
    features: {
      es: ['Programa RISE Points Season 1: Ignite activo; consulta las reglas oficiales', 'Puntos semanales según actividad elegible', 'La actividad puede incluir volumen, comisiones e interés abierto', 'El referido puede ofrecer ventajas según las condiciones vigentes', 'Dificultad media: requiere entender órdenes, comisiones y perpetuos', 'Airdrop potencial, no garantizado; sin asignación individual confirmada'],
      en: ['RISE Points Season 1: Ignite is active; check official rules', 'Weekly points based on eligible activity', 'Activity may include volume, fees and open interest', 'Referral benefits depend on current terms', 'Medium difficulty: understand orders, fees and perpetuals', 'Potential airdrop, not guaranteed; no confirmed individual allocation']
    },
    stats: { es: { roi: 'Variable', risk: 'Variable', time: 'Sem/Día', min: '$50' }, en: { roi: 'Variable', risk: 'Variable', time: 'Wk/Day', min: '$50' } },
    gradient: 'linear-gradient(135deg, #312e81, #8b5cf6)', image: '/risex-cover.webp',
    link: 'https://www.rise.trade/invite/javiitolevelup', refCode: 'javiitolevelup', videoUrl: null, featured: true, featuredRow: 1,
  },
  {
    id: 'txflow', title: 'TxFlow', tag: 'PERP DEX · LAYER 1', tagColor: '#0ea5e9', emoji: '🌊', isNew: true,
    desc: {
      es: 'TxFlow es una infraestructura blockchain de capa 1 con mercados on-chain de spot, perpetuos y predicciones. Su exchange utiliza un libro de órdenes on-chain. El referido anuncia un 5% de descuento en comisiones para los primeros 25 millones de dólares de volumen, sujeto a condiciones. Su programa de puntos Season 1 empezó el 12 de octubre de 2026 y está previsto que termine como tarde en el primer trimestre de 2027. No hay un token ni un airdrop confirmados: los puntos no garantizan una recompensa. Revisa las reglas oficiales y no asumas riesgo solo para acumularlos.',
      en: 'TxFlow is a Layer 1 blockchain with on-chain spot, perpetual and prediction markets and an on-chain order book. The referral advertises a 5% trading-fee discount on the first $25 million in volume, subject to terms. Its Season 1 points programme started on 12 October 2026 and is expected to end no later than Q1 2027. No token or airdrop has been confirmed: points do not guarantee a reward. Check the official rules and do not take risks just to collect them.'
    },
    features: {
      es: ['Mercados on-chain de perpetuos, spot y predicciones sobre TxFlow L1', 'Referido: descuento anunciado del 5% en comisiones para los primeros $25M de volumen', 'Season 1 de puntos activa desde el 12 de octubre de 2026', 'Airdrop y token no confirmados oficialmente', 'Dificultad media-alta: plataforma nueva y trading especializado', 'Tiempo inicial estimado: 10-20 minutos; luego depende de la actividad'],
      en: ['On-chain perpetual, spot and prediction markets on TxFlow L1', 'Referral advertises 5% fee discount on the first $25M in volume', 'Season 1 points programme live since 12 October 2026', 'No officially confirmed airdrop or token', 'Medium-high difficulty: new platform and specialised trading', 'Estimated setup: 10-20 minutes; ongoing time depends on activity']
    },
    stats: { es: { roi: 'Variable', risk: 'Variable', time: 'Sem/Día', min: '$50' }, en: { roi: 'Variable', risk: 'Variable', time: 'Wk/Day', min: '$50' } },
    gradient: 'linear-gradient(135deg, #0f172a, #0ea5e9)', image: '/txflow-cover.webp',
    link: 'https://app.txflow.com/r/M12HAK2TB6', refCode: 'M12HAK2TB6', videoUrl: null, featured: true, featuredRow: 1,
  },
  {
    id: 'onchain', title: 'Onchain.cc', tag: 'PERP DEX · PREDICTIONS', tagColor: '#22c55e', emoji: '🏟️', isNew: true,
    desc: {
      es: 'Onchain.cc es una terminal de trading autocustodiada que reúne en un mismo sitio perpetuos, spot, memecoins, mercados de predicción y swaps. Su programa de recompensas Colosseum Season 2 reparte puntos por la actividad de trading, pero el valor, el reparto y la fecha de un posible airdrop no están garantizados ni definidos públicamente. Al ser autocustodiada tus fondos quedan en tu wallet; tú asumes la custodia y el manejo de claves. Revisa comisiones, slippage y reglas oficiales antes de operar: el apalancamiento puede provocar pérdidas rápidas, así que no operes solo para acumular puntos.',
      en: 'Onchain.cc is a self-custodial trading terminal that bundles perpetuals, spot, memecoins, prediction markets and swaps in one place. Its Colosseum Season 2 rewards programme distributes points based on trading activity, but the value, allocation and date of any potential airdrop are not guaranteed or publicly defined. Being self-custodial, your funds stay in your wallet; you handle custody and keys. Review fees, slippage and official rules before trading: leverage can cause rapid losses, so do not trade solely to accumulate points.'
    },
    features: {
      es: ['Terminal autocustodiada: operas directamente desde tu wallet', 'Perpetuos, spot, memecoins, mercados de predicción y swaps en un mismo panel', 'Programa Colosseum Season 2 activo; consulta las reglas oficiales', 'Referido puede ofrecer ventajas según las condiciones vigentes', 'Dificultad media-alta: requiere entender órdenes, comisiones y perpetuos', 'Airdrop potencial, no garantizado; no es asesoramiento financiero'],
      en: ['Self-custodial terminal: you trade directly from your wallet', 'Perpetuals, spot, memecoins, prediction markets and swaps in one panel', 'Colosseum Season 2 programme is active; check official rules', 'Referral benefits depend on current terms', 'Medium-high difficulty: understand orders, fees and perpetuals', 'Potential airdrop, not guaranteed; not financial advice']
    },
    stats: { es: { roi: 'Variable', risk: 'Variable', time: 'Diaria', min: '$50' }, en: { roi: 'Variable', risk: 'Variable', time: 'Daily', min: '$50' } },
    gradient: 'linear-gradient(135deg, #064e3b, #22c55e)', image: '/onchain-cover.webp',
    link: 'https://app.onchain.cc/?referral=75308D2B', refCode: '75308D2B', videoUrl: null, featured: true, featuredRow: 1,
  },
  {
    id: 'pocket', title: 'Pocket Dragons', tag: 'NFT · COLECCIÓN', tagColor: '#f59e0b', emoji: '🐲', isNew: true,
    desc: {
      es: 'Pocket Dragons es una colección NFT vinculada a un juego del mismo equipo. El mint ya está cerrado: la única forma de hacerse con un ejemplar ahora es el mercado secundario en OpenSea, al precio que marque la oferta. Comprar un NFT no es un airdrop: su valor depende de que otra persona quiera pagarlo y puede caer a cero. Nuestro enlace de referidos te suma al programa de Keepers del proyecto.',
      en: 'Pocket Dragons is an NFT collection linked to a game from the same team. The mint is now closed: the only way to get one is the secondary market on OpenSea, at whatever price the market sets. Buying an NFT is not an airdrop: its value depends on someone else wanting to pay for it and it can fall to zero. Our referral link adds you to the project’s Keepers programme.'
    },
    features: {
      es: ['Mint cerrado: solo compra en OpenSea (secundario)', 'Precio no fijo: depende de la oferta del mercado', 'Nuestro enlace de Keeper: 9T1XR37K', 'No es un airdrop: compras un activo digital', 'Riesgo principal: iliquidez y caída fuerte del precio', 'No es asesoramiento financiero'],
      en: ['Mint closed: only OpenSea (secondary market) is available', 'Non-fixed price: depends on market supply', 'Our Keeper code: 9T1XR37K', 'Not an airdrop: you are buying a digital asset', 'Main risk: illiquidity and a sharp fall in price', 'This is not financial advice']
    },
    stats: { es: { roi: 'Variable', risk: 'Alto', time: 'Puntual', min: 'Variable' }, en: { roi: 'Variable', risk: 'High', time: 'One-off', min: 'Variable' } },
    gradient: 'linear-gradient(135deg, #78350f, #f59e0b)', image: '/pocket-cover.webp',
    link: 'https://pocketdragons.io/?keeper=9T1XR37K', refCode: '9T1XR37K', videoUrl: null, featured: true, featuredRow: 2,
  },
  {
    id: 'cambria', title: 'Cambria', tag: 'JUEGO · RISK-TO-EARN', tagColor: '#06b6d4', emoji: '⚔️', isNew: true,
    desc: {
      es: 'Cambria es un juego on-chain inspirado en Runescape donde cada ronda implica apostar una cantidad en Keys y salir con el resultado de la partida. El propio proyecto lo describe como «risk-to-earn»: puedes acabar con más, con menos o con cero. El mint del Royal Charter ya está cerrado; para conseguir uno ahora toca el mercado secundario de OpenSea. También existe la testnet de Genesis para probar el juego sin arriesgar dinero.',
      en: 'Cambria is an on-chain game inspired by Runescape where each round means staking an amount in Keys and ending with whatever the round pays out. The project itself calls it “risk-to-earn”: you may end with more, with less or with nothing. The Royal Charter mint is now closed; to get one you have to use the OpenSea secondary market. A Genesis testnet is also available to try the game without putting money at risk.'
    },
    features: {
      es: ['Mint del Royal Charter cerrado: solo OpenSea (secundario)', 'Testnet de Genesis para probar sin gastar', 'Stakes por ronda limitados a unos 5 $ en Keys', 'Premio acumulado aportado por los propios jugadores', 'Documentación oficial en docs.cambria.gg', 'No es asesoramiento financiero'],
      en: ['Royal Charter mint closed: OpenSea (secondary) only', 'Genesis testnet available to try without spending', 'Per-round stakes capped at about $5 in Keys', 'Prize pool funded by the players themselves', 'Official documentation at docs.cambria.gg', 'This is not financial advice']
    },
    stats: { es: { roi: 'Variable', risk: 'Alto', time: 'Puntual', min: '~5 $' }, en: { roi: 'Variable', risk: 'High', time: 'One-off', min: '~$5' } },
    gradient: 'linear-gradient(135deg, #0e7490, #06b6d4)', image: '/cambria-cover.webp',
    link: 'https://lobby.cambria.gg/?code=javiitolevelup', refCode: 'javiitolevelup', videoUrl: null, featured: true, featuredRow: 2,
  },
]

// ── Crypto Portfolio ──
// Precio de apertura en Binance (par con USDT) del 1 de enero de 2020. SOL no existía aún: se usa
// su primer día en Binance, el 11 de agosto de 2020.
export const cryptoPortfolio = [
  { symbol: 'BTC', name: 'Bitcoin', buyPrice2020: 7195.24, image: 'https://cryptologos.cc/logos/bitcoin-btc-logo.svg' },
  { symbol: 'ETH', name: 'Ethereum', buyPrice2020: 129.16, image: 'https://cryptologos.cc/logos/ethereum-eth-logo.svg' },
  { symbol: 'SOL', name: 'Solana', buyPrice2020: 2.85, image: 'https://cryptologos.cc/logos/solana-sol-logo.svg' },
  { symbol: 'BNB', name: 'BNB', buyPrice2020: 13.72, image: 'https://cryptologos.cc/logos/bnb-bnb-logo.svg' },
  { symbol: 'XRP', name: 'XRP', buyPrice2020: 0.193, image: 'https://cryptologos.cc/logos/xrp-xrp-logo.svg' },
]

// ── Blog Posts ──
export const blogPosts = [
  {
    id: 8,
    slug: 'campana-puntos-txflow-fin-de-ano-2026',
    seoTitle: { es: 'Campaña de puntos TxFlow: 29 dic 2026 – 5 ene 2027', en: 'TxFlow points campaign: 29 Dec 2026 – 5 Jan 2027' },
    title: { es: 'Campaña de puntos TxFlow: hasta 55 puntos antes del 5 de enero', en: 'TxFlow points campaign: up to 55 points before 5 January' },
    excerpt: { es: 'TxFlow abre una campaña corta con 3 tareas y 30.000 puntos en bote hasta el 5 de enero. Qué paga cada tarea, qué vigilar y cómo apuntarse con nuestro enlace de referido.', en: 'TxFlow opens a short 3-task campaign with a 30,000-point pool until 5 January. What each task pays, what to watch and how to join with our referral link.' },
    date: '30 Dic 2026',
    modifiedAt: '2026-12-30',
    tag: { es: 'Campaña', en: 'Campaign' },
    readTime: '3 min',
    image: '/txflow-cover.webp',
    imageAlt: { es: 'Portada de TxFlow: campaña corta de puntos de fin de año', en: 'TxFlow cover: short end-of-year points campaign' },
    related: [],
    content: TXFLOW_CAMPAIGN,
    refLink: 'https://app.txflow.com/r/M12HAK2TB6',
    refCode: 'M12HAK2TB6',
    refLabel: { es: 'Empezar en TxFlow', en: 'Start on TxFlow' },
  },
  {
    id: 7,
    slug: 'nuevos-proyectos-pocket-dragons-cambria',
    seoTitle: { es: 'Nuevos proyectos: Pocket Dragons y Cambria', en: 'New projects: Pocket Dragons and Cambria' },
    title: { es: 'Nuevos en la lista: Pocket Dragons y Cambria', en: 'New on the list: Pocket Dragons and Cambria' },
    excerpt: { es: 'Añadimos un NFT (Pocket Dragons) y un juego on-chain con apuestas por ronda (Cambria). Qué son, cómo funcionan y qué revisar antes de pagar nada.', en: 'We are adding an NFT (Pocket Dragons) and an on-chain game with per-round stakes (Cambria). What they are, how they work and what to check before paying anything.' },
    date: '26 Dic 2026',
    modifiedAt: '2026-12-26',
    tag: { es: 'Novedad', en: 'Update' },
    readTime: '2 min',
    image: '/nuevos-proyectos-cover.webp',
    imageAlt: { es: 'Portadas de Pocket Dragons y Cambria', en: 'Pocket Dragons and Cambria cover art' },
    related: [],
    content: NUEVOS,
  },
  {
    id: 6,
    slug: 'estrategia-delta-neutral-txflow-risex',
    seoTitle: { es: 'Estrategia delta neutral en TxFlow y RISEx: guía y riesgos', en: 'Delta neutral strategy on TxFlow and RISEx: guide and risks' },
    title: { es: 'Estrategia delta neutral en TxFlow y RISEx: costes, normas y riesgos', en: 'Delta neutral strategy on TxFlow and RISEx: costs, rules and risks' },
    excerpt: { es: 'Qué es una posición delta neutral, cuánto cuesta mantenerla entre TxFlow y RISEx, qué prohíben sus normas y por qué pueden liquidarte solo un lado.', en: 'What a delta neutral position is, what it costs to hold between TxFlow and RISEx, what their rules forbid and why only one side can be liquidated.' },
    date: '12 Nov 2026',
    modifiedAt: '2026-12-17',
    tag: { es: 'Estrategia', en: 'Strategy' },
    readTime: '4 min',
    image: '/delta-neutral-cover.webp',
    imageAlt: { es: 'Logos de TxFlow y RISEx, los dos perp DEX de la estrategia', en: 'TxFlow and RISEx logos, the two perp DEXes in the strategy' },
    related: ['/perp-dex', '/funding-rate-liquidacion'],
    content: DELTA,
    refLink: 'https://www.rise.trade/invite/javiitolevelup',
    refCode: 'javiitolevelup',
    refLabel: { es: 'Empezar en RISEx', en: 'Start on RISEx' },
    extraRefLink: 'https://app.txflow.com/r/M12HAK2TB6',
    extraRefCode: 'M12HAK2TB6',
    extraRefLabel: { es: 'Empezar en TxFlow', en: 'Start on TxFlow' },
  },
  {
    id: 1,
    slug: 'kast-usd-cashback-dinero-real',
    title: { es: 'KAST: cuánto devuelve su cashback y cuándo compensa pagar', en: 'KAST: how much its cashback returns and when paying is worth it' },
    excerpt: { es: 'Los planes de KAST devuelven un 1,5 %, un 2 % o un 3 % en dólares, con topes. Calculamos a partir de qué gasto mensual compensa pagar la cuota anual.', en: 'KAST plans return 1.5%, 2% or 3% in dollars, with caps. We work out how much you need to spend each month before the annual fee pays for itself.' },
    date: '5 May 2026',
    modifiedAt: '2026-12-17',
    tag: { es: 'Histórico', en: 'Archive' },
    readTime: '3 min',
    image: '/kast-cashback.jpg',
    imageAlt: { es: 'Tarjeta KAST y sus niveles de cashback: 1,5 % Standard, 2 % Premium y 3 % Private', en: 'KAST card and its cashback tiers: 1.5% Standard, 2% Premium and 3% Private' },
    related: ['/comisiones-cripto', '/plataformas-cripto-autorizadas'],
    content: KAST,
    refLink: 'https://go.kast.xyz/VqVO/AUVXU5UF',
    refCode: 'AUVXU5UF',
    refLabel: { es: 'Acceder a KAST', en: 'Access KAST' },
  },
  {
    id: 2,
    slug: 'void-network-1000-usuarios',
    title: { es: 'VOID Network: qué es y por qué su unidad no es un token', en: 'VOID Network: what it is and why its unit is not a token' },
    excerpt: { es: 'VOID Network es una app gratuita que suma unidades VOID cada 12 horas. No tienen precio ni se pueden vender: esto dice el proyecto y esto te cuesta.', en: 'VOID Network is a free app that adds VOID units every 12 hours. They have no price and cannot be sold: what the project says and what it costs you.' },
    date: '6 May 2026',
    modifiedAt: '2026-12-17',
    tag: { es: 'Análisis', en: 'Analysis' },
    readTime: '3 min',
    image: '/void-news.png',
    imageAlt: { es: 'Anuncio de VOID Network: 1.000 usuarios y ajuste de la distribución', en: 'VOID Network announcement: 1,000 users and a distribution adjustment' },
    related: ['/airdrops-falsos', '/impuestos-airdrops-espana'],
    content: VOID,
    refLink: 'https://app.voidnetwork.app/auth?ref=6FFB3B1B',
    refCode: '6FFB3B1B',
    refLabel: { es: 'Unirse a VOID Network', en: 'Join VOID Network' },
  },
  {
    id: 3,
    slug: 'grvt-trading-descentralizado',
    title: { es: 'Airdrop de GRVT: lo que recibimos y cinco lecciones', en: 'The GRVT airdrop: what we received and five lessons' },
    excerpt: { es: 'Nos asignaron 452,76 GRVT, unos 106 dólares, y en el primer tramo solo pudimos reclamar el 5 %. Cifras reales, calendario y preguntas para el próximo.', en: 'We were allocated 452.76 GRVT, around $106, and could claim only 5% in the first tranche. Real figures, the schedule and questions for the next one.' },
    date: '20 Abr 2026',
    modifiedAt: '2026-12-17',
    tag: { es: 'Resultado', en: 'Result' },
    readTime: '3 min',
    image: 'https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?w=600&h=340&fit=crop',
    imageAlt: { es: 'Gráfico de velas con el precio cayendo', en: 'Candlestick chart with a falling price' },
    related: ['/perp-dex', '/airdrops-falsos'],
    content: GRVT,
    refLink: 'https://grvt.io/?ref=QUE4FO5',
    refCode: 'QUE4FO5',
    refLabel: { es: 'Explorar GRVT', en: 'Explore GRVT' },
  },
  {
    id: 4,
    slug: 'top-5-criptos-2020-balance',
    title: { es: 'Cinco criptos desde 2020: cuánto subieron y cuánto cayeron', en: 'Five cryptos since 2020: how far they rose and how far they fell' },
    excerpt: { es: 'Mil dólares en BTC, ETH, SOL, BNB y XRP: qué serían hoy comprando en 2020 y en el máximo de 2021, con las caídas y los precios de cada fecha.', en: 'A thousand dollars in BTC, ETH, SOL, BNB and XRP: what it would be today if bought in 2020 or at the 2021 peak, with falls and prices for each date.' },
    date: '15 Abr 2026',
    modifiedAt: '2026-12-17',
    tag: { es: 'Análisis', en: 'Analysis' },
    readTime: '3 min',
    image: 'https://images.unsplash.com/photo-1640340434855-6084b1f4901c?w=600&h=340&fit=crop',
    imageAlt: { es: 'Gráfico de velas en la pantalla de un exchange', en: 'Candlestick chart on an exchange screen' },
    related: ['/comisiones-cripto', '/wallets-cripto'],
    content: TOP5,
  },
]

// ── Hero Stats ──
export const heroStats = [
  { value: 5, suffix: '', label: { es: 'Proyectos activos', en: 'Active projects' } },
  { value: 2850, prefix: '€', suffix: '', label: { es: 'Beneficio aprox. proyectos actuales', en: 'Approx. earnings current projects' } },
]

// ── Marquee ──
export const marqueeItems = [
  'VOID NETWORK', 'GRVT', 'TXFLOW', 'RISEX', 'POCKET DRAGONS', 'CAMBRIA', 'VELORA', 'PERP DEX', 'DELTA NEUTRAL', 'NFT', 'JUEGO ON-CHAIN', 'AIRDROPS', 'FARMING DE PUNTOS', 'TRADING', 'BITCOIN', 'ETHEREUM', 'SOLANA',
  'DeFi', 'STAKING', 'LAYER 1', 'LAYER 2', 'RISE L2', 'BNB', 'XRP', 'FOREX', 'IA CRIPTO', 'RWA',
]

export const TWITTER_URL = 'https://twitter.com/BeneficioDiario'
export const YOUTUBE_URL = 'https://www.youtube.com/@beneficiodiario_com'
