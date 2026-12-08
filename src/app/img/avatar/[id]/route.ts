import { avatarFuerAnfrage } from "@/server/bilder";

/** Eigenes Profilbild der angemeldeten Person, über den Server statt einer plex.tv-Adresse im HTML */
export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  return avatarFuerAnfrage(request, (await ctx.params).id);
}
