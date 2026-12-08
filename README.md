# Marmotte

**Marmotte endort les projets de dev qui dorment déjà, et les réveille quand tu en as besoin.**

Tu as 40 projets dans `~/dev`, tu travailles sur 4. Les 36 autres gardent leurs `node_modules`, `target`, `.venv`, `Pods` et `build` : des dizaines de Go. Marmotte les trouve, regarde depuis quand tu n'y as pas touché (dernier commit ou checkout), et propose de les **endormir** : leurs dossiers régénérables partent à la corbeille, et Marmotte retient la commande qui les ramène (`pnpm install`, `uv sync`, `pod install`…). Le jour où tu y reviens, **Réveiller** relance ces commandes pour toi.

Open source, macOS et Linux (Android expérimental), extensible par des recettes en TOML.

![Marmotte](docs/apercu.png)

## Ce qui le distingue

Les nettoyeurs (`npkill`, `kondo`, DaisyDisk, CleanMyMac) répondent à « qu'est-ce qui prend de la place ? » et suppriment. Marmotte répond à « sur quoi je ne travaille plus ? » et rend la suppression **réversible en un clic** :

- **Le projet, pas le dossier**, comme unité. Un monorepo pnpm est *un* projet, réveillé par *un* `pnpm install` à sa racine.
- **L'inactivité, pas la taille**, comme critère : 1, 3 ou 6 mois sans commit.
- **Le réveil**, qui n'existe nulle part ailleurs : Marmotte choisit la bonne commande d'après les lockfiles (`pnpm-lock.yaml` → `pnpm install`, `uv.lock` → `uv sync`…) et la lance dans ton shell de connexion, avec ton PATH.

## Sûreté

- **Corbeille par défaut**, suppression définitive en option.
- **Témoins obligatoires** : un `target/` n'est touché que s'il y a un `Cargo.toml` ou un `pom.xml` à côté, un `.venv/` que s'il contient un `pyvenv.cfg`.
- **Le moteur ne fait pas confiance à l'interface** : avant d'endormir, il re-scanne le projet et revérifie chaque dossier contre les recettes.
- **Rien n'est écrit dans tes projets** : la liste des projets endormis vit dans le dossier de données de l'app (`dortoir.toml`).

## Plateformes

| Plateforme | État |
|---|---|
| macOS | ✅ v0.1. Donne l'« Accès complet au disque » si tu veux aussi les caches de `~/Library` |
| Linux | ✅ v0.1, corbeille freedesktop |
| Android | 🧪 expérimental : stockage partagé seulement (permission « Accès à tous les fichiers »), pas de corbeille. Voir [ADR 0001](docs/adr/0001-tauri-v2-coeur-rust.md) |
| Windows | Probable, non testé : les recettes n'ont pas de chemins Windows |

## Lancer en local

Prérequis : [Rust](https://rustup.rs), Node 22+, pnpm, et les [prérequis Tauri](https://tauri.app/start/prerequisites/) de ton OS.

```bash
pnpm install
pnpm tauri dev              # l'app
pnpm dev                    # l'interface seule, dans le navigateur, avec des données de démo
cargo test -p marmotte-core # les tests du moteur
```

## Architecture

```
rules/                  Recettes en TOML : ce que chaque outil laisse, et comment le réveiller
crates/marmotte-core/   Le moteur en Rust, sans Tauri : scan, projets, sommeil, réveil, tests
src-tauri/              La coquille Tauri v2, qui relaie le moteur
src/                    L'interface React + TypeScript
docs/adr/               Les décisions
CONTEXT.md              Le vocabulaire (Dépouille, Recette, Témoin, Dortoir…)
```

## Contribuer

Les PR sont bienvenues, surtout pour de **nouvelles recettes** : voir [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

MIT
