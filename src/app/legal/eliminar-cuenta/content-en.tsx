import Link from "next/link";
import { H3, LegalEmail, P, UL, type LegalSection } from "@/components/legal/legal-document";
import { legal, routes, site } from "@/lib/site";

/** Traducción de cortesía de `page.tsx`: mismas secciones, en el mismo orden y con los mismos ids. */

export const title = "Delete your account";
export const description = `How to delete your ${site.name} account and all its data, from the app, from the website or by email, what is deleted and what is kept.`;

export const intro = (
  <p>
    You can delete your account in {site.name}, the app from {legal.ownerName}, and all its data whenever you want.
  </p>
);

export const sections: LegalSection[] = [
  {
    id: "como",
    title: "How to delete it",
    content: (
      <>
        <P>Choose either way. You don’t need to have the app installed or give a reason, and it’s free.</P>
        <H3>Yourself, right away</H3>
        <UL>
          <li>
            <Link href={`${routes.login}?next=${encodeURIComponent(routes.settings)}`}>Sign in to {site.name}</Link> with your
            account’s email, in the app or on this website.
          </li>
          <li>
            Open <strong>Settings → Your data</strong> and tap <strong>Delete my account</strong>.
          </li>
          <li>Confirm it. It is deleted on the spot and can’t be undone.</li>
        </UL>
        <H3>By email</H3>
        <P>
          If you can’t sign in, write to <LegalEmail /> from your account’s email and ask us to delete it. We’ll let you know
          when it’s done, within one month at most.
        </P>
      </>
    ),
  },
  {
    id: "que-se-borra",
    title: "What is deleted",
    content: (
      <>
        <P>Everything in your account:</P>
        <UL>
          <li>Your name, your email, your password if you created one and your sessions on every device.</li>
          <li>Your expenses, income, categories, budgets and accounts, including those you share with other people.</li>
          <li>Your receipts, with their photos.</li>
          <li>Your investments and the wallets you added.</li>
          <li>Your profile, your photo, your invitation code and the devices that receive notifications.</li>
        </UL>
        <P>
          If you want a copy, download it first in <strong>Settings → Your data</strong>. And if you only want to delete one thing,
          such as an expense, a receipt or a wallet, you can do it from its own screen without deleting the account.
        </P>
      </>
    ),
  },
  {
    id: "que-se-conserva",
    title: "What is kept",
    content: (
      <>
        <UL>
          <li>
            The transactions you added to someone else’s shared account, without your name: they are part of their records.
          </li>
          <li>The technical logs of the providers that host the service, for the periods each of them sets.</li>
          <li>The emails you wrote to us to ask for the deletion, for the periods set by law.</li>
        </UL>
        <P>
          The details are in the <Link href={`${routes.legal.privacy}#conservacion`}>privacy policy</Link>.
        </P>
      </>
    ),
  },
];
