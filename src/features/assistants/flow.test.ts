import { beforeAll, describe, expect, it, vi } from "vitest";
import { connect, signUpPerson } from "@/test/assistants";
import { setupTestDb } from "@/test/db";

vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

beforeAll(setupTestDb);

describe("conectar un asistente", () => {
  it("recorre la autorización completa con el cliente oficial", async () => {
    const person = await signUpPerson();
    const { client, provider } = await connect(person, ["summary:read"]);
    expect(provider.saved?.refresh_token).toBeTruthy();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toContain("get_overview");
    const result = await client.callTool({ name: "get_overview", arguments: {} });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ netWorth: { amount: 0, currency: "EUR" } });
  });
});
