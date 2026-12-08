import { readFileSync } from "node:fs";
import createMDX from "@next/mdx";
import type { NextConfig } from "next";

// Version aus package.json für src/server/version.ts (das Standalone-Image bringt package.json nicht verlässlich mit)
const { version } = JSON.parse(readFileSync("./package.json", "utf8")) as { version: string };

const nextConfig: NextConfig = {
  env: { FOYER_VERSION: version },
  // Standalone-Server für das Docker-Image
  output: "standalone",
  poweredByHeader: false,
  pageExtensions: ["ts", "tsx", "md", "mdx"],
  // Dev-Server per LAN-IP aufrufen (Plex-Login braucht eine erreichbare Adresse): FOYER_DEV_ORIGINS=192.168.1.10,…
  allowedDevOrigins: ["127.0.0.1", ...(process.env.FOYER_DEV_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean)],
  headers: async () => [
    // Nichts indexieren, auch Bilder und Dateien, die kein HTML sind
    { source: "/:path*", headers: [{ key: "x-robots-tag", value: "noindex, nofollow, noarchive, noimageindex, noai, noimageai" }] },
    // Auch statische Inhaltsbilder nach Abmelden neu autorisieren; keine öffentlichen oder frischen Browser-Caches.
    ...["/anleitungen/:path*", "/hilfe/:slug/:datei", "/marken/:path*", "/onboarding/:path*", "/icon-192.png", "/icon-512.png", "/icon-maskable-512.png"].map((source) => ({
      source,
      headers: [{ key: "cache-control", value: "private, no-cache" }],
    })),
  ],
};

export default createMDX({})(nextConfig);
