import { toExportRecipe } from "@/lib/export";
import { checkExportToken } from "@/lib/export-auth";
import { json } from "@/lib/http";
import { getRecipe } from "@/lib/queries";
import { validSlug } from "@/lib/slug";

export const dynamic = "force-dynamic";

/** One recipe for the import (read only, behind the export token): what the recipe page shows, in a fixed shape. */
export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }): Promise<Response> {
  const check = checkExportToken(request);
  if (check === "not_configured") return json({ error: "not_configured" }, 503);
  if (check !== "ok") return json({ error: "unauthorized" }, 401, { "www-authenticate": "Bearer" });

  const { slug } = await params;
  if (!validSlug(slug)) return json({ error: "not_found" }, 404);
  const recipe = await getRecipe(slug);
  if (!recipe) return json({ error: "not_found" }, 404);

  return json(toExportRecipe(recipe), 200);
}
