import { describe, expect, it } from "vitest";
import { accessCodeMail, resetPasswordMail } from "./mailer";

const SPANISH = /[áéíóúñ¿¡]|\b(código|correo|contraseña|entrar|enlace|minutos|hola)\b/i;

describe("correos en inglés", () => {
  it("el del código no deja nada en español", () => {
    for (const purpose of ["sign-in", "email-verification", "forget-password", "change-email"] as const) {
      const mail = accessCodeMail("ana@caudal.test", "123456", purpose, "en");
      expect(mail.subject).toContain("123456");
      expect(`${mail.subject}\n${mail.text}`).not.toMatch(SPANISH);
      expect((mail.html ?? "").replace(/<style[\s\S]*?<\/style>|<[^>]+>/g, " ")).not.toMatch(SPANISH);
    }
  });

  it("el de restablecer la contraseña, tampoco", () => {
    const mail = resetPasswordMail("ana@caudal.test", "Ana", "https://example.test/r?token=x", "en");
    expect(`${mail.subject}\n${mail.text}`).not.toMatch(SPANISH);
    expect(mail.text).toContain("https://example.test/r?token=x");
  });
});
