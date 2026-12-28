import Link from "next/link";
import { legalDataFor } from "@/components/legal/legal-data-i18n";
import { retention } from "@/components/legal/legal-data";
import { PaymentProvider, paidPlansPurposes } from "@/components/legal/paid-plans";
import { ExternalLink, H3, LegalEmail, OwnerLink, P, Table, UL, type LegalSection } from "@/components/legal/legal-document";
import { ownerDescriptionFor, routes, site } from "@/lib/site";

/** Traducción de cortesía de `page.tsx`: mismas secciones, en el mismo orden y con los mismos ids. */

const { aiProvider, assistantAccess, brokerServices, chainDataSources, infrastructureProviders, marketDataSources, pushServices, storedData } = legalDataFor("en");

export const title = "Privacy policy";
export const description = `What data ${site.name} processes, what for, on what legal basis, where it is stored, who it is shared with, how long it is kept and how to exercise your rights (GDPR and LOPDGDD).`;

export const intro = (
  <p>
    At {site.name} your financial data is yours alone. Here we explain, with no small print, what we process, why, where it is
    stored, who it is shared with and how you can download or delete it all whenever you want.
  </p>
);

const settingsPath = "Settings → Your data";
const providersOutsideEea = infrastructureProviders.filter((p) => p.outsideEea);

