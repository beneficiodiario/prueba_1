import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AlertTriangle, CheckCircle2, ExternalLink, Gift, ListChecks } from "lucide-react";
import type { ReactNode } from "react";
import { Badge, Card, PageHeader, buttonClasses } from "@/components/ui";
import { INTEREST_LINKS, LINK_CATEGORIES, findInterestLink, linkTexts } from "@/features/links/catalog";
import { LinksGrid } from "@/features/links/components/links-grid";
import { OutboundLink } from "@/features/links/components/outbound-link";
import { formatDate } from "@/lib/dates";
import { routes } from "@/lib/site";
import { getI18n } from "@/server/i18n";

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { t } = await getI18n();
  const link = findInterestLink((await params).slug);
  const section = t("Links de interés", "Useful links");
  return { title: link ? `${link.name} · ${section}` : section };
}

export default async function InterestLinkPage({ params }: Params) {
  const link = findInterestLink((await params).slug);
  if (!link) notFound();
  const { t, lang, locale } = await getI18n();
  const texts = linkTexts(link, lang);
  const others = INTEREST_LINKS.filter((l) => l.slug !== link.slug).slice(0, 2);

  return (
    <article className="mx-auto flex max-w-3xl flex-col gap-6">
      <PageHeader title={link.name} subtitle={texts.tagline} back={{ href: routes.links, label: t("Links de interés", "Useful links") }} className="pb-0" />

      <div className="relative aspect-[1200/630] overflow-hidden rounded-blob border border-line shadow-e2" style={{ background: link.accent }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- logo oficial, local */}
        <img src={link.image} alt={t(`Logo de ${link.name}`, `${link.name} logo`)} className="size-full object-cover" />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <OutboundLink slug={link.slug} href={link.url} referral={link.referral} className={buttonClasses({ size: "lg" })}>
          {t("Ir a", "Go to")} {link.name}
          <ExternalLink aria-hidden className="size-5" />
        </OutboundLink>
        {link.code && (
          <span className="rounded-field border border-dashed border-line-strong px-4 py-3 font-mono text-sm text-fg">
            {t("Código", "Code")}: <strong>{link.code}</strong>
          </span>
        )}
        <Badge>{LINK_CATEGORIES[link.category][lang]}</Badge>
      </div>

      <Section title={t("Qué es", "What it is")}>
        <p className="text-[17px] leading-relaxed text-fg">{texts.whatIs}</p>
      </Section>
      <Section title={t("Qué te aporta", "What it offers")} icon={<CheckCircle2 className="size-5 text-success-fg" />}>
        <List items={texts.benefits} />
      </Section>
      <Section title={t("Condiciones", "Terms")} icon={<ListChecks className="size-5 text-info-fg" />}>
        <List items={texts.conditions} />
      </Section>
      {texts.reward && (
        <Card variant="sunken" className="flex items-start gap-3">
          <Gift aria-hidden className="mt-0.5 size-6 shrink-0 text-brand-fg" />
          <div>
            <h2 className="font-display text-lg font-bold text-fg">{t("Qué ganas con nuestro enlace", "What you get with our link")}</h2>
            <p className="mt-1 text-[15px] text-fg-muted">{texts.reward.text}</p>
          </div>
        </Card>
      )}
      <Section title={t("Ten en cuenta", "Keep in mind")} icon={<AlertTriangle className="size-5 text-warning-fg" />}>
        <List items={[...(texts.reward?.watchOut ?? []), ...texts.watchOut]} />
      </Section>

      <p className="text-xs text-fg-subtle">
        {t(`Revisado el ${formatDate(link.reviewedAt, "long")}.`, `Reviewed on ${formatDate(link.reviewedAt, "long", locale)}.`)}{" "}
        {link.referral
          ? t(
              "Enlace de invitación: BeneficioDiario puede recibir una comisión si te das de alta, sin coste para ti.",
              "Referral link: BeneficioDiario may earn a commission if you sign up, at no cost to you.",
            )
          : t(
              "Enlace a la web oficial, sin invitación: BeneficioDiario no recibe nada por él.",
              "Link to the official website, not a referral link: BeneficioDiario earns nothing from it.",
            )}{" "}
        {t(
          "No es asesoramiento financiero; las condiciones pueden cambiar, consúltalas en la web oficial.",
          "This isn’t financial advice; terms may change, so check them on the official website.",
        )}
      </p>

      {others.length > 0 && (
        <section className="flex flex-col gap-3 border-t border-line pt-6">
          <h2 className="font-display text-xl font-bold">{t("Otros links de interés", "More useful links")}</h2>
          <LinksGrid links={others} compact />
        </section>
      )}
    </article>
  );
}

function Section({ title, icon, children }: { title: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="flex items-center gap-2 font-display text-xl font-bold text-fg">
        {icon}
        {title}
      </h2>
      {children}
    </section>
  );
}

function List({ items }: { items: string[] }) {
  return (
    <ul className="flex list-disc flex-col gap-1.5 pl-5 text-[15px] text-fg marker:text-fg-subtle">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}
