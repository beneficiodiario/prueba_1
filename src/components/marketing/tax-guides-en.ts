import { routes, site } from "@/lib/site";
import { articleUrls, ARTICLES_CONSULTED } from "./article-sources";
import type { Article } from "./article-types";

/** Versión inglesa de `tax-guides`: mismas páginas, secciones y cifras. Si cambias una, cambia la otra. */

export const taxGuidesEn: readonly Article[] = [
  {
    path: routes.taxGuides.form720,
    label: "Guide to form 720",
    title: `Spain's form 720: who files, limits and dates · ${site.name}`,
    description:
      "Which assets abroad go in Spain's form 720, the €50,000 limit for each block, the deadline, when to file again and what the fines are if you're late.",
    heading: "Form 720: assets and rights abroad",
    summary: "Accounts, investments and property outside Spain: who reports, from what amount and when.",
    intro: "With form 720 you tell the Spanish tax office what you have outside Spain: accounts, investments and property. You don't pay anything when you file it. The fines changed in 2022, so be careful with what you read elsewhere.",
    updated: ARTICLES_CONSULTED,
    sections: [
      {
        title: "Who has to file it",
        paragraphs: [
          "People who were resident in Spain in the year being reported, and also companies and other entities. Your nationality doesn't matter.",
          "You don't need to be the owner. For accounts, authorised signatories, representatives and beneficiaries report too. And in all three blocks, beneficial owners: whoever is behind a foreign company or similar structure, even if their name doesn't appear.",
        ],
      },
      {
        title: "Three blocks, each with its own limit",
        paragraphs: ["Each block is looked at separately. If one goes over €50,000, you report everything in it. The others aren't added to it."],
        list: [
          "Accounts: all of them together are over €50,000 on 31 December, or their average balances for the last quarter add up to more than that. Either one is enough.",
          "Investments and insurance: shares, ETFs, funds, life insurance and annuities, added up on 31 December.",
          "Property: what it cost, with the taxes and expenses of the purchase. What it's worth today doesn't count.",
        ],
      },
      {
        title: "An example",
        paragraphs: [
          "On 31 December you have €42,000 in a German bank. From October to December, your average balance was €51,000. You also have €30,000 in ETFs with a broker abroad.",
          "You report the account, because the average balance is over the limit. You don't report the ETFs: there's less than €50,000 in their block. And it doesn't matter that the two add up to €72,000.",
        ],
      },
      {
        title: "What usually causes trouble",
        list: [
          "A shared account counts in full. If you own 30% of an account with €150,000, you report the €150,000 and state that your share is 30%.",
          "With assets under Spain's joint ownership regime for married couples, both spouses report, even if only one is named.",
          "A peak during the year doesn't oblige you to file. What counts is 31 December and the average for the last quarter.",
          "If your foreign bank moved your account to its branch in Spain, that account is no longer for form 720. If they closed the old one to do so and you had already declared it, you report the closure.",
          "Balances in another currency are converted into euros at the 31 December rate.",
        ],
      },
      {
        title: "What doesn't go in form 720",
        list: [
          "Crypto: it has its own form, 721. Euros or dollars you hold on a foreign platform can count here, as an account.",
          "Gold, jewellery, works of art and cash.",
          "Foreign shares held with a Spanish institution that already reports to the tax office.",
          "Pension plans, in general, until you start drawing them.",
        ],
      },
      {
        title: "What you'll be asked for",
        list: [
          "For each account: bank and address, number, opening or closing date, balance on 31 December and average balance for the last quarter.",
          "For each investment: what it is, who issues it, how many you have and what they're worth on 31 December.",
          "For each property: type, address, date of purchase and what it cost.",
        ],
        paragraphs: ["Ask your bank and your broker for the certificates in January. The average balance for the last quarter isn't usually on a normal statement."],
      },
      {
        title: "When and how to file it",
        paragraphs: [
          "From 1 January to 31 March of the following year. For what you had in 2026, until 31 March 2027. You file it online, on the Spanish tax agency's website.",
          "If a technical problem stops you from sending it on time, you have the following four calendar days.",
        ],
      },
      {
        title: "When to file it again",
        paragraphs: ["You don't file it every year. You have to do it again, only for the block affected, if one of these things happens:"],
        list: [
          "The value of the block goes up by more than €20,000 compared with the last time you declared it.",
          "You no longer have something you had declared: you close the account, sell or lose your authorisation. With investments, if everything you get goes into buying others that are also declared, you don't need to report the sale.",
        ],
      },
      {
        title: "What happens if you file late or with mistakes",
        paragraphs: ["Since March 2022 the general fines for information returns apply, and they're counted separately for each block."],
        list: [
          "Late, but before they ask you for it: €10 per item or set of data, with a minimum of €150 and a maximum of €10,000.",
          "If the tax office asks you for it first: €20 per item or set of data, with a minimum of €300 and a maximum of €20,000.",
          "With incomplete or false data: €200 for each item that isn't an amount. For amounts, up to 2% of what's missing, with a minimum of €500.",
          "The fine goes down by 40% if you pay it on time and don't appeal.",
        ],
      },
      {
        title: "What changed with the European ruling",
        paragraphs: [
          "This form used to have its own fines, which were much higher, including one of 150%, and the tax office could claim with no time limit. In January 2022, the Court of Justice of the European Union said it was disproportionate. In March, a law removed those fines and brought the time limit back.",
          "What hasn't changed is that you must be able to explain where the money came from. If the tax office finds assets that don't fit what you declared, it can treat them as an unjustified gain in your income tax, unless you prove they were already yours before the period it can still review.",
        ],
      },
      {
        title: `Which data in ${site.name} can help you`,
        paragraphs: [`${site.name} doesn't file the form or tell you whether you have to. It doesn't work out the average balance for the last quarter and it doesn't know which country each account is in. What you can get from the app is this:`],
        list: [
          "The balance of each account after each transaction. If you keep it up to date, the one for 31 December is there.",
          "Your investments and how your net worth changes, to know whether you're getting close to the limit before January.",
          "All your transactions as Excel or CSV, to work out the average balance or give it to your adviser.",
        ],
      },
    ],
    faq: [
      {
        question: "My account is with an online-only bank. Is it foreign?",
        answer: "Look at your IBAN. If it starts with ES, the account is with an institution or branch in Spain. If it starts with DE, LT or another country, it's abroad and can count towards form 720. If you're not sure, ask the bank which entity runs it.",
      },
      {
        question: "I've never gone over €50,000. Do I report closing the account?",
        answer: "No. You only report the closure if you had to declare the account before.",
      },
      {
        question: "I live in the Basque Country or Navarre. Does it affect me?",
        answer: "You also have to report, but under the rules of your own tax office and to it. The limits, dates and fines on this page are the national ones.",
      },
      {
        question: "I've realised I should have filed it another year. What do I do?",
        answer: "Talk to an adviser before you file. Filing before you're asked costs less, but it's also worth checking whether it affects your income tax return.",
      },
    ],
    sources: [
      { label: "Form 720 (Spanish tax agency, in Spanish)", url: articleUrls.form720 },
      { label: "Filing period for form 720 (Spanish tax agency, in Spanish)", url: articleUrls.form720Deadline },
      { label: "Frequently asked questions about form 720 (Spanish tax agency, in Spanish)", url: articleUrls.form720Faq },
      { label: "Fines and effects of form 720 (Spanish tax agency, in Spanish)", url: articleUrls.form720Penalties },
      { label: "Royal Decree 1065/2007, articles 42 bis, 42 ter and 54 bis (BOE, in Spanish)", url: articleUrls.taxRules },
      { label: "General Tax Law, articles 188, 198 and 199 and 18th additional provision (BOE, in Spanish)", url: articleUrls.taxLaw },
      { label: "Law 5/2022, which removes the fines specific to form 720 (BOE, in Spanish)", url: articleUrls.law5of2022 },
      { label: "Personal Income Tax Law, article 39 (BOE, in Spanish)", url: articleUrls.incomeTax },
      { label: "Order HAP/72/2013, which approves form 720 (BOE, in Spanish)", url: articleUrls.form720Order },
      { label: "Press release on the ruling in case C-788/19 (Court of Justice of the EU, in Spanish)", url: articleUrls.courtRuling },
    ],
    related: [routes.taxGuides.form721, routes.guides.investments, routes.banks],
  },
  {
    path: routes.taxGuides.form721,
    label: "Guide to form 721",
    title: `Guide to Spain's form 721: data, dates and fines · ${site.name}`,
    description:
      "How to file Spain's form 721 for crypto held abroad: the data for each coin, its value in euros, the deadline, when to file again and the fines if you're late.",
    heading: "Guide to form 721, step by step",
    summary: "Which data it asks for, how each coin is valued, how to file it and what happens if you're late.",
    intro: "Form 721 is the information return for crypto that a foreign platform holds for you. Here's what to gather and how to file it. If you only want to know whether you have to, use the calculator.",
    updated: ARTICLES_CONSULTED,
    sections: [
      {
        title: "Who has to file it",
        paragraphs: [
          "Anyone resident in Spain who, on 31 December, has more than €50,000 in crypto held by foreign platforms. Every coin and every platform is added up.",
          "Authorised persons, beneficiaries and beneficial owners report too. What you keep in your own wallet, with your keys, doesn't count.",
        ],
      },
      {
        title: "How to tell whether your platform is foreign",
        paragraphs: [
          "What matters is which company holds your coins and whether that company reports to the tax office in Spain. A website in Spanish tells you nothing.",
          "Look for the company's name in the terms of service. The Spanish tax agency points to the Bank of Spain's register of institutions to check where the registered providers are.",
        ],
      },
      {
        title: "Which data to gather",
        list: [
          "For each platform: the company's name, its tax identification number in its own country, if it has one, and its address or website.",
          "For each coin: its name and ticker, for example Bitcoin and BTC.",
          "How many units you had on 31 December and what they were worth in euros.",
          "Where you got that price from.",
        ],
        paragraphs: ["You report coin by coin. A single total won't do."],
      },
      {
        title: "How each coin is valued",
        paragraphs: [
          "With the 31 December price given by the main platforms or price tracking sites. If a coin doesn't have one, you make a reasonable estimate of its market value.",
          "Use the same source for all of them and keep a screenshot or a download from that day. It's easier to do it in January than to look for it in March.",
        ],
      },
      {
        title: "How to file it",
        steps: [
          "Download the balance on 31 December from each platform.",
          "Convert each balance into euros and add them up. If it doesn't go over €50,000, there's nothing to file, unless you no longer have something you had declared.",
          "Go to form 721 on the Spanish tax agency's website. There's a web form, and third-party programs send it in XML format.",
          "Add each coin separately, check it and keep the receipt.",
        ],
        paragraphs: ["The filing period runs from 1 January to 31 March of the following year. What you had in 2026 is filed by 31 March 2027."],
      },
      {
        title: "When to file it again",
        paragraphs: ["You don't file it every year. If you already have, you file again in these cases:"],
        list: [
          "The total value goes up by more than €20,000 compared with the last return.",
          "You no longer have a coin you had declared. You report it with the data for the day it stopped being yours, even if the total is no longer over €50,000.",
        ],
        after: ["If you used everything from the sale to buy other crypto that's also abroad and declared, the 31 December balances are enough."],
      },
      {
        title: "What happens if you're late",
        paragraphs: ["Since 2022 the law has no fines specific to this form. The ones for any information return apply:"],
        list: [
          "If you file late without having been asked: €10 per item or set of data, between €150 and €10,000.",
          "If they ask you first: double, between €300 and €20,000.",
          "If data is missing or wrong: €200 for each item that isn't an amount and, for amounts, up to 2% of what's missing, with a minimum of €500.",
        ],
      },
      {
        title: "The form may change",
        paragraphs: [
          "The Spanish tax agency has announced that it's preparing a new version of form 721 to adapt it to a European directive. The idea is to talk about cryptoassets instead of virtual currencies, which is a broader term.",
          "When we checked these sources, we hadn't found it published in the official gazette (BOE). Before you file yours, look at the form's official page.",
        ],
      },
      {
        title: `Which data in ${site.name} can help you`,
        paragraphs: [`${site.name} doesn't file the form for you. This data helps you prepare it, but compare it with each platform's:`],
        list: [
          "How many units of each coin you have and what they're worth now in euros.",
          "How your investments change over time, to see early on whether you're getting close to €50,000.",
          "Your wallet balances, which help you separate what you hold from what a platform holds.",
        ],
      },
    ],
    faq: [
      {
        question: "Do stablecoins such as USDT count too?",
        answer: "Yes. The Spanish tax agency lists them among its examples of coins to declare. Euros or dollars you have on the platform don't: those may go in form 720.",
      },
      {
        question: "Is it added to form 720?",
        answer: "No. Each one has its own €50,000 limit. You may have to file both, one or neither.",
      },
      {
        question: "My platform has closed and won't give me the data. What do I do?",
        answer: "Gather what you have: emails, statements and transfers in and out. With that, talk to an adviser before the filing period ends.",
      },
      {
        question: "Do I have to file it if I've only lost money?",
        answer: "What counts is what they're worth on 31 December, not whether you've made or lost money. Gains and losses on what you sell go in your income tax return.",
      },
    ],
    sources: [
      { label: "Form 721 (Spanish tax agency, in Spanish)", url: articleUrls.form721 },
      { label: "Filing period for form 721 (Spanish tax agency, in Spanish)", url: articleUrls.form721Deadline },
      { label: "Frequently asked questions about form 721 (Spanish tax agency, in Spanish)", url: articleUrls.form721Faq },
      { label: "What's new in information returns for 2026 (Spanish tax agency, in Spanish)", url: articleUrls.informativeNews },
      { label: "Royal Decree 1065/2007, article 42 quater (BOE, in Spanish)", url: articleUrls.taxRules },
      { label: "General Tax Law, articles 198 and 199 and 18th additional provision (BOE, in Spanish)", url: articleUrls.taxLaw },
      { label: "Order HFP/886/2023, which approves form 721 (BOE, in Spanish)", url: articleUrls.form721Order },
    ],
    related: [routes.calculators.form721, routes.taxGuides.form720, routes.calculators.fifo],
  },
];
