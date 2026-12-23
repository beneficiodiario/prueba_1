import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ownPhotoUrl } from "../types";
import { OwnAvatar, OwnPhotoProvider } from "./own-avatar";

describe("foto propia", () => {
  it("manda la que subió; si no hay, la de la cuenta con la que entra", () => {
    expect(ownPhotoUrl(3, "https://foto.test/google.jpg")).toBe("/api/profile/avatar?v=3");
    expect(ownPhotoUrl(0, null)).toBe("/api/profile/avatar?v=0");
    expect(ownPhotoUrl(null, "https://foto.test/google.jpg")).toBe("https://foto.test/google.jpg");
    expect(ownPhotoUrl(null, null)).toBeNull();
  });

  it("pinta la foto y el marco que da el menú, y las iniciales si no hay foto", () => {
    const withPhoto = renderToStaticMarkup(
      <OwnPhotoProvider frameId="oceano" src={ownPhotoUrl(7, null)}>
        <OwnAvatar name="Ana Prueba" size={64} />
      </OwnPhotoProvider>,
    );
    expect(withPhoto).toContain('src="/api/profile/avatar?v=7"');
    expect(withPhoto).toContain('data-frame="oceano"');
    expect(renderToStaticMarkup(<OwnAvatar name="Ana Prueba" size={64} />)).toContain("AP");
  });
});