export const sections: LegalSection[] = [
  {
    id: "responsable",
    title: "Data controller",
    content: (
      <>
        <UL>
          <li>
            <strong>Controller:</strong> <OwnerLink />, {ownerDescriptionFor("en")}.
          </li>
          <li>
            <strong>Privacy contact:</strong> <LegalEmail />
          </li>
        </UL>
        <P>
          No data protection officer has been appointed because the activity is not among the cases set out in article 37 of
          the GDPR or article 34 of the LOPDGDD (Spain’s Organic Law 3/2018 on the protection of personal data and the
          guarantee of digital rights). For any question about your data you can write to the address above.
        </P>
        <P>
          This policy applies to the website {site.url} and to the {site.name} application on any device (browser, app
          installed on the home screen or packaged version for iOS and Android).
        </P>
      </>
    ),
  },
  {
    id: "datos",
    title: "What data we process",
    content: (
      <>
        <P>We only process the data needed for the application to work. By category:</P>
        <H3>Account and sign-in data</H3>
        <UL>
          <li>Name and email address.</li>
          <li>
            The 6-digit access codes we send you by email to sign in. They are stored transformed with a hash function, never
            in plain text, and expire after {retention.accessCodeMinutes} minutes.
          </li>
          <li>
            If you decide to create a password (it is optional), it is never stored in plain text: it is stored transformed
            with an attack-resistant key derivation function (hash), so that not even the controller can know it.
          </li>
        </UL>
        <H3>Financial data you enter</H3>
        <UL>
          <li>
            Expenses and income: amount, currency, date, time of purchase (if you enter it or it is on the receipt), category,
            merchant, payment method, taxes and any notes you add.
          </li>
          <li>
            If you import your bank statement, the file is read on your device and is not uploaded. We only store the
            transactions you confirm and which ones were in the last import, so that you can undo it.
          </li>
          <li>
            Categories, tags, budgets and savings goals you create, and the rules you set up to sort your transactions.
          </li>
          <li>
            Recurring expenses and income: name, amount, how often, account and, for a mortgage or a loan, what is left to pay
            and its interest rate.
          </li>
          <li>
            Properties you add: name, type, region (we don’t ask for the address), purchase, which share is yours, valuations,
            mortgage and rental.
          </li>
          <li>
            Accounts you create to divide up your money: name, type, currency, balance and transfers between them. You enter
            them yourself; the application does not connect to your bank or ask you for any account number.
          </li>
          <li>
            If you share an account: with whom, under the name that person chose when joining, their permission, their
            percentage if you set one, who added each transaction and the payments between you that you mark as done. If you
            join someone else&apos;s, which one it is, who invited you and whether you count your share in your total.
          </li>
          <li>
            Bills you split: description, total, date, the names you enter (a first name or a nickname is enough), each
            person’s share and who has paid you. If you create a link so each person can see theirs, also the name and note you
            add to it, when it expires and who has said they have paid. The code in the link is stored transformed with a hash
            function.
          </li>
          <li>
            Investment trades: asset (for example, its ticker symbol), quantity, price, fees and date. For some types, also
            their terms, such as the interest rate, the maturity date or the platform.
          </li>
          <li>Dividends and interest you record as received: amount, tax withheld, date and the account they went to.</li>
          <li>
            If you connect a broker or an exchange, which you decide in each case: the read-only key you create on its website,
            which we store encrypted; the trades, dividends and interest we read with it; how much it says you hold of each
            investment, and when we read it. We do not store your name, your contact details or your bank accounts.
          </li>
          <li>
            If you import your broker’s file, it is read on your device and is not uploaded: only its trades, dividends and
            interest reach our server. We store the ones you confirm and which ones were in the last import, so that you can
            undo it.
          </li>
          <li>
            Read-only wallets: network, public address or extended public key (xpub), the label you give it, its declared
            source (for example, “Ledger”) and the latest balances read from the blockchain. Bear in mind that an address or
            an xpub makes it possible to see on the blockchain all the transactions associated with it.{" "}
            <strong>
              We never process seed phrases or private keys; the application has no field for them.
            </strong>
          </li>
        </UL>
        <H3>Phone payments</H3>
        <UL>
          <li>
            Only if you turn them on. On Android, the application reads Google Wallet&apos;s payment notifications, even when it
            is closed. The permission Android asks you for covers all notifications, but the application discards those of any
            other app without looking at their content. Only the amount with its currency, the merchant and the date leave your
            phone: the text of the notification is neither stored nor sent.
          </li>
          <li>
            On iPhone, whatever is sent by the shortcut you set up in the Shortcuts app: the amount and merchant of each
            payment, or the amount and description you dictate. What you say to Siri is processed by Apple under its own terms.
          </li>
          <li>
            For each connected phone: the name you give it, its time zone, when it was last used and its access code,
            transformed with a hash function. That code can only be used to leave payments in your inbox,
            where you review them.
          </li>
        </UL>
        <H3>Receipt photos</H3>
        <UL>
          <li>
            The text of the receipt is recognised on your own device. The image is uploaded to your account only when you save
            the expense (or, if you have turned on AI reading, also at the moment it is read, to forward it to the AI provider
            without storing it). Before storing or forwarding it we recompress it and remove its metadata (EXIF), including
            GPS coordinates and device data.
          </li>
          <li>
            The text recognised on the receipt and the suggested fields (merchant, amount, date, time, category), which you check
            before saving.
          </li>
        </UL>
        <H3>Profile, frames and invitations</H3>
        <UL>
          <li>
            If you personalise your profile: the public name you choose, the public address of your profile, the frame you use
            and those you have unlocked, whether the profile is public or private, and which data you choose to show on it. If you do not choose a name, the one on
            your account or “User” is used; it is never taken from your email.
          </li>
          <li>
            Your profile photo, if you upload one. On our server we crop it to 256 × 256 pixels, recompress it and remove all
            its metadata (EXIF, GPS location, device data); the original file is never stored. You can remove it whenever you
            want and it is deleted immediately.
          </li>
          <li>
            Milestones (for example, “add your first transaction” or “transactions on 30 different days”) are calculated from
            what you already store, counting habits and never amounts. Only the frames you unlock are stored.
          </li>
          <li>
            Your invite code. If you join through another person’s invite link, we store that they invited you, in order to
            count it when you log your first transaction. The person who invites only sees how many people have joined with
            their link and how many have started using the app, never who they are. Your invite link shows whoever opens it the
            public name you have chosen or, failing that, your public address, even if your profile is private; if you have
            chosen neither, it shows no name. The code travels in the link itself: we do not use cookies or browser storage for
            this.
          </li>
          <li>
            If you block someone: who and when. The other person is not notified. It is deleted when you unblock them or when
            either of you deletes their account.
          </li>
          <li>
            If you report a profile or someone on a shared account: its address, or the account’s name and who is on it (without
            its balance or transactions), the reason, what you write and, if you are signed in, your email. It reaches us by
            email and is not stored in the application. We do not tell the reported person who it was.
          </li>
        </UL>
        <H3>Streak, experience and daily goals</H3>
        <UL>
          <li>
            If you use them: your experience and your streak, the days you came in, the goals you choose, the ones you have been
            given and whether you met them. They are calculated from the transactions, accounts and budgets you already store. They do not
            appear on your public profile, except for the frame you are wearing.
          </li>
          <li>
            To know what time you add a purchase we use the approximate time zone of your connection. We do not store it.
          </li>
          <li>
            We count how many times each goal is met overall, without storing by whom, in order to withdraw the ones that do not
            work.
          </li>
        </UL>
        <H3>Preferences</H3>
        <UL>
          <li>
            Main currency, language, whether you have completed the introduction and whether you have given your consent to AI
            receipt reading. The language is also stored in a cookie on your device, so that the website is shown in that
            language even before you sign in.
          </li>
          <li>
            If you have a recurring item that records itself, your device’s time zone, so that it is recorded on your day and
            not ours. It is deleted when none are left.
          </li>
          <li>
            In your browser (not on our servers): the light or dark theme, high contrast, your choice in the cookie notice, whether you
            have dismissed the invitation to install the app, and whether you have turned on or declined notifications on that device. The
            details are in the{" "}
            <Link href={routes.legal.cookies}>Cookie policy</Link>.
          </li>
          <li>
            In the Android app, only on your phone: whether you ask for your fingerprint or face to open it and, if you add the
            summary widget and choose to show the amounts, the month’s expenses and your money, which are deleted when you sign
            out. Your fingerprint and face are checked by Android: Velora does not receive or store them. This lock covers the
            screen; it does not encrypt your data.
          </li>
        </UL>
        <H3>Notifications on your devices</H3>
        <UL>
          <li>
            Only if you turn them on: the delivery address that your browser or Android gives each device, with its encryption
            keys, the browser and operating system, the language and the date, and which notifications you have already been sent.
            Velora offers them when you sign in and they are not turned on unless you accept.
          </li>
          <li>
            Notifications may name a recurring payment, a category, a merchant, a shared account, the person who added
            something to it, or a split bill and the person who says they have paid you. <strong>They never include amounts, balances or totals</strong>, because they show on your lock screen.
          </li>
        </UL>
        <H3>Technical and security data</H3>
        <UL>
          <li>
            For each signed-in session: IP address, browser and device type (user agent), start date and expiry date.
          </li>
          <li>
            Temporary attempt counters (for example, of code requests or profile photo uploads), some of them associated with
            your IP address, to curb abuse. They expire on their own.
          </li>
          <li>
            The technical logs that infrastructure providers generate when handling requests (for example, IP address, date,
            requested path and response code). The application does not write passwords, access codes, wallet addresses or the
            content of receipts to them.
          </li>
        </UL>
        <P>
          We do not process special categories of data (article 9 of the GDPR) and we ask you not to include them in notes or
          descriptions. We do not build profiles for advertising purposes or buy data from third parties.
        </P>
      </>
    ),
  },
  {
    id: "donde",
    title: "Where your data is stored",
    content: (
      <>
        <P>
          Everything {site.name} stores is in a single Upstash Redis database hosted in the Frankfurt region (Germany, European
          Union). There is no other file storage: receipt photos are stored there too. Specifically, the database contains:
        </P>
        <UL>
          {storedData.map((item) => (
            <li key={item}>{item.charAt(0).toUpperCase() + item.slice(1)}.</li>
          ))}
        </UL>
        <P>
          It also stores, without any of your data, a temporary cache of market prices that expires on its own and how many
          times a day each link in “Useful links” is clicked: only the total, never who clicked it. The application runs on
          Vercel server functions, also in the Frankfurt region.
        </P>
      </>
    ),
  },
  {
    id: "perfil-publico",
    title: "Public profile",
    content: (
      <>
        <P>
          Your profile is <strong>private by default</strong>. Only if you make it public can anyone who has the link (at{" "}
          {site.url}/u/ followed by the address you choose) see:
        </P>
        <UL>
          <li>your public name, your profile photo and the frame you use;</li>
          <li>the badges of the milestones you have reached (their name and description, without any of your figures);</li>
          <li>the month and year you joined;</li>
          <li>your invite code, so that anyone who visits it can join with it.</li>
        </UL>
        <P>
          <strong>Your numbers are not shown unless you choose to show them.</strong> In your profile you can decide, one by
          one, whether to show each of your accounts, your transactions with no account, each type of investment (crypto,
          ETFs, stocks…) and the cryptocurrencies in each of your wallets. Everything starts switched off. For whatever you switch on:
        </P>
        <UL>
          <li>
            anyone who is not signed in only sees the names: of your accounts and the categories you spend on, of your
            investments and of your cryptocurrencies. No amounts, quantities or percentages;
          </li>
          <li>
            anyone with a {site.name} account, and creating one is free, also sees the numbers: for each account, its balance,
            its income and expenses, and the date, category and amount of each transaction; for your investments, what you
            hold, how much and how it is doing; for your wallets, rounded amounts of each cryptocurrency and its networks;
          </li>
          <li>
            the merchant or description of your transactions and your investment buys and sells are only shown if you switch
            them on separately. Descriptions may contain other people’s names: bear this in mind before switching them on.
          </li>
        </UL>
        <P>
          It is read-only: nobody can change anything from your profile. If you show an account that you share with other
          people, the transactions they add to it are also shown, without saying who added them. If you split it by
          percentages, only your share of the balance, income and expenses is shown, and no transactions.
        </P>
        <P>
          It never shows your email, your notes, your receipt photos, the addresses or names of your wallets, or internal
          identifiers of your account. The page asks search
          engines not to index it, but anyone who has the link can see and share it, and social networks or messaging apps may
          show a preview with your name and your photo. You can make it private again at any time: the page stops being visible
          in less than a minute, although the photo and the preview image may remain for a few minutes in the caches of
          browsers, of the distribution network and of the social networks themselves. Switching off any of the data works the same way. We
          cannot take back what someone has already seen, copied or captured while it was public.
        </P>
      </>
    ),
  },
  {
    id: "finalidades",
    title: "Purposes and legal bases",
    content: (
      <>
        <Table
          caption="Purposes of the processing and their legal basis"
          head={["Purpose", "Data", "Legal basis (GDPR)"]}
          rows={[
            [
              "Create and manage your account, allow you to sign in with a code sent by email (or with your password, if you create one) and reset the password.",
              "Account, access codes, session",
              "Performance of the contract (art. 6(1)(b))",
            ],
            [
              "Provide the service: store and show you your transactions, categories, budgets, investments and wallets; calculate summaries and returns.",
              "Financial data, preferences",
              "Performance of the contract (art. 6(1)(b))",
            ],
            [
              "Read receipts on your device and store the photo and the fields when you save the expense.",
              "Receipt photos and text",
              "Performance of the contract (art. 6(1)(b))",
            ],
            [
              "More accurate receipt reading with AI, by sending the photo to an AI provider. Optional, off by default and only available if the service has it enabled.",
              "Receipt photo (without metadata)",
              "Consent (art. 6(1)(a)), which you can withdraw at any time in Settings",
            ],
            [
              "Collect the payments you make with your phone and suggest the expense to you. Optional and off by default. They are not used for advertising or shared.",
              "Amount, currency, merchant and date of each payment; name, time zone and last use of each phone",
              "Consent (art. 6(1)(a)), which you withdraw by removing the phone in “Phone payments”",
            ],
            [
              "Personalise your profile (name, photo and frames) and calculate your milestones.",
              "Profile data and profile photo; usage counts, without amounts",
              "Performance of the contract (art. 6(1)(b))",
            ],
            [
              "Calculate your streak, your experience and your daily goals, if you use them.",
              "Transactions, accounts and budgets you already store; days you come in; goals chosen and met",
              "Performance of the contract (art. 6(1)(b))",
            ],
            [
              "Show your public profile to anyone who has the link. Optional and off by default.",
              "Public name, photo, frame, badges, month you joined and invite code; and the accounts, investments and cryptocurrencies you choose to show",
              "Consent (art. 6(1)(a)), which you withdraw by making the profile private or switching off each item",
            ],
            [
              "Share an account with the people you send the invite link to. Optional.",
              "Name, balance and transactions of that account, and the names of those taking part",
              "Performance of the contract (art. 6(1)(b))",
            ],
            [
              "Show a split bill to anyone who has the link you create, and let you know who says they have paid. Optional.",
              "Description, date, names, the share of the person chosen, and the name and note you add to the link; from whoever opens it, their payment notice and their IP address, to curb abuse",
              "Performance of the contract with you (art. 6(1)(b)); for people who appear in it or open it without an account, legitimate interest in letting you settle up with them and in preventing abuse (art. 6(1)(f))",
            ],
            [
              "Invitations: count the people who join with your code and prevent abuse (new accounts only, once per account).",
              "Invite code and link between the two accounts",
              "Performance of the contract (art. 6(1)(b)) and legitimate interest in preventing abuse (art. 6(1)(f))",
            ],
            [
              "Handle reports and apply blocks between people.",
              "Reported profile, or shared account and who is on it, reason, details and, if signed in, your email; the people you block",
              "Legitimate interest in removing abusive content and protecting users (art. 6(1)(f))",
            ],
            [
              "Send you notifications: recurring payments, shared accounts, split bills, budgets, monthly summary, reminders and application news. Optional: we offer it when you sign in and it is only turned on if you accept; you then receive all of them. Never used to promote other companies.",
              "Delivery address and language of each device; the names that appear in the notification, without amounts",
              "Consent (art. 6(1)(a)), which you can withdraw at any time, on each device, in Settings",
            ],
            [
              "Look up market prices and exchange rates.",
              "Asset and currency symbols (none of your data)",
              "Performance of the contract (art. 6(1)(b))",
            ],
            [
              "Read the public balance of the wallets you add.",
              "Public address, or the addresses derived from the xpub",
              "Performance of the contract (art. 6(1)(b))",
            ],
            [
              "Bring in your trades, positions and payments from the brokers and exchanges you connect, when you ask for it and once a day. Optional.",
              "Read-only key, trades, positions, dividends and interest",
              "Performance of the contract (art. 6(1)(b))",
            ],
            [
              "Protect the account and the service: secure sessions, attempt limits, prevention of fraud and abuse, error diagnosis.",
              "Technical and session data",
              "Legitimate interest in the security of the service and of the accounts (art. 6(1)(f) and recital 49)",
            ],
            [
              "Handle the exercise of your rights, keep evidence of having done so and respond to requests from authorities.",
              "Contact data and request data",
              "Legal obligation (art. 6(1)(c))",
            ],
            ...paidPlansPurposes("en"),
          ]}
        />
        <P>
          Providing your email is necessary to use the application: without it we cannot send you the access code or create your
          account. You decide which financial data to provide; you are not required to enter any in particular. As regards
          legitimate interest, we have weighed that the security measures are those you would reasonably expect from a service
          that stores your data and that the impact on your privacy is minimal; you can object by writing to <LegalEmail />.
        </P>
        <P>
          We do not use your account data for advertising, we do not sell it and we do not make decisions based solely on automated
          processing that produce legal effects concerning you or similarly significantly affect you (art. 22 GDPR). The
          categories suggested when a receipt is read are only suggestions that you confirm or change.
        </P>
      </>
    ),
  },
  {
    id: "destinatarios",
    title: "Recipients and data processors",
    content: (
      <>
        <P>
          <strong>If you share an account</strong>, the people who join with your link see its name, its balance, all of its
          transactions (including those from before the invitation, with their notes) and the names of those taking part, with
          their percentage and what they owe each other if you split the account. Depending on the permission you choose, they
          can only view it, add transactions and change their own, or edit and delete everyone&apos;s. They do not see your
          other accounts, your receipts, your investments or your email address. The link works only once, expires after 7 days
          and can be cancelled; you can change the permission of someone who has already joined, or remove them, whenever you
          like.
        </P>
        <P>
          <strong>If you send the link to a split bill</strong>, anyone who has it can see, without signing up, the description,
          the date, the names of those taking part, the name and note you have added to it and, once they choose a name, that
          person’s share and whether it has been paid. They do not see the total, your email address, your category, your
          account, your private note or your other expenses. If someone forwards it, whoever receives it can open it too. It
          expires after 30 days, and you can cancel it or replace it with another.
        </P>
        <P>
          <strong>If you make your profile public</strong>, whatever you choose to show can be seen by anyone who has the
          link, as explained in “Public profile”.
        </P>
        <P>
          <strong>If you connect an external assistant</strong>, such as Claude or ChatGPT, you give it access to part of your
          data so it can answer your questions about it. It is off until you connect it, and the legal basis is your consent
          (art. 6(1)(a) GDPR), which you give by ticking each permission:
        </P>
        <UL>
          {assistantAccess.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </UL>
        <P>
          We do not disclose your data to third parties except where legally required. The following providers are involved in
          delivering the service; they process the data on our behalf as data processors (art. 28 GDPR) under their terms of
          service and data processing terms, or act independently where indicated:
        </P>
        <UL>
          {infrastructureProviders.map((p) => (
            <li key={p.name}>
              <strong>{p.name}</strong> ({p.entity}), {p.location}. {p.role} Data processor.
            </li>
          ))}
          <PaymentProvider lang="en" />
          <li>
            <strong>{aiProvider.name}</strong> ({aiProvider.entity}), only if the service has AI receipt reading enabled and you
            turn it on with your express consent; it is off by default. It receives from our server the receipt photo, already
            without metadata, and returns the fields read; it does not receive your name or your email. It acts as a data
            processor under its commercial terms and its data processing agreement.
          </li>
          <li>
            <strong>Services that deliver notifications</strong>, only if you turn them on. On the web, your browser’s:{" "}
            {pushServices.web}. The notification reaches them encrypted and they cannot read it; they act independently, under your
            browser’s terms. In the Android app, {pushServices.android}, which receives the identifier it assigns to the app on
            your device and the text of the notification in order to deliver it, as a data processor under its terms.
          </li>
          <li>
            <strong>Market data sources</strong>: {marketDataSources.join("; ")}. Queries are made from our server and only
            contain asset symbols, currencies or the code of a statistic: <strong>they do not receive any of your data</strong>,
            not even your IP address (they see the server’s).
          </li>
          <li>
            <strong>Public blockchain services</strong>, to read the balance of your wallets: {chainDataSources.join("; ")}.
            From our server we only send them the public address (if you add an xpub, the addresses derived from it; the xpub
            itself does not leave the server). They do not receive your name, your email or your IP address (they see the
            server’s). They are independent services that process those queries under their own terms; the legal basis for
            sending them the address is the performance of the contract (art. 6(1)(b)), because without that query we cannot
            show you the balance you request.
          </li>
          <li>
            <strong>Your broker or exchange</strong>, only if you connect it: {brokerServices.join("; ")}. From our server we send
            it the key you gave us, and nothing else, to read your data. We do not tell it who you are in {site.name}, although
            the key tells it which customer the query is about. We do not ask it to buy, sell or move anything. It processes that
            query as an independent controller, under the terms you have with it.
          </li>
        </UL>
        <P>
          The links in “Useful links” take you to another company’s website, which processes your data under its own privacy
          policy. We do not send it any of your data: referral links only carry our code.
        </P>
        <P>
          In addition, we may disclose data to judges, courts, the Public Prosecutor’s Office or the competent authorities when
          required by law.
        </P>
      </>
    ),
  },
  {
    id: "publicidad",
    title: "Ads in the public guides",
    content: (
      <>
        <P>
          The public guides may show Google AdSense ads to people who visit them without being signed in. While you are signed
          in, no advertising code is loaded, so <strong>nothing you store in {site.name}</strong> (your email, your
          transactions, your investments or your wallets) reaches Google or the advertisers.
        </P>
        <UL>
          <li>
            <strong>What is processed:</strong> your IP address, cookie identifiers, browser and device data, the page you are
            viewing and how you interact with the ad. Google and other third-party vendors use cookies to show ads based on your
            previous visits to this site or to others.
          </li>
          <li>
            <strong>Legal basis:</strong> your consent (art. 6(1)(a) GDPR), which a message asks for before the cookies are
            used. You can reject it and still read the guide, or withdraw it at any time from “Cookie preferences” in the footer
            of the guide.
          </li>
          <li>
            <strong>Who receives it:</strong> Google Ireland Limited, which decides on that data as an independent controller,
            and the vendors you accept in the message. They may process it outside the European Economic Area with the safeguards
            described in the next section.
          </li>
        </UL>
        <P>
          Google explains how it uses this information on{" "}
          <ExternalLink href="https://policies.google.com/technologies/partner-sites">its page for partner sites</ExternalLink>,
          and you can turn off personalised ads in{" "}
          <ExternalLink href="https://myadcenter.google.com/">My Ad Center</ExternalLink>. The list of cookies and their
          duration is in the <Link href={routes.legal.cookies}>Cookie policy</Link>.
        </P>
      </>
    ),
  },
  {
    id: "transferencias",
    title: "International transfers",
    content: (
      <>
        <P>
          The application’s database and server functions are in the European Union (Frankfurt region). Even so, some providers
          are companies established in the United States, so it cannot be ruled out that data may be accessed from outside the
          European Economic Area:
        </P>
        <UL>
          {providersOutsideEea.map((p) => (
            <li key={p.name}>
              <strong>{p.name}</strong> ({p.entity}): {p.location}.
            </li>
          ))}
          <li>
            <strong>{aiProvider.name}</strong> ({aiProvider.entity}), only if you turn on AI reading.
          </li>
          <li>The services that deliver notifications mentioned in the previous section, only if you turn them on.</li>
          <li>The company behind the external assistant you connect, only if you connect it and under the terms you have with it.</li>
          <li>
            Some of the price sources and blockchain services mentioned in the previous section, which may be outside the EEA.
            They only receive asset symbols or public wallet addresses, never your name, your email or your IP.
          </li>
        </UL>
        <P>
          For those cases, the providers offer as safeguards their adherence to the EU-US Data Privacy Framework, which is the
          subject of an adequacy decision by the European Commission, or the standard contractual clauses approved by the
          Commission (art. 46(2)(c) GDPR), as applicable. In the case of public price and blockchain sources, which do not sign
          contracts with those who query them, sending a wallet address is based on its being necessary to provide you with the
          service you request (art. 49(1)(b) GDPR). You can ask for more information about these safeguards by writing to{" "}
          <LegalEmail />.
        </P>
      </>
    ),
  },
  {
    id: "conservacion",
    title: "Retention periods",
    content: (
      <>
        <UL>
          <li>
            <strong>Account data and everything you enter</strong> (transactions, receipt photos, investments, wallets,
            preferences): for as long as you keep the account. When you delete it from {settingsPath}, they are immediately and
            permanently removed from the database, photos included.
          </li>
          <li>
            <strong>Data you delete</strong> (an expense, a receipt, a wallet, your profile photo): removed immediately.
          </li>
          <li>
            <strong>Broker and exchange keys</strong>: until you disconnect or change the key. They are then removed immediately,
            as they are when you delete the account. You choose whether to keep the trades they brought in.
          </li>
          <li>
            <strong>Profile, frames and invitations</strong>: for as long as you keep the account. When you delete it, your
            profile and your photo are removed, your public address and your invite code are released, and the invitation link
            disappears from both accounts: whoever invited you no longer counts you, and the people you invited are no longer
            recorded as invited by you. Frames that other people have already unlocked thanks to it are kept, without any of
            your data.
          </li>
          <li>
            <strong>Streak, experience and daily goals</strong>: for as long as you keep the account. Of the detail of each day,
            only the last 14 are kept.
          </li>
          <li>
            <strong>Shared accounts</strong>: the account belongs to whoever created it. If they delete it, or delete their
            user account, it disappears for everyone. If you leave or delete your user account, your name is removed from it,
            but the transactions you added stay, because they are part of its records.
          </li>
          <li>
            <strong>Split bills</strong>: with their names and payment notices, until whoever created them deletes them or
            deletes their user account. The link stops working at that point, when it is cancelled or when it expires. If you
            appear in one without having an account, you can ask that person to remove you or write to us at <LegalEmail />.
          </li>
          <li>
            <strong>Phone payments</strong>: each payment, until you confirm or discard it and for {retention.phonePaymentDays}{" "}
            more days, so it isn&apos;t repeated; it is removed the next time another one arrives or you open that screen. The
            data of each phone, until you remove it or reset your password.
          </li>
          <li>
            <strong>Notifications</strong>: the data of each device, until you turn them off on it, sign out or its browser stops
            accepting them. We do not store the notifications sent, only which ones you have already been sent.
          </li>
          <li>
            <strong>Connected assistants</strong>: until you withdraw their access, they go unused for {retention.assistantDays}{" "}
            days, you change or reset your password or you delete your account.
          </li>
          <li>
            <strong>Access codes</strong>: they expire after {retention.accessCodeMinutes} minutes and can only be used once.
          </li>
          <li>
            <strong>Sessions</strong>: they expire after {retention.sessionDays} days without use or when you sign out, and are
            removed when the account is deleted.
          </li>
          <li>
            <strong>Password reset links</strong>: they expire after {retention.resetLinkHours} hour.
          </li>
          <li>
            <strong>Price caches and attempt counters</strong>: they expire on their own. The price cache contains none of your
            data.
          </li>
          <li>
            <strong>Photos sent for AI reading</strong>: our server does not store them if you do not save the expense; the AI
            provider keeps them under its own terms, only for as long as necessary to provide the service and prevent abuse.
          </li>
          <li>
            <strong>Technical infrastructure logs</strong>: kept by the providers (Vercel, Upstash and Brevo) for the periods
            set by their own policies.
          </li>
          <li>
            <strong>Communications with you</strong> (for example, rights requests): while they are being handled and,
            afterwards, blocked for the limitation periods of any legal actions that could arise, in accordance with article 32
            of the LOPDGDD.
          </li>
        </UL>
      </>
    ),
  },
  {
    id: "derechos",
    title: "Your rights and how to exercise them",
    content: (
      <>
        <P>You can exercise the following rights at any time:</P>
        <UL>
          <li>
            <strong>Access</strong>: know what data of yours we process and obtain a copy.
          </li>
          <li>
            <strong>Rectification</strong>: correct inaccurate or incomplete data.
          </li>
          <li>
            <strong>Erasure</strong>: ask us to delete your data.
          </li>
          <li>
            <strong>Objection</strong>: object to processing based on legitimate interest.
          </li>
          <li>
            <strong>Restriction</strong>: ask us to suspend processing in the cases set out in article 18 of the GDPR.
          </li>
          <li>
            <strong>Portability</strong>: receive your data in a structured, commonly used and machine-readable format.
          </li>
          <li>
            <strong>Not to be subject to automated decisions</strong> with legal or significant effects (we do not make any).
          </li>
          <li>
            <strong>Withdraw your consent</strong> to AI reading, to phone payments or to notifications whenever you want, without affecting the lawfulness of prior
            processing.
          </li>
        </UL>
        <H3>Directly in the application</H3>
        <P>
          Most rights can be exercised instantly, without waiting for anyone: in <strong>{settingsPath}</strong> you can download
          all your information as Excel, CSV or JSON (access and portability) and delete your account (erasure). To delete it we will
          ask for your password or, if you do not have one, that you have signed in within the last 24 hours (you can sign in
          again with a code). You can correct or delete any item of data from the screen where it appears (rectification), and AI
          reading is turned on or off in Settings (consent).
        </P>
        <H3>By email</H3>
        <P>
          You can also write to <LegalEmail /> stating the right you wish to exercise. To protect your account, we will ask you
          to write from the email you registered with or to prove your identity by another proportionate means. We will respond
          within one month, which may be extended by two further months if the request is complex, in which case we will let you
          know. Exercising your rights is free of charge.
        </P>
        <H3>Complaint to the supervisory authority</H3>
        <P>
          If you consider that we have not processed your data correctly, you can lodge a complaint with the Spanish Data
          Protection Agency (Agencia Española de Protección de Datos, AEPD), C/ Jorge Juan 6, 28001 Madrid,{" "}
          <a href="https://www.aepd.es" rel="noopener noreferrer" target="_blank">
            www.aepd.es
          </a>
          . We would appreciate it if you wrote to us first so that we can try to resolve it.
        </P>
        <P>
          You are also entitled to the digital rights in Title X of the LOPDGDD that apply to this service, such as the right to
          digital security, and heirs may access the data of deceased persons under the terms of article 3 of that law.
        </P>
      </>
    ),
  },
  {
    id: "menores",
    title: "Minors",
    content: (
      <>
        <P>
          {site.name} is intended for people aged 14 or over, the age from which article 7 of the LOPDGDD allows a person to
          consent to the processing of their own data. If you are under 14, you cannot create an account. If we learn that an
          account has been created for a child under 14 without the consent of their parents or guardians, we will delete it. If
          you are a parent or guardian and believe this is the case, write to us at <LegalEmail />.
        </P>
      </>
    ),
  },
  {
    id: "seguridad",
    title: "Security measures",
    content: (
      <>
        <P>We apply technical and organisational measures appropriate to the risk (art. 32 GDPR), including:</P>
        <UL>
          <li>Encrypted connection (HTTPS with HSTS) on all pages.</li>
          <li>
            Sign-in with single-use codes that expire after {retention.accessCodeMinutes} minutes, stored as a hash and with a
            limited number of attempts.
          </li>
          <li>Passwords, if you create them, stored only as a hash with a resistant key derivation function.</li>
          <li>Signed session cookie, inaccessible to JavaScript (HttpOnly), with SameSite=Lax and marked as secure.</li>
          <li>Strict content security policy: no third-party scripts or analytics tools are loaded in the application.</li>
          <li>
            Data isolation: every query is limited to the signed-in account, except for what each person chooses to show on
            their public profile, which is filtered on our server before it is sent; receipt photos are only served to their owner after
            checking the session, and the profile photo is only shown to other people if you make your profile public.
          </li>
          <li>
            Attempt limits when requesting and checking codes, when signing in with a password and when resetting it, and usage
            limits when uploading photos and applying invitations.
          </li>
          <li>
            Removal of EXIF and GPS metadata from photos when they are uploaded; the profile photo is re-encoded on the server
            and the original file is never served.
          </li>
          <li>Read-only wallets: there is no way to enter private keys.</li>
          <li>
            Broker and exchange keys encrypted in the database (AES-256-GCM) with a master key that is kept separately. They are
            never shown again, are not included when you export your data and are only sent to the server of whoever issued them.
            If we can tell that a key is able to trade, we reject it.
          </li>
        </UL>
        <P>
          No system is infallible. If we detect a security breach affecting your data, we will notify the AEPD within a maximum
          of 72 hours and, if it poses a high risk to you, we will also inform you without undue delay (arts. 33 and 34 GDPR). If
          you discover a vulnerability, write to us at <LegalEmail />.
        </P>
      </>
    ),
  },
  {
    id: "cambios",
    title: "Changes to this policy",
    content: (
      <>
        <P>
          We may update this policy to reflect changes in the service or in the law. The date of the last update is shown at the
          beginning. If the change is relevant (for example, a new provider that processes your data or a new purpose), we will
          notify you within the application or by email before it applies and, if it requires your consent, we will ask you for
          it.
        </P>
        <P>
          See also the <Link href={routes.legal.cookies}>Cookie policy</Link> and the{" "}
          <Link href={routes.legal.terms}>Terms and conditions</Link>.
        </P>
      </>
    ),
  },
];
