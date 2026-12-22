import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { paidPlansPurposes, paidPlansTerms } from "@/components/legal/paid-plans";
import { freePlanText, investorPlanText } from "./catalog";
import { PlanCards } from "./components/plan-cards";

afterEach(() => vi.unstubAllEnvs());

const render = (lang: "es" | "en", selling: boolean) => renderToStaticMarkup(<PlanCards lang={lang} onSale={selling} showInvestor={selling} />);

describe("tarjetas de los planes", () => {
  it("sin vender, ni el precio ni las ventajas de pago llegan a la página", () => {
    for (const lang of ["es", "en"] as const) {
      const html = render(lang, false);
      const { price, tagline, features } = investorPlanText(lang);
      for (const secret of [price, "4,99", "4.99", "9,99", "9.99", tagline, ...features]) expect(html).not.toContain(secret);
      expect(html).toContain("Investor");
      for (const feature of freePlanText(lang, false).features) expect(html).toContain(feature);
    }
    const es = render("es", false);
    expect(es).toContain("Todo ilimitado mientras seguimos construyendo Velora");
    expect(es.match(/Con anuncios/g)).toHaveLength(1);
    expect(es.match(/Sin anuncios/g)).toHaveLength(2);
    expect(es).not.toMatch(/beta/i);
  });

  it("al vender, Investor se lee entero, gratis cuenta sus límites y Autónomo sigue velado", () => {
    const html = render("es", true);
    for (const feature of [...investorPlanText("es").features, ...freePlanText("es", true).features]) expect(html).toContain(feature);
    expect(html).toContain("4,99");
    expect(html).not.toContain("9,99");
    expect(html).not.toMatch(/ilimitad/i);
    expect(html.match(/Más adelante/g)).toHaveLength(1);
  });
});

describe("textos legales de los planes", () => {
  const terms = () => paidPlansTerms("es").map((s) => renderToStaticMarkup(s.content)).join("");

  it("solo aparecen cuando se venden", () => {
    expect(paidPlansTerms("es")).toEqual([]);
    expect(paidPlansPurposes("en")).toEqual([]);
    vi.stubEnv("PLANS_PAYMENTS", "on");
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_x");
    expect(terms()).toMatch(/4,99[^]*12 meses[^]*no es una suscripción[^]*14 días naturales/);
    expect(paidPlansTerms("en")[0].id).toBe(paidPlansTerms("es")[0].id);
    expect(paidPlansPurposes("en")).toHaveLength(2);
  });
});
