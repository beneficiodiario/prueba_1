import { MAX_FILE_BYTES, MAX_IMPORT_ROWS, MAX_PDF_BYTES, MAX_PDF_PAGES } from "@/features/transactions/import/limits";
import { legal, routes, site } from "@/lib/site";
import { articleUrls, ARTICLES_CONSULTED } from "./article-sources";
import type { ArticleIndexText } from "./article-types";
import type { BankArticle } from "./banks";

/**
 * Versión inglesa de `banks`: mismas páginas y secciones. Si cambias una, cambia la otra. Los nombres de
 * los menús de los bancos españoles y los títulos de sus archivos van en español, entre comillas “ ”.
 */

const path = (slug: string) => `${routes.banks}/${slug}`;
const mb = (bytes: number) => bytes / (1024 * 1024);
const maxRows = MAX_IMPORT_ROWS.toLocaleString("en");

export const bankIndexEn: ArticleIndexText = {
  label: "Supported banks",
  title: `Supported banks: import your statement, no login · ${site.name}`,
  description:
    "Which banks Velora recognises when you import transactions from Excel, CSV or PDF, how to download them from each one and what to do if a file won't read.",
  heading: "Banks whose transactions Velora recognises",
  intro: `You download your transactions from your bank's website or app, choose the file in ${site.name} and check them before saving. We don't connect to your bank or ask for your login details.`,
  updated: ARTICLES_CONSULTED,
  sections: [
    {
      title: "How it's built, and what we haven't tested",
      paragraphs: [
        "We recognise each file by its column titles, which we took from downloads documented by other people. We haven't tested it with a real statement from each bank, and banks change their files without notice.",
        "That's why you always see the transactions before anything is saved, you can correct which column is which, and you can undo your whole latest import.",
      ],
    },
    {
      title: "If your bank isn't on the list",
      paragraphs: [
        `Try it anyway. ${site.name} looks for the date, the description and the amount even if it doesn't know which bank the file is from. The only difference is that you won't see its name, and it's worth checking the columns more carefully.`,
      ],
    },
    {
      title: "Which files you can choose",
      list: [
        "Excel (.xlsx and .xls), .ods spreadsheets, CSV and other text files with columns.",
        "PDF, if you can select its text. A PDF doesn't store rows or columns: we work them out, so compare the amounts with the document.",
        `Up to ${mb(MAX_FILE_BYTES)} MB per file, or ${mb(MAX_PDF_BYTES)} MB and ${MAX_PDF_PAGES} pages if it's a PDF. Up to ${maxRows} transactions are imported at once.`,
        "We don't read Norma 43 files, scanned documents or files with a password.",
      ],
    },
    {
      id: "si-no-se-lee",
      title: "What to do if the file doesn't read well",
      list: [
        "It finds no transactions: check that you downloaded the account's list of transactions, with dates and amounts, and not a receipt or a certificate.",
        "The columns are mixed up: under “File columns”, press “Correct” and choose which one is the date, the description and the amount.",
        "Expenses show up as income: in the same place, turn on “Positive amounts are expenses”. This happens with some card statements.",
        "It has a password: open it, save a copy without one and choose that copy.",
        "It's too big or takes too long: download a shorter period.",
        "It's a PDF and it fails: download the same thing as Excel or CSV, if your bank lets you.",
      ],
      after: [
        `If none of this works, write to ${legal.email} and tell us which bank it is and what the column titles say. Don't send us the statement: it has your details in it.`,
      ],
    },
  ],
  faq: [
    {
      question: `Does ${site.name} have an agreement with these banks?`,
      answer: "No. We have no relationship with any of them. Their names are here only to help you find your file.",
    },
    {
      question: "Is my statement uploaded to the internet?",
      answer: `No. The file is read on your device. Only the transactions you tick and confirm reach ${site.name}.`,
    },
    {
      question: "What if I import the same month twice?",
      answer: "Anything that matches something you already had comes unticked, with a warning. Check it before you confirm: two identical purchases on the same day can also look like a repeat.",
    },
  ],
};

