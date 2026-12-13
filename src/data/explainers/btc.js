// Guión del explainer "¿Qué es Bitcoin?". Cada línea tiene:
//   t      → segundo de inicio relativo al vídeo
//   who    → 'B' (curioso) o 'D' (didáctico)
//   text   → la frase
//   mood   → opcional: 'neutral' | 'thinking' | 'excited'
//
// El player usa estos tiempos para animar las burbujas y las bocas.

export default {
  id: 'btc',
  slug: 'que-es-bitcoin',
  title: '¿Qué es Bitcoin?',
  description: 'Lo básico para entender la moneda que empezó todo esto.',
  duration: 44,
  category: 'crypto',
  theme: { accent: '#f5b042', bg: '#0b0f17' },

  // El titular/tag que aparece arriba durante todo el vídeo.
  banner: 'EXPLAINER · 1 min · CRIPTO',

  lines: [
    { t: 0.5,  who: 'B', text: 'Oye D, dicen que Bitcoin ha bajado otra vez.', mood: 'thinking' },
    { t: 3.5,  who: 'D', text: '¿Y tú sabes qué es Bitcoin realmente?', mood: 'neutral' },
    { t: 6.0,  who: 'B', text: '¿La moneda de internet?' },
    { t: 7.8,  who: 'D', text: 'Es más que eso. Dinero digital que nadie controla.' },
    { t: 11.5, who: 'B', text: '¿Ni bancos?', mood: 'thinking' },
    { t: 12.7, who: 'D', text: 'Ni bancos, ni gobiernos. Solo matemáticas.' },
    { t: 16.0, who: 'B', text: 'Suena raro.' },
    { t: 17.2, who: 'D', text: 'Imagínatelo como oro digital. Nació en 2009. Solo habrá 21 millones.', mood: 'excited' },
    { t: 22.0, who: 'B', text: '¿Por qué sube y baja tanto?' },
    { t: 24.2, who: 'D', text: 'Es joven. Oferta limitada, demanda que cambia a diario.' },
    { t: 28.5, who: 'B', text: '¿Entonces invierto o no?', mood: 'thinking' },
    { t: 30.5, who: 'D', text: 'Solo lo que no te duela perder. Y nunca sin entender primero.', mood: 'neutral' },
    { t: 35.5, who: 'B', text: '¿Y dónde aprendo?' },
    { t: 37.3, who: 'D', text: 'Siguiéndonos. Una explicación cada día.', mood: 'excited' },
  ],

  cta: {
    headline: 'BeneficioDiario',
    sub: 'En tu feed cada día',
    showAt: 41,
  },
}
