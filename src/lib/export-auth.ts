import { passwordMatches } from "./auth";
import { exportToken } from "./env";

export type ExportCheck = "ok" | "unauthorized" | "not_configured";

/**
 * For the export routes: the request must carry `Authorization: Bearer <token>` with the token of RECIPE_EXPORT_TOKEN. There is no cookie and no other way in
 * (a token in the address would end up in logs, so it is not read from there). A missing or too weak token on the server fails CLOSED (503), it never lets a request through.
 * The comparison goes through the SHA-256 digests (the same time for any lengths).
 */
export function checkExportToken(request: Request): ExportCheck {
  const expected = exportToken();
  if (!expected) return "not_configured";
  const header = request.headers.get("authorization");
  const match = header ? /^Bearer ([^\s]{1,512})$/.exec(header) : null;
  if (!match) return "unauthorized";
  return passwordMatches(match[1] as string, expected) ? "ok" : "unauthorized";
}
