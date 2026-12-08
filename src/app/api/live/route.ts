import { NextResponse } from "next/server";
import { KEIN_CACHE } from "@/server/auth-hilfe";
import { live } from "@/server/live";
import { getSession } from "@/server/session";

/** Startseite: laufende Streams zum Nachladen (alle 30 s). Nur angemeldet, ohne Namen, siehe src/server/live.ts. */
export async function GET() {
  const s = await getSession();
  if (!s) return NextResponse.json({ fehler: "nicht angemeldet" }, { status: 401, headers: KEIN_CACHE });
  return NextResponse.json(await live(s), { headers: KEIN_CACHE });
}
