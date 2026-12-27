import { describe, expect, it } from "vitest";
import { cleanName, hostOf, isSafeRedirect, kindOf, knownAssistant } from "./clients";

describe("dirección de retorno de un programa", () => {
  it("admite https, el propio ordenador y el esquema de una aplicación", () => {
    for (const uri of ["https://claude.ai/api/mcp/auth_callback", "http://localhost:3118/callback", "http://127.0.0.1:9/cb", "http://[::1]:9/cb", "cursor://anysphere.cursor-mcp/oauth", "com.example.app:/oauth", "com.example.mi-app://vuelta"]) {
      expect(isSafeRedirect(uri), uri).toBe(true);
    }
  });

  it("rechaza lo que el navegador ejecutaría, lo que va sin cifrar y lo que esconde el dominio", () => {
    for (const uri of [
      "javascript:alert(1)",
      "JavaScript:alert(1)",
      "data:text/html,<script>1</script>",
      "vbscript:x",
      "file:///etc/hosts",
      "blob:https://velora.example.test/1",
      "http://ejemplo.example.test/cb",
      "http://localhost.example.test/cb",
      "https://claude.ai@ejemplo.example.test/cb",
      "/app",
      "",
    ]) {
      expect(isSafeRedirect(uri), uri).toBe(false);
    }
  });
});

describe("esquemas que no son de una aplicación", () => {
  it("rechaza los que abren una web cualquiera en otro navegador, que parecería un programa del dispositivo", () => {
    for (const uri of [
      "x-safari-https://malo.example.test/cb",
      "googlechrome://malo.example.test/cb",
      "googlechromes://malo.example.test/cb",
      "microsoft-edge:https://malo.example.test/cb",
      "microsoft-edge-https://malo.example.test/cb",
      "firefox://open-url?url=https://malo.example.test/cb",
      "intent://malo.example.test/cb#Intent;scheme=https;end",
      "web+x://malo.example.test/cb",
      "com.example.:/cb",
    ]) {
      expect(isSafeRedirect(uri), uri).toBe(false);
    }
  });
});

describe("quién dice ser", () => {
  it("solo reconoce por su dominio exacto a los asistentes conocidos", () => {
    expect(knownAssistant("claude.ai")).toEqual({ product: "Claude", company: "Anthropic" });
    expect(knownAssistant("chatgpt.com")).toEqual({ product: "ChatGPT", company: "OpenAI" });
    for (const host of ["claude.ai.example.test", "xclaude.ai", "www.claude.ai", "constructor", "__proto__"]) expect(knownAssistant(host), host).toBeNull();
    expect(kindOf(hostOf("https://claude.ai/x"))).toBe("known");
    // Otro puerto es otro programa.
    expect(kindOf(hostOf("https://claude.ai:8443/x"))).toBe("unknown");
    expect(kindOf(hostOf("http://127.0.0.1:4000/x"))).toBe("local");
    expect(kindOf(hostOf("cursor://x/y"))).toBe("local");
  });

  it("limpia el nombre que da: sin saltos, sin caracteres invisibles y con tope", () => {
    expect(cleanName("  Mi\nasistente\u202e\u200b  ", "x")).toBe("Mi asistente");
    expect(cleanName("\u0000\u200b", "ejemplo.test")).toBe("ejemplo.test");
    expect(cleanName(null, "ejemplo.test")).toBe("ejemplo.test");
    expect(Array.from(cleanName("🙂".repeat(100), "x"))).toHaveLength(60);
  });
});
