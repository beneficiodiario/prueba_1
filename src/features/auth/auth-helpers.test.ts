import { describe, expect, it } from "vitest";
import { routes } from "@/lib/site";
import {
  codeFromPastedText,
  cooldownRemaining,
  isCompleteCode,
  normalizeCode,
  RESEND_COOLDOWN_SECONDS,
  resendLabel,
} from "./code";
import {
  authErrorMessage,
  callAuth,
  CODE_ERROR,
  codeNeedsResend,
  NETWORK_ERROR,
  oauthErrorMessage,
  resetLinkErrorMessage,
} from "./errors";
import { decideSignInMethods, hasSocialProvider } from "./methods";
import { extractAccessCode } from "./outbox";
import { passwordStrength } from "./password";
import { safeNextPath } from "./safe-next";

describe("safeNextPath", () => {
  it("acepta rutas internas de /app y conserva query y hash", () => {
    expect(safeNextPath("/app")).toBe("/app");
    expect(safeNextPath("/app/")).toBe("/app/");
    expect(safeNextPath("/app/movimientos")).toBe("/app/movimientos");
    expect(safeNextPath("/app/movimientos?nuevo=gasto")).toBe("/app/movimientos?nuevo=gasto");
    expect(safeNextPath("/app/inversiones?nueva=1#top")).toBe("/app/inversiones?nueva=1#top");
    expect(safeNextPath("/app/ajustes?q=a%20b")).toBe("/app/ajustes?q=a%20b");
  });

  it("normaliza segmentos inocuos que siguen dentro de /app", () => {
    expect(safeNextPath("/app/./movimientos")).toBe("/app/movimientos");
    expect(safeNextPath("/app/x/../ajustes")).toBe("/app/ajustes");
  });

  it("acepta perfiles públicos: quien crea su cuenta para ver uno vuelve a él", () => {
    expect(safeNextPath("/u/ana")).toBe("/u/ana");
    expect(safeNextPath("/u/ana.p-1/cuenta/abc")).toBe("/u/ana.p-1/cuenta/abc");
  });

  const hostile: [string, unknown][] = [
    ["vacío", ""],
    ["perfil que escapa", "/u/../login"],
    ["perfil que escapa codificado", "/u/%2e%2e/api/auth/sign-out"],
    ["perfil sin dirección", "/u"],
    ["prefijo engañoso de perfil", "/unirse/abc"],
    ["no string", 42],
    ["null", null],
    ["undefined", undefined],
    ["objeto", { toString: () => "/app" }],
    ["protocol-relative", "//evil.com"],
    ["protocol-relative con /app", "//evil.com/app"],
    ["triple barra", "///evil.com"],
    ["barra invertida", "/\\evil.com"],
    ["barra invertida doble", "\\\\evil.com"],
    ["barra invertida tras /app", "/app\\..\\..\\evil"],
    ["absoluta https", "https://evil.com/app"],
    ["absoluta mismo host", "http://localhost:3000/app"],
    ["sin barra inicial", "app/movimientos"],
    ["javascript:", "javascript:alert(1)"],
    ["javascript: en mayúsculas", "JaVaScRiPt:alert(1)"],
    ["data:", "data:text/html,<script>alert(1)</script>"],
    ["fuera de /app", "/login"],
    ["raíz", "/"],
    ["prefijo engañoso", "/app-evil"],
    ["prefijo engañoso 2", "/application"],
    ["arroba", "/app@evil.com"],
    ["escapa con ..", "/app/../login"],
    ["escapa con .. codificado", "/app/%2e%2e/login"],
    ["escapa con .. y barra codificada", "/app/..%2Flogin"],
    ["escapa con .. doble codificado", "/app/%252e%252e%252flogin"],
    ["// codificado", "%2F%2Fevil.com"],
    ["/ + %2F", "/%2Fevil.com"],
    ["/ + %5C", "/%5Cevil.com"],
    ["/ + %5C doble codificado", "/%255Cevil.com"],
    ["/ + %2F doble codificado", "/%252Fevil.com"],
    ["tabulador", "/\t/evil.com"],
    ["salto de línea", "/\n/evil.com"],
    ["retorno de carro", "/app\r\n"],
    ["tab codificado", "/%09/evil.com"],
    ["nulo codificado", "/app/%00"],
    ["espacio inicial", " /app"],
    ["% mal formado", "/app/%E0%A4%A"],
    ["demasiado largo", `/app/${"a".repeat(3000)}`],
  ];

  it.each(hostile)("rechaza %s", (_label, input) => {
    expect(safeNextPath(input)).toBe(routes.app);
  });

  it("nunca devuelve algo que el navegador interprete como otro origen", () => {
    const inputs = [
      "/app//evil.com",
      "/app/%2F%2Fevil.com",
      "/app?next=//evil.com",
      "/app#//evil.com",
      "/app/@evil.com:pass@x",
    ];
    for (const input of inputs) {
      const out = safeNextPath(input);
      expect(out.startsWith("/app")).toBe(true);
      expect(new URL(out, "https://caudal.example").origin).toBe("https://caudal.example");
    }
  });
});

