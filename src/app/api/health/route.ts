/** Lebenszeichen für Docker-Healthcheck und Uptime Kuma. Bewusst ohne Konfiguration, Quellen und Daten. */
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ status: "ok" }, { headers: { "cache-control": "no-store" } });
}
