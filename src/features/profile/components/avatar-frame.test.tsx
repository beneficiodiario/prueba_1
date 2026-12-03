import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FRAMES } from "../catalog";
import { AvatarFrame } from "./avatar-frame";
import { ANIMATED_FRAMES, frameArt } from "./frame-art";

describe("AvatarFrame", () => {
  it.each(FRAMES.map((f) => [f.id, f.name] as const))("dibuja el marco %s a 32 y 160 px", (id, name) => {
    for (const size of [32, 160]) {
      const html = renderToStaticMarkup(<AvatarFrame frameId={id} size={size} name="Ana Prueba" />);
      expect(html).toContain(`data-frame="${id}"`);
      expect(html).toContain("AP"); // iniciales sin foto
      if (id === "ninguno") {
        expect(html).not.toContain("<svg");
        expect(html).toContain('aria-label="Foto de Ana Prueba"');
      } else {
        expect(html).toContain('viewBox="0 0 100 100"');
        expect(html).toContain(`aria-label="Foto de Ana Prueba, marco ${name}"`);
        // Sin NaN ni coordenadas rotas.
        expect(html).not.toMatch(/NaN|undefined|Infinity/);
      }
    }
  });

  it("cada marco tiene un dibujo propio (no repite el de otro)", () => {
    const drawings = FRAMES.filter((f) => f.id !== "ninguno").map((f) =>
      renderToStaticMarkup(<svg>{frameArt(f.id, { uid: "t", detail: true })}</svg>),
    );
    expect(new Set(drawings).size).toBe(drawings.length);
  });

  it("los ids de degradados son únicos por instancia", () => {
    const html = renderToStaticMarkup(
      <div>
        <AvatarFrame frameId="cian" size={64} name="A" />
        <AvatarFrame frameId="cian" size={64} name="B" />
      </div>,
    );
    const ids = [...html.matchAll(/<linearGradient id="([^"]+)"/g)].map((m) => m[1]);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
  });

  it("con foto pinta la imagen y, si es decorativo, se oculta al lector", () => {
    const html = renderToStaticMarkup(<AvatarFrame frameId="navidad" size={32} name="Ana" src="/api/profile/avatar?v=3" decorative />);
    expect(html).toContain('src="/api/profile/avatar?v=3"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain('role="img"');
  });

  it("solo animan los marcos previstos y respetan reducir movimiento", () => {
    for (const id of ANIMATED_FRAMES) {
      const html = renderToStaticMarkup(<AvatarFrame frameId={id} size={160} name="Ana" />);
      expect(html).toContain("prefers-reduced-motion: no-preference");
    }
    expect(renderToStaticMarkup(<AvatarFrame frameId="cian" size={160} name="Ana" />)).not.toContain("<style");
  });
});
