import { useEffect, useMemo, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { MascotB, MascotD } from '../components/studio/Mascots'

// Carga de guiones. De momento sólo 1, pero el patrón escala.
import btc from '../data/explainers/btc'

const EXPLAINERS = { btc }

// 3 formatos de salida. Lo que graba OBS luego se sube tal cual.
const FORMATS = {
  '9x16':  { w: 1080, h: 1920, label: 'TikTok / Reels / Shorts' },
  '1x1':   { w: 1080, h: 1080, label: 'Instagram feed' },
  '16x9':  { w: 1920, h: 1080, label: 'YouTube' },
}

function useTick(running, startedAt) {
  const [now, setNow] = useState(0)
  useEffect(() => {
    if (!running) return
    let raf
    const loop = () => {
      setNow((performance.now() - startedAt) / 1000)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [running, startedAt])
  return now
}

// Encuentra la línea activa (la que acaba de empezar y cuyo siguiente
// locutor todavía no habla). También devuelve las "pasadas" para que el
// subtítulo acumule las últimas 2.
function useScript(script, t) {
  return useMemo(() => {
    const past = script.lines.filter(l => l.t <= t)
    const current = past[past.length - 1] || null
    const next = script.lines.find(l => l.t > t)
    const windowEnd = next ? next.t : script.duration
    const active = current && t < windowEnd ? current : null
    return { active, past, lastTwo: past.slice(-2) }
  }, [script, t])
}

export default function ExplainerPage() {
  const { topic } = useParams()
  const [searchParams] = useSearchParams()
  const format = FORMATS[searchParams.get('f')] ? searchParams.get('f') : '9x16'
  const script = EXPLAINERS[topic]

  const [started, setStarted] = useState(false)
  const startedAt = useRef(0)
  const t = useTick(started, startedAt.current)
  const { active, lastTwo } = useScript(script || { lines: [], duration: 0 }, t)

  const ended = started && script && t >= script.duration

  if (!script) {
    return (
      <div className="min-h-screen bg-black text-white flex items-center justify-center p-10">
        <div>
          <h1 className="text-3xl font-bold mb-3">Explainer no encontrado</h1>
          <p className="text-fg-muted">No hay guión para “{topic}”.</p>
          <a className="text-brand-fg underline mt-6 inline-block" href="/">Volver al inicio</a>
        </div>
      </div>
    )
  }

  const start = () => {
    startedAt.current = performance.now()
    setStarted(true)
  }
  const restart = () => {
    startedAt.current = performance.now()
    setStarted(true)
  }

  const fmt = FORMATS[format]
  const showCta = ended || t >= script.cta.showAt

  return (
    <div className="min-h-screen bg-[#0a0d14] text-white flex flex-col items-center justify-center p-6">
      {/* Barra de controles — queda FUERA del área grabada */}
      <div className="mb-6 flex items-center gap-3 text-sm">
        <strong className="opacity-70">Formato:</strong>
        {Object.entries(FORMATS).map(([key, v]) => (
          <a
            key={key}
            href={`?f=${key}`}
            className={`px-3 py-1.5 rounded-lg border ${
              key === format ? 'bg-brand-500 border-brand-500 text-white' : 'border-white/20 text-white/70'
            }`}
          >
            {key} · {v.label}
          </a>
        ))}
        <button
          type="button"
          onClick={started ? restart : start}
          className="ml-4 rounded-lg bg-white text-black px-4 py-1.5 font-bold"
        >
          {started ? (ended ? 'Reiniciar' : 'Reiniciar') : 'Reproducir'}
        </button>
        <span className="ml-3 text-white/50 tabular-nums">
          {t.toFixed(1)}s / {script.duration}s
        </span>
      </div>

      {/* Lienzo exacto que se graba con OBS. `recording-stage` lo marcamos
          para que al grabar se enfoque sólo aquí. */}
      <div
        id="recording-stage"
        data-format={format}
        className="relative overflow-hidden rounded-xl shadow-2xl"
        style={{
          width: 540,
          height: fmt.h * (540 / fmt.w),
          aspectRatio: `${fmt.w} / ${fmt.h}`,
          background: `radial-gradient(ellipse at 20% 10%, ${script.theme.accent}22, transparent 60%), radial-gradient(ellipse at 80% 90%, #9b51e022, transparent 60%), ${script.theme.bg}`,
        }}
      >
        {/* Banner superior con categoría */}
        <div className="absolute top-0 left-0 right-0 p-4 flex items-center justify-between font-display font-bold text-[11px] tracking-[0.2em] text-white/70">
          <span>BENEFICIO·DIARIO</span>
          <span className="rounded-full bg-white/10 px-3 py-1" style={{ color: script.theme.accent }}>
            {script.banner}
          </span>
        </div>

        {/* Mascotas */}
        <div
          className="absolute inset-x-0 flex items-end justify-around gap-4 px-4"
          style={{
            // Posición vertical de las mascotas depende del formato
            bottom: format === '9x16' ? '38%' : format === '1x1' ? '32%' : '28%',
          }}
        >
          <div className="transition-transform duration-500" style={{ transform: active?.who === 'B' ? 'scale(1.06)' : 'scale(0.96)', opacity: active?.who === 'B' ? 1 : 0.75 }}>
            <MascotB talking={active?.who === 'B'} mood={active?.who === 'B' ? active.mood : 'neutral'} size={format === '16x9' ? 180 : 170} />
          </div>
          <div className="transition-transform duration-500" style={{ transform: active?.who === 'D' ? 'scale(1.06)' : 'scale(0.96)', opacity: active?.who === 'D' ? 1 : 0.75 }}>
            <MascotD talking={active?.who === 'D'} mood={active?.who === 'D' ? active.mood : 'neutral'} size={format === '16x9' ? 180 : 170} />
          </div>
        </div>

        {/* Zona de subtítulos (burbuja estilo chat) */}
        <div className="absolute inset-x-5 top-[14%] flex flex-col gap-2 pointer-events-none">
          {lastTwo.map((line, i) => (
            <div
              key={`${line.t}-${i}`}
              className={`max-w-[85%] rounded-2xl px-4 py-3 text-[18px] leading-tight font-semibold backdrop-blur-sm shadow-lg ${
                line.who === 'B'
                  ? 'self-start bg-[#f5b042] text-[#1a1308]'
                  : 'self-end bg-[#9b51e0] text-white'
              } ${line === active ? 'animate-bubble-in' : 'opacity-90'}`}
            >
              {line.text}
            </div>
          ))}
        </div>

        {/* Subtítulo "quemado" grande, estilo TikTok */}
        {active && (
          <div className="absolute inset-x-0 bottom-[14%] flex justify-center px-4 pointer-events-none">
            <div className="text-center text-white font-black text-[26px] leading-[1.1]" style={{ textShadow: '0 2px 10px rgba(0,0,0,0.85), 0 0 2px #000' }}>
              {active.text}
            </div>
          </div>
        )}

        {/* CTA final */}
        {showCta && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/70 text-center animate-fade-in">
            <div className="text-[36px] font-black" style={{ color: script.theme.accent }}>{script.cta.headline}</div>
            <div className="text-white/80 font-medium mt-2">{script.cta.sub}</div>
            <div className="mt-6 text-sm text-white/40">beneficiodiario.com</div>
          </div>
        )}

        {/* Si aún no está reproduciéndose: botón play en el centro */}
        {!started && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/60 cursor-pointer" onClick={start}>
            <div className="w-20 h-20 rounded-full bg-white flex items-center justify-center shadow-2xl">
              <div className="w-0 h-0 border-y-[12px] border-y-transparent border-l-[18px] border-l-black ml-1" />
            </div>
            <div className="mt-5 font-bold">Reproducir vista previa</div>
            <div className="mt-1 text-sm text-white/60">Pulsa Reproducir y graba con OBS / Game Bar</div>
          </div>
        )}
      </div>

      {/* Guía rápida */}
      <div className="mt-8 max-w-xl text-center text-sm text-white/60">
        <p>
          <strong className="text-white/80">Grabar:</strong> abre Game Bar (Win+G) o OBS, selecciona la zona del
          recuadro y pulsa grabar. Luego pulsa <em>Reproducir</em>. Para detener, para el grabador cuando aparezca
          el CTA final. El MP4 sale listo para subir.
        </p>
        <p className="mt-3">
          Cambia <code>?f=9x16</code>, <code>?f=1x1</code> o <code>?f=16x9</code> en la URL para cada red.
        </p>
      </div>
    </div>
  )
}
