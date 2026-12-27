import { routes, site } from "@/lib/site";
import { articleUrls, ARTICLES_CONSULTED } from "./article-sources";
import type { Article, ArticleIndexText } from "./article-types";

/** Versión inglesa de `comparisons`: mismas páginas, secciones y límites. Si cambias una, cambia la otra. */

export const comparisonIndexEn: ArticleIndexText = {
  label: "Comparisons",
  title: `Spreadsheet, app or bank: ways to track your money · ${site.name}`,
  description:
    "Three questions when you start tracking your money: spreadsheet or app, connecting your bank or importing the statement, and logging by hand or importing.",
  heading: "Ways to track your money, compared",
  intro: "No single method suits everyone. Here's what you gain and what you lose with each one, including when what suits you isn't our app.",
  updated: ARTICLES_CONSULTED,
  sections: [],
  faq: [],
};

export const comparisonsEn: readonly Article[] = [
  {
    path: routes.comparisons.spreadsheet,
    label: "Spreadsheet or app",
    title: `Spreadsheet or app to track your expenses? · ${site.name}`,
    description:
      "What you gain and lose by tracking your expenses in a spreadsheet or in an app, when each one suits you and how to use both at the same time.",
    heading: "Spreadsheet or app for your expenses?",
    summary: "One adapts to anything if you put in the time. The other has the usual things ready.",
    intro: "Both work. A spreadsheet does whatever you build into it; an app has the usual things ready and leaves less room. What decides it is usually how much time you want to spend on it.",
    updated: ARTICLES_CONSULTED,
    sections: [
      {
        title: "The differences, one by one",
        table: {
          options: ["Spreadsheet", "App"],
          rows: [
            ["Getting started", "You set up the columns, the formulas and the charts, or adapt a template.", "You create the account and log your first expense."],
            ["Logging away from home", "You can from your phone, with small cells.", `It's designed for the phone. In ${site.name}, a photo of the receipt also works.`],
            ["Your own calculations", "Any you want.", "The ones the app comes with."],
            ["Mistakes", "A broken formula can go unnoticed for months.", "The sums are done for you. An expense logged wrongly is still wrong."],
            ["Where your data is", "On your computer, or in the cloud where you keep the file.", `On the app's servers. The ones ${site.name} uses are in the European Union.`],
            ["Without a connection", "It works if the file is on your device.", `It depends on each one. ${site.name} needs the internet.`],
            ["If you stop using it", "The file is still yours.", `Check first whether you can take your data out. ${site.name} exports it as Excel, CSV and JSON.`],
          ],
        },
      },
      {
        title: "Stick with the spreadsheet if…",
        list: [
          "You already have one that works and you keep it up to date. Changing for the sake of it is just extra work.",
          "You need your own calculations: forecasts, several scenarios or the accounts of a business.",
          "You don't want your expenses on anybody's server.",
          `You want to keep many years of detail. ${site.name} holds 5,000 transactions per person.`,
        ],
      },
      {
        title: "An app will suit you better if…",
        list: [
          "You've started several spreadsheets and dropped them after a few weeks.",
          "You want to log the expense there and then, with your phone in your hand.",
          "You want categories, budgets and charts without having to build them.",
        ],
      },
      {
        title: "You can also use both",
        paragraphs: [
          `One option is to keep your records in the app and analyse them in the spreadsheet. From Settings, ${site.name} downloads your data as an Excel file with one sheet per topic, or your transactions as CSV.`,
          "It works the other way round too. If your spreadsheet has one row per transaction, with its date, description and amount, you can import it as if it were a bank statement.",
        ],
      },
    ],
    faq: [
      {
        question: `How do I move my spreadsheet to ${site.name}?`,
        answer: "Save it as Excel, ODS or CSV and choose it in “Import transactions”. Up to 2,000 rows are imported at once. Formulas and charts don't come across, only the transactions.",
      },
      {
        question: `How much does ${site.name} cost?`,
        answer: "Today it's free. It's supported by ads, which aren't chosen using your data.",
      },
      {
        question: "Which one is safer?",
        answer: "It depends on how you look after it. A spreadsheet on a computer with no backup is lost with the computer. With an app you're trusting whoever runs it: read what it stores and check that you can delete your account.",
      },
    ],
    sources: [],
    related: [routes.comparisons.manual, routes.guides.expenses, routes.banks],
  },
  {
    path: routes.comparisons.connection,
    label: "Connect your bank or import",
    title: `Connect your bank or import the statement? · ${site.name}`,
    description:
      "Connecting your bank to an app is handy, but you give access to your accounts and have to renew it. Importing the statement is more work and gives none.",
    heading: "Connect your bank or import the statement?",
    summary: "Convenience in return for giving access, or a file a month in return for not giving it.",
    intro: `Some apps read your bank by themselves and in others you choose a file. ${site.name} is one of the latter: it doesn't connect to banks. That doesn't make it better for everyone.`,
    updated: ARTICLES_CONSULTED,
    sections: [
      {
        title: "The differences, one by one",
        table: {
          options: ["Connecting your bank", "Importing the statement"],
          rows: [
            ["What you do", "You authorise each bank and renew it from time to time.", "You download a file and choose it, every time."],
            ["When transactions arrive", "By themselves, while the authorisation is active.", "When you import. In between, the app knows nothing."],
            ["Who sees your account", "A provider reads the balances and transactions of the accounts you add.", "Nobody goes into your bank. The app only gets what you confirm."],
            ["If something fails", "You have to authorise it again, or wait for the provider to fix it.", "You download the file again, or correct the columns."],
            ["Which banks", "The ones the provider supports.", "The ones that let you download transactions in a file the app can read."],
          ],
        },
      },
      {
        title: "What's behind a connection",
        paragraphs: [
          "In Spain it's called an account information service, and it's regulated. It can be offered by a bank, by a payment or electronic money institution authorised to do so, or by a firm registered just for that with the Bank of Spain. It's for looking only: ordering payments is a different service.",
          "European rules ask you to identify yourself again when more than 180 days have passed since the last time. That's why connections expire, even if you haven't changed anything.",
        ],
      },
      {
        title: "Before you connect your bank",
        list: [
          "Look for the provider in the Bank of Spain's register. It may have a different name from the app.",
          "Read which data you're giving and what for. The Bank of Spain warns that, if you agree, they can use it to offer you other products.",
          "Bear in mind that you're gathering the information from all your accounts in one place.",
        ],
      },
      {
        title: "Which one suits you",
        list: [
          `Connect your bank if you have many accounts, want everything up to date and are fine with giving that access. ${site.name} doesn't offer it, so it isn't your app for that.`,
          "Import the statement if you'd rather not give anyone access and catching up once a week or once a month is enough.",
          "If you only make a few payments a month, you may not even need to import: logging them by hand is quicker.",
        ],
      },
    ],
    faq: [
      {
        question: `Does ${site.name} ask for my bank login?`,
        answer: "No, never. If someone asks you for it in our name, don't give it to them.",
      },
      {
        question: "Can importing create duplicate transactions?",
        answer: `It can happen if two files share dates. ${site.name} compares them with what you already have and unticks whatever looks repeated, but it's worth taking a look.`,
      },
      {
        question: "How often should I import?",
        answer: "Once a month is enough to square your accounts. If you check your budget during the month, once a week is better: with few transactions, you recognise them straight away.",
      },
    ],
    sources: [
      { label: "Account information and payment initiation services (Bank of Spain, in Spanish)", url: articleUrls.accountInformation },
      { label: "Royal Decree-law 19/2018 on payment services (BOE, in Spanish)", url: articleUrls.paymentServices },
      { label: "Delegated Regulation (EU) 2022/2360, on the 180-day limit (BOE, in Spanish)", url: articleUrls.accessRenewal },
    ],
    related: [routes.banks, routes.comparisons.manual, routes.guides.expenses],
  },
  {
    path: routes.comparisons.manual,
    label: "Log by hand or import",
    title: `Log expenses by hand or import them from the bank · ${site.name}`,
    description:
      "Logging each expense makes you look at it; importing the statement saves you time. What each method misses and how to combine them without double counting.",
    heading: "Log your expenses by hand or import them?",
    summary: "By hand you see every expense. Importing takes less time. You can combine them.",
    intro: "Logging by hand and bringing in the statement aren't enemies. Each method sees things the other one doesn't, and many people end up using both.",
    updated: ARTICLES_CONSULTED,
    sections: [
      {
        title: "The differences, one by one",
        table: {
          options: ["By hand", "Importing"],
          rows: [
            ["Time", "A few seconds per expense, every day.", "A few minutes each time, depending on how many transactions there are."],
            ["What gets forgotten", "Whatever you don't log there and then.", "Nothing that goes through the bank."],
            ["Cash", "You log it like any other expense.", "You only see the cash withdrawal, not where it went."],
            ["Detail", "You add the merchant, note and category you want.", "You get the bank's text, which sometimes makes no sense."],
            ["When you find out", "When you pay. You can stop in time.", "When you import, once the money is spent."],
            ["The balance", "It goes off if you miss something.", "It matches the bank's if you import everything."],
          ],
        },
      },
      {
        title: "How to combine them",
        steps: [
          "Log on the spot whatever you pay in cash and whatever you want to keep an eye on, such as restaurants.",
          "Once a month, import the statement to fill in the rest.",
          `Look at what comes unticked. ${site.name} compares it with what you logged by hand and suggests not repeating it.`,
          "Log a cash withdrawal as a transfer to your cash account, not as an expense. Otherwise you'd count that money twice.",
        ],
      },
      {
        title: "When one is enough",
        list: [
          "Only by hand: if you make few payments, use cash a lot or want to spend less and it helps to see each purchase.",
          "Only importing: if you pay for almost everything by card and just want to know where the month went.",
        ],
      },
      {
        title: "The least fun part of importing",
        paragraphs: [
          "The first time is the slowest. The app suggests a merchant's category once you've already chosen one for it, so at first you choose them yourself. By the second or third month, most of them are filled in.",
          "It doesn't work magic with names either: if the bank writes a code instead of the shop, you'll have to remember what it was.",
        ],
      },
    ],
    faq: [
      {
        question: "What if I scan my receipts?",
        answer: "It's somewhere in between: you take a photo and the app fills in the merchant, the amount and the date. It's good for cash and for keeping the receipt. Later, when you import, that expense shows up as repeated.",
      },
      {
        question: "Can I start by importing previous months?",
        answer: "Yes, and it helps to see where you're starting from. When you import them, say those transactions were already in the account's balance so it doesn't change.",
      },
      {
        question: "I chose the wrong file. Do I delete everything by hand?",
        answer: "No. You can undo your whole latest import from the same screen.",
      },
    ],
    sources: [],
    related: [routes.guides.receipts, routes.banks, routes.comparisons.spreadsheet],
  },
];
