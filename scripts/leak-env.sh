# Dummy-Zugangsdaten für den Leck-Test (src/server/leak.leak.test.ts). Build und Test müssen dieselben Werte sehen.
export PLEX_TOKEN=DUMMYplextoken7f3a91c2
export TAUTULLI_KEY=DUMMYtautullikey9c1d44e8
export FOYER_SESSION_SECRET=DUMMYsessionsecret2b8e5f60a7d3c1e94b
export PLEX_URL=http://127.0.0.1:9
export TAUTULLI_URL=http://127.0.0.1:9
# Kuma ist öffentlich (Link zur Statusseite für Angemeldete), daher ein eigener Wert: ausgeloggt darf er nirgends stehen
export KUMA_URL=http://127.0.0.1:8
export KUMA_SLUG=dummy
# Seerr ist optional; eingerichtet gehört der Schlüssel zu den Werten, die nirgends stehen dürfen (der Link für Nutzer nur für Angemeldete)
export SEERR_URL=http://127.0.0.1:7
export SEERR_KEY=DUMMYseerrkey5d2a80b3e1f7
# Nur Vorgaben für den Build. Der Test setzt Origin, Schein-plex.tv und Cache je gestarteter Instanz.
export FOYER_PUBLIC_URL=http://127.0.0.1
export PLEX_TV_URL=http://127.0.0.1:9
export PLEX_MACHINE_ID=dummymachine
# Keine foyer.yaml einer Entwicklungsumgebung: der Test erwartet die Standards
export FOYER_CONFIG=/nonexistent/foyer.yaml
