import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MailError, pickSender, sendMail } from "./mailer";

const from = (email: string) => ({ name: "Velora", email });

describe("elección del remitente", () => {
  it("respeta MAIL_FROM si está verificado o su dominio está autenticado", () => {
    expect(pickSender(from("Hola@Gmail.test"), { active: ["hola@gmail.test"], domains: [] })?.email).toBe("Hola@Gmail.test");
    expect(pickSender(from("no-reply@velora.test"), { active: [], domains: ["velora.test"] })?.email).toBe("no-reply@velora.test");
  });

  it("no usa un MAIL_FROM sin verificar: pasa a uno que sí lo está", () => {
    expect(pickSender(from("mal@otro.test"), { active: ["hola@gmail.test"], domains: [] })?.email).toBe("hola@gmail.test");
  });

  it("prefiere un remitente de un dominio autenticado", () => {
    const known = { active: ["hola@gmail.test", "info@velora.test"], domains: ["velora.test"] };
    expect(pickSender(null, known)?.email).toBe("info@velora.test");
  });

  it("sin ninguno verificado no hay remitente; si no se puede consultar, vale MAIL_FROM", () => {
    expect(pickSender(null, { active: [], domains: [] })).toBeNull();
    expect(pickSender(from("mal@otro.test"), { active: [], domains: [] })).toBeNull();
    expect(pickSender(from("hola@velora.test"), null)?.email).toBe("hola@velora.test");
    expect(pickSender(from("hola@velora.test"), { active: ["hola@gmail.test"], domains: null })?.email).toBe("hola@velora.test");
  });
});

describe("envío con Brevo", () => {
  beforeEach(() => {
    vi.stubEnv("MAIL_TRANSPORT", "brevo");
    vi.stubEnv("BREVO_API_KEY", "clave-de-prueba");
    vi.stubEnv("MAIL_FROM", "");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("con el único remitente sin verificar, falla en vez de dar el código por enviado", async () => {
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      urls.push(url);
      const body = url.endsWith("/senders") ? { senders: [{ name: "Velora", email: "pendiente@gmail.test", active: false }] } : {};
      return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    });
    await expect(sendMail({ to: "ana@example.test", subject: "x", text: "x" })).rejects.toBeInstanceOf(MailError);
    expect(urls.some((url) => url.endsWith("/smtp/email"))).toBe(false);
  });

  it("el registro del envío no lleva ni el destinatario ni el contenido", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    vi.stubGlobal("fetch", async (url: string) => {
      const body = url.endsWith("/senders")
        ? { senders: [{ name: "Velora", email: "hola@gmail.test", active: true }] }
        : url.endsWith("/smtp/email")
          ? { messageId: "<abc@relay.test>" }
          : { domains: [] };
      return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    });
    await sendMail({ to: "ana@example.test", subject: "123456 es tu código", text: "123456" });
    const logged = info.mock.calls.flat().join(" ");
    expect(logged).toContain("<abc@relay.test>");
    expect(logged).not.toMatch(/ana@example\.test|123456/);
  });
});
