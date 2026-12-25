# Arcfall pour iPhone et iPad

*An unsigned test build of Arcfall, a retro run and gun, for iPhone and iPad. Free, no ads, plays offline, English and French.*

Version iOS d'**Arcfall**. L'app embarque la [version web](https://laurent-67370.github.io/arcfall/)
(dépôt [arcfall](https://github.com/Laurent-67370/arcfall)) avec [Capacitor](https://capacitorjs.com) :
le jeu est dans l'app et se joue hors ligne, en plein écran et en paysage.

## État

Phase de test, sans compte Apple Developer : GitHub compile un **IPA non signé**, que les testeurs installent avec
**LiveContainer**, SideStore ou AltStore. Version du jeu embarquée : **1.101**.
La version Safari est plus récente (**1.111**) : quatorze voies hautes, un second niveau en vaisseau (6-2) et une correction du
chargement des secteurs 3 et 4, qui pouvait figer certains téléphones Android. L'application les recevra à sa prochaine mise à jour.

Par rapport à la version Android, il n'y a ni classements en ligne ni succès Google Play Jeux.
La partie jouée dans Safari ne suit pas toute seule : la copier avec *Options → Transférer ma partie*.

## Nouveautés

- **1.101** : l'image remplit l'écran de l'iPad et de l'iPhone ; cinq nouveaux niveaux, de 1-2 à 5-2, chacun avec son mini-boss.
- **1.95** : première version de test.

## Installer / Install

**Le plus simple, sans l'application** : ouvrir <https://laurent-67370.github.io/arcfall/> dans Safari, puis
*Partager → Sur l'écran d'accueil*. C'est le même jeu, avec une icône et en plein écran. L'application ci-dessous sert surtout à
jouer hors ligne, et s'adresse aux habitués de l'installation hors App Store.

**LiveContainer**

1. Télécharger `arcfall-ios.ipa` depuis l'onglet [Releases](https://github.com/Laurent-67370/arcfall-ios/releases).
2. Ouvrir LiveContainer → **+** → choisir l'IPA.
3. Lancer **Arcfall** depuis LiveContainer.

**SideStore ou AltStore** : ajouter cette source (onglet *Sources* → **+**), puis installer Arcfall.
Chaque nouvelle release y apparaît comme une mise à jour.

```
https://raw.githubusercontent.com/Laurent-67370/arcfall-ios/main/source/apps.json
```

## Mettre à jour le jeu

Le jeu se modifie dans le dépôt `arcfall`, jamais dans `www/`. Pour embarquer sa dernière version (Node 24) :

```sh
npm ci
bash scripts/sync-web.sh        # ou un commit précis : bash scripts/sync-web.sh 0d3254e
```

Ajouter ensuite la ligne de la nouvelle version dans `source/release-notes.json`, puis créer une release `v1.NN`
(en *pre-release* pendant le test) : l'IPA y est joint et `source/apps.json` est régénéré automatiquement.

## Contenu

- `www/` : la version web embarquée (copie).
- `ios/` : le projet Xcode généré par Capacitor 9 (paysage, plein écran, gestes du bord laissés au jeu).
- `.github/workflows/ios.yml` : compilation sur un Mac de GitHub, sans signature, à chaque modification.
- `scripts/`, `source/` : mise à jour du jeu et source SideStore / AltStore.
