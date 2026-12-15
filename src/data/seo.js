// ── Site metadata (SEO) ──
export const SITE = {
  /** Velora, la app. /app y /en/app redirigen aquí (vercel.json). */
  appUrl: 'https://app.beneficiodiario.com/',
  name: 'Beneficio Diario',
  alternateName: 'BeneficioDiario',
  url: 'https://beneficiodiario.com',
  description: 'Los mejores proyectos cripto para generar ingresos: perp DEX (RISEx, TxFlow, Onchain.cc), VOID Network y GRVT. Guías de airdrops, trading descentralizado, estrategia delta neutral e inversión inteligente. La web referente en español.',
  logo: '/logo-bd.png',
  twitter: 'https://twitter.com/BeneficioDiario',
  youtube: 'https://www.youtube.com/@beneficiodiario_com',
  email: 'info@beneficiodiario.com',
}

// ── Metadatos por página ──
// Títulos y descripciones propios por idioma; los fragmentos dependen del buscador.
export const PAGES = {
  home: {
    es: {
      title: 'BeneficioDiario · Airdrops cripto, perp DEX e inversión rentable en España',
      description: 'Los mejores proyectos cripto para generar ingresos: perp DEX (RISEx, TxFlow, Onchain.cc), VOID Network y GRVT. Guías de airdrops, trading descentralizado, estrategia delta neutral e inversión inteligente. Web referente en español.',
      path: '/',
    },
    en: {
      title: 'BeneficioDiario · Crypto airdrops, perp DEXes & profitable investment in Spain',
      description: 'The best crypto projects to generate income: perp DEXes (RISEx, TxFlow, Onchain.cc), VOID Network and GRVT. Airdrop farming, decentralized trading, delta neutral strategy and smart investment. The leading Spanish-first crypto site.',
      path: '/en',
    },
  },
  velora: {
    es: {
      title: 'Velora, la app de BeneficioDiario · Todas tus finanzas en una sola app',
      description: 'Banco, broker, cripto y efectivo en un mismo sitio. Abre Velora en el navegador, sin instalar nada. Android y iPhone, próximamente.',
      path: '/velora',
    },
    en: {
      title: 'Velora, the BeneficioDiario app · All your finances in one app',
      description: 'Bank, broker, crypto and cash in one place. Open Velora in your browser with nothing to install. Android and iPhone coming soon.',
      path: '/en/velora',
    },
  },
}

export const faqs = [
  {
    "q": {
      "es": "¿Qué es Beneficio Diario?",
      "en": "What is Beneficio Diario?"
    },
    "a": {
      "es": "Beneficio Diario es un portal gratuito gestionado por particulares con información sobre criptomonedas, ingresos pasivos, airdrops y cashback. Publicamos guías y enlaces a sitios de terceros. No somos una entidad financiera ni gestionamos fondos.",
      "en": "Beneficio Diario is a free portal run by individuals, with information about crypto, passive income, airdrops and cashback. We publish guides and links to third-party sites. We are not a financial institution and do not manage funds."
    }
  },
  {
    "q": {
      "es": "¿Necesito registrarme o iniciar sesión?",
      "en": "Do I need to register or log in?"
    },
    "a": {
      "es": "No. Todo el contenido de BeneficioDiario se puede consultar sin login ni registro. Los sitios de terceros pueden pedirte una cuenta, verificación de identidad u otros requisitos bajo sus propias condiciones. Opcionalmente puedes unirte a nuestra comunidad en Telegram o Instagram.",
      "en": "No. You can read all BeneficioDiario content without an account or login. Third-party sites may require an account, identity checks or other conditions. Optionally, you can join our Telegram or Instagram community."
    }
  },
  {
    "q": {
      "es": "¿Qué son los ingresos pasivos?",
      "en": "What is passive income?"
    },
    "a": {
      "es": "Son ingresos que pueden requerir menos intervención continua después de un trabajo o inversión inicial. No significan dinero sin esfuerzo ni sin riesgo. Staking y DeFi tienen riesgos propios; trading, tareas de airdrops y cashback no deben confundirse con ingresos pasivos garantizados.",
      "en": "Income that may require less ongoing intervention after initial work or investment. It does not mean effortless or risk-free money. Staking and DeFi have their own risks; trading, airdrop tasks and cashback are not guaranteed passive income."
    }
  },
  {
    "q": {
      "es": "¿Un airdrop o una testnet garantizan ganar dinero?",
      "en": "Does an airdrop or testnet guarantee earnings?"
    },
    "a": {
      "es": "No. Acumular puntos o realizar tareas no garantiza que haya un reparto, que seas elegible ni que los tokens tengan valor. Puede haber costes de red, tiempo, exposición de datos y riesgos de cartera. Comprueba siempre la fecha y las reglas oficiales.",
      "en": "No. Points and tasks do not guarantee a distribution, eligibility or tokens with market value. There may be network fees, time costs, data exposure and wallet risks. Always check the date and official rules."
    }
  },
  {
    "q": {
      "es": "¿Es dinero fácil o hay rentabilidad garantizada?",
      "en": "Is this easy money or guaranteed profit?"
    },
    "a": {
      "es": "No garantizamos ingresos ni rentabilidad. Los criptoactivos pueden perder todo su valor. Los ejemplos, porcentajes promocionales y resultados pasados dependen de su fecha y condiciones y no aseguran un resultado futuro.",
      "en": "We do not guarantee income or returns. Cryptoassets can lose all their value. Examples, promotional rates and past results depend on their date and conditions and do not guarantee future outcomes."
    }
  },
  {
    "q": {
      "es": "¿Cómo se financia el portal?",
      "en": "How is the portal funded?"
    },
    "a": {
      "es": "Podemos recibir ingresos de publicidad, colaboraciones y enlaces de afiliación o referido. Estos incentivos pueden influir en la selección de proyectos. El acceso sigue siendo gratuito. Consulta la política de transparencia y las condiciones del proveedor.",
      "en": "We may earn revenue from advertising, partnerships and affiliate or referral links. These incentives may influence project selection. Access remains free. Read our transparency policy and the provider’s terms."
    }
  },
  {
    "q": {
      "es": "¿Qué datos recoge la analítica?",
      "en": "What does analytics collect?"
    },
    "a": {
      "es": "Con tu consentimiento, Vercel Web Analytics permite obtener estadísticas de navegación. No cargamos Google Analytics. Puedes rechazar o configurar por separado analítica y publicidad y cambiar la elección desde el pie de página.",
      "en": "With your consent, Vercel Web Analytics provides browsing statistics. We do not load Google Analytics. You can reject or configure analytics and advertising separately and change your choice in the footer."
    }
  },
  {
    "q": {
      "es": "¿Cómo contacto con Beneficio Diario?",
      "en": "How do I contact Beneficio Diario?"
    },
    "a": {
      "es": "Puedes escribir a info@beneficiodiario.com para consultas, correcciones y privacidad. El portal se gestiona desde Barcelona, España. Para problemas con depósitos, cuentas o recompensas de un tercero debes contactar con su soporte oficial.",
      "en": "Email info@beneficiodiario.com for questions, corrections and privacy requests. The portal is run from Barcelona, Spain. For third-party deposits, accounts or rewards, contact the provider’s official support."
    }
  }
]
