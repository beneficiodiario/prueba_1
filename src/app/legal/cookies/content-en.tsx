import Link from "next/link";
import { CookiePreferencesButton } from "@/components/legal/cookie-preferences-button";
import { legalDataFor } from "@/components/legal/legal-data-i18n";
import { ExternalLink, H3, LegalEmail, P, Table, UL, type LegalSection } from "@/components/legal/legal-document";
import { routes, site } from "@/lib/site";

/** Traducción de cortesía de `page.tsx`: mismas secciones, en el mismo orden y con los mismos ids. */

const { adCookies, cookieInventory } = legalDataFor("en");

export const title = "Cookie policy";
export const description = `The ${site.name} application only uses two first-party cookies, one for your session and one for your language. The public guides may show ads, always with your permission. Full list, duration and how to manage them.`;

export const intro = (
  <p>
    Short version: in the application we only use what is essential for you to sign in and to remember your preferences,
    with no advertising or third-party analytics cookies. The public guides may show ads, and there we ask for your permission first.
  </p>
);

export const sections: LegalSection[] = [
  {
    id: "que-son",
    title: "What cookies are",
    content: (
      <>
        <P>
          Cookies are small files that a website stores in your browser to remember information between one page and another
          or between visits. Similar technologies, such as the browser’s local storage (localStorage), perform similar
          functions and this policy treats them in the same way, as indicated in the Guide on the use of cookies of the
          Spanish Data Protection Agency (AEPD).
        </P>
        <P>
          Depending on who manages them, they can be <strong>first-party</strong> or <strong>third-party</strong>; depending
          on their duration, <strong>session</strong> or <strong>persistent</strong>; and depending on their purpose,{" "}
          <strong>technical</strong>, preference, analytics or advertising cookies.
        </P>
      </>
    ),
  },
  {
    id: "cuales",
    title: "Cookies used by this site",
    content: (
      <>
        <P>
          The {site.name} application uses <strong>first-party cookies and storage only</strong>: those strictly necessary
          for the service and those that store a preference you choose. It has no analytics, advertising, social media or
          third-party cookies of any kind, and loads no external script. The only exception is the ads in the public guides,
          explained in the next section. This is the full list of our own:
        </P>
        <Table
          caption="Cookies and local storage used"
          head={["Name", "Purpose", "Type", "Duration", "Owner"]}
          rows={cookieInventory.map((c) => [
            <code key="n" className="font-mono text-[13px] break-all text-fg">
              {c.name}
            </code>,
            c.purpose,
            c.type,
            c.duration,
            c.owner,
          ])}
        />
        <P>
          When the site is served over HTTPS, the browser shows session cookies with the security prefix{" "}
          <code className="font-mono text-[13px] text-fg">__Secure-</code> (for example,{" "}
          <code className="font-mono text-[13px] text-fg">__Secure-{cookieInventory[0]?.name}</code>), which requires them to
          be sent only over encrypted connections.
        </P>
        <P>
          You do not leave {site.name} to sign in: the access code reaches you by email and you type it into the application
          itself, so no external service sets cookies during sign-in.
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
          The public guides (the pages that explain each feature) may show Google AdSense ads to people who visit them{" "}
          <strong>without being signed in</strong>. There are no ads on the home page, on the sign-in screens, in these
          texts or inside the application, including its iPhone and Android versions.
        </P>
        <P>
          Google and other third-party vendors use cookies to show ads based on your previous visits to this website or to
          others. Before they are used, a message asks for your permission and you can reject them. These are the cookies:
        </P>
        <Table
          caption="Ad cookies"
          head={["Name", "Purpose", "Type", "Duration", "Owner"]}
          rows={adCookies.map((c) => [
            <code key="n" className="font-mono text-[13px] text-fg">
              {c.name}
            </code>,
            c.purpose,
            c.type,
            c.duration,
            c.owner,
          ])}
        />
        <P>
          If you also accept other vendors in the message, each of them may use its own: the message itself shows the list,
          with their purposes and retention periods. Google explains how it uses this data in{" "}
          <ExternalLink href="https://policies.google.com/technologies/partner-sites">
            How Google uses information from sites or apps that use our services
          </ExternalLink>
          .
        </P>
        <P>
          To change your choice, open “Cookie preferences” in the footer of the guide. You can also turn off personalised ads
          from Google in <ExternalLink href="https://myadcenter.google.com/">My Ad Center</ExternalLink> and from other
          companies at <ExternalLink href="https://www.youronlinechoices.com/uk/">Your Online Choices</ExternalLink>.
        </P>
      </>
    ),
  },
  {
    id: "consentimiento",
    title: "Why our own cookies do not need your consent",
    content: (
      <>
        <P>
          Article 22.2 of Spanish Law 34/2002 (LSSI-CE) exempts from the duty to obtain consent those cookies that serve
          solely to enable communication or that are strictly necessary to provide a service you have expressly requested.
          Keeping you signed in, caching the app code and remembering the preferences you choose yourself (such as the
          language, the theme, high contrast, your answer to the cookie notice or that you do not want to install the app) fall within that
          exception, according to the AEPD Guide.
        </P>
        <P>
          Even so, we inform you with a notice the first time you visit the site, without blocking navigation, and you can
          review your preferences whenever you like:
        </P>
        <p className="mt-4">
          <CookiePreferencesButton className="inline-flex min-h-11 items-center rounded-pill border border-line bg-surface px-5 font-display text-sm font-semibold text-fg shadow-e1 transition-[border-color,transform] hover:border-line-strong active:scale-[0.97]" />
        </p>
      </>
    ),
  },
  {
    id: "gestionar",
    title: "How to manage or delete them from your browser",
    content: (
      <>
        <P>
          You can view, block or delete cookies and local storage from your browser settings. Bear in mind that if you block
          the necessary cookies you will not be able to sign in.
        </P>
        <UL>
          <li>
            <strong>Chrome</strong> (computer and Android): Settings → Privacy and security → Third-party cookies and site
            data → See all site data and permissions.
          </li>
          <li>
            <strong>Safari</strong> (iPhone and iPad): Settings → Apps → Safari → Advanced → Website Data. On Mac: Safari →
            Settings → Privacy → Manage Website Data.
          </li>
          <li>
            <strong>Firefox</strong>: Settings → Privacy &amp; Security → Cookies and Site Data → Manage Data.
          </li>
          <li>
            <strong>Edge</strong>: Settings → Cookies and site permissions → Manage and delete cookies and site data.
          </li>
        </UL>
        <P>
          Signing out from the application deletes the session cookies; the language cookie is kept until it expires or you
          delete it. The exact name of each menu may vary depending on the browser version.
        </P>
      </>
    ),
  },
  {
    id: "futuro",
    title: "If we ever add analytics",
    content: (
      <>
        <P>
          Today we do not use any analytics tool. The only thing we count is how many times a day each link in “Useful links”
          is clicked, without cookies and without storing who clicks it. The preferences panel already includes the
          “Analytics” category, off by default, so that your choice is saved; turning it on does not install anything.
        </P>
        <P>If in the future we decided to measure anything else:</P>
        <UL>
          <li>We would update this policy stating the tool, the specific cookies, their duration and their owner.</li>
          <li>
            No analytics cookie would be set before you expressly accept it, and rejecting it would be as easy as accepting
            it.
          </li>
          <li>We would ask you again, even if you had previously turned the category on.</li>
          <li>You could withdraw your consent at any time from “Cookie preferences” in the page footer.</li>
        </UL>
      </>
    ),
  },
  {
    id: "contacto",
    title: "More information",
    content: (
      <>
        <P>
          To find out how we process your personal data, see the{" "}
          <Link href={routes.legal.privacy}>Privacy policy</Link>. If you have any questions about this policy, write to us
          at <LegalEmail />.
        </P>
        <H3>Updates</H3>
        <P>
          We review this policy every time the site’s use of cookies changes. The date of the last update is shown at the
          beginning.
        </P>
      </>
    ),
  },
];
