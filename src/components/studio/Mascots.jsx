// Mascotas B y D de BeneficioDiario, en SVG. Dos componentes sencillos:
// B es la mascota "curiosa" (el que pregunta), D la "didáctica" (el que
// explica). Aceptan `talking` para animar la boca cuando les toca hablar
// y `mood` para variar la expresión (neutral, excited, thinking).

function Mouth({ talking, mood }) {
  // Boca que "respira" cuando habla. Usamos animación CSS en lugar de
  // keyframes de framer-motion porque dentro de SVG queda más limpio.
  if (mood === 'excited') return <path d="M -8 4 Q 0 12 8 4" stroke="#2a1a05" strokeWidth="2" fill="#2a1a05" strokeLinecap="round" />
  if (talking) return <ellipse cx="0" cy="6" rx="6" ry="4" fill="#2a1a05" className="animate-mouth-talk" />
  return <path d="M -6 6 Q 0 9 6 6" stroke="#2a1a05" strokeWidth="2.5" fill="none" strokeLinecap="round" />
}

// B — mascota amarilla (color de Cripto en la marca). Redonda, curiosa.
export function MascotB({ talking = false, mood = 'neutral', size = 240 }) {
  return (
    <svg viewBox="0 0 240 280" width={size} xmlns="http://www.w3.org/2000/svg" aria-label="B">
      {/* Sombra */}
      <ellipse cx="120" cy="265" rx="70" ry="10" fill="rgba(0,0,0,0.25)" />

      {/* Cuerpo */}
      <g transform="translate(120, 150)">
        <circle cx="0" cy="0" r="100" fill="#f5b042" />
        <circle cx="0" cy="0" r="100" fill="url(#bGloss)" opacity="0.35" />

        {/* Mejillas */}
        <circle cx="-55" cy="20" r="14" fill="#e67e22" opacity="0.55" />
        <circle cx="55" cy="20" r="14" fill="#e67e22" opacity="0.55" />

        {/* Ojos */}
        <g transform="translate(0, -20)">
          <circle cx="-30" cy="0" r="18" fill="white" />
          <circle cx="30" cy="0" r="18" fill="white" />
          <circle cx={-30 + (mood === 'thinking' ? 3 : 0)} cy="2" r="9" fill="#2a1a05" />
          <circle cx={30 + (mood === 'thinking' ? 3 : 0)} cy="2" r="9" fill="#2a1a05" />
          <circle cx="-27" cy="-2" r="3" fill="white" />
          <circle cx="33" cy="-2" r="3" fill="white" />
        </g>

        {/* Boca */}
        <g transform="translate(0, 30)">
          <Mouth talking={talking} mood={mood} />
        </g>

        {/* Letra B en el pecho */}
        <text x="0" y="78" textAnchor="middle" fontFamily="system-ui, sans-serif" fontWeight="900" fontSize="26" fill="#2a1a05">B</text>
      </g>

      {/* Gorro al revés estilo cripto */}
      <g transform="translate(120, 60)">
        <path d="M -70 20 Q 0 -30 70 20 L 70 25 L -70 25 Z" fill="#161c28" />
        <path d="M -42 25 Q -40 55 0 55 Q 40 55 42 25" fill="#161c28" />
        <circle cx="0" cy="12" r="7" fill="#f5b042" />
        <text x="0" y="17" textAnchor="middle" fontFamily="system-ui, sans-serif" fontWeight="900" fontSize="10" fill="#161c28">₿</text>
      </g>

      <defs>
        <radialGradient id="bGloss" cx="30%" cy="30%" r="60%">
          <stop offset="0%" stopColor="#fff" />
          <stop offset="100%" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>
    </svg>
  )
}

// D — mascota violeta (color IA). Cuadrada, sabia, con gafas.
export function MascotD({ talking = false, mood = 'neutral', size = 240 }) {
  return (
    <svg viewBox="0 0 240 280" width={size} xmlns="http://www.w3.org/2000/svg" aria-label="D">
      <ellipse cx="120" cy="265" rx="70" ry="10" fill="rgba(0,0,0,0.25)" />

      <g transform="translate(120, 150)">
        {/* Cuerpo redondeado-cuadrado */}
        <rect x="-95" y="-95" width="190" height="190" rx="46" ry="46" fill="#9b51e0" />
        <rect x="-95" y="-95" width="190" height="190" rx="46" ry="46" fill="url(#dGloss)" opacity="0.35" />

        {/* Mejillas */}
        <circle cx="-58" cy="25" r="12" fill="#6a2fa8" opacity="0.6" />
        <circle cx="58" cy="25" r="12" fill="#6a2fa8" opacity="0.6" />

        {/* Gafas */}
        <g transform="translate(0, -20)" stroke="#1a0a2e" strokeWidth="4" fill="white">
          <circle cx="-30" cy="0" r="22" />
          <circle cx="30" cy="0" r="22" />
          <line x1="-8" y1="0" x2="8" y2="0" />
          <line x1="-52" y1="-4" x2="-56" y2="-8" />
          <line x1="52" y1="-4" x2="56" y2="-8" />
        </g>

        {/* Pupilas dentro de las gafas */}
        <g transform="translate(0, -20)" fill="#1a0a2e">
          <circle cx={-30 + (mood === 'thinking' ? -3 : 0)} cy="2" r="8" />
          <circle cx={30 + (mood === 'thinking' ? -3 : 0)} cy="2" r="8" />
          <circle cx="-27" cy="-2" r="2.5" fill="white" />
          <circle cx="33" cy="-2" r="2.5" fill="white" />
        </g>

        {/* Boca */}
        <g transform="translate(0, 35)">
          <Mouth talking={talking} mood={mood} />
        </g>

        {/* Letra D en el pecho */}
        <text x="0" y="82" textAnchor="middle" fontFamily="system-ui, sans-serif" fontWeight="900" fontSize="26" fill="#1a0a2e">D</text>
      </g>

      {/* "Antena" de robot didáctico */}
      <g transform="translate(120, 52)">
        <line x1="0" y1="10" x2="0" y2="-10" stroke="#9b51e0" strokeWidth="4" />
        <circle cx="0" cy="-14" r="8" fill="#f5b042" />
      </g>

      <defs>
        <radialGradient id="dGloss" cx="30%" cy="30%" r="60%">
          <stop offset="0%" stopColor="#fff" />
          <stop offset="100%" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>
    </svg>
  )
}