/** Lo que hay que saber de las entidades sin página propia. */
export const bankNotesEn: Readonly<Record<string, string>> = {
  Sabadell: "We recognise the download that has “F. Operativa” and two reference columns. We haven't found the current steps to download it on their public website.",
  Bankinter: "If the file starts with a table of transactions that haven't been booked yet, we skip it and read the next one. Their public help for personal customers doesn't explain how to download them as Excel.",
};

export const bankArticlesEn: readonly BankArticle[] = [
  {
    path: path("bbva"),
    bank: "BBVA",
    label: "BBVA",
    title: `Import your BBVA transactions from Excel · ${site.name}`,
    description:
      "How to bring the transactions from your BBVA account in Spain into Velora: which date is used, which columns are read and why the remarks aren't saved.",
    heading: "Import your BBVA transactions",
    summary: "An Excel file with two dates. We use the transaction date and don't save the remarks.",
    intro: `With the Excel file of transactions from your BBVA account in Spain, ${site.name} knows which column is which. Here's what gets saved and, above all, what gets left out.`,
    updated: ARTICLES_CONSULTED,
    sections: [
      {
        title: "How to download them from BBVA",
        paragraphs: [
          "BBVA's website explains the general way to get a statement, and warns that names and formats can vary. It doesn't say which buttons to press to get an Excel file from a personal account, so we'll stick to what it does say:",
        ],
        steps: ["Go to the website or the app and choose the account.", "Open the transactions and set the period you want.", "Use the download option. If you can choose, Excel is better than PDF."],
      },
      {
        title: `How to import them into ${site.name}`,
        steps: [
          "In Transactions, press “Import transactions” and choose the Excel file just as you downloaded it. You don't need to delete the rows at the top or the empty first column.",
          "If it's recognised, you'll see “BBVA” next to the file name.",
          "Check the categories, choose the account and confirm.",
        ],
      },
      {
        title: "What we do with each column",
        list: [
          "“Fecha” is the day of the transaction. “F.Valor”, which can be a different day, isn't used.",
          "“Concepto” becomes the name and “Movimiento”, the note.",
          "“Disponible” is read as the balance left over. It helps us see whether a row is repeated inside the file.",
          "“Observaciones” isn't saved: it sometimes has the card number in it.",
        ],
      },
    ],
    faq: [
      {
        question: "Can I import the PDF from BBVA?",
        answer: "You can try, if its text can be selected. In a PDF the rows and columns have to be worked out, so compare the amounts before you confirm.",
      },
      {
        question: "I've lost the remarks. Can I get them back?",
        answer: "Not from the import. If you need one, copy it by hand into that transaction's note, without the card number.",
      },
    ],
    sources: [{ label: "Bank statement: how to request or download it (BBVA, in Spanish)", url: articleUrls.bbva }],
    related: [path("santander"), routes.comparisons.connection],
  },
  {
    path: path("santander"),
    bank: "Santander",
    label: "Santander",
    title: `Import Santander Spain transactions into an app · ${site.name}`,
    description:
      "Download the transactions from your Santander account in Spain as Excel, from the website or the app, and import them into Velora. Which files it recognises.",
    heading: "Import your Santander transactions",
    summary: "Two different files with the same data. The bank lets you go back two years.",
    intro: `Santander in Spain lets you download your transactions as Excel or PDF. ${site.name} recognises two versions of that Excel file, which carry the same data under different titles.`,
    updated: ARTICLES_CONSULTED,
    sections: [
      {
        title: "How to download them from the website",
        steps: [
          "Go to “Acceso clientes” and sign in with your ID and your password.",
          "Choose the account. The magnifying glass lets you filter by date.",
          "Press the vertical arrow and choose Excel or PDF. For importing, Excel is better.",
        ],
      },
      {
        title: "How to download them from the app",
        steps: ["In the overview of your accounts, choose the account.", "Press “Filtros”.", "Press “Descargar” and save the file somewhere you'll find it later."],
        after: ["The bank only shows transactions from the last two years. For older ones, it sends you to your branch."],
      },
      {
        title: `What ${site.name} does with the file`,
        list: [
          "It uses the transaction date as the day, not the value date.",
          "The merchant can be mixed with other words in the description. When we look for the category, we ignore numbers and words such as “compra” or “tarjeta”.",
          "One of the two versions is told apart by the name of its sheet, “Movimientos de tu cuenta”. If you open it and rename the sheet, it will read just the same, but you won't see “Santander” on the screen.",
        ],
      },
      {
        title: "The steps in the app",
        steps: [
          "Go to Transactions, press “Import transactions” and choose the Excel file.",
          "Check that the first and the last transaction match the bank's.",
          "Choose the account to save them in. You'll see its balance before and after the import.",
        ],
      },
    ],
    faq: [
      {
        question: "I have a business account. Is it the same?",
        answer: "The download is somewhere else: in online banking for businesses, under “Tesorería”. We don't know whether the file is the same, so check the columns when you import it.",
      },
      {
        question: "How do I keep more than two years of history?",
        answer: `Import the two years you can download now and keep adding the ones that follow. What's already in ${site.name} doesn't depend on what the bank shows.`,
      },
    ],
    sources: [{ label: "How to view and download the transactions of an account (Banco Santander, in Spanish)", url: articleUrls.santander }],
    related: [path("bbva"), path("caixabank"), routes.comparisons.manual],
  },
  {
    path: path("caixabank"),
    bank: "CaixaBank",
    label: "CaixaBank",
    title: `Import CaixaBank transactions: which file to use · ${site.name}`,
    description:
      "CaixaBank offers several transaction files. Which ones Velora recognises, where to find your account in CaixaBankNow and why a Cuaderno 43 file won't do.",
    heading: "Import your CaixaBank transactions",
    summary: "We recognise the short file and the detailed one. Cuaderno 43 files aren't read.",
    intro: `Very different files can come out of a CaixaBank account. ${site.name} recognises two: a short one, with six columns, and a detailed one, with more than twenty.`,
    updated: ARTICLES_CONSULTED,
    sections: [
      {
        title: "Where they are in CaixaBankNow",
        steps: [
          "Sign in to CaixaBankNow, go to “Cuentas” and then to “Mis cuentas”.",
          "Choose the account. You'll see the last 20 transactions.",
          "With “Buscar movimientos” you set the dates you want.",
        ],
        after: [
          "CaixaBank says the statement can be downloaded in several formats, but its public help doesn't say which button to press. If it lets you choose, look for Excel or CSV.",
        ],
      },
      {
        title: "The two files we recognise",
        list: [
          "The short one has a single amount with its sign. “Movimiento” becomes the name and “Más datos”, the note.",
          "The detailed one splits income and expenses into two columns, and we put them together. Its “común” and “propio” concepts are codes, so the name comes from the first extra concept and the note from the second.",
        ],
      },
      {
        title: "Cuaderno 43 is something else",
        paragraphs: [
          `Online banking for businesses has a section, “Descargar ficheros”, with files meant for accounting software. One of them is Cuaderno 43, also known as Norma 43. ${site.name} doesn't read them. If your file has no titles and is made of long lines of numbers, it's one of those.`,
        ],
      },
      {
        title: `How to bring them into ${site.name}`,
        steps: [
          "Open Transactions and press “Import transactions”.",
          "Choose the file and check that expenses show up as expenses, above all with the detailed one.",
          "Choose the account, see what its balance will be and confirm.",
        ],
      },
    ],
    faq: [
      {
        question: "Which of the two files is better?",
        answer: "The short one, if you can choose: the text of each transaction is easier to understand. The detailed one is worth it if you need the account number and the references on your computer.",
      },
      {
        question: "I also have imagin. Do I use this page?",
        answer: "No. You get imagin transactions from its own app and the file is different. It has its own page.",
      },
    ],
    sources: [
      { label: "Where to check the balance and transactions of my accounts (CaixaBank, in Spanish)", url: articleUrls.caixabankAccounts },
      { label: "What a bank statement is and how to download it (CaixaBank, in Spanish)", url: articleUrls.caixabankStatement },
      { label: "Receiving files in online banking for businesses (CaixaBank, in Spanish)", url: articleUrls.caixabankFiles },
    ],
    related: [path("imagin"), path("santander"), routes.comparisons.spreadsheet],
  },
  {
    path: path("imagin"),
    bank: "imagin",
    label: "imagin",
    title: `Get your imagin transactions and import them · ${site.name}`,
    description:
      "Where to find the option to extract transactions in the imagin app, which format to choose and what the four pieces of data in the file look like in Velora.",
    heading: "Import your imagin transactions",
    summary: "You get them from the app. The file is short: description, date, amount and balance.",
    intro: `You get imagin transactions from your phone. The file only has four columns, so it imports quickly, but it gives fewer clues about each expense.`,
    updated: ARTICLES_CONSULTED,
    sections: [
      {
        title: "How to get them from the imagin app",
        steps: [
          "On the home screen, open the context menu.",
          "Choose the option to extract transactions.",
          "Set the dates and the format. Their help doesn't say which formats there are: if you see CSV or Excel, choose one of those.",
        ],
      },
      {
        title: "From your phone to the app",
        steps: [
          "Save the file on your phone. There's no need to move it to a computer.",
          `Open ${site.name}, go to Transactions and press “Import transactions”.`,
          "Find it among your files and choose it.",
          "Check the categories before you confirm.",
        ],
      },
      {
        title: "What it has and what it doesn't",
        list: [
          "It has the description, the date, the amount and the balance.",
          "It has no value date, notes or categories. The first time, you'll have to choose the category for each merchant. After that, the app suggests the one you used.",
          "Because it has the balance, two identical coffees on the same day don't get mixed up: the balance is different in each row.",
        ],
      },
    ],
    faq: [
      {
        question: "Do imagin and CaixaBank use the same file?",
        answer: "No. The one from imagin has four columns and the ones from CaixaBank have six or more than twenty. We tell them apart by the titles, and you don't have to say anything.",
      },
      {
        question: "My file doesn't show the imagin name. Is that a problem?",
        answer: "No. It means the titles aren't the ones we know. Check that the date, the description and the amount are in the right place and carry on.",
      },
    ],
    sources: [{ label: "Frequently asked questions: how to check my statement (imagin, in Spanish)", url: articleUrls.imagin }],
    related: [path("caixabank"), path("revolut"), routes.guides.receipts],
  },
  {
    path: path("ing"),
    bank: "ING",
    label: "ING",
    title: `Export ING Spain transactions to Excel and import · ${site.name}`,
    description:
      "Where ING Spain's Excel button is, what to do about the cap of 250 transactions per download and what happens to its categories and comments in Velora.",
    heading: "Import your ING transactions",
    summary: "You export them from a computer, 250 at a time. It has categories and comments.",
    intro: `ING in Spain lets you export your transactions to Excel from a computer, with a cap of 250 per download. ${site.name} makes use of the comments you've written and, when it can, the categories.`,
    updated: ARTICLES_CONSULTED,
    sections: [
      {
        title: "How to export them from ING",
        steps: [
          "Sign in to your customer area from a computer and open the account's page.",
          "Press the Excel icon, just above the list of transactions.",
          "If you get an error, choose fewer days: only 250 transactions are downloaded at once.",
        ],
      },
      {
        title: "If you have more than 250 transactions",
        paragraphs: [
          "Download several files, for example one per quarter, and import them one by one. If two files share a day, whatever is repeated comes unticked in the second one.",
          "Go through each file before moving on to the next. Only the latest import can be undone.",
        ],
      },
      {
        title: "What happens to ING's categories",
        list: [
          `If an ING category has the same name as one of yours in ${site.name}, it's filled in for you. If not, you choose it and the app remembers it for that merchant.`,
          "The subcategory isn't saved.",
          "The comment you wrote in ING becomes the transaction's note.",
          "The file only has the value date. For some transactions it may not be the day you paid.",
        ],
      },
      {
        title: `The steps in ${site.name}`,
        steps: ["In Transactions, press “Import transactions” and choose the Excel file.", "Check the categories that came from ING.", "Choose the account and confirm. Then, the next file."],
      },
    ],
    faq: [
      {
        question: "Can I do it from my phone?",
        answer: "ING only explains the Excel export from a computer. Once it's downloaded, you can import the file from your phone.",
      },
      {
        question: "My Excel file has no balance. Does it work?",
        answer: "Yes. Some ING downloads don't have it and we recognise those too. But without the balance we can't tell whether two identical rows are a repeat, so take a look at them.",
      },
    ],
    sources: [{ label: "Frequently asked questions about transactions (ING, in Spanish)", url: articleUrls.ing }],
    related: [path("n26"), path("unicaja"), routes.comparisons.manual],
  },
  {
    path: path("unicaja"),
    bank: "Unicaja",
    label: "Unicaja",
    title: `Download Unicaja transactions and import them · ${site.name}`,
    description:
      "At Unicaja you can download your transactions or print them as a PDF, and it isn't the same thing. Which option to choose and which columns Velora reads.",
    heading: "Import your Unicaja transactions",
    summary: "Better to download than to print: printing gives you a PDF.",
    intro: `Unicaja's transactions menu has two options that look alike: one downloads them and the other prints them. To bring them into ${site.name}, you want the first one.`,
    updated: ARTICLES_CONSULTED,
    sections: [
      {
        title: "How to download them from Unicaja",
        steps: [
          "In online banking, open “Movimientos” from the main menu.",
          "Choose the account.",
          "Press “Más”, the icon with three dots, and choose the option to download the transactions.",
        ],
        after: ["Their guide doesn't say which format they download in. We recognise the titles of their Excel and CSV files."],
      },
      {
        title: "Why printing isn't a good idea",
        paragraphs: [
          "The “Imprimir” option creates a PDF report. We can try to read it, but a PDF doesn't store rows or columns and they have to be worked out. With the other file there's nothing to guess.",
        ],
      },
      {
        title: `What ${site.name} reads`,
        list: [
          "The transaction date, the description, the amount with its currency and the balance.",
          "The category, in the downloads that have it and only if it has the same name as one of yours.",
          "The branch, the transaction number and the return codes aren't saved. If a returned direct debit matters to you, write the reason in the note.",
        ],
      },
      {
        title: "How to import them",
        steps: [
          "Press “Import transactions” on the Transactions screen.",
          "Choose the file. The currency appears twice, next to the amount and next to the balance, and you don't need to remove either.",
          "Go through the list, choose the account and confirm.",
        ],
      },
    ],
    faq: [
      {
        question: "Do accounts that came from another bank work too?",
        answer: "If you see them in Unicaja's online banking and the file has the same titles, yes. They're on this page so you can compare them.",
      },
      {
        question: "Does a returned direct debit show up twice?",
        answer: "You'd normally get two transactions, the charge and its return, one negative and one positive. Both are imported and they cancel out in the balance.",
      },
    ],
    sources: [
      { label: "Online banking guide: transactions (Unicaja, in Spanish)", url: articleUrls.unicajaMovements },
      { label: "Online banking guide: printing the list of transactions (Unicaja, in Spanish)", url: articleUrls.unicajaPrint },
    ],
    related: [path("ibercaja"), path("abanca"), routes.guides.expenses],
  },
  {
    path: path("abanca"),
    bank: "Abanca",
    label: "Abanca",
    title: `Import Abanca transactions: which format to choose · ${site.name}`,
    description:
      "Abanca offers Excel, CSV, Money, Norma 43 and PDF. Which one works for Velora, how to export from your phone and what happens with the credit card.",
    heading: "Import your Abanca transactions",
    summary: "Out of its five formats, choose Excel. You can also export from your phone.",
    intro: `Abanca is one of the banks with the most formats, and that can be confusing. For ${site.name}, choose Excel or CSV and forget about the rest.`,
    updated: ARTICLES_CONSULTED,
    sections: [
      {
        title: "From a computer",
        steps: [
          "In online banking, go to “Cuentas” and set the dates.",
          "Choose the format of the result: Excel.",
          "You can also select transactions in the list and press “descargar”, which gives you Excel CSV or PDF.",
        ],
      },
      {
        title: "From your phone",
        steps: ["Set the dates you want to see.", "Press “Compartir” and then “Exportar movimientos”. It downloads as Excel."],
      },
      {
        title: "Which formats won't work",
        list: [
          "Microsoft Money, in both versions (OFC and OFX): we don't read them.",
          "Norma 43: not that one either.",
          "PDF: we can try, but it isn't worth it when you have the Excel file.",
        ],
      },
      {
        title: `What ${site.name} does with three dates`,
        paragraphs: [
          "Abanca's file has a value date, an accounting date and a transaction date. We use the transaction date, which is the closest to the day you paid. The description becomes the name and the type of transaction, the note.",
        ],
      },
      {
        title: "How to import them",
        steps: ["Go to Transactions and press “Import transactions”.", "Choose the file and check that the dates are the ones you expect.", "Choose the account and confirm."],
      },
    ],
    faq: [
      {
        question: "Where are my credit card purchases?",
        answer: "They don't appear in the account's transactions. Abanca puts them in the card statement, which is in your mailbox. In the account you'll only see the charge for the total.",
      },
      {
        question: "Do I import the card and also the charge for the total?",
        answer: "Not both, because you'd count the same expense twice. If you import the card purchases, untick the charge for the total.",
      },
    ],
    sources: [
      { label: "How to request the statement of my account (Abanca, in Spanish)", url: articleUrls.abancaStatement },
      { label: "Help centre: accounts (Abanca, in Spanish)", url: articleUrls.abancaAccounts },
    ],
    related: [path("unicaja"), path("ibercaja"), routes.comparisons.connection],
  },
  {
    path: path("ibercaja"),
    bank: "Ibercaja",
    label: "Ibercaja",
    title: `Import your Ibercaja transactions from Excel · ${site.name}`,
    description:
      "Ibercaja lets you download up to ten years of transactions as Excel. Where they are and why Velora takes the merchant from the description column.",
    heading: "Import your Ibercaja transactions",
    summary: "Up to ten years as Excel. The merchant is in “Descripción”, not in “Concepto”.",
    intro: `In Ibercaja's files, the “Concepto” column doesn't say where you bought something, but how you paid. ${site.name} takes this into account so that each expense shows the merchant's name.`,
    updated: ARTICLES_CONSULTED,
    sections: [
      {
        title: "How to download them from Ibercaja",
        steps: ["Sign in to online banking and go to “Cuentas” and then “Mis cuentas”.", "Open “Movimientos”.", "Download them as Excel. The bank says you can ask for the last ten years."],
        after: ["Ibercaja explains this in the help for its business online banking. We haven't found a similar page for personal customers, so some menus may have another name."],
      },
      {
        title: "Two columns that trade places",
        paragraphs: [
          "A purchase can come with “TARJETA VISA” as its “Concepto” and the shop's name in “Descripción”. If we used the first one, all your purchases would have the same name and we couldn't suggest a category.",
          "That's why the transaction's name is taken from “Descripción”, and “Concepto” becomes the note.",
        ],
      },
      {
        title: "If you're bringing in several years",
        list: [
          `Up to ${maxRows} transactions are imported at once. If there are more, open the same file again when you finish: the ones already there show up as repeated.`,
          "Start with the current year. Once its merchants have a category, earlier years come almost done.",
          "When you import, we ask whether the transactions are already in the account's balance. With old ones, answer “All” and today's balance won't change.",
        ],
      },
      {
        title: "How to import them",
        steps: ["In Transactions, press “Import transactions”.", "Choose the Excel file and check that the names are merchants.", "Choose the account, say whether they were already in the balance and confirm."],
      },
    ],
    faq: [
      {
        question: "All my expenses have the same name. What do I do?",
        answer: "The file probably has other titles and we haven't recognised it. Under “File columns”, press “Correct” and choose “Descripción” as the description.",
      },
      {
        question: "Is each transaction's reference saved?",
        answer: "No. Neither the reference nor the order number. If you need them, keep the Excel file.",
      },
    ],
    sources: [{ label: "Managing correspondence in business online banking (Ibercaja, in Spanish)", url: articleUrls.ibercaja }],
    related: [path("unicaja"), path("santander"), routes.comparisons.spreadsheet],
  },
  {
    path: path("n26"),
    bank: "N26",
    label: "N26",
    title: `Download the CSV from N26 and import it into an app · ${site.name}`,
    description:
      "You download the N26 CSV from the website, not the app. The steps, how it differs from the monthly PDF statement and what to do with Spaces in Velora.",
    heading: "Import your N26 transactions",
    summary: "A CSV from the website. It has no balance, so watch out for repeats.",
    intro: `N26 gives you two documents: the monthly statement, only as PDF, and the activity report, which also comes as CSV. For ${site.name} you want the second one.`,
    updated: ARTICLES_CONSULTED,
    sections: [
      {
        title: "How to download the CSV",
        steps: [
          "Sign in to N26 on the website and, in “Home”, choose the account or the Space.",
          "Press “Downloads”.",
          "Under “Account Activity”, enter the start and end dates.",
          "Choose CSV and press “Download”.",
        ],
      },
      {
        title: "Watch out for repeats",
        paragraphs: [
          "The N26 CSV doesn't have the balance left after each transaction. Without it, two identical rows may be two real purchases, so we don't treat any as repeated inside the file.",
          `What we do compare is the file with what you already had in ${site.name}: if something matches, it comes unticked.`,
        ],
      },
      {
        title: "What gets saved",
        list: [
          "The other party's name (Partner Name) as the merchant and the payment reference as the note. The file always has English titles, whatever language you use.",
          "The amount in euros. If you paid in another currency, the original amount and the exchange rate aren't saved.",
          "The other person's IBAN isn't saved either.",
        ],
      },
      {
        title: "How to import it",
        steps: ["Open Transactions and press “Import transactions”.", "Choose the CSV. Don't open it in Excel first: saving it there can change the dates and the decimals.", "Check, choose the account and confirm."],
      },
    ],
    faq: [
      {
        question: "What do I do with Spaces?",
        answer: `N26 downloads them separately. The clearest way is to create an account in ${site.name} for each Space and log the money you move between them as transfers, so it doesn't count as an expense.`,
      },
      {
        question: "I only have the PDF statements. Do they work?",
        answer: "You can try, because they have text. But if you still have the account, the CSV saves you from checking every amount.",
      },
    ],
    sources: [{ label: "Download your bank statements (N26)", url: articleUrls.n26En }],
    related: [path("revolut"), path("wise"), routes.comparisons.connection],
  },
  {
    path: path("revolut"),
    bank: "Revolut",
    label: "Revolut",
    title: `Revolut statement as Excel: how to import it · ${site.name}`,
    description:
      "Get your Revolut statement as Excel from the app and import it into Velora. What happens with fees, currencies and payments that weren't completed.",
    heading: "Import your Revolut transactions",
    summary: "One statement per currency. Watch out for fees, which are in another column.",
    intro: `A Revolut statement mixes completed payments with others that never went out, and it can include several products. ${site.name} separates what counts from what doesn't.`,
    updated: ARTICLES_CONSULTED,
    sections: [
      {
        title: "How to get the statement from the app",
        steps: [
          "In “Home”, tap “Accounts”, below your balance, and choose the currency.",
          "Tap “More” (the three dots) and then “Statement”.",
          "Choose the dates and the type of document: Excel.",
          "Tap “Generate” and save the file.",
        ],
      },
      {
        title: "What we leave out",
        list: [
          "Payments in progress, cancelled, declined or reverted before they were completed. They're under “With errors”, with the reason.",
          "Fees. Revolut puts them in their own column and we don't add them to the expense. If you've paid any, log it by hand or the balance won't match.",
        ],
      },
      {
        title: "One currency and one product at a time",
        paragraphs: [
          `Each account in ${site.name} has a single currency. If the file has another one, those transactions are left out and we tell you how many there are.`,
          "The “Product” column separates your account from other balances, such as savings. Each has its own balance, so the app asks you to import one at a time.",
        ],
      },
      {
        title: "How to import it",
        steps: [
          "First create an account in the same currency as the statement, if you don't have one.",
          "In Transactions, press “Import transactions” and choose the file. We recognise the Spanish version and the English one.",
          "Choose the product under “Account in the file”, go through the list and confirm.",
        ],
      },
    ],
    faq: [
      {
        question: "There are odd letters instead of accents. Does that get fixed?",
        answer: "Yes, in the titles and in the text. It's a known fault in some files and we correct it when we read them.",
      },
      {
        question: "Do currency exchanges count as an expense?",
        answer: "When you import them, they show up as an expense in one currency and income in the other. If you have both accounts in the app, untick them and log a transfer.",
      },
    ],
    sources: [{ label: "Download an account statement in a specific currency (Revolut)", url: articleUrls.revolutEn }],
    related: [path("wise"), path("n26"), routes.guides.investments],
  },
  {
    path: path("wise"),
    bank: "Wise",
    label: "Wise",
    title: `Download your Wise statement as CSV and import it · ${site.name}`,
    description:
      "Wise offers up to six statement formats. Which one to choose for Velora, how to get more than a year and what to do if you hold several currencies.",
    heading: "Import your Wise transactions",
    summary: "Choose CSV. Each statement covers up to 365 days and one currency.",
    intro: `In Wise you choose the currency, the period and the format. For ${site.name}, ask for the CSV of each currency: it's the file we know.`,
    updated: ARTICLES_CONSULTED,
    sections: [
      {
        title: "How to download the statement",
        steps: [
          "Tap the currency or jar you want.",
          "Open the three dots in the top right corner and choose “Statements and reports”.",
          "Choose the statement, the dates and the CSV format. If you can choose the language, try English first: the titles we know are in English.",
          "Wise may ask for your password to confirm. Only type it on their website or in their app.",
        ],
      },
      {
        title: "Which format to choose",
        list: [
          "CSV: the one we recognise. It's on the website and in the app.",
          "Excel (XLSX): it's read too. Check the columns if you don't see “Wise” on the screen.",
          "MT940, QIF and CAMT.053: they're for accounting software and we don't read them.",
        ],
      },
      {
        title: "More than a year, or more than one currency",
        paragraphs: [
          "Each statement covers 365 days at most. To go further back, download several and import them in order.",
          `Create one account per currency in ${site.name}. That way each balance is in its own currency, and the total is converted into yours.`,
        ],
      },
      {
        title: "What gets left out",
        paragraphs: ["The Wise CSV has a lot of personal data. We don't save the account number of whoever receives the money, the last digits of your card or the cardholder's name. We do save the description, the payment reference, the amount and the balance."],
      },
      {
        title: "How to import it",
        steps: ["In Transactions, press “Import transactions” and choose the CSV.", "Choose the account that has that same currency.", "Go through the list and confirm."],
      },
    ],
    faq: [
      {
        question: "A transfer I made with Wise is missing. Why?",
        answer: "The statement only has what goes through your currency accounts. If you paid for it another way, Wise shows it on the transactions page.",
      },
      {
        question: "Does the statement of fees work too?",
        answer: "It isn't the same thing. It's a separate document that sums up what you've paid, not a list of transactions.",
      },
    ],
    sources: [{ label: "How do I download a statement? (Wise)", url: articleUrls.wiseEn }],
    related: [path("revolut"), path("n26"), routes.guides.investments],
  },
];
