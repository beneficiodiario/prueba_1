import { beforeAll, describe, expect, it } from "vitest";
import { setupTestDb } from "@/test/db";
import { SHARE_IMAGE_CACHE_CONTROL } from "../components/og-cards";

const profileOg = (await import("@/app/u/[handle]/opengraph-image")).default;
const profileTwitter = (await import("@/app/u/[handle]/twitter-image")).default;
const inviteOg = (await import("@/app/r/[code]/opengraph-image")).default;

beforeAll(async () => {
  await setupTestDb();
});

describe("imágenes para compartir: caché en la CDN", () => {
  it("perfil (existente o no) e invitación salen con 60 s de caché compartida y ninguna en el navegador", async () => {
    expect(SHARE_IMAGE_CACHE_CONTROL).toBe("public, max-age=0, s-maxage=60");
    const responses = await Promise.all([
      profileOg({ params: Promise.resolve({ handle: "nadie-aqui" }) }),
      profileTwitter({ params: Promise.resolve({ handle: "nadie-aqui" }) }),
      inviteOg({ params: Promise.resolve({ code: "zzzzzzzz" }) }),
    ]);
    for (const res of responses) {
      expect(res.headers.get("Cache-Control")).toBe(SHARE_IMAGE_CACHE_CONTROL);
      expect(res.headers.get("Content-Type")).toBe("image/png");
      await res.body?.cancel();
    }
  });
});
