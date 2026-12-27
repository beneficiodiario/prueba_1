import { routes, site } from "@/lib/site";
import type { CalculatorPage } from "./calculators";
import { CONSULTED, sourceUrls } from "./calculator-sources";

/** Versión inglesa de `calculators`: mismas páginas, secciones y fuentes. Si cambias una, cambia la otra. */
export const calculatorsEn: readonly CalculatorPage[] = [
  {
    path: routes.calculators.mortgage,
    guide: routes.guides.expenses,
    label: "Mortgage calculator",
    title: `Mortgage calculator: payment, interest and overpaying · ${site.name}`,
    description:
      "Work out your monthly mortgage payment, the interest over the whole term and what you save by overpaying to cut the payment or the term.",
    heading: "Mortgage calculator",
    summary: "The payment, the interest and what changes if you overpay: less each month or done sooner.",
    intro: "Enter how much you owe, the interest rate and the years. You'll see the payment, what you pay in interest and what changes if you overpay.",
    updated: CONSULTED,
    sections: [
      {
        title: "What happens when you overpay",
        paragraphs: ["What you overpay comes off the debt that same day, and from then on you pay interest on less money. After that there are two ways to go."],
        list: [
          "Shorten the term: you keep paying the same and finish sooner. This saves the most interest, because you owe money for less time.",
          "Lower the payment: you finish when you were going to, but pay less each month. You save less interest and have more room for everything else.",
        ],
      },
      {
        title: "An example with numbers",
        paragraphs: [
          "You owe €150,000 at 3% with 25 years to go. The payment is €711.32, and in total you'd pay €63,394.69 in interest.",
          "Five years in, you overpay €20,000. If you shorten the term, you finish 4 years sooner and save €14,308.90 in interest. If you lower the payment, it drops to €600.40 a month and you save €6,620.67.",
        ],
      },
      {
        title: "What the bank can charge you for overpaying in Spain",
        paragraphs: [
          "Spanish law caps that fee on home mortgages taken out by individuals from 16 June 2019. It's only charged if your contract says so, and it can never be more than what the bank loses.",
        ],
        list: [
          "Variable rate: up to 0.15% of what you overpay during the first 5 years, or up to 0.25% during the first 3. The contract sets one of the two. After that, nothing.",
          "Fixed rate: up to 2% during the first 10 years and up to 1.5% after that.",
        ],
      },
      {
        title: "What it leaves out",
        list: [
          "Changes in Euribor. The sums use the same rate to the end: if your mortgage is variable, redo them at each review.",
          "Insurance, linked products, taxes and the costs of buying.",
          "The APR, which adds in costs and is for comparing offers. This uses the nominal rate.",
          "Each bank's rounding and dates: your real payment may differ by a few cents.",
        ],
      },
    ],
    faq: [
      {
        question: "Can the bank refuse to let me overpay?",
        answer:
          "Not on mortgages covered by Spain's Law 5/2019: you can pay back part or all of it whenever you like. The contract may ask you for notice, a month at most, and the bank has three working days to give you the figures in writing.",
      },
      {
        question: "What if I signed before 16 June 2019?",
        answer:
          "The caps are different. For those signed from 9 December 2007, the Bank of Spain gives a maximum of 0.5% of what you overpay during the first 5 years and 0.25% after that. Some may also carry compensation linked to the interest rate. Check what your deed says.",
      },
      {
        question: "Why do I pay so much interest at the start?",
        answer:
          "Because it's worked out on what you owe, and at the start you owe almost all of it. Each payment brings the debt down: the interest part shrinks and the capital part grows. The yearly table shows it clearly.",
      },
    ],
    sources: [
      { label: "Law 5/2019 on property credit agreements, article 23 (BOE, in Spanish)", url: sourceUrls.mortgageLaw },
      { label: "Maximum fee for early repayment (Bank of Spain, in Spanish)", url: sourceUrls.mortgageFees },
      { label: "Early repayment on older mortgages (Bank of Spain, in Spanish)", url: sourceUrls.mortgageFeesBefore },
    ],
  },
  {
    path: routes.calculators.form721,
    guide: routes.guides.investments,
    label: "Form 721 calculator",
    title: `Spain's form 721: do you need to declare crypto? · ${site.name}`,
    description:
      "Check whether your crypto on foreign platforms goes over the limit for Spain's form 721, what counts, when to file again and by what date.",
    heading: "Do you need to file form 721?",
    summary: "Whether your crypto on foreign platforms goes over the limit, what counts and when to file.",
    intro: "Form 721 tells the Spanish tax office about crypto that platforms outside Spain hold for you. It's for information only: you don't pay anything with it.",
    updated: CONSULTED,
    sections: [
      {
        title: "What counts",
        paragraphs: ["You need to file when everything that counts is worth more than €50,000 on 31 December. If it's worth exactly €50,000, you don't yet."],
        list: [
          "Crypto that a foreign platform holds for you, when the platform has the keys. That includes stablecoins such as USDT or USDC.",
          "All of it together: you add up what it's worth in euros across every coin and every platform.",
          "What's yours, and also what you're a beneficiary of, authorised on or able to dispose of.",
        ],
      },
      {
        title: "What doesn't count",
        list: [
          "What you keep in your own wallet, whether an app or a device, if you hold the keys.",
          "What's held by a platform that already reports to the tax office in Spain.",
          "Euros, dollars or other ordinary money you have on the platform. That's a separate matter: it may count towards form 720.",
        ],
      },
      {
        title: "When you need to file again",
        paragraphs: ["Filing one year doesn't mean filing every year. You need to file again in two cases."],
        list: [
          "The total value on 31 December goes up by more than €20,000 compared with your last filing.",
          "You no longer have a coin you had declared, even if the total is low. If you spent everything you got for it on other crypto that's also held abroad and declared, you don't need to report that sale.",
        ],
      },
      {
        title: "Deadline and value in euros",
        paragraphs: [
          "You file from 1 January to 31 March of the following year. If you're over the limit, you report every coin that counts, one by one.",
          "To convert them to euros, use the price on 31 December from the main platforms or price sites, and say in the form which one you used.",
        ],
      },
    ],
    faq: [
      {
        question: "Does what I bought and sold within the same year count?",
        answer: "No, even if it was worth more than €50,000 at some point. You only report what you no longer have if you'd already declared it before.",
      },
      {
        question: "How do I know whether my platform is foreign?",
        answer:
          "Check which company holds your crypto: it's usually in the terms of service, and a website in Spanish doesn't tell you anything. The Spanish tax agency points to the Bank of Spain's register of institutions to look it up.",
      },
      {
        question: "I live in the Basque Country or Navarre. Does it apply to me?",
        answer: "You also have to report, but under the rules that apply to you, national or regional. Check with your local tax office.",
      },
      {
        question: "Does this mean I've declared my gains?",
        answer: "No. Form 721 only says what you have. What you make or lose when you sell goes in your income tax return.",
      },
    ],
    sources: [
      { label: "Royal Decree 1065/2007, article 42 quater (BOE, in Spanish)", url: sourceUrls.form721Rules },
      { label: "Order HFP/886/2023, which approves form 721 (BOE, in Spanish)", url: sourceUrls.form721Order },
      { label: "Form 721 questions and answers (Spanish tax agency, in Spanish)", url: sourceUrls.form721Faq },
      { label: "Form 721 deadline and later years (Spanish tax agency, in Spanish)", url: sourceUrls.form721Deadline },
    ],
  },
  {
    path: routes.calculators.fifo,
    guide: routes.guides.investments,
    label: "FIFO gains calculator",
    title: `FIFO calculator: gains on shares and crypto in Spain · ${site.name}`,
    description:
      "Paste your buys and sells of shares, ETFs or crypto and see what you made on each sale using FIFO, with fees and Spain's repurchase rule.",
    heading: "What you made on each sale, using FIFO",
    summary: "Which buys each sale comes from and what you made or lost, with fees and Spain's repurchase rule.",
    intro: "When you sell, the Spanish tax office takes it that what you bought first goes first. Enter your trades and you'll see which buys each sale comes from and what you made or lost.",
    updated: CONSULTED,
    sections: [
      {
        title: "How it's worked out",
        steps: [
          "Your trades are put in date order.",
          "Each sale uses up the oldest buys until it has all its units.",
          "The buying fee is added to the cost. The selling fee comes off what you receive.",
          "The difference is your gain or loss, and it belongs to the year of the sale.",
        ],
      },
      {
        title: "An example with numbers",
        paragraphs: [
          "You buy 10 shares for €1,000, with a €10 fee, and later another 10 for €1,500, with a €15 fee. Then you sell 15 for €2,400, with a €12 fee.",
          "The first 10 go, which cost €1,010, and 5 of the second lot, which cost €757.50. You received €2,388, so you made €620.50. The 5 you have left carry on into the next sale.",
        ],
      },
      {
        title: "Spain's repurchase rule",
        paragraphs: [
          "If you sell at a loss and buy the same thing shortly before or after, you declare that loss but don't deduct it yet: it's kept until you sell what you bought back without buying again. The period depends on what you sell.",
        ],
        list: [
          "Shares and ETFs listed on regulated markets in the European Union, and funds that report their value daily: two months before and two after.",
          "Other securities: a year before and a year after.",
          "Crypto: we haven't found published official guidance that settles it. The law has a one-year rule for other assets that are bought back, so the calculator tells you if that's your case.",
        ],
      },
      {
        title: "Before you use the result",
        list: [
          "Do the sums for each security or coin on its own, with the buys from all your accounts. The law looks at what you bought, not at which broker.",
          "Swapping one cryptocurrency for another also counts as a sale. Enter it at its value in euros that day.",
          "Transfers between investment funds aren't usually taxed in Spain until you sell: don't enter them as sales.",
          "If you traded in another currency, convert each amount to euros at that day's rate.",
          "It leaves out splits, rights issues, inheritances, dividends and staking.",
        ],
      },
    ],
    faq: [
      {
        question: "Can I choose which shares I sell?",
        answer: "Not for the Spanish tax office. If they're identical, the law takes it that the ones you bought first go first, even if your broker shows you other sums.",
      },
      {
        question: "Does FIFO also apply to crypto?",
        answer: "Yes. The Spanish tax agency applies it to coins of the same kind: bitcoins with bitcoins and ethers with ethers.",
      },
      {
        question: "What if a buy is missing?",
        answer: "Units with no buy count as costing nothing, so the gain comes out higher than it is. The calculator tells you how many are missing so you can look for them.",
      },
    ],
    sources: [
      { label: "Law 35/2006 on income tax, articles 33.5, 35, 37.2 and 94 (BOE, in Spanish)", url: sourceUrls.incomeTax },
      { label: "Losses that don't count and repurchases, 2025 income tax manual (Spanish tax agency, in Spanish)", url: sourceUrls.lossesManual },
      { label: "Deferred losses after a repurchase (Spanish tax agency, in Spanish)", url: sourceUrls.deferredLosses },
      { label: "Buying and selling virtual currencies, 2025 income tax manual (Spanish tax agency, in Spanish)", url: sourceUrls.cryptoManual },
    ],
  },
];
