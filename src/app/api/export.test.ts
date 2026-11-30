import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fixture from "@/test/export-fixture.json";

// The routes read through src/lib/queries.ts; here it is a stand-in, so no database is needed. What the routes ADD (the token, the shape, the limits) is what is tested.
const q = vi.hoisted(() => ({
  listRecipes: vi.fn(),
  getRecipe: vi.fn(),
}));

vi.mock("@/lib/queries", () => ({ PAGE_SIZE: 24, MAX_QUERY_LENGTH: 100, listRecipes: q.listRecipes, getRecipe: q.getRecipe }));

import { GET as getRecipeRoute } from "./export/recipes/[slug]/route";
import { GET as listRoute } from "./export/recipes/route";

// fake value, only for these tests
const TOKEN = "export-token-export-token-export-token-0123";
const HOST = "fakanal.test";
const saved = { ...process.env };

const r1 = fixture.recipe.recipe;

// a row as the database read gives it: MORE than the export may show (an id, the search key, an internal flag)
const row = {
  id: "7b1f0f66-6f2a-4c3e-9d57-2a0c9b9f1a11",
  nameSearch: "turos csusza",
  internalNote: "must not leave",
  slug: r1.slug,
  name: r1.name,
  servings: r1.servings,
  totalMinutes: r1.totalMinutes,
  category: r1.category,
  description: r1.description,
  imageUrl: r1.imageUrl,
  sourceUrl: r1.sourceUrl,
  createdAt: new Date(r1.createdAt),
  ingredients: r1.ingredients.map((i) => ({ amount: i.amount, name: i.name })),
};

// the list as the database read gives it (with an id, the search key and a picture, which the export does not show)
const listRows = fixture.list.items.map((i) => ({ ...i, id: "x", imageUrl: "https://example.com/x.jpg", nameSearch: "x", createdAt: new Date(i.createdAt) }));

beforeEach(() => {
  process.env.RECIPE_EXPORT_TOKEN = TOKEN;
  q.listRecipes.mockReset();
  q.getRecipe.mockReset();
  q.listRecipes.mockResolvedValue({ items: listRows, total: 2 });
  q.getRecipe.mockResolvedValue(row);
});

afterEach(() => {
  process.env = { ...saved };
});

const req = (path: string, headers: Record<string, string> = { authorization: `Bearer ${TOKEN}` }) => new Request(`https://${HOST}${path}`, { headers: { host: HOST, ...headers } });
const detail = (slug: string, r: Request) => getRecipeRoute(r, { params: Promise.resolve({ slug }) });

describe("the token (no cookie, no address token, fail closed)", () => {
  it("answers 503 when the server has no token or a weak one, even for a request that sends one", async () => {
    delete process.env.RECIPE_EXPORT_TOKEN;
    expect((await listRoute(req("/api/export/recipes"))).status).toBe(503);
    process.env.RECIPE_EXPORT_TOKEN = "short";
    expect((await listRoute(req("/api/export/recipes", { authorization: "Bearer short" }))).status).toBe(503);
    expect((await detail("a", req("/api/export/recipes/a", { authorization: "Bearer short" }))).status).toBe(503);
    expect(q.listRecipes).not.toHaveBeenCalled();
  });

  it("answers 401 for no header, a wrong token, another scheme, a malformed header, a token in the address, a session cookie", async () => {
    const cases: Record<string, string>[] = [{}, { authorization: "Bearer wrong" }, { authorization: `Basic ${TOKEN}` }, { authorization: TOKEN }, { authorization: `Bearer ${TOKEN} extra` }, { authorization: `bearer ${TOKEN}x` }, { authorization: "Bearer " }, { cookie: "rk_session=anything" }];

    for (const headers of cases) {
      const r = await listRoute(req("/api/export/recipes", headers));

      expect(r.status, JSON.stringify(headers)).toBe(401);
      expect(r.headers.get("www-authenticate")).toBe("Bearer");
      expect((await detail(r1.slug, req(`/api/export/recipes/${r1.slug}`, headers))).status).toBe(401);
    }
    expect((await listRoute(req(`/api/export/recipes?token=${TOKEN}`, {}))).status).toBe(401); // a token in the address is not read (it would end up in logs)
    expect(q.listRecipes).not.toHaveBeenCalled();
    expect(q.getRecipe).not.toHaveBeenCalled();
  });

  it("lets the right token through, and sets no cookie and no CORS header, and is never cached", async () => {
    const r = await listRoute(req("/api/export/recipes"));

    expect(r.status).toBe(200);
    expect(r.headers.get("set-cookie")).toBeNull();
    expect(r.headers.get("access-control-allow-origin")).toBeNull();
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.headers.get("content-type")).toContain("application/json");
  });
});

