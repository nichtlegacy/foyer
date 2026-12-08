#!/usr/bin/env bash
# Baut die Landingpage nach _site/ (GitHub Pages, foyer.nichtlegacy.com).
#
#   scripts/build-pages.sh            # _site/ bauen
#   scripts/build-pages.sh --serve    # bauen, dann auf 0.0.0.0:8000 ausliefern (Port als zweites Argument)
#
# Die Screenshots der Vorschau kommen aus docs/screenshots/ und liegen nicht in landing/,
# NOTICE (Credits und Lizenzen) wird als NOTICE.txt mitveröffentlicht.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="$ROOT/_site"
DOMAIN="https://foyer.nichtlegacy.com"

VERSION="$(sed -n 's/^  "version": "\([^"]*\)".*/\1/p' "$ROOT/package.json" | head -n 1)"
[ -n "$VERSION" ] || { echo "keine version in package.json" >&2; exit 1; }
BUILD_DATE="$(date -u +%Y-%m-%dT%H:%M:%S+00:00)"

rm -rf "$OUT"
cp -R "$ROOT/landing" "$OUT"
mkdir "$OUT/screenshots"
cp "$ROOT"/docs/screenshots/*.webp "$OUT/screenshots/"
cp "$ROOT/NOTICE" "$OUT/NOTICE.txt"
[ -s "$OUT/NOTICE.txt" ] || { echo "NOTICE fehlt oder ist leer" >&2; exit 1; }

# sed -i.bak läuft auf GNU und BSD (macOS)
pages=("$OUT/index.html" "$OUT/404.html" "$OUT/sitemap.xml")
sed -i.bak -e "s/__VERSION__/$VERSION/g" -e "s|__BUILD_DATE__|$BUILD_DATE|g" "${pages[@]}"
rm -f "$OUT"/*.bak

# Ein übrig gebliebener Platzhalter ginge sonst live.
if grep -q "__[A-Z_]*__" "${pages[@]}"; then
  echo "Platzhalter in _site übrig geblieben" >&2
  grep -n "__[A-Z_]*__" "${pages[@]}" >&2
  exit 1
fi

# JSON-LD muss nach dem Ersetzen gültiges JSON sein.
python3 - "$OUT/index.html" <<'PY'
import json, re, sys
html = open(sys.argv[1], encoding="utf-8").read()
blocks = re.findall(r'<script type="application/ld\+json">(.*?)</script>', html, re.S)
if not blocks:
    sys.exit("kein JSON-LD in index.html")
for b in blocks:
    json.loads(b)
PY

# Eine verwiesene, aber fehlende Datei wäre live ein 404. Geprüft werden
#  - lokale src/href in HTML,
#  - url(...) in app.css,
#  - absolute Adressen der eigenen Domain in HTML, JSON-LD, robots.txt und sitemap.xml.
# Externe Adressen und Anker zählen nicht; Query und Fragment werden abgetrennt.
missing=0
check() {
  local path="${1%%#*}"
  path="${path%%\?*}"
  path="${path#/}"
  case "$path" in "" | */) path="${path}index.html" ;; esac
  [ -f "$OUT/$path" ] || { echo "verwiesen, aber nicht vorhanden: $1" >&2; missing=1; }
}
while read -r ref; do
  check "$ref"
done < <(grep -ho '\(src\|href\)="[^"]*"' "$OUT/index.html" "$OUT/404.html" | sed 's/^[a-z]*="//; s/"$//' | grep -v '^\(https\?:\|#\|mailto:\)' | sort -u)
while read -r ref; do
  check "$ref"
done < <(grep -o 'url([^)]*)' "$OUT/app.css" | sed "s/^url(//; s/)\$//; s/[\"']//g" | grep -v '^data:' | sort -u)
while read -r ref; do
  check "${ref#"$DOMAIN"}"
done < <(grep -ho "$DOMAIN/[^\"'<[:space:]]*" "$OUT/index.html" "$OUT/404.html" "$OUT/robots.txt" "$OUT/sitemap.xml" | sort -u)
[ "$missing" -eq 0 ] || exit 1

echo "_site gebaut, Version $VERSION ($(du -sh "$OUT" | cut -f1))"

if [ "${1:-}" = "--serve" ]; then
  port="${2:-8000}"
  echo "läuft auf http://0.0.0.0:$port"
  cd "$OUT"
  exec python3 -m http.server "$port" --bind 0.0.0.0
fi
