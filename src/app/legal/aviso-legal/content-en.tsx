import Link from "next/link";
import { LegalEmail, OwnerLink, P, UL, type LegalSection } from "@/components/legal/legal-document";
import { legal, ownerDescriptionFor, routes, site } from "@/lib/site";

/** Traducción de cortesía de `page.tsx`: mismas secciones, en el mismo orden y con los mismos ids. */

export const title = "Legal notice";
export const description = `Who provides ${site.name} and how to get in touch, terms of use of the website, intellectual property, liability and applicable law (LSSI-CE).`;

export const intro = (
  <p>
    Who is behind {site.name}, under what conditions you can use this site and which law applies. If anything is unclear,
    write to us at <LegalEmail />.
  </p>
);

export const sections: LegalSection[] = [
  {
    id: "titular",
    title: "Who is behind this site",
    content: (
      <>
        <P>
          In compliance with article 10 of Spanish Law 34/2002, of 11 July, on information society services and electronic
          commerce (LSSI-CE), this is who provides this website and the {site.name} application and how to get in touch:
        </P>
        <UL>
          <li>
            <strong>Site owner:</strong> <OwnerLink />, {ownerDescriptionFor("en")} (hereinafter, “the owner”).
          </li>
          <li>
            <strong>Contact email:</strong> <LegalEmail />
          </li>
          <li>
            <strong>Application website:</strong> {site.url}
          </li>
        </UL>
        <P>
          The email address above is the channel for any communication about the site, the application or your data.
        </P>
        <P>
          {site.name} does not carry out an activity subject to prior administrative authorisation or to membership of a
          professional body. It is not a credit, payment or electronic money institution, nor an investment services firm,
          and it does not provide financial advice services. The owner does not adhere to any code of conduct.
        </P>
      </>
    ),
  },
  {
    id: "objeto",
    title: "Purpose",
    content: (
      <>
        <P>
          This legal notice governs access to and use of the website {site.url} and the {site.name} application (together,
          “the site”), a free personal finance tool that makes it possible to record expenses and income, read receipts
          from a photograph, check the current value of investments in cryptocurrencies, shares and exchange-traded funds,
          and check, in read-only mode, the balance of public cryptocurrency wallet addresses.
        </P>
        <P>
          Use of the application with an account is also governed by the{" "}
          <Link href={routes.legal.terms}>Terms and conditions</Link>. The processing of personal data is explained in the{" "}
          <Link href={routes.legal.privacy}>Privacy policy</Link> and the use of cookies in the{" "}
          <Link href={routes.legal.cookies}>Cookie policy</Link>.
        </P>
      </>
    ),
  },
  {
    id: "condiciones",
    title: "Terms of use",
    content: (
      <>
        <P>
          Access to the public pages is open and free of charge. Anyone who browses the site becomes a user and undertakes
          to use it diligently, lawfully and in accordance with good faith, this legal notice and the other legal texts. In
          particular, users undertake not to:
        </P>
        <UL>
          <li>Use the site for unlawful or fraudulent purposes, or in ways that harm the rights of third parties.</li>
          <li>
            Attempt to access other people’s accounts, restricted areas or the site’s systems, or circumvent its security
            measures.
          </li>
          <li>
            Introduce viruses, malicious code or anything else that could damage, overload or prevent the normal operation
            of the site.
          </li>
          <li>
            Extract data in bulk or by automated means from the private areas, or use the service in a way that impairs its
            availability for other people.
          </li>
        </UL>
        <P>
          The owner may change the presentation, configuration and content of the site, as well as these terms, at any time.
          Changes are published on this same page with their update date.
        </P>
      </>
    ),
  },
  {
    id: "propiedad",
    title: "Intellectual and industrial property",
    content: (
      <>
        <P>
          The code, design, texts, graphics, logo, the name {site.name} and the other elements of the site belong to{" "}
          {legal.ownerName} or are used under licence, and are protected by intellectual and industrial property law.
          Viewing them and using them personally in order to use the service is permitted; reproducing, distributing,
          publicly communicating or transforming them for commercial purposes without express written authorisation is
          prohibited.
        </P>
        <P>
          Third-party trade marks, trade names and logos that may appear (for example, of cryptocurrencies, listed
          companies, wallet manufacturers or market data sources) belong to their respective owners and are mentioned for
          descriptive purposes only, without implying any relationship, sponsorship or endorsement. The only exception is
          the relationship with the companies behind the referral links, which is explained in the “Links” section.
        </P>
        <P>
          The data you enter in your account (transactions, receipt photos, trades) is yours. The conditions for its use are
          set out in the <Link href={routes.legal.terms}>Terms and conditions</Link>.
        </P>
      </>
    ),
  },
  {
    id: "enlaces",
    title: "Links",
    content: (
      <>
        <P>
          The site may include links to third-party pages (for example, to the Spanish Data Protection Agency). The owner
          does not control those sites and is not responsible for their content, their availability or their privacy
          policies. If you have actual knowledge that a link leads to unlawful content, write to us at <LegalEmail /> and we
          will remove it diligently, in accordance with article 17 of the LSSI-CE.
        </P>
        <P>
          The “Useful links” section of the application explains products from other companies. Some of its links are
          referral links: if you sign up with them, {legal.ownerName} may earn a commission from that company, at no cost to
          you. Each product page says whether its link is one of them. {legal.ownerName} does not represent any of those
          companies: anything you take out with them is governed by the terms on their official website.
        </P>
        <P>
          Linking to the site’s home page is permitted provided that the link does not suggest a relationship that does not
          exist and does not display the site within frames or in a misleading way.
        </P>
      </>
    ),
  },
  {
    id: "responsabilidad",
    title: "Liability",
    content: (
      <>
        <P>
          The owner works to keep the site running continuously and securely, but cannot guarantee the absence of
          interruptions, errors or vulnerabilities. To the extent permitted by law, the owner is not liable for damage
          arising from service interruptions due to causes beyond its control, from misuse of the site, or from the actions
          of third parties who breach the reasonable security measures in place.
        </P>
        <P>
          Market prices and wallet balances come from external public sources and are shown “as is”: they may be delayed,
          incomplete or contain errors. The information on the site is for information purposes only and does not constitute
          financial, investment, tax or legal advice, or a recommendation to buy or sell any asset.
        </P>
        <P>
          Nothing in the above limits any liability that cannot be excluded by law, in particular liability arising from
          wilful misconduct or gross negligence, or the rights that consumer law grants to users.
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
          This legal notice is governed by Spanish law. For any dispute, if you are acting as a consumer, the courts of your
          place of residence will have jurisdiction. In all other cases, the Spanish courts that correspond under the
          applicable rules on jurisdiction will be competent.
        </P>
        <P>
          As a consumer resident in the European Union, you may also use the alternative dispute resolution systems for
          consumer matters recognised in Spain, or contact the consumer authorities of your autonomous community.
        </P>
      </>
    ),
  },
];
