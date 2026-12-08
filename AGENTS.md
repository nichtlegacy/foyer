<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Foyer

Self-hostable onboarding and wiki for everyone you share your Plex server with. The interface is German (more languages prepared), the README and all repository documents are English. Architecture: `docs/architecture.md`, pages: `docs/pages.md`, onboarding: `docs/onboarding.md`, statistics: `docs/statistics.md`, content contract: `docs/content.md`, security and sign-in: `docs/security-design.md`. Design: `DESIGN.md` (binding, read it before any work on the interface).

## Structure

- Next.js 16 (App Router, TypeScript, MDX via `@next/mdx`). No Tailwind: tokens and building blocks live in `src/app/globals.css`.
- Pages in `src/app/`, building blocks in `src/components/`, pure logic in `src/lib/`, everything with credentials only in `src/server/` (`server-only`).
- Content: `src/content/<language>/anleitungen/<slug>.mdx` (devices from `src/lib/geraete.ts`), `src/content/<language>/hilfe/<slug>.mdx` (directory `src/content/hilfe.ts`, texts per language in `src/content/<language>/hilfe.ts`), today only `de`. UI texts in `src/i18n/de.ts` (the contract for further languages), guide: `docs/translations.md`. Images in `public/anleitungen/<slug>/` and `public/hilfe/<slug>/`.
- All pages render dynamically (CSP with a nonce in `src/proxy.ts`). MDX is compiled at build time.
- Required sources: Plex and Tautulli. Optional: Seerr, Uptime Kuma (each only complete: URL and key, or slug).
- Configuration: credentials in the environment (`src/server/config.ts`, `.env.example`), everything visible in `foyer.yaml` (`src/server/instanz.ts`, template `foyer.example.yaml`, contract in `docs/configuration.md`). The display name comes from the instance; client components get it through `useInstanz()` (`src/components/instanz-kontext.tsx`).

## Guardrails

- Foyer is accessible only with a valid session; signed out, only `/login` exists, without page shell or search index. Public exceptions only explicitly in `src/proxy.ts` and `docs/security-design.md`; `public/`, RSC and prefetch stay protected as well.
- Secrets only from the environment, never in the repo, URLs, HTML, logs or client bundle. Plex and Tautulli images only through the own image proxy.
- No reference to a specific server: names, domains, library IDs and services come from the configuration, never hard-coded.
- No real data in test data, screenshots or documentation (no real title posters, users, server IDs, IPs).
- Interface texts follow `docs/content.md` → Language.
- Interface per `DESIGN.md`: tokens instead of hex values, existing building blocks instead of new variants, respect the "Never" list. If a rule changes, adjust `DESIGN.md` in the same commit.
- Repository documents are English; the interface and its content stay German. Code comments and commit messages are German; match that in code you touch.

## Development

- Node 24, `npm`.
- Dev server: `npm run dev` (port 3310, binds 0.0.0.0). With real sources, set the variables from `.env.example`; sign-in through Plex works only via an address that plex.tv can redirect to (LAN IP, not `127.0.0.1`).
- Test data (`FOYER_DATA=fixtures`, always admin, no sources needed) only for tests, the leak test and development without sign-in.
- Check before every commit: `npm run check` (lint, types, Vitest, build, leak test).

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
