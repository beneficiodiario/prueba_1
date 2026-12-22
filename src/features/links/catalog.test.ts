import { describe, expect, it } from "vitest";
import { isISODate } from "@/lib/dates";
import { LANGS } from "@/lib/i18n";
import { INTEREST_LINKS, findInterestLink, linkTexts } from "./catalog";

describe("caducidad del premio", () => {
  const myInvestor = findInterestLink("myinvestor")!;

  it("se muestra hasta el último día incluido y al siguiente desaparece solo, con sus avisos", () => {
    for (const lang of LANGS) {
      const during = linkTexts(myInvestor, lang, "2026-12-31");
      expect(during.reward?.text).toContain("25");
      expect(during.reward?.watchOut).toHaveLength(3);

      const after = linkTexts(myInvestor, lang, "2027-01-01");
      expect(after.reward).toBeUndefined();
      expect({ ...after, reward: during.reward }).toEqual(during);
    }
  });

  it("sin fecha de fin no caduca", () => {
    expect(linkTexts(findInterestLink("wise")!, "es", "2099-01-01").reward).toBeDefined();
  });

  it("cuando caduca, el resto de la ficha no menciona el premio", () => {
    for (const link of INTEREST_LINKS.filter((l) => l.rewardEndsOn)) {
      expect(isISODate(link.rewardEndsOn), link.slug).toBe(true);
      for (const lang of LANGS) {
        const { hook, tagline, whatIs, benefits, conditions, watchOut } = linkTexts(link, lang, "9999-12-31");
        expect([hook, tagline, whatIs, ...benefits, ...conditions, ...watchOut].join(" "), link.slug).not.toMatch(/premio|promoci[oó]n|invita|reward|promotion/i);
      }
    }
  });
});

describe("enlaces de invitación", () => {
  it("un enlace sin invitación es la web oficial a secas: ni premio ni código", () => {
    for (const link of INTEREST_LINKS.filter((l) => !l.referral)) {
      const { pathname, search } = new URL(link.url);
      expect(pathname + search, link.slug).toBe("/");
      expect([link.reward, link.en.reward, link.code, link.rewardEndsOn], link.slug).toEqual([undefined, undefined, undefined, undefined]);
    }
    expect(findInterestLink("ledger")?.referral).toBe(false);
  });

  it("cada premio está en los dos idiomas, con los mismos avisos", () => {
    for (const link of INTEREST_LINKS) expect(link.en.reward?.watchOut.length, link.slug).toBe(link.reward?.watchOut.length);
  });
});
