import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AlertTriangle, CheckCircle2, ExternalLink, Gift, ListChecks } from "lucide-react";
import type { ReactNode } from "react";
import { Badge, Card, PageHeader, buttonClasses } from "@/components/ui";
import { INTEREST_LINKS, LINK_CATEGORIES, findInterestLink } from "@/features/links/catalog";
import { LinksGrid } from "@/features/links/components/links-grid";
import { formatDate } from "@/lib/dates";
import { routes } from "@/lib/site";

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const link = findInterestLink((await params).slug);
  return { title: link ? `${link.name} · Links de interés` : "Links de interés" };
}

export default async function InterestLinkPage({ params }: Params) {
  const link = findInterestLink((await params).slug);
  if (!link) notFound();
  const others = INTEREST_LINKS.filter((l) => l.slug !== link.slug).slice(0, 2);

  return (
    <article className="mx-auto flex max-w-3xl flex-col gap-6">
      <PageHeader title={link.name} subtitle={link.tagline} back={{ href: routes.links, label: "Links de interés" }} className="pb-0" />

      <div className="relative aspect-[1200/630] overflow-hidden rounded-blob shadow-e2" style={{ background: link.accent }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- imagen promocional local */}
        <img src={link.image} alt={`Imagen promocional de ${link.name}`} className="size-full object-cover" />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <a href={link.url} target="_blank" rel="sponsored noopener noreferrer" className={buttonClasses({ size: "lg" })}>
          Ir a {link.name}
          <ExternalLink aria-hidden className="size-5" />
        </a>
        {link.code && (
          <span className="rounded-field border border-dashed border-line-strong px-4 py-3 font-mono text-sm text-fg">
            Código: <strong>{link.code}</strong>
          </span>
        )}
        <Badge>{LINK_CATEGORIES[link.category]}</Badge>
      </div>

      <Section title="Qué es">
        <p className="text-[17px] leading-relaxed text-fg">{link.whatIs}</p>
      </Section>
      <Section title="Qué te aporta" icon={<CheckCircle2 className="size-5 text-success-fg" />}>
        <List items={link.benefits} />
      </Section>
      <Section title="Condiciones" icon={<ListChecks className="size-5 text-info-fg" />}>
        <List items={link.conditions} />
      </Section>
      <Card variant="sunken" className="flex items-start gap-3">
        <Gift aria-hidden className="mt-0.5 size-6 shrink-0 text-brand-fg" />
        <div>
          <h2 className="font-display text-lg font-bold text-fg">Qué ganas con nuestro enlace</h2>
          <p className="mt-1 text-[15px] text-fg-muted">{link.reward}</p>
        </div>
      </Card>
      <Section title="Ten en cuenta" icon={<AlertTriangle className="size-5 text-warning-fg" />}>
        <List items={link.watchOut} />
      </Section>

      <p className="text-xs text-fg-subtle">
        Revisado el {formatDate(link.reviewedAt, "long")}. Enlace de invitación: BeneficioDiario puede recibir una comisión si te das de
        alta, sin coste para ti. No es asesoramiento financiero; las condiciones pueden cambiar, consúltalas en la web oficial.
      </p>

      {others.length > 0 && (
        <section className="flex flex-col gap-3 border-t border-line pt-6">
          <h2 className="font-display text-xl font-bold">Otros links de interés</h2>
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
