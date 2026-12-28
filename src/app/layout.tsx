import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Inter_Tight, JetBrains_Mono, Outfit } from "next/font/google";
import "./globals.css";
import { INTRO_SCRIPT } from "@/components/brand/velora-intro";
import { I18nProvider } from "@/components/i18n/provider";
import { CookieConsent } from "@/components/legal/cookie-consent";
import { GuideNavigation } from "@/components/marketing/guide-navigation";
import { MotionProvider } from "@/components/motion";
import { PwaProvider } from "@/components/pwa/pwa-provider";
import { Toaster } from "@/components/ui/toast";
import { ADS_NONCE_HEADER, adSlot } from "@/lib/ads";
import { legal, site, siteText, social } from "@/lib/site";
import { getI18n, getLang } from "@/server/i18n";

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  display: "swap",
});

const interTight = Inter_Tight({
  variable: "--font-inter-tight",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const jetbrains = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  display: "swap",
});

export async function generateMetadata(): Promise<Metadata> {
  const { t, lang } = await getI18n();
  const text = siteText(lang);
  return {
    metadataBase: new URL(site.url),
    title: {
      default: `${site.name} · ${text.tagline}`,
      template: `%s · ${site.name}`,
    },
    description: text.description,
    applicationName: site.name,
    keywords: [...site.keywords],
    authors: [{ name: legal.ownerName, url: legal.ownerUrl }],
    creator: legal.ownerName,
    publisher: legal.ownerName,
    category: "finance",
    alternates: { canonical: "/" },
    // Sin título, descripción ni URL fijos: cada página aporta los suyos al compartirse
    // (Next los toma de `title` y `description`). La imagen es la de `opengraph-image`.
    openGraph: { type: "website", locale: t("es_ES", "en_GB"), siteName: site.name },
    twitter: { card: "summary_large_image", site: social.xHandle, creator: social.xHandle },
    robots: {
      index: true,
      follow: true,
      googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 },
    },
    appleWebApp: {
      capable: true,
      title: site.name,
      statusBarStyle: "black-translucent",
    },
    formatDetection: { telephone: false },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: site.themeColor.light },
    { media: "(prefers-color-scheme: dark)", color: site.themeColor.dark },
  ],
};

/**
 * Aplica el tema y el alto contraste antes del primer pintado para evitar el parpadeo.
 * Preferencias en localStorage: "theme" ("light" | "dark" | "system", por defecto) y "contrast" ("high" o nada).
 */
const themeScript = `(function(){try{var t=localStorage.getItem("theme")||"system";var d=t==="dark"||(t==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d);if(localStorage.getItem("contrast")==="high")document.documentElement.dataset.contrast="high";}catch(e){}})();`;

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const lang = await getLang();
  /** Solo en una guía con anuncios (ver `src/proxy.ts`). */
  const adsNonce = (await headers()).get(ADS_NONCE_HEADER) ?? undefined;
  return (
    <html
      // El desplazamiento es suave (globals.css): con esto Next lo apaga al cambiar de página y sube de golpe.
      data-scroll-behavior="smooth"
      lang={lang}
      className={`${outfit.variable} ${interTight.variable} ${jetbrains.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        {/* El navegador oculta el nonce al leerlo: React lo vería distinto. */}
        <script nonce={adsNonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: themeScript + INTRO_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col bg-bg text-fg font-body">
        <I18nProvider lang={lang}>
          <MotionProvider>
            {children}
            <CookieConsent withAds={adsNonce !== undefined} />
            {adSlot() && <GuideNavigation />}
            <PwaProvider />
            <Toaster />
          </MotionProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
