import { describe, expect, it } from "vitest";
import { buttonClasses } from "./button";

describe("buttonClasses", () => {
  it("el fantasma destructivo lleva un solo color de texto (con dos, ganaba el gris)", () => {
    const colors = buttonClasses({ variant: "ghost-danger" }).split(" ").filter((c) => /^text-(fg|danger)/.test(c));
    expect(colors).toEqual(["text-danger-fg"]);
  });
});