describe("the list", () => {
  it("is the fixture the lifestyle app tests against, field for field, and has nothing more", async () => {
    expect(await (await listRoute(req("/api/export/recipes"))).json()).toEqual(fixture.list);
  });

  it("says whether another page follows, and gives out no total and no page size (the page size is fixed at 24 and cannot be set from outside)", async () => {
    const ask = async (page: number, total: number) => {
      q.listRecipes.mockResolvedValue({ items: listRows, total });
      return (await (await listRoute(req(`/api/export/recipes?page=${page}`))).json()) as Record<string, unknown>;
    };

    expect((await ask(1, 24)).hasMore).toBe(false);
    expect((await ask(1, 25)).hasMore).toBe(true);
    expect((await ask(2, 25)).hasMore).toBe(false);
    expect((await ask(2, 49)).hasMore).toBe(true);
    expect((await ask(3, 49)).hasMore).toBe(false);
    const body = await ask(1, 25);

    expect(Object.keys(body).sort()).toEqual(["hasMore", "items", "page", "schemaVersion"]);
    await listRoute(req("/api/export/recipes?pageSize=1000&limit=5&size=3"));
    expect(q.listRecipes).toHaveBeenLastCalledWith("", 1); // nothing but the word and the page reaches the query
  });

  it("puts schemaVersion 1 at the root, and not inside a recipe", async () => {
    const list = (await (await listRoute(req("/api/export/recipes"))).json()) as { schemaVersion: number; items: Record<string, unknown>[] };
    const one = (await (await detail(r1.slug, req(`/api/export/recipes/${r1.slug}`))).json()) as { schemaVersion: number; recipe: Record<string, unknown> };

    expect(list.schemaVersion).toBe(1);
    expect(one.schemaVersion).toBe(1);
    expect(one.recipe).not.toHaveProperty("schemaVersion");
    expect(list.items[0]).not.toHaveProperty("schemaVersion");
  });

  it("passes the search word and the page, and refuses a long word or a bad page", async () => {
    await listRoute(req("/api/export/recipes?q=turos&page=3"));
    expect(q.listRecipes).toHaveBeenCalledWith("turos", 3);
    await listRoute(req("/api/export/recipes"));
    expect(q.listRecipes).toHaveBeenLastCalledWith("", 1);
    expect((await listRoute(req(`/api/export/recipes?q=${"a".repeat(101)}`))).status).toBe(400);
    expect((await listRoute(req(`/api/export/recipes?q=${"a".repeat(100)}`))).status).toBe(200);
    for (const page of ["0", "-1", "1.5", "abc", "", "10001", "123456", "1e3"]) expect((await listRoute(req(`/api/export/recipes?page=${page}`))).status, page).toBe(400);
    expect((await listRoute(req("/api/export/recipes?page=10000"))).status).toBe(200);
  });
});

describe("one recipe", () => {
  it("is the fixture the lifestyle app tests against, field for field: an id, the search key and an internal field do not leave", async () => {
    const body = (await (await detail(r1.slug, req(`/api/export/recipes/${r1.slug}`))).json()) as { recipe: Record<string, unknown> };

    expect(body).toEqual(fixture.recipe);
    expect(Object.keys(body.recipe).sort()).toEqual(Object.keys(r1).sort());
    expect(JSON.stringify(body)).not.toContain("must not leave");
    expect(JSON.stringify(body)).not.toContain(row.id);
    expect(JSON.stringify(body)).not.toContain("nameSearch");
  });

  it("is 404 for a slug that cannot exist (the database is not asked) and for one that does not", async () => {
    for (const slug of ["Nagy", "a b", "../x", "x".repeat(81), "ő"]) {
      expect((await detail(slug, req("/api/export/recipes/x"))).status, slug).toBe(404);
    }
    expect(q.getRecipe).not.toHaveBeenCalled();
    q.getRecipe.mockResolvedValue(null);
    expect((await detail("nincs-ilyen", req("/api/export/recipes/nincs-ilyen"))).status).toBe(404);
  });

  it("keeps the order of the ingredients and an amount that is null, and does not change a word of the text", async () => {
    const r = ((await (await detail(r1.slug, req("/api/export/recipes/x"))).json()) as { recipe: { ingredients: { position: number; amount: string | null; name: string }[]; description: string } }).recipe;

    expect(r.ingredients.map((i) => i.position)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(r.ingredients[4]).toEqual({ position: 4, amount: null, name: "só ízlés szerint" });
    expect(r.ingredients[2]?.amount).toBe("2-3 ek");
    expect(r.description).toBe(r1.description);
  });
});

describe("only reading", () => {
  it("exports no other method than GET", async () => {
    const mod = await import("./export/recipes/route");
    const one = await import("./export/recipes/[slug]/route");

    for (const m of ["POST", "PUT", "PATCH", "DELETE"]) {
      expect((mod as Record<string, unknown>)[m], m).toBeUndefined();
      expect((one as Record<string, unknown>)[m], m).toBeUndefined();
    }
  });
});
