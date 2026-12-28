import { legalDataFor } from "@/components/legal/legal-data-i18n";
import { routes, site } from "@/lib/site";
import type { Guide } from "./guides";

/** Versión inglesa de `guides`: mismas páginas, secciones y límites. Si cambias una, cambia la otra. */

const UPDATED = "2026-12-15";
const { walletNetworks } = legalDataFor("en");

export const guidesEn: readonly Guide[] = [
  {
    path: routes.guides.expenses,
    label: "Expense tracking",
    title: `Free expense tracker app, no bank connection · ${site.name}`,
    description:
      "Log expenses and income, give them a category and a budget, and see where your money goes each month. Free, and without giving access to your bank.",
    heading: "Track your expenses without connecting your bank",
    intro: `${site.name} is a free app for logging expenses and income and seeing where your money goes each month. It doesn't connect to your bank: you enter the data yourself, by hand, with a photo of the receipt or with the statement you download from your bank.`,
    updated: "2026-12-27",
    sections: [
      {
        title: "What you can keep track of",
        list: [
          "Expenses and income with amount, date, category, merchant, payment method and note.",
          "24 ready-made categories plus any you want to create, each with its own icon and colour.",
          "Bank, savings, cash and card accounts, each with its balance, and the transfers between them.",
          "Monthly charges, such as rent, a loan or a subscription, with the date of the next payment and what you have left to pay.",
          "Amounts in 65 currencies, with totals converted into yours.",
        ],
      },
      {
        title: "How to import your bank statement",
        steps: [
          "Download your transactions from your bank's website as Excel, CSV or PDF. If you can choose, Excel or CSV is better. A scanned PDF won't work: it has no text to read.",
          "In Transactions, press Import transactions and choose the file. It's read on your device: only the transactions you confirm are sent.",
          "Check which column is the date, the description and the amount. The app suggests it and you can change it.",
          "Go through the list. Anything that looks repeated comes unticked, and a category is suggested if you'd already logged something from that merchant.",
          "Choose the account, see what its balance will be and confirm. You can undo the whole of your latest import.",
        ],
      },
      {
        title: "How to start tracking your expenses",
        steps: [
          "Create your account with your email. We send you a 6-digit code, no password required.",
          "Log what you spend for a month, even small amounts. With a photo of the receipt it takes less time.",
          "Look at the chart by category and find the two or three that weigh the most.",
          "Set a monthly budget for those categories. The app warns you on screen when you reach 85% and when you go over.",
        ],
      },
      {
        title: "What it doesn't do",
        paragraphs: [
          `${site.name} doesn't connect to your bank: you download the statement and choose it yourself each time. It doesn't read Norma 43 files or scanned documents. You set up your regular charges yourself: after that it shows you which ones are due so you can confirm them, or records them automatically if you choose to. If you're looking for an app that reads your bank account by itself, this isn't the one. In return, you don't have to give anyone access to your bank.`,
        ],
      },
      {
        title: "Your data",
        paragraphs: [
          "Inside the app there are no third-party trackers and ads are not chosen using your data. From Settings you can download everything as Excel or JSON, your transactions as CSV, or delete your account.",
        ],
      },
    ],
    faq: [
      {
        question: "Is the app really free?",
        answer: `Yes. The free plan of ${site.name} is supported by ads and doesn't sell your data. All you need to use it is an email address.`,
      },
      {
        question: "Do I have to give my bank login details?",
        answer: "No. The app doesn't connect to any bank and will never ask you for them.",
      },
      {
        question: "Does it work offline?",
        answer: "No. You need an internet connection to view and save your transactions.",
      },
      {
        question: "Can I import my bank transactions?",
        answer: "Yes, if your bank lets you download them as Excel, CSV or PDF. You can import up to 2,000 at a time and you check them before saving.",
      },
      {
        question: "Can I move my data to Excel?",
        answer: "Yes. From Settings you can download an Excel file with one sheet per topic, for everything or for the period you choose. In Transactions you can export just what you are looking at, with your filters on. There is also a CSV.",
      },
    ],
  },
  {
    path: routes.guides.receipts,
    label: "Receipt scanner",
    title: `Receipt scanner: from photo to logged expense · ${site.name}`,
    description:
      "Take a photo of the receipt and the app suggests merchant, amount, date and category. The text is read on your device and you check it before saving.",
    heading: "Scan the receipt and the expense fills itself in",
    intro: `With ${site.name} you take a photo of the receipt and the app suggests the merchant, amount, date and category. The reading happens on your own device and you always check the details before saving.`,
    updated: UPDATED,
    sections: [
      {
        title: "How to scan a receipt",
        steps: [
          "Take a photo from the app or choose one from your gallery. On a computer you can also drag it in or paste it.",
          "The app reads the text and fills in the fields. The first time, it downloads about 9 MB so it can read on your device.",
          "Check the details. Doubtful ones are marked so you can review them.",
          "Save. The photo stays attached to the expense and you can delete it later without losing the entry.",
        ],
      },
      {
        title: "Tips for a good reading",
        list: [
          "Place the receipt on a dark, plain background, well flattened.",
          "Take the photo from above, with good light and no shadows.",
          "Make sure the merchant's name, the date and the total are fully visible.",
          "Do it soon: thermal paper fades with heat and time.",
        ],
      },
      {
        title: "What happens to the photo",
        paragraphs: [
          "While the receipt is being read, the photo doesn't leave your device. It is uploaded when you save the expense, compressed and without the metadata that includes the location. The text that was read is saved too.",
          "If the service offers AI reading, it is off by default. Only if you turn it on are difficult receipts sent, without metadata, to the AI provider to read them better.",
        ],
      },
      {
        title: "What it doesn't read",
        paragraphs: [
          "It doesn't accept PDF files or electronic invoices, and it doesn't read QR codes. Each photo is one receipt and always creates an expense, not income. The items on the receipt are shown for reference, but a single expense is saved with the total.",
        ],
      },
    ],
    faq: [
      {
        question: "Which photo formats does it accept?",
        answer: "JPG, PNG and WebP. iPhone HEIC photos work if your browser can open them.",
      },
      {
        question: "What if it reads the amount wrong?",
        answer: "You correct it before saving. The app never saves an expense without your confirmation.",
      },
      {
        question: "Is the photo valid as proof of purchase?",
        answer:
          "Keep it as a personal copy. For a warranty, a return or a tax matter, keep the original or the invoice: the app doesn't certify the digitised copy.",
      },
      {
        question: "How many photos can I store?",
        answer: "Up to 120 photos per person, or 20 MB in total. Expenses are kept even if you delete their photos.",
      },
    ],
  },
  {
    path: routes.guides.investments,
    label: "Investment tracking",
    title: `Investment tracker: shares, ETFs and crypto · ${site.name}`,
    description:
      "Bring your shares, ETFs, funds and crypto together and see what they're worth and how much you've made or lost. Read-only wallets, no keys needed.",
    heading: "All your investments in a single portfolio",
    intro: `${site.name} brings together your shares, ETFs, funds and cryptocurrencies and tells you what they're worth and how much you've made or lost. You log your purchases, or import the file from your broker, and the app looks up the prices. It can't move your money.`,
    updated: "2026-12-28",
    sections: [
      {
        title: "How it works",
        steps: [
          "Search for the asset by name or symbol. A deposit, a bond, a pension plan or a metal is added by hand. Flats go in Property, with their mortgage and rent.",
          "Log the purchase: date, amount and fee. The app works out the units from that day's price, or you enter the ones you hold.",
          "See the portfolio's value, the split by asset type and the performance from one month to the whole period.",
          "When you sell, log the sale to see separately what you've already realised and what is still invested.",
          "Log the dividends and interest you receive. They're kept apart, with yearly totals, and the gain doesn't include them.",
        ],
      },
      {
        title: "How the gain is calculated",
        paragraphs: [
          "The app uses the average cost of your purchases. For example: you buy 10 shares at €50 and another 10 at €70. You've paid €1,200 for 20, so your average cost is €60. If they now trade at €66, they're worth €1,320 and you're up €120, or 10%.",
          "In Spain, the tax agency applies a different rule to shares and cryptocurrencies: it considers that you sell the oldest ones first (FIFO). That's why the app's figure can't be used for your tax return.",
        ],
      },
      {
        title: "Read-only wallets",
        paragraphs: [
          `Paste the public address of your Ledger, Trezor or MetaMask and you'll see its balance. It works with ${walletNetworks.length} networks: ${walletNetworks.join(", ")}. A public address only allows viewing: the app can't move funds and will never ask you for the seed phrase.`,
        ],
      },
      {
        title: "Where the prices come from",
        paragraphs: [
          "From CoinGecko for cryptocurrencies and Yahoo Finance for shares, ETFs and funds, with exchange rates from the European Central Bank. They may arrive with a delay: use them as a reference, not to decide on a trade there and then.",
        ],
      },
      {
        title: "What it doesn't do",
        list: [
          "It doesn't buy or sell for you.",
          "It doesn't prepare tax reports.",
          "It doesn't recommend investments. Any investment can lose value.",
        ],
      },
    ],
    faq: [
      {
        question: "Can the app move my cryptocurrencies?",
        answer: "No. It only uses your public address, which lets it see the balance. Moving funds requires a private key, and the app has no field for one.",
      },
      {
        question: "How often are prices updated?",
        answer: "While the screen is open they're requested again every two minutes. The source data may be delayed, especially for shares and funds.",
      },
      {
        question: "Can I import trades from my broker?",
        answer: "Yes, in two ways. With the file you download from Interactive Brokers, Trading 212, DEGIRO, Trade Republic or Bitvavo: you see what will be added before anything is saved, and you can undo it. Or by connecting Interactive Brokers, Trading 212, Indexa Capital, Bitvavo or Bit2Me with a read-only key that you create: trades arrive once a day.",
      },
    ],
  },
  {
    path: routes.guides.splits,
    label: "Split bills",
    title: `Split bills with friends and see who owes you · ${site.name}`,
    description:
      "Split a dinner, a present or a trip you've paid for, equally or with different amounts, and keep a note of who has paid you back. Free of charge.",
    heading: "Split a bill and note who has paid you back",
    intro: `You've paid for dinner and it's time to split it. In ${site.name} you enter the total and the names, the app works out how much each person owes and you tick off who has paid you. The others don't need an account or to install anything.`,
    updated: "2026-12-27",
    sections: [
      {
        title: "How to split a bill",
        steps: [
          "Enter the description, the total and the date.",
          "Add the names, up to 30 people. You can include yourself or leave yourself out.",
          "Split it equally or enter by hand what each person owes.",
          "Save it: the total is added to your transactions as an expense.",
          "Tick off people as they pay you. Each payment is added as income and you see what you've collected, what's still pending and the total you're owed.",
        ],
      },
      {
        title: "Send everyone their share with a link",
        paragraphs: [
          "If you like, create a link and send it to the group. Each person opens it without signing up, chooses their name and sees how much they owe. They don't see the total or whether the others have paid.",
          "When someone taps “I've paid”, we let you know so you can confirm it. Nothing is recorded until you do. The link expires after 30 days and you can cancel it sooner.",
        ],
      },
      {
        title: "Example: a €100 dinner for three",
        paragraphs: [
          "100 divided by 3 isn't an exact number: €33.33 each adds up to €99.99. The app assigns the missing cent, so one person pays €33.34 and the other two €33.33. The sum always matches the total.",
        ],
      },
      {
        title: "Equally or by what each person had",
        paragraphs: [
          "Splitting equally is the quickest option when everyone had something similar. If someone didn't drink or ordered much less, enter the amounts by hand: the app checks that they add up to the total.",
        ],
      },
      {
        title: "What it doesn't do",
        list: [
          "It's designed for expenses you've paid yourself. If several of you pay from the same account, use a shared account: it splits by percentages and tells you who owes whom.",
          "There are no groups: on a trip, each expense is split separately.",
          "It doesn't send reminders or collect money for you. You settle up by Bizum, bank transfer or in cash.",
        ],
      },
    ],
    faq: [
      {
        question: "Do my friends have to create an account?",
        answer: "No. You just enter their names. If you send them the link, they can see their share and tell you they've paid, without signing up.",
      },
      {
        question: "Can I split by percentages?",
        answer: "Not a single expense: there are two options, equal parts or amounts entered by hand. Percentages are for shared accounts, and they apply to everything recorded in them.",
      },
      {
        question: "Can people pay through the app?",
        answer: "No. The app only keeps count: you tick off who has paid you, or confirm it when they tell you.",
      },
    ],
  },
];
