import type { MetadataRoute } from "next";

/**
 * Nichts indexieren, KI-Crawler ausdrücklich gesperrt (Training, Suche und Agenten).
 * Die Sitemap ist leer und nur mit Sitzung erreichbar.
 * Discordbot hält sich an robots.txt und braucht Zugriff für die Link-Vorschau; ausgeloggt sieht er nur /login.
 */
const KI = [
  "GPTBot", "ChatGPT-User", "OAI-SearchBot", "ClaudeBot", "Claude-User", "Claude-SearchBot", "anthropic-ai",
  "Google-Extended", "GoogleOther", "Applebot-Extended", "CCBot", "PerplexityBot", "Perplexity-User", "Meta-ExternalAgent",
  "Meta-ExternalFetcher", "FacebookBot", "Bytespider", "Amazonbot", "cohere-ai", "cohere-training-data-crawler",
  "Diffbot", "ImagesiftBot", "Omgilibot", "Timpibot", "YouBot", "MistralAI-User", "DuckAssistBot", "AI2Bot",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: KI, disallow: "/" },
      { userAgent: "Discordbot", allow: "/" },
      { userAgent: "*", disallow: "/" },
    ],
  };
}
