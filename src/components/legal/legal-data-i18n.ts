import { INSTALL_DISMISS_DAYS, INSTALL_DISMISS_KEY } from "@/components/pwa/dismissal";
import { PUSH_ANSWER_KEY, PUSH_LATER_DAYS, PUSH_STORAGE_KEY } from "@/features/notifications/catalog";
import { AUTH_COOKIE_PREFIX } from "@/lib/auth-shared";
import { LANG_COOKIE, type Lang } from "@/lib/i18n";
import { site } from "@/lib/site";
import {
  adCookies,
  aiProvider,
  assistantAccess,
  brokerServices,
  chainDataSources,
  cookieInventory,
  infrastructureProviders,
  marketDataSources,
  pushServices,
  retention,
  storedData,
  walletNetworks,
  type CookieEntry,
  type ServiceProvider,
} from "./legal-data";

/**
 * Versión inglesa de `legal-data.ts` y selector por idioma. Cada lista lleva las mismas entradas
 * y en el mismo orden que la española: si cambias una, cambia la otra (lo comprueba `english-copy.test.tsx`).
 */

export interface LegalData {
  infrastructureProviders: readonly ServiceProvider[];
  aiProvider: { name: string; entity: string };
  pushServices: { web: string; android: string };
  assistantAccess: readonly string[];
  storedData: readonly string[];
  marketDataSources: readonly string[];
  walletNetworks: readonly string[];
  chainDataSources: readonly string[];
  brokerServices: readonly string[];
  cookieInventory: readonly CookieEntry[];
  adCookies: readonly CookieEntry[];
}

const own = `${site.name} (first-party)`;

