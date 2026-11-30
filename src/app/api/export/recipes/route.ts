import { checkExportToken } from "@/lib/export-auth";
import { EXPORT_SCHEMA_VERSION, toExportListItem } from "@/lib/export";
import { json } from "@/lib/http";
import { listRecipes, MAX_QUERY_LENGTH, PAGE_SIZE } from "@/lib/queries";

export const dynamic = "force-dynamic";

const MAX_PAGE = 10000;

/** The list of recipes for the import (read only, behind the export token): the newest first, 24 to a page (not changeable from outside), the same name search as the site. */
export async function GET(request: Request): Promise<Response> {
  const check = checkExportToken(request);
  if (check === "not_configured") return json({ error: "not_configured" }, 503);
  if (check !== "ok") return json({ error: "unauthorized" }, 401, { "www-authenticate": "Bearer" });

  const params = new URL(request.url).searchParams;
  const q = params.get("q") ?? "";
  if (q.length > MAX_QUERY_LENGTH) return json({ error: "bad_request", fields: ["q"] }, 400);
  const rawPage = params.get("page");
  const page = rawPage === null ? 1 : /^\d{1,5}$/.test(rawPage) ? Number(rawPage) : 0;
  if (page < 1 || page > MAX_PAGE) return json({ error: "bad_request", fields: ["page"] }, 400);

  const { items, total } = await listRecipes(q, page);
  // no total is given out: the reader only needs to know whether another page follows
  return json({ schemaVersion: EXPORT_SCHEMA_VERSION, items: items.map(toExportListItem), page, hasMore: page * PAGE_SIZE < total }, 200);
}
