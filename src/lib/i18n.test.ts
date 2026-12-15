import { describe, expect, it } from "vitest";
import { langFromAcceptLanguage, langFromHeaders, langFromLocale } from "./i18n";

describe("idioma inicial", () => {
  it("según el navegador: las lenguas de España ven español y el resto, inglés", () => {
    expect(langFromAcceptLanguage("es-ES,es;q=0.9,en;q=0.8")).toBe("es");
    expect(langFromAcceptLanguage("ca,en;q=0.8")).toBe("es");
    expect(langFromAcceptLanguage("en-US,en;q=0.9,es;q=0.8")).toBe("en");
    expect(langFromAcceptLanguage("fr-FR")).toBe("en");
    expect(langFromAcceptLanguage("en;q=0.2, es;q=0.9")).toBe("es");
  });

  it("sin cabecera útil (buscadores), español", () => {
    for (const header of [null, undefined, "", "*", "en;q=0"]) expect(langFromAcceptLanguage(header)).toBe("es");
  });

  it("la cookie manda sobre el navegador, y se ignora si no es un idioma válido", () => {
    const headers = (cookie: string) => new Headers({ cookie, "accept-language": "en-GB" });
    expect(langFromHeaders(headers("theme=dark; velora-lang=es"))).toBe("es");
    expect(langFromHeaders(headers("velora-lang=fr"))).toBe("en");
    expect(langFromHeaders(headers("otra-velora-lang=es"))).toBe("en");
    expect(langFromHeaders(undefined)).toBe("es");
  });

  it("del ajuste de la cuenta", () => {
    expect(langFromLocale("en-GB")).toBe("en");
    expect(langFromLocale("es-ES")).toBe("es");
    expect(langFromLocale(undefined)).toBe("es");
  });
});