describe("authErrorMessage", () => {
  it("traduce los códigos de better-auth a español y marca el campo", () => {
    expect(authErrorMessage({ code: "INVALID_EMAIL_OR_PASSWORD", status: 401 }, "signIn").message).toMatch(
      /correo o la contraseña no son correctos/,
    );
    const exists = authErrorMessage({ code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL", status: 422 }, "signUp");
    expect(exists.field).toBe("email");
    expect(exists.message).toMatch(/Ya hay una cuenta/);
    expect(authErrorMessage({ code: "USER_ALREADY_EXISTS" }).field).toBe("email");
    expect(authErrorMessage({ code: "INVALID_EMAIL", status: 400 }).field).toBe("email");
    expect(authErrorMessage({ code: "PASSWORD_TOO_SHORT" }, "signUp")).toEqual({
      message: "La contraseña debe tener al menos 8 caracteres.",
      field: "password",
    });
    expect(authErrorMessage({ code: "PASSWORD_TOO_SHORT" }, "reset").field).toBe("newPassword");
    expect(authErrorMessage({ code: "PASSWORD_TOO_LONG" }, "changePassword").field).toBe("newPassword");
    expect(authErrorMessage({ code: "INVALID_PASSWORD" }, "changePassword").field).toBe("currentPassword");
    expect(authErrorMessage({ code: "INVALID_PASSWORD" }, "deleteUser").message).toBe("La contraseña actual no es correcta.");
    expect(authErrorMessage({ code: "INVALID_TOKEN" }, "reset").field).toBe("token");
    expect(authErrorMessage({ code: "SESSION_EXPIRED" }, "deleteUser").message).toMatch(/vuelve a iniciar sesión/);
  });

  it("gestiona límite de peticiones, red y errores desconocidos sin texto en inglés", () => {
    expect(authErrorMessage({ status: 429, message: "Too many requests. Please try again later." }).message).toMatch(
      /demasiados intentos/,
    );
    expect(authErrorMessage(NETWORK_ERROR).message).toMatch(/conexión/);
    expect(authErrorMessage({ status: 500, message: "Internal Server Error" }).message).toMatch(/servidor/);
    expect(authErrorMessage({ code: "SOMETHING_NEW", status: 400, message: "Some English text" }).message).not.toMatch(
      /English/,
    );
    expect(authErrorMessage(null).message).toMatch(/Algo ha fallado/);
    expect(authErrorMessage({ code: "invalid_email_or_password" }).message).toMatch(/no son correctos/);
  });

  it("callAuth convierte excepciones de red en un error controlado", async () => {
    const failed = await callAuth(async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(failed).toEqual({ data: null, error: NETWORK_ERROR });
    const ok = await callAuth(async () => ({ data: { id: 1 }, error: null }));
    expect(ok).toEqual({ data: { id: 1 }, error: null });
  });
});

describe("oauthErrorMessage / resetLinkErrorMessage", () => {
  it("da mensajes amables para los códigos de callback", () => {
    expect(oauthErrorMessage(null)).toBeNull();
    expect(oauthErrorMessage("")).toBeNull();
    expect(oauthErrorMessage("access_denied")).toMatch(/cancelado/);
    expect(oauthErrorMessage("email_not_found")).toMatch(/correo/);
    expect(oauthErrorMessage("account_not_linked")).toMatch(/Ya existe una cuenta/);
    expect(oauthErrorMessage("account not linked")).toMatch(/Ya existe una cuenta/);
    expect(oauthErrorMessage("state_mismatch")).toMatch(/caducado/);
    expect(oauthErrorMessage("unable_to_get_user_info")).toMatch(/proveedor/);
    expect(oauthErrorMessage("<script>")).toMatch(/No hemos podido/);
    expect(resetLinkErrorMessage("INVALID_TOKEN")).toMatch(/caducado/);
    expect(resetLinkErrorMessage(undefined)).toBeNull();
  });
});

describe("passwordStrength", () => {
  it("solo exige longitud mínima de 8", () => {
    expect(passwordStrength("").valid).toBe(false);
    expect(passwordStrength("abc1234").valid).toBe(false);
    expect(passwordStrength("abc1234").score).toBe(0);
    expect(passwordStrength("abcdefgz").valid).toBe(true);
    expect(passwordStrength("todoenminusculas").valid).toBe(true);
    expect(passwordStrength("a".repeat(129)).valid).toBe(false);
  });

  it("puntúa longitud y mezcla y penaliza contraseñas triviales", () => {
    expect(passwordStrength("zorrocab").score).toBe(1);
    expect(passwordStrength("zorro-cab1").score).toBe(2);
    expect(passwordStrength("zorro azul de mar").score).toBeGreaterThanOrEqual(3);
    expect(passwordStrength("Zorro-azul-de-mar-7").score).toBe(4);
    const common = passwordStrength("password123");
    expect(common.score).toBe(1);
    expect(common.warning).toMatch(/común/);
    expect(passwordStrength("12345678").score).toBe(1);
    expect(passwordStrength("aaaaaaaaaaaa").score).toBe(1);
    expect(passwordStrength("abcdefghij").score).toBe(1);
  });

  it("devuelve pistas con su estado", () => {
    const s = passwordStrength("corta");
    expect(s.hints.map((h) => [h.id, h.met])).toEqual([
      ["length", false],
      ["longer", false],
      ["mix", false],
    ]);
    expect(s.hints.filter((h) => h.required).map((h) => h.id)).toEqual(["length"]);
    expect(passwordStrength("Una frase larga 2026").hints.every((h) => h.met)).toBe(true);
  });
});

describe("errores del código por correo", () => {
  it("da mensajes concretos para código incorrecto, caducado y demasiados intentos", () => {
    const wrong = authErrorMessage({ code: "INVALID_OTP", status: 400, message: "Invalid OTP" }, "verifyCode");
    expect(wrong.field).toBe("code");
    expect(wrong.message).toMatch(/código no es correcto/);
    expect(authErrorMessage({ code: "OTP_EXPIRED", status: 400 }, "verifyCode").message).toMatch(/caducado.*Pide uno nuevo/);
    // TOO_MANY_ATTEMPTS llega con 403: no debe confundirse con "sin permiso".
    expect(authErrorMessage({ code: "TOO_MANY_ATTEMPTS", status: 403 }, "verifyCode").message).toMatch(
      /demasiadas veces.*Pide uno nuevo/,
    );
    expect(authErrorMessage({ code: "FAILED_TO_CREATE_VERIFICATION", status: 500 }, "sendCode").message).toMatch(
      /preparar tu código/,
    );
  });

  it("distingue el límite al pedir y al comprobar, y el fallo del envío del correo", () => {
    expect(authErrorMessage({ status: 429 }, "sendCode").message).toMatch(/varios códigos seguidos/);
    expect(authErrorMessage({ status: 429 }, "verifyCode").message).toMatch(/demasiados intentos/);
    expect(authErrorMessage({ status: 500, message: "Brevo respondió 401" }, "sendCode").message).toMatch(
      /No hemos podido enviar el código/,
    );
    expect(authErrorMessage({ status: 500 }, "verifyCode").message).toMatch(/servidor/);
    expect(authErrorMessage(NETWORK_ERROR, "sendCode").message).toMatch(/conexión/);
  });

  it("sabe cuándo hay que pedir un código nuevo", () => {
    expect(codeNeedsResend({ code: "OTP_EXPIRED" })).toBe(true);
    expect(codeNeedsResend({ code: "too_many_attempts" })).toBe(true);
    expect(codeNeedsResend({ code: "INVALID_OTP" })).toBe(false);
    expect(codeNeedsResend(null)).toBe(false);
  });

  it("usa los mismos códigos que el plugin de better-auth 1.7", async () => {
    const { emailOTP } = await import("better-auth/plugins/email-otp");
    const plugin = emailOTP({ sendVerificationOTP: async () => undefined });
    expect(Object.keys(plugin.$ERROR_CODES).sort()).toEqual(
      [CODE_ERROR.invalid, CODE_ERROR.expired, CODE_ERROR.tooManyAttempts].sort(),
    );
  });
});

describe("normalizeCode / codeFromPastedText", () => {
  it("acepta espacios y guiones y códigos incompletos", () => {
    expect(normalizeCode("123456")).toBe("123456");
    expect(normalizeCode("123 456")).toBe("123456");
    expect(normalizeCode("123-456")).toBe("123456");
    expect(normalizeCode(" 12 34 56 ")).toBe("123456");
    expect(normalizeCode("123 456")).toBe("123456");
    expect(normalizeCode("123–456")).toBe("123456");
    expect(normalizeCode("12")).toBe("12");
    expect(normalizeCode("")).toBe("");
  });

  it("rechaza letras, símbolos y más de 6 cifras", () => {
    expect(normalizeCode("12a456")).toBeNull();
    expect(normalizeCode("12345x")).toBeNull();
    expect(normalizeCode("１２３４５６")).toBeNull(); // cifras de ancho completo
    expect(normalizeCode("+123456")).toBeNull();
    expect(normalizeCode("1234567")).toBeNull();
  });

  it("isCompleteCode solo acepta 6 cifras", () => {
    expect(isCompleteCode("123456")).toBe(true);
    expect(isCompleteCode("12345")).toBe(false);
    expect(isCompleteCode("12345a")).toBe(false);
  });

  it("extrae el código de un texto pegado si no hay ambigüedad", () => {
    expect(codeFromPastedText("123 456")).toBe("123456");
    expect(codeFromPastedText("Tu código es 654 321.")).toBe("654321");
    expect(codeFromPastedText("654321 es tu código de Velora")).toBe("654321");
    expect(codeFromPastedText("111111 o 222222")).toBeNull();
    expect(codeFromPastedText("hola")).toBeNull();
    expect(codeFromPastedText("1234567890")).toBeNull();
  });
});

describe("espera para reenviar el código", () => {
  it("cuenta 30 s hacia atrás y nunca da negativos", () => {
    const sent = 1_000_000;
    expect(RESEND_COOLDOWN_SECONDS).toBe(30);
    expect(cooldownRemaining(null, sent)).toBe(0);
    expect(cooldownRemaining(sent, sent)).toBe(30);
    expect(cooldownRemaining(sent, sent + 1)).toBe(30);
    expect(cooldownRemaining(sent, sent + 1_000)).toBe(29);
    expect(cooldownRemaining(sent, sent + 29_001)).toBe(1);
    expect(cooldownRemaining(sent, sent + 30_000)).toBe(0);
    expect(cooldownRemaining(sent, sent + 90_000)).toBe(0);
    // Reloj del dispositivo hacia atrás: no supera la espera máxima.
    expect(cooldownRemaining(sent, sent - 60_000)).toBe(30);
  });

  it("rotula el botón con la espera", () => {
    expect(resendLabel(12)).toBe("Reenviar código en 12 s");
    expect(resendLabel(0)).toBe("Reenviar código");
  });
});

describe("decideSignInMethods", () => {
  const none = { mailConfigured: false, demoOutbox: false, google: false, x: false };

  it("con correo configurado: código como método principal y recuperación por enlace", () => {
    expect(decideSignInMethods({ ...none, mailConfigured: true })).toEqual({
      code: true,
      demo: false,
      primary: "code",
      google: false,
      x: false,
      passwordReset: "email",
    });
  });

  it("modo demo (desarrollo sin correo): código con el panel de demo", () => {
    expect(decideSignInMethods({ ...none, demoOutbox: true })).toMatchObject({
      code: true,
      demo: true,
      primary: "code",
      passwordReset: "demo",
    });
    // Con correo real y DEMO_OUTBOX=1, el correo llega: sin panel de demo.
    expect(decideSignInMethods({ ...none, demoOutbox: true, mailConfigured: true })).toMatchObject({ demo: false, code: true });
  });

  it("sin correo ni demo: la contraseña es el método principal y no hay código ni recuperación", () => {
    expect(decideSignInMethods(none)).toEqual({
      code: false,
      demo: false,
      primary: "password",
      google: false,
      x: false,
      passwordReset: "unavailable",
    });
  });

  it("Google y X solo aparecen si sus claves existen", () => {
    expect(decideSignInMethods({ ...none, google: true })).toMatchObject({ google: true, x: false });
    expect(decideSignInMethods({ ...none, x: true, mailConfigured: true })).toMatchObject({ google: false, x: true });
    expect(hasSocialProvider(decideSignInMethods(none))).toBe(false);
    expect(hasSocialProvider(decideSignInMethods({ ...none, x: true }))).toBe(true);
  });
});

describe("extractAccessCode", () => {
  it("saca el código del asunto o del cuerpo, y nada de un correo sin código", () => {
    expect(extractAccessCode({ subject: "482913 es tu código de Velora", text: "…" })).toBe("482913");
    expect(extractAccessCode({ subject: "Tu acceso", text: "Tu código es:\n\n    120034\n" })).toBe("120034");
    expect(
      extractAccessCode({ subject: "Restablece tu contraseña de Velora", text: "Abre este enlace: http://x/restablecer?token=abc" }),
    ).toBeNull();
    expect(extractAccessCode(null)).toBeNull();
  });
});
