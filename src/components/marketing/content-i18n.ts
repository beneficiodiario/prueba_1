import { retention } from "@/components/legal/legal-data";
import { legalDataFor } from "@/components/legal/legal-data-i18n";
import type { Lang } from "@/lib/i18n";
import { legal, ownerDescriptionFor, site } from "@/lib/site";
import { faq, heroCopy, pillars, privacyPoints, steps, type FaqItem } from "./content";

/**
 * Textos de la landing en inglés y selector por idioma. Mismas entradas y en el mismo orden que
 * `content.ts` (lo comprueba `english-copy.test.tsx`); llms.txt usa siempre los españoles.
 */

interface LandingContent {
  heroCopy: { title: string; lead: string };
  pillars: readonly { title: string; summary: string }[];
  steps: readonly { title: string; body: string }[];
  privacyPoints: readonly { title: string; body: string }[];
  faq: readonly FaqItem[];
}

const { walletNetworks } = legalDataFor("en");

const en: LandingContent = {
  heroCopy: {
    title: "Your expenses and investments, in one flow",
    lead: `${site.name} logs your expenses by scanning the receipt, tells you what your crypto, shares and ETFs are worth today, and reads your wallet balances without ever asking for a key. Free, with no trackers.`,
  },
  pillars: [
    {
      title: "Scan the receipt",
      summary:
        "Take a photo of the receipt and the expense fills itself in: merchant, amount, date and category. It is read right on your own phone.",
    },
    {
      title: "Your investments, at today’s price",
      summary: `Log what you bought and when. ${site.name} checks the current price of each cryptocurrency, share or ETF and shows you what it is worth now and how much you have gained or lost.`,
    },
    {
      title: "Your wallets, read-only",
      summary: `Paste the public address of your Ledger, Trezor or MetaMask and you will see its balance in euros. ${site.name} cannot move funds and will never ask for your seed phrase.`,
    },
  ],
  steps: [
    {
      title: "Sign in with your email",
      body: "Enter your email and we will send you a 6-digit code. Type it in and you are in; the first time, it also creates your account. No password to remember (you can create one if you like) and no card: it is free.",
    },
    {
      title: "Add or scan",
      body: "Log expenses and income by hand, with a photo of the receipt or with your bank statement, record your crypto, share and ETF purchases, and add your wallets with their public address.",
    },
    {
      title: "Watch how it evolves",
      body: "See where your money goes each month, how your budgets are doing and what your investments are worth today, with prices that update on their own.",
    },
  ],
  privacyPoints: [
    {
      title: "Receipts are read on your phone",
      body: "Text recognition runs on your device. The photo is only uploaded when you save the expense. AI reading is optional, off by default and only used if you turn it on: the photo is then sent, without metadata, to the AI provider.",
    },
    {
      title: "An app with no trackers",
      body: "Inside the app there are no third-party analytics and no external scripts, and ads are never chosen using your data. It only uses two cookies, both our own: the one that keeps you signed in and the one that remembers your language.",
    },
    {
      title: "Photos without location",
      body: "When you upload a receipt we remove the image metadata (EXIF), including the GPS location that many phones store.",
    },
    {
      title: "Read-only wallets",
      body: "We only store public addresses or xpubs. There is no field for private keys or seed phrases: we cannot move your funds.",
    },
    {
      title: "Prices without personal data",
      body: `To look up quotes our server only sends the asset symbol (BTC, AAPL…), and to read a wallet, only its public address. Your name and your amounts never leave ${site.name}.`,
    },
    {
      title: "Your data, whenever you want",
      body: "From Settings, Your data, you can download everything as Excel, CSV or JSON, or delete your account instantly, receipt photos included.",
    },
  ],
  faq: [
    {
      question: "Is it free?",
      answer: `Yes. The free plan of ${site.name} is unlimited while we keep building it, and it is supported by ads. It does not sell or share your data with advertisers, and all you need to use it is an email address. Later on there will be two paid plans with no ads, Investor and Self-employed, always optional.`,
    },
    {
      question: "Do I need a password?",
      answer: `No. You enter your email, we send you a 6-digit code that expires after ${retention.accessCodeMinutes} minutes and you sign in with it; the first time, it creates your account. If you prefer, you can create a password later in Settings, but it is optional.`,
    },
    {
      question: "Where is my data stored?",
      answer:
        "In an Upstash Redis database in the Frankfurt region (Germany, European Union), and the application runs on Vercel servers in that same region. That is where your account, transactions, investments, wallets and preferences are stored, along with your receipt photos, recompressed and without location. The emails with the access code are sent by Brevo. Upstash and Vercel are US companies; the details and safeguards are in the privacy policy.",
    },
    {
      question: `Who is behind ${site.name}?`,
      answer: `${site.name} is the app from ${legal.ownerName} (${legal.ownerUrl.replace(/^https?:\/\//, "")}), ${ownerDescriptionFor("en")}. You can write to us at ${legal.email}.`,
    },
    {
      question: "How does it read receipts?",
      answer:
        "You take a photo of the receipt and the text is recognised on your own device. From that text it suggests the merchant, amount, date and category, and you check them before saving; the photo is only uploaded to your account when you save the expense. When the service has AI reading enabled, you can turn it on in Settings for a more accurate reading: it is off by default and, only if you turn it on, the photo is sent without metadata to Anthropic to be read.",
    },
    {
      question: "Where do the prices come from?",
      answer:
        "From public market data sources: CoinGecko for cryptocurrencies (with Coinbase and Binance as a fallback), Yahoo Finance for shares, ETFs and funds, and European Central Bank exchange rates (through Frankfurter) to convert currencies. Our server only sends the asset symbol. Prices may be delayed or contain errors, so use them as a reference.",
    },
    {
      question: `Can ${site.name} move my crypto?`,
      answer: `No. Wallets are added in read-only mode with their public address (or the xpub of an account). With that information it is only possible to check the balance; moving funds requires a private key that ${site.name} never has and can never ask you for.`,
    },
    {
      question: "Which wallet networks can I add?",
      answer: `${walletNetworks.length} networks: ${walletNetworks.join(", ")}. To read the balance, our server looks up the public address on public explorers and nodes for each network, without sending them your name or your email.`,
    },
    {
      question: "Do I need to share my keys?",
      answer: `No. We never ask for your seed phrase, your private keys or your bank or exchange passwords: if anyone asks you for them on behalf of ${site.name}, it is a scam. The only thing you can add, if you want your trades to arrive on their own, is a read-only key that you create at your broker or exchange. It is stored encrypted and you can delete it whenever you like.`,
    },
    {
      question: "Can I use it on iPhone and Android?",
      answer: `Yes. ${site.name} works in the browser of any phone, tablet or computer and adapts to the screen. On iPhone and Android you can install it on your home screen like any other app.`,
    },
    {
      question: "How do I install the app?",
      answer: `On iPhone, open ${site.name} in Safari, tap the Share button and choose Add to Home Screen. On Android, open it in Chrome and tap Install when ${site.name} suggests it, or open the three-dot menu and choose Install app. You can also do it from Settings, inside the app. It will open full screen, like any other app.`,
    },
    {
      question: "Can I export or delete my data?",
      answer:
        "Yes, whenever you want and without asking anyone for permission. In Settings, Your data, you can download all your information as Excel, CSV or JSON and delete your account. Deletion is immediate and permanent, and includes your receipt photos.",
    },
    {
      question: "Is it financial advice?",
      answer: `No. ${site.name} is a tool for recording and viewing your own information. It does not recommend investments or give financial, tax or investment advice. “Useful links” explains products from other companies, some with a referral link that may earn ${legal.ownerName} a commission: being listed there does not mean they are right for you. Decisions about your money are yours; if you need advice, consult an authorised professional.`,
    },
    {
      question: "Who can see my data?",
      answer:
        "Only you, when signed in, and the people you invite to a shared account, who see that account and nothing else. If you connect an assistant such as ChatGPT or Claude, it receives what you ask about, with the permissions you tick, until you remove it. Access codes and passwords (if you create one) are stored protected with a hash, never as readable text. We do not share your transactions with anyone else.",
    },
  ],
};

const es: LandingContent = { heroCopy, pillars, steps, privacyPoints, faq };

export function landingContent(lang: Lang): LandingContent {
  return lang === "en" ? en : es;
}
