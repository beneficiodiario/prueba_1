import Link from "next/link";
import { LegalEmail, OwnerLink, P, UL, type LegalSection } from "@/components/legal/legal-document";
import { legalDataFor } from "@/components/legal/legal-data-i18n";
import { retention } from "@/components/legal/legal-data";
import { paidPlansTerms } from "@/components/legal/paid-plans";
import { legal, ownerDescriptionFor, routes, site } from "@/lib/site";

/** Traducción de cortesía de `page.tsx`: mismas secciones, en el mismo orden y con los mismos ids. */

const { marketDataSources } = legalDataFor("en");

export const title = "Terms and conditions";
export const description = `Terms of use of ${site.name}: account, acceptable use, your content, profile and invitations, market data without guarantee, no financial advice and read-only wallets.`;

export const intro = (
  <p>
    The rules of the game, in plain language: what {site.name} offers, what we expect from you and what we do not do. Among
    other things: we do not give investment advice and we cannot touch your cryptocurrencies.
  </p>
);

export const sections: LegalSection[] = [
  {
    id: "partes",
    title: "Who we are and acceptance",
    content: (
      <>
        <P>
          These terms govern the use of {site.name} (the “service”), the application of <OwnerLink />,{" "}
          {ownerDescriptionFor("en")} (the “owner”). You can contact the owner at <LegalEmail />.
        </P>
        <P>
          By creating an account you declare that you have read and accepted these terms. If you do not agree, do not create
          the account, or delete it at any time. The processing of your data is explained in the{" "}
          <Link href={routes.legal.privacy}>Privacy policy</Link>.
        </P>
      </>
    ),
  },
  {
    id: "servicio",
    title: "Description of the service",
    content: (
      <>
        <P>{site.name} is a free personal finance tool that allows you to:</P>
        <UL>
          <li>Record expenses and income, organise them into categories and set budgets.</li>
          <li>
            Read receipts from a photo. Recognition takes place on your device. If the service has AI reading enabled and you
            turn it on, the photo is also read with an external AI service.
          </li>
          <li>
            Record investment trades in cryptocurrencies, shares and exchange-traded funds (ETFs) and check their approximate
            value with prices obtained from public sources.
          </li>
          <li>Check, in read-only mode, the balance of public cryptocurrency wallet addresses.</li>
          <li>
            Bring in your trades from the brokers and exchanges you connect with a read-only key, or from the file you download
            from them.
          </li>
          <li>
            Personalise your profile with a name, a photo and frames, unlock frames through milestones and events and, if you
            wish, share a public profile, with the data you choose to show on it, and your invite link.
          </li>
          <li>Export your data and delete your account whenever you want.</li>
        </UL>
        <P>
          {site.name} is <strong>not</strong> a bank, a payment institution, an exchange platform or an investment services
          firm: it does not hold money or cryptoassets, does not execute orders, does not connect to your bank accounts and
          cannot move funds.
        </P>
        <P>
          The service is free and may show advertising, both in the application and in the public guides on the website. In the
          application, ads are not chosen using your data. You only pay if you want to: paid features are optional, you are
          informed of their price before purchasing them and nothing is ever charged without your express acceptance.
        </P>
        <P>
          The “Useful links” section explains products from other companies. Some of its links are referral links: if you
          sign up with them, {legal.ownerName} may earn a commission from that company, at no cost to you. Each product page
          says whether its link is one of them. Using them is optional, and anything you take out will be with that company
          and under its terms.
        </P>
      </>
    ),
  },
  {
    id: "cuenta",
    title: "Account and requirements",
    content: (
      <>
        <UL>
          <li>
            You must be at least <strong>14 years old</strong>. If you are a minor, we recommend that you use the service with
            the knowledge of your parents or guardians.
          </li>
          <li>The data you provide when registering must be truthful and you must keep it up to date.</li>
          <li>
            You sign in with a 6-digit code that we send to your email and that expires after {retention.accessCodeMinutes}{" "}
            minutes; the account is created the first time you use it. Creating a password is optional.
          </li>
          <li>
            The account is personal. You are responsible for protecting access to your email, for not sharing the codes you
            receive, for safeguarding your password if you create one and for the activity carried out with your account. If
            you suspect unauthorised access, close any open sessions, change your password if you have one and let us know at{" "}
            <LegalEmail />.
          </li>
        </UL>
      </>
    ),
  },
  {
    id: "uso",
    title: "Acceptable use",
    content: (
      <>
        <P>You undertake to use the service lawfully and, in particular, not to:</P>
        <UL>
          <li>
            Use it for illegal activities, money laundering or fraud, or to record third parties’ data without the right to
            do so.
          </li>
          <li>Attempt to access other people’s accounts or data, or non-public parts of the systems.</li>
          <li>
            Probe, scan or test the vulnerability of the service without authorisation, except for the responsible disclosure
            of security flaws to <LegalEmail />.
          </li>
          <li>
            Overload the service, circumvent its usage limits or automate bulk requests (for example, to market prices or
            receipt reading).
          </li>
          <li>Upload content that is unlawful, malicious or infringes the rights of third parties.</li>
          <li>
            Use photos or names in your profile that do not comply with “Profile, frames and invitations”, or create fake
            accounts to inflate invitations or obtain rewards.
          </li>
        </UL>
      </>
    ),
  },
  {
    id: "contenido",
    title: "Your content",
    content: (
      <>
        <P>
          The data and files you enter (transactions, notes, receipt photos, trades, wallet addresses, your public name and
          your profile photo) are yours and remain yours. You grant us only a non-exclusive, free licence, limited to the time
          you keep the account, to store them, process them and show them to you for the sole purpose of providing you with
          the service; if you make your profile public, also to show its content to anyone who has the link for as long as it
          remains public. We do not use them for advertising and we do not share them except in the cases described in the
          Privacy policy.
        </P>
        <P>
          You are responsible for having the right to upload what you upload. You can download a full copy at any time from
          Settings → Your data.
        </P>
      </>
    ),
  },
  {
    id: "perfil",
    title: "Profile, frames and invitations",
    content: (
      <>
        <P>
          Your profile is private unless you make it public. Whatever you put in a public profile can be seen by anyone who
          has the link, so think carefully about which photo, name and data you show.
        </P>
        <UL>
          <li>
            <strong>Acceptable photos and names.</strong> Only use photos and names you have the right to use. Content that is
            sexual, violent, hateful or discriminatory, that harasses or threatens, that shows other people’s personal data or
            shows minors without permission from those responsible for them, or that impersonates another person, brand or
            entity (including {site.name} and {legal.ownerName}) is not permitted, nor are advertising or misleading links.
          </li>
          <li>
            <strong>Data you show.</strong> If you choose to show accounts, investments or cryptocurrencies, you do so under
            your own responsibility and only as information about yourself. Do not publish false data to mislead other people
            or use your profile to raise money, sell signals or recommend investments. If several people use the account, ask
            for their permission first. {site.name} does not check or endorse that data: whatever you see in a profile was
            entered by its owner, may be incomplete or false, and is not financial advice or a recommendation to invest.
          </li>
          <li>
            <strong>Reports and blocks.</strong> If you see a profile that breaches these rules, press “Report this profile”
            or write to us at <LegalEmail /> stating its address. We will review it as soon as possible. With your account you
            can also block that person. On a shared account you can report someone, leave it or, if it is yours, remove their
            access.
          </li>
          <li>
            <strong>Removal of content.</strong> We may make a profile private, remove its photo and public name, or ask you
            to change the name or address when they breach these rules or when the law so requires, without prior notice if the
            case justifies it. A removed profile cannot be made public again or have a photo until we review it: write to us
            at <LegalEmail /> if you think it is a mistake. If it happens repeatedly or is serious, the provisions of
            “Cancellation and termination” apply.
          </li>
          <li>
            <strong>Frames and rewards.</strong> Experience, levels, frames and other rewards (for levels, milestones, events,
            gifts or invitations) are decorative elements of the application: they have no monetary value, cannot be exchanged for money or transferred
            to another account, and their catalogue, design and the conditions for obtaining them may change or be withdrawn.
            Event frames can only be obtained on their dates.
          </li>
          <li>
            <strong>Invitations.</strong> An invitation is only valid for new accounts, once per account, and counts when the
            invited person logs their first transaction. We may cancel invitations and rewards obtained with fake accounts or
            fraudulently.
          </li>
          <li>
            <strong>Shared accounts.</strong> Sharing a money account gives access to its records in the application, not to
            any money or to your bank. Send the link only to the person you want to share it with: anyone who has it can use
            it, once. You decide whether whoever joins can only view the account, add to it, or also change and delete other
            people&apos;s transactions. The split by percentages and the summary of who owes whom are a guide based on what you
            have entered: the application does not move money or claim debts.
          </li>
          <li>
            <strong>Shop.</strong> Some frames are shown as “Coming soon”: the shop is not open yet and nothing can be
            purchased. If it ever opens, what is stated about paid features in “Description of the service” will apply.
          </li>
        </UL>
      </>
    ),
  },
  {
    id: "mercado",
    title: "Prices and market data",
    content: (
      <>
        <P>
          The prices of cryptocurrencies, shares, ETFs and funds, exchange rates and wallet balances come from third-party
          public sources ({marketDataSources.join("; ")}; and public blockchain explorers and nodes). They are shown{" "}
          <strong>“as is”</strong>, with no guarantee of accuracy, completeness or timeliness: they may be delayed, contain
          errors, be unavailable for some assets or temporarily stop updating.
        </P>
        <P>
          The values and returns that {site.name} calculates are approximations based on the data you enter and on those
          prices. They do not serve as an official valuation, tax receipt or evidence before third parties.
        </P>
      </>
    ),
  },
  {
    id: "asesoramiento",
    title: "Not financial advice",
    content: (
      <>
        <P>
          <strong>
            {site.name} does not provide financial, investment, tax or legal advice, nor does it make personalised
            recommendations.
          </strong>{" "}
          Nothing it shows (charts, returns, summaries or examples) is an invitation to buy, sell or hold any asset. A
          product being listed in “Useful links” does not mean it is right for you. Investing carries risks, including the
          loss of capital, and past performance does not guarantee future returns.
        </P>
        <P>
          Decisions about your money are exclusively yours. If you need advice, consult a professional or entity authorised by
          the CNMV (Spain’s National Securities Market Commission) or the Bank of Spain.
        </P>
      </>
    ),
  },
  {
    id: "wallets",
    title: "Read-only wallets",
    content: (
      <>
        <P>
          To check a wallet you only enter its public address or its extended public key (xpub). With that information it is
          only possible to read the balance; {site.name} cannot sign transactions or move funds.
        </P>
        <UL>
          <li>
            We will <strong>never</strong> ask you for your seed phrase, your private keys or the passwords to your exchanges.
            If anyone does so on our behalf, it is an attempted fraud: do not provide them and let us know.
          </li>
          <li>
            Safeguarding your cryptoassets, your devices (for example, a Ledger or a Trezor) and your keys is your
            responsibility.
          </li>
          <li>
            Bear in mind that an xpub makes it possible to see all the addresses and transactions of that account on the
            blockchain; only share it with services you trust.
          </li>
          <li>
            To read the balance, our server looks up the address (or the addresses derived from the xpub) on public explorers
            and nodes of the chain, as detailed in the <Link href={routes.legal.privacy}>Privacy policy</Link>. Those services
            do not receive your name or your email.
          </li>
        </UL>
      </>
    ),
  },
  ...paidPlansTerms("en"),
  {
    id: "disponibilidad",
    title: "Availability and changes to the service",
    content: (
      <>
        <P>
          We try to keep the service available continuously, but it may be interrupted by maintenance, updates, technical
          failures or causes beyond our control. We may improve, modify or withdraw features. If a relevant feature is going to
          disappear, we will try to give you reasonable advance notice so that you can export your data.
        </P>
        <P>We recommend that you download a copy of your data from time to time from Settings → Your data.</P>
      </>
    ),
  },
  {
    id: "responsabilidad",
    title: "Liability",
    content: (
      <>
        <P>
          To the extent permitted by law, and bearing in mind that the service is free, the owner will not be liable for:
        </P>
        <UL>
          <li>Financial or investment decisions you make based on the information in the service.</li>
          <li>Errors, delays or unavailability of prices and balances from third parties.</li>
          <li>Errors in the automatic reading of receipts that you did not check before saving.</li>
          <li>
            Losses arising from third parties obtaining your password, your access codes or access to your email for reasons
            not attributable to the owner.
          </li>
          <li>Service interruptions due to force majeure or causes beyond its reasonable control.</li>
        </UL>
        <P>
          These limitations do not apply to damage caused by the owner’s wilful misconduct or gross negligence, to personal
          injury or to any other case in which the law does not allow liability to be limited.{" "}
          <strong>
            Nothing in these terms limits the rights granted to you as a consumer by Spanish Royal Legislative Decree 1/2007
            (General Act for the Protection of Consumers and Users) or by other mandatory legislation.
          </strong>
        </P>
      </>
    ),
  },
  {
    id: "baja",
    title: "Cancellation and termination",
    content: (
      <>
        <P>
          You can stop using the service and delete your account at any time from Settings → Your data. Deletion is immediate
          and irreversible and includes all your data, your profile and your receipt and profile photos; download a copy first
          if you want to keep it. To confirm that it is you, we will ask for your password or, if you do not have one, that
          you have signed in within the last 24 hours (you can sign in again with a code). You can also request it by writing
          to <LegalEmail />.
        </P>
        <P>
          We may suspend or cancel an account if these terms are breached seriously or repeatedly (for example, attempts to
          access other people’s data or abuse of the service), or if an authority so requires. Unless prevented by law or by a
          security risk, we will notify you explaining the reason and you will be able to download your data.
        </P>
      </>
    ),
  },
  {
    id: "cambios",
    title: "Changes to these terms",
    content: (
      <>
        <P>
          We may modify these terms because of changes in the service or in the law. We will publish the new version with its
          date and, if the changes are relevant, we will notify you within the application or by email reasonably in advance.
          If you do not agree, you can delete your account before they come into force; if you continue to use the service
          afterwards, you will be deemed to accept them.
        </P>
      </>
    ),
  },
  {
    id: "ley",
    title: "Applicable law and jurisdiction",
    content: (
      <>
        <P>
          These terms are governed by Spanish law. If you are acting as a consumer, the courts of your place of residence will
          have jurisdiction over any dispute, and you retain the protection granted to you by the mandatory rules of your
          country of habitual residence in the European Union.
        </P>
        <P>
          Before going to court, we invite you to write to us at <LegalEmail /> to try to resolve the problem. You can also
          turn to consumer arbitration boards or to other alternative consumer dispute resolution systems recognised in Spain.
        </P>
        <P>
          See also the <Link href={routes.legal.notice}>Legal notice</Link> and the{" "}
          <Link href={routes.legal.cookies}>Cookie policy</Link>.
        </P>
      </>
    ),
  },
];