const en: LegalData = {
  infrastructureProviders: [
    {
      name: "Vercel",
      entity: "Vercel Inc., United States",
      location: "server functions in the Frankfurt region (Germany, European Union)",
      role: "Runs the application and serves the website: the requests you make when using it pass through its network, with your IP address.",
      outsideEea: true,
    },
    {
      name: "Upstash",
      entity: "Upstash, Inc., United States",
      location: "Redis database in the Frankfurt region (Germany, European Union)",
      role: "Stores the database: your account, your sessions, everything you enter in the application, your receipt photos and your profile photo.",
      outsideEea: true,
    },
    {
      name: "Brevo",
      entity: "Sendinblue SAS, France",
      location: "European Union",
      role: "Sends the emails with the access code and the password reset emails. It receives your email address and the content of that message.",
      outsideEea: false,
    },
  ],
  aiProvider: { name: "Anthropic", entity: "Anthropic, PBC, United States" },
  pushServices: {
    web: "Google (Chrome, Brave, Opera), Mozilla (Firefox), Apple (Safari) or Microsoft (Edge)",
    android: "Google’s Firebase Cloud Messaging",
  },
  assistantAccess: [
    "What is shared: whatever it looks up within the permissions you tick, one by one (net worth and balances, transactions, recurring payments, goals and investments). With the permission to add, which is separate, it can also add expenses and income. It never receives your password, your email address, the names of the people you share accounts or bills with (unless you write them yourself in a description or a note), your photos or the addresses of your wallets.",
    "Who with: the company behind the assistant you connect, for example Anthropic (Claude) or OpenAI (ChatGPT). It doesn’t work on our behalf: it handles what it receives as an independent controller, under the terms you have with it, and may do so outside the European Economic Area.",
    "How to withdraw it: in Settings → Assistants, at any time and with immediate effect. What it has already read stays in the assistant, and you have to delete it there.",
  ],
  storedData: [
    "your account: name, email address and, only if you decide to create one, your password transformed into a hash",
    "single-use access codes, also as a hash, until they expire",
    "your active sessions",
    "expenses and income, categories, budgets, tags and the rules you create to sort them",
    "the money accounts you create (name, type, currency and balance) and the transfers between them",
    `if you connect a phone to add payments: its name, its time zone, when it was last used and its code, as a hash; and, for each payment received, the amount with its currency, the merchant (or what you dictate) and the date, until you confirm or discard it and for ${retention.phonePaymentDays} more days, so it isn’t repeated`,
    "your recurring expenses and income and, for mortgages and loans, what is left to pay",
    "your savings goals: name, amount, date and what you set aside for each one",
    "the properties you add: name, type, region (we don’t ask for the address), purchase price and date, which share is yours, their valuations, the mortgage and the rental",
    "the accounts you share: with whom (the name they chose when joining), their permission and percentage, who added each transaction, the payments between you that you mark, which accounts of other people you have joined, and unused invite links, as a hash, until they are used or expire",
    "the bills you split: the names you enter, each person’s share, who has paid or says they have paid and, if you create a link, the name and note you add to it, its expiry date and its code, as a hash",
    "investment trades, and the dividends and interest you record",
    "if you connect a broker or an exchange: which one it is, your encrypted read-only key, when it was last read, what it says you hold and what is left to decide; and which trades the last file import brought in, so that it can be undone",
    "the public addresses or xpubs of your wallets, with the latest balances read",
    "your preferences",
    "if you use the Investor tools, the settings and alerts you set up in them; and, if you buy a plan, what you bought, when, the amount and the payment identifier, without your card details",
    "if you turn on notifications, for each device: the address they are sent to, which is provided by its browser or by Android, the browser and operating system, the language and the date; and which notifications you have already been sent, so they are not repeated",
    "if you connect an external assistant: the name it gives, the address it returns to, the permissions you gave it, when you connected it and when it was last used, and its access codes, as a hash, until they expire or you withdraw access",
    "the link you add in the “Share your links” preview: only you can see it, and it is deleted 30 days after your last change",
    "your receipt photos, recompressed and without EXIF metadata or GPS location",
    "your profile: public name, public address, chosen frame and unlocked frames, whether it is public or private, which data you choose to show on it, and your invite code",
    "your profile photo, if you upload one, cropped to 256 × 256 pixels, recompressed and without EXIF metadata or GPS location",
    "invitations: who invited you, if you joined with a code, and which accounts you invited, only to count them and to delete that link when either of the two accounts is deleted",
    "the people you block and since when, until you unblock them or either of the two accounts is deleted",
  ],
  marketDataSources: [
    "CoinGecko (cryptocurrencies)",
    "Yahoo Finance (shares, ETFs and funds)",
    "Frankfurter, with the European Central Bank reference rates (currencies)",
    "the public APIs of Coinbase and Binance (cryptocurrency prices when CoinGecko does not respond)",
    "Spain’s National Statistics Institute, www.ine.es (House Price Index, to estimate the value of a property)",
  ],
  walletNetworks: walletNetworks.map((n) => (n === "Bitcoin (dirección o xpub)" ? "Bitcoin (address or xpub)" : n)),
  chainDataSources: [
    "mempool.space and blockstream.info (Bitcoin)",
    "litecoinspace.org, BlockCypher and Blockchair (Litecoin and Dogecoin)",
    "Blockscout instances and each network’s public RPC nodes (Ethereum and the other supported EVM networks)",
    "the public Hyperliquid API, api.hyperliquid.xyz (balances on the Hyperliquid exchange)",
    "Hedera Mirror Node (Hedera)",
    "public Solana RPC nodes",
    "public XRP Ledger servers",
    "TronGrid (Tron)",
  ],
  brokerServices,
  cookieInventory: [
    {
      name: `${AUTH_COOKIE_PREFIX}.session_token`,
      purpose: "Identifies your signed-in session securely (signed, HttpOnly, SameSite=Lax).",
      type: "Strictly necessary technical cookie",
      duration: `${retention.sessionDays} days from last use (renewed at most once a day) or until you sign out`,
      owner: own,
    },
    {
      name: LANG_COOKIE,
      purpose:
        "Remembers the language you see the application in on this device. It only stores “es” or “en”. It is created when you choose a language, when you arrive through a link that already sets it (/es or /en) or when you sign in.",
      type: "Preference cookie (language), requested by you",
      duration: "1 year, or until you delete it from your browser",
      owner: own,
    },
    {
      name: "theme",
      purpose: "Remembers whether you prefer the light or dark theme. It only exists if you change it yourself.",
      type: "Local storage (localStorage), preference requested by you",
      duration: "Until you delete it from your browser",
      owner: own,
    },
    {
      name: "contrast",
      purpose: "Remembers that you want to see the app in high contrast. It only exists while you have it turned on and is not saved to your account.",
      type: "Local storage (localStorage), preference requested by you",
      duration: "Until you turn it off or delete it from your browser",
      owner: own,
    },
    {
      name: "cookie-consent",
      purpose: "Stores your choice in the cookie notice and the date you made it, so we do not ask you again.",
      type: "Local storage (localStorage), strictly necessary",
      duration: "Until you delete it from your browser",
      owner: own,
    },
    {
      name: INSTALL_DISMISS_KEY,
      purpose: `Remembers that you tapped “Not now” on the invitation to install the app, so it is not shown again for ${INSTALL_DISMISS_DAYS} days.`,
      type: "Local storage (localStorage), preference requested by you",
      duration: `${INSTALL_DISMISS_DAYS} days; ignored after that period`,
      owner: own,
    },
    {
      name: PUSH_STORAGE_KEY,
      purpose:
        "Remembers that you turned on notifications on this device, so that its delivery address can be renewed, or removed if you sign out. It contains no notifications and not your email address.",
      type: "Local storage (localStorage), preference requested by you",
      duration: "Until you turn notifications off, sign out or delete it from your browser",
      owner: own,
    },
    {
      name: PUSH_ANSWER_KEY,
      purpose: `Remembers whether you turned on notifications, turned them off or tapped “Not now”, so your choice is respected when you sign in again. After “Not now” they are offered again in ${PUSH_LATER_DAYS} days. It identifies your account with a fingerprint, without your email address or your name.`,
      type: "Local storage (localStorage), preference requested by you",
      duration: "Until you delete it from your browser",
      owner: own,
    },
    {
      name: "controldiario-static-*, controldiario-ocr-*, controldiario-shell-*",
      purpose:
        "Service worker cache with the app code, the icons, the receipt reading engine and the offline page, so that it loads faster. It contains no personal or financial data.",
      type: "Browser cache storage (Cache Storage), strictly necessary",
      duration: "Until a new version of the app is published or you delete it from your browser",
      owner: own,
    },
    {
      name: "velora_device",
      purpose:
        "Only in the Android app: whether you ask for your fingerprint or face to open it and how often, and the language of the widgets. If you add the summary widget, also a code that identifies your account, without your email address or your name, and, only if you choose to show them, the month’s expenses, your money and their date. It stays on your phone and does not contain your session.",
      type: "App storage on your phone, preference requested by you",
      duration:
        "What the summary widget uses, until you sign out, delete your account or remove the widget (the amounts, also when you hide them). The rest, until you clear the app’s data or uninstall it",
      owner: own,
    },
  ],
  adCookies: [
    {
      name: "__gads, __gpi",
      purpose: "Show ads, measure how they perform and limit how often you see the same one.",
      type: "Advertising cookie",
      duration: "13 months",
      owner: "Google (AdSense), on the beneficiodiario.com domain",
    },
    {
      name: "__eoi",
      purpose: "Security: detects fraudulent clicks and visits on ads.",
      type: "Advertising cookie (security)",
      duration: "6 months",
      owner: "Google (AdSense), on the beneficiodiario.com domain",
    },
    {
      name: "IDE, id, DSID",
      purpose: "Choose and measure the ads you see on different websites. They allow personalised ads if you accept them.",
      type: "Third-party advertising cookie",
      duration: "13 months (DSID, 2 weeks)",
      owner: "Google, on the doubleclick.net domain",
    },
    {
      name: "FCCDCF, FCNEC",
      purpose: "Remember what you chose in the ads consent message.",
      type: "Technical cookie of the consent message",
      duration: "13 months and 1 year",
      owner: "Google, on the beneficiodiario.com domain",
    },
  ],
};

const es: LegalData = {
  infrastructureProviders,
  aiProvider,
  assistantAccess,
  storedData,
  marketDataSources,
  pushServices,
  walletNetworks,
  chainDataSources,
  brokerServices,
  cookieInventory,
  adCookies,
};

export function legalDataFor(lang: Lang): LegalData {
  return lang === "en" ? en : es;
}
