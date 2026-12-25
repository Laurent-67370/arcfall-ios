#!/usr/bin/env python3
"""Régénère source/apps.json, la source SideStore / AltStore d'Arcfall.

Liste les releases GitHub qui ont un IPA joint (les plus récentes d'abord) avec `gh api`.
Le numéro de build de chaque version est celui de la compilation de son étiquette
(CURRENT_PROJECT_VERSION = github.run_number), pour que SideStore et AltStore
reconnaissent la version installée. Usage : python3 scripts/update-source.py
"""
import json, os, subprocess, sys

REPO = "Laurent-67370/arcfall-ios"
RAW = f"https://raw.githubusercontent.com/{REPO}/main"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def gh(path):
    out = subprocess.run(["gh", "api", path], check=True, capture_output=True, text=True).stdout
    return json.loads(out)


def build_number(tag):
    runs = gh(f"repos/{REPO}/actions/runs?branch={tag}&per_page=20")["workflow_runs"]
    ok = [r["run_number"] for r in runs if r["name"].startswith("iOS") and r["conclusion"] in ("success", None)]
    return str(ok[0]) if ok else "1"


def main():
    with open(os.path.join(ROOT, "source", "release-notes.json"), encoding="utf-8") as f:
        notes = json.load(f)
    versions = []
    for rel in gh(f"repos/{REPO}/releases?per_page=100"):
        ipa = next((a for a in rel["assets"] if a["name"] == "arcfall-ios.ipa"), None)
        if rel["draft"] or not ipa:
            continue
        version = rel["tag_name"].lstrip("v")
        versions.append({
            "version": version,
            "buildVersion": build_number(rel["tag_name"]),
            "date": rel["published_at"],
            "localizedDescription": notes.get(version, "Bug fixes and improvements."),
            "downloadURL": ipa["browser_download_url"],
            "size": ipa["size"],
            "minOSVersion": "16.0",
        })
    versions.sort(key=lambda v: [int(x) for x in v["version"].split(".")], reverse=True)
    if not versions:
        sys.exit("Aucune release avec un IPA.")
    source = {
        "name": "Arcfall",
        "identifier": "io.github.laurent67370.arcfall.source",
        "subtitle": "Retro run and gun",
        "description": "Test builds of Arcfall for iPhone and iPad (unsigned IPA, signed by SideStore or AltStore with your own Apple ID).",
        "iconURL": f"{RAW}/source/icon.png",
        "website": f"https://github.com/{REPO}",
        "tintColor": "#FF8A3D",
        "apps": [{
            "name": "Arcfall",
            "bundleIdentifier": "io.github.laurent67370.arcfall",
            "developerName": "Laurent-67370",
            "subtitle": "Retro run and gun: 6 sectors, 6 giant bosses",
            "localizedDescription": (
                "A run and gun in the spirit of the 16-bit classics: six sectors to explore, six giant bosses, four weapons, "
                "an electric arc, hidden galleries, a workshop to upgrade your armor, 24 achievements and 24 archives. "
                "Challenges: daily run, survival, boss rush and speedrun. Touch or controller. "
                "Free, no ads, no account, plays offline. English and French."),
            "iconURL": f"{RAW}/source/icon.png",
            "tintColor": "#FF8A3D",
            "category": "games",
            "versions": versions,
            "appPermissions": {"entitlements": [], "privacy": {}},
        }],
        "news": [],
    }
    path = os.path.join(ROOT, "source", "apps.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(source, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print(f"{path} : {len(versions)} version(s), dernière {versions[0]['version']} (build {versions[0]['buildVersion']})")


if __name__ == "__main__":
    main()
