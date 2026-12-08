import { bildFuerAnfrage } from "@/server/bilder";

/** /img/<ratingKey>/<poster|art>?w=<150|300|600|1280|1920>, siehe docs/architecture.md → Images */
export async function GET(request: Request, ctx: { params: Promise<{ ratingKey: string; art: string }> }) {
  const { ratingKey, art } = await ctx.params;
  return bildFuerAnfrage(request, ratingKey, art);
}
