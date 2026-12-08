import { wunschbildFuerAnfrage } from "@/server/bilder";

/** /wunschbild/<datei>: Poster eines Wunsches aus Seerr, siehe src/server/bilder.ts */
export async function GET(request: Request, ctx: { params: Promise<{ datei: string }> }) {
  return wunschbildFuerAnfrage(request, (await ctx.params).datei);
}
