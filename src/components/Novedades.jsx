import { useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { Link } from 'react-router-dom'
import { Section, Eyebrow } from './ui/Section'
import { Card, Badge } from './ui/Card'
import { SiTelegram, SiX, SiYoutube, FiClock, FiArrowUpRight, FiRadio, FiChevronLeft, FiChevronRight } from './ui/icons'
import { blogPosts } from '../data/content'
import { ABSTRACT_COMMUNITY } from '../config'
import { fadeUp, stagger, viewport, duration, ease, revealInitial } from '../lib/motion'

const T = {
  eyebrow:  { es: 'Novedades', en: 'Latest' },
  newBadge: { es: 'Nuevo', en: 'New' },
  readMore: { es: 'Leer artículo', en: 'Read article' },
  join:     { es: 'Únete a la comunidad', en: 'Join the community' },
  prev:     { es: 'Anterior', en: 'Previous' },
  next:     { es: 'Siguiente', en: 'Next' },
  goTo:     { es: 'Ir a la novedad', en: 'Go to update' },
}

const SOCIALS = [
  { key: 'telegram', label: 'Telegram', Icon: SiTelegram, className: 'bg-[#229ED9] text-white' },
  { key: 'x',        label: 'X',        Icon: SiX,        className: 'bg-fg text-bg' },
  { key: 'youtube',  label: 'YouTube',  Icon: SiYoutube,  className: 'bg-[#ff0033] text-white' },
]

function Slide({ post, lang, isNewest }) {
  const title   = post.title?.[lang]   || post.title?.es
  const excerpt = post.excerpt?.[lang] || post.excerpt?.es
  const tag     = post.tag?.[lang]     || post.tag?.es
  const href    = `${lang === 'en' ? '/en' : ''}/blog/${post.slug}`

  return (
    <div className="shrink-0 w-full snap-center px-1 sm:px-2">
      <Card interactive shine className="group">
        <Link to={href} className="block">
          <div className="relative h-56 sm:h-72 overflow-hidden bg-gradient-to-br from-emerald-800 to-success">
            <img
              src={post.image}
              alt=""
              loading="lazy"
              className="absolute inset-0 w-full h-full object-cover transition-transform duration-[900ms] ease-out-expo group-hover:scale-[1.05]"
              onError={(e) => { e.currentTarget.style.display = 'none' }}
            />
            <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />
            <div className="absolute top-4 left-4 flex flex-wrap gap-2">
              <Badge tone="onImage">{tag}</Badge>
              {isNewest && (
                <Badge tone="success" className="!bg-success !text-white !border-success">
                  {T.newBadge[lang]}
                </Badge>
              )}
            </div>
          </div>

          <div className="p-6 sm:p-8">
            <div className="flex items-center gap-3 mb-3 font-body text-[11px] text-fg-subtle">
              <time>{post.date}</time>
              <span aria-hidden="true" className="w-1 h-1 rounded-full bg-fg-subtle" />
              <span className="flex items-center gap-1">
                <FiClock size={11} aria-hidden="true" /> {post.readTime}
              </span>
            </div>

            <h2 className="font-display text-display-3 text-fg mb-3 transition-colors duration-base group-hover:text-success-fg text-balance">
              {title}
            </h2>

            <p className="font-body text-lead text-fg-muted mb-5 measure">{excerpt}</p>

            <span className="inline-flex items-center gap-1.5 font-display font-semibold text-sm text-success-fg">
              {T.readMore[lang]}
              <FiArrowUpRight
                size={15}
                aria-hidden="true"
                className="transition-transform duration-base ease-out-quart group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
              />
            </span>
          </div>
        </Link>
      </Card>
    </div>
  )
}

export default function Novedades({ lang }) {
  // Hasta 3 posts más recientes en el carrusel; el resto baja al grid de Blog.
  const posts = blogPosts.slice(0, 3).filter((p) => p?.content)
  const scrollerRef = useRef(null)
  const [index, setIndex] = useState(0)

  useEffect(() => {
    const el = scrollerRef.current
    if (!el) return
    const onScroll = () => {
      const w = el.clientWidth
      if (!w) return
      const i = Math.round(el.scrollLeft / w)
      setIndex(Math.max(0, Math.min(posts.length - 1, i)))
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => el.removeEventListener('scroll', onScroll)
  }, [posts.length])

  const goTo = (i) => {
    const el = scrollerRef.current
    if (!el) return
    const clamped = Math.max(0, Math.min(posts.length - 1, i))
    el.scrollTo({ left: el.clientWidth * clamped, behavior: 'smooth' })
  }

  if (!posts.length) return null

  const links = SOCIALS.filter((s) => ABSTRACT_COMMUNITY?.[s.key])

  return (
    <Section id="novedades" tone="base" compact>
      <motion.div
        variants={stagger(0.08)}
        initial={revealInitial}
        whileInView="visible"
        viewport={viewport}
      >
        <motion.div variants={fadeUp} className="flex justify-center mb-5">
          <Eyebrow icon={FiRadio} className="!text-success-fg">
            <span className="live-dot w-1.5 h-1.5 rounded-full bg-success" aria-hidden="true" />
            {T.eyebrow[lang]}
          </Eyebrow>
        </motion.div>

        <motion.div variants={fadeUp} className="relative">
          <div
            ref={scrollerRef}
            className="flex overflow-x-auto snap-x snap-mandatory scroll-smooth no-scrollbar"
            style={{ scrollbarWidth: 'none' }}
            aria-roledescription="carousel"
          >
            {posts.map((post, i) => (
              <Slide key={post.id} post={post} lang={lang} isNewest={i === 0} />
            ))}
          </div>

          {posts.length > 1 && (
            <>
              <button
                type="button"
                aria-label={T.prev[lang]}
                onClick={() => goTo(index - 1)}
                disabled={index === 0}
                className="hidden sm:flex absolute left-0 top-1/2 -translate-y-1/2 -translate-x-2 lg:-translate-x-5 w-11 h-11 items-center justify-center rounded-full bg-surface-2/95 backdrop-blur border border-line shadow-e2 text-fg hover:text-brand-fg hover:bg-surface-1 disabled:opacity-40 disabled:cursor-not-allowed transition-colors duration-base"
              >
                <FiChevronLeft size={20} aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label={T.next[lang]}
                onClick={() => goTo(index + 1)}
                disabled={index === posts.length - 1}
                className="hidden sm:flex absolute right-0 top-1/2 -translate-y-1/2 translate-x-2 lg:translate-x-5 w-11 h-11 items-center justify-center rounded-full bg-surface-2/95 backdrop-blur border border-line shadow-e2 text-fg hover:text-brand-fg hover:bg-surface-1 disabled:opacity-40 disabled:cursor-not-allowed transition-colors duration-base"
              >
                <FiChevronRight size={20} aria-hidden="true" />
              </button>
            </>
          )}
        </motion.div>

        {posts.length > 1 && (
          <motion.div variants={fadeUp} className="mt-5 flex items-center justify-center gap-2">
            {posts.map((_, i) => (
              <button
                key={i}
                type="button"
                aria-label={`${T.goTo[lang]} ${i + 1}`}
                aria-current={i === index ? 'true' : 'false'}
                onClick={() => goTo(i)}
                className={`h-2 rounded-full transition-all duration-base ${i === index ? 'w-8 bg-success' : 'w-2 bg-fg-subtle/40 hover:bg-fg-subtle/70'}`}
              />
            ))}
          </motion.div>
        )}

        {links.length > 0 && (
          <motion.div variants={fadeUp} className="mt-7 flex flex-wrap items-center justify-center gap-2.5">
            <span className="font-body text-[13px] text-fg-subtle mr-1">{T.join[lang]}</span>
            {links.map(({ key, label, Icon, className }) => (
              <motion.a
                key={key}
                href={ABSTRACT_COMMUNITY[key]}
                target="_blank"
                rel="noopener noreferrer"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.96 }}
                transition={{ duration: duration.base, ease: ease.out }}
                className={`inline-flex items-center gap-2 min-h-[40px] rounded-xl px-4 font-display font-semibold text-[13px] shadow-e1 hover:shadow-e2 transition-shadow ${className}`}
              >
                <Icon size={14} aria-hidden="true" />
                {label}
              </motion.a>
            ))}
          </motion.div>
        )}
      </motion.div>
    </Section>
  )
}
