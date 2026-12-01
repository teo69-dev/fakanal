// The read-only export of the recipes (for the lifestyle app's import). It shows what the public pages of this site already show, in a fixed shape, plus the time a recipe was created (`createdAt`, which the public pages
// do not show; the importer uses it to mark the recipes that are new since its last import), and nothing else: every field is named here ON PURPOSE, so a column added to the table later (an id, an internal key) is not exported by accident.
// `schemaVersion` is at the ROOT of every answer and rises only for a change that breaks a reader; adding a field does not raise it (readers ignore what they do not know).

export const EXPORT_SCHEMA_VERSION = 1;

export type ExportListItem = {
  slug: string;
  name: string;
  category: string | null;
  servings: number | null;
  totalMinutes: number | null;
  createdAt: string;
};

export type ExportList = { schemaVersion: typeof EXPORT_SCHEMA_VERSION; items: ExportListItem[]; page: number; hasMore: boolean };

export type ExportRecipe = {
  slug: string;
  name: string;
  servings: number | null;
  totalMinutes: number | null;
  category: string | null;
  description: string;
  sourceUrl: string | null;
  imageUrl: string | null;
  createdAt: string;
  ingredients: { position: number; amount: string | null; name: string }[];
};

export type ExportRecipeResponse = { schemaVersion: typeof EXPORT_SCHEMA_VERSION; recipe: ExportRecipe };

type ListSource = Omit<ExportListItem, "createdAt"> & { createdAt: Date } & Record<string, unknown>;
type DetailSource = Omit<ExportRecipe, "createdAt" | "ingredients"> & { createdAt: Date; ingredients: { amount: string | null; name: string }[] } & Record<string, unknown>;

export function toExportListItem(r: ListSource): ExportListItem {
  return { slug: r.slug, name: r.name, category: r.category, servings: r.servings, totalMinutes: r.totalMinutes, createdAt: r.createdAt.toISOString() };
}

export function toExportRecipe(r: DetailSource): ExportRecipeResponse {
  return {
    schemaVersion: EXPORT_SCHEMA_VERSION,
    recipe: {
      slug: r.slug,
      name: r.name,
      servings: r.servings,
      totalMinutes: r.totalMinutes,
      category: r.category,
      description: r.description,
      sourceUrl: r.sourceUrl,
      imageUrl: r.imageUrl,
      createdAt: r.createdAt.toISOString(),
      ingredients: r.ingredients.map((i, position) => ({ position, amount: i.amount, name: i.name })),
    },
  };
}
