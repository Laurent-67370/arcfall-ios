#!/usr/bin/env bash
# Copie la version web d'Arcfall (dépôt Laurent-67370/arcfall) dans www/, avec son numéro de version,
# puis la synchronise dans le projet iOS. Usage : bash scripts/sync-web.sh [branche|tag|commit]
set -euo pipefail
REF="${1:-main}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
# Tout l'historique est nécessaire : version = 1.<nombre de commits>, comme sur le web et Android.
git clone --quiet --filter=blob:none https://github.com/Laurent-67370/arcfall "$TMP/web"
git -C "$TMP/web" checkout --quiet "$REF"
VERSION="1.$(git -C "$TMP/web" rev-list --count HEAD)"
rm -rf "$ROOT/www"; mkdir -p "$ROOT/www/web"
cp "$TMP/web/index.html" "$TMP/web/game.js" "$ROOT/www/"
cp "$TMP/web/web/"icon-*.png "$ROOT/www/web/"
python3 - "$ROOT/www/index.html" "$VERSION" <<'PY'
import sys
path, version = sys.argv[1:]
s = open(path, encoding="utf-8").read()
def once(old, new):
    global s
    if s.count(old) != 1:
        sys.exit(f"index.html a changé, à revoir : {old}")
    s = s.replace(old, new)
once('name="version" content="dev"', f'name="version" content="{version}"')
once('<link rel="manifest" href="web/manifest.webmanifest">\n', '')
# L'application est déjà en plein écran : le jeu ne doit pas proposer l'ajout à l'écran d'accueil de Safari.
once('<script src="game.js"></script>',
     "<script>Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });</script>\n<script src=\"game.js\"></script>")
open(path, "w", encoding="utf-8").write(s)
PY
echo "Version web copiée : $VERSION ($(git -C "$TMP/web" rev-parse --short HEAD))"
sed -i.bak "s/MARKETING_VERSION = [0-9.]*;/MARKETING_VERSION = $VERSION;/" "$ROOT/ios/App/App.xcodeproj/project.pbxproj"
rm -f "$ROOT/ios/App/App.xcodeproj/project.pbxproj.bak"
sed -i.bak "s/^  \"version\": \"[0-9.]*\"/  \"version\": \"$VERSION.0\"/" "$ROOT/package.json"
rm -f "$ROOT/package.json.bak"
cd "$ROOT" && npx cap sync ios
