import { useId, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { getChainMeta } from "@/server/chains/validate";

/**
 * Logotipo circular de cada red, sin recursos externos: las primeras redes van dibujadas como
 * SVG en línea y el resto usa su logo oficial en `/public/chains/<id>.webp` (96 × 96).
 */
export function ChainLogo({ chain, size = 44, className }: { chain: string; size?: number; className?: string }) {
  const gid = useId().replace(/:/g, "");
  const meta = getChainMeta(chain);
  const bg = chain === "solana" ? "#121826" : chain === "arbitrum" ? "#1B2A41" : (meta?.color ?? "#64748b");
  let glyph: ReactNode;
  switch (chain) {
    case "bitcoin":
      glyph = (
        <text x="20" y="27.5" textAnchor="middle" fontSize="21" fontWeight="800" fill="#fff" transform="rotate(14 20 20)" fontFamily="system-ui, sans-serif">
          ₿
        </text>
      );
      break;
    case "ethereum":
      glyph = (
        <g fill="#fff">
          <path d="M20 7.5 28 20.6 20 25.3 12 20.6Z" />
          <path d="M20 27 28 22.3 20 33.2 12 22.3Z" opacity=".75" />
        </g>
      );
      break;
    case "arbitrum":
      glyph = (
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12.5 29 20 10.5 27.5 29" stroke="#28A0F0" strokeWidth="3.6" />
          <path d="M16.6 29 20 20.4 23.4 29" stroke="#fff" strokeWidth="2.6" />
        </g>
      );
      break;
    case "optimism":
      glyph = (
        <text x="20" y="25.5" textAnchor="middle" fontSize="14.5" fontWeight="800" fontStyle="italic" fill="#fff" fontFamily="system-ui, sans-serif">
          OP
        </text>
      );
      break;
    case "base":
      glyph = (
        <g>
          <circle cx="20" cy="20" r="11.5" fill="#fff" />
          <rect x="8" y="18.4" width="13" height="3.2" rx="0.6" fill={bg} />
        </g>
      );
      break;
    case "polygon":
      glyph = (
        <g fill="none" stroke="#fff" strokeWidth="2.6" strokeLinejoin="round">
          <path d="M23.5 15.2 27.6 17.6v4.8l-4.1 2.4-4.1-2.4v-4.8Z" />
          <path d="M16.5 15.2 20.6 17.6v4.8l-4.1 2.4-4.1-2.4v-4.8Z" />
        </g>
      );
      break;
    case "bsc":
      glyph = (
        <g fill="#fff">
          <rect x="16.6" y="16.6" width="6.8" height="6.8" transform="rotate(45 20 20)" />
          <rect x="18.3" y="8.3" width="3.4" height="3.4" transform="rotate(45 20 10)" />
          <rect x="18.3" y="28.3" width="3.4" height="3.4" transform="rotate(45 20 30)" />
          <rect x="8.3" y="18.3" width="3.4" height="3.4" transform="rotate(45 10 20)" />
          <rect x="28.3" y="18.3" width="3.4" height="3.4" transform="rotate(45 30 20)" />
        </g>
      );
      break;
    case "solana":
      glyph = (
        <g>
          <defs>
            <linearGradient id={`sol-${gid}`} x1="10" y1="30" x2="30" y2="10" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#9945FF" />
              <stop offset="1" stopColor="#14F195" />
            </linearGradient>
          </defs>
          <g fill={`url(#sol-${gid})`}>
            <path d="M14 12.5h14.5l-2.5 3H11.5Z" />
            <path d="M11.5 18.5H26l2.5 3H14Z" />
            <path d="M14 24.5h14.5l-2.5 3H11.5Z" />
          </g>
        </g>
      );
      break;
    case "litecoin":
      glyph = (
        <text x="20" y="27.5" textAnchor="middle" fontSize="20" fontWeight="800" fill="#fff" fontFamily="system-ui, sans-serif">
          Ł
        </text>
      );
      break;
    case "dogecoin":
      glyph = (
        <text x="20" y="27.5" textAnchor="middle" fontSize="20" fontWeight="800" fill="#fff" fontFamily="system-ui, sans-serif">
          Ð
        </text>
      );
      break;
    case "xrp":
      glyph = (
        <g fill="none" stroke="#fff" strokeWidth="2.8" strokeLinecap="round">
          <path d="M11.5 12.5c4.6 5 12.4 5 17 0" />
          <path d="M11.5 27.5c4.6-5 12.4-5 17 0" />
        </g>
      );
      break;
    case "tron":
      glyph = <path d="M11 12.5 29.5 16 19.5 30Z M11 12.5 19.5 30 M29.5 16 18 19" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinejoin="round" />;
      break;
    default:
      glyph = meta ? (
        <image href={`/chains/${meta.id}.webp`} width="40" height="40" style={{ clipPath: "circle(50%)" }} />
      ) : (
        <text x="20" y="25" textAnchor="middle" fontSize="13" fontWeight="700" fill="#fff" fontFamily="system-ui, sans-serif">
          ?
        </text>
      );
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      aria-hidden
      className={cn("shrink-0 rounded-full shadow-e1 ring-1 ring-black/5 dark:ring-white/10", className)}
    >
      <circle cx="20" cy="20" r="20" fill={bg} />
      {glyph}
    </svg>
  );
}

/** Avatar de token sin cargar imágenes de terceros: monograma con un tono estable por símbolo. */
export function TokenAvatar({ symbol, size = 36, className }: { symbol: string; size?: number; className?: string }) {
  let hash = 0;
  for (const ch of symbol) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const hue = hash % 360;
  const letters = symbol.replace(/[^\p{L}\p{N}]/gu, "").slice(0, symbol.length > 4 ? 2 : 3) || "?";
  return (
    <span
      aria-hidden
      style={{ width: size, height: size, background: `hsl(${hue} 70% 50% / 0.16)`, color: `hsl(${hue} 65% 42%)` }}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full font-display text-[11px] font-bold tracking-tight dark:brightness-150",
        className,
      )}
    >
      {letters}
    </span>
  );
}
