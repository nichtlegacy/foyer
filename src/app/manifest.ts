import type { MetadataRoute } from "next";
import { site } from "@/lib/seo";
import { sprache } from "@/server/sprache";

/** Liest foyer.yaml: nicht beim Build festschreiben */
export const dynamic = "force-dynamic";

/** Zum Startbildschirm hinzufügen: eigenes Fenster, dunkel wie die Seite */
export default function manifest(): MetadataRoute.Manifest {
  const { name, beschreibung } = site();
  return {
    name,
    short_name: name,
    description: beschreibung,
    lang: sprache().locale,
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#121212",
    theme_color: "#121212",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
