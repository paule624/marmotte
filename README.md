# Exuvia

> *exuvia (latin) : la peau qu'un insecte laisse derrière lui après sa mue.*

**Exuvia retrouve tout ce que tes outils de dev laissent sur ton disque** (`node_modules`, `target`, `.venv`, Xcode DerivedData, caches Gradle, pnpm, Cargo…), te le montre sur une carte proportionnelle, et le range à la corbeille en un clic.

Open source, multiplateforme (macOS, Linux, Android), et pensé pour être enrichi par la communauté : ajouter un outil, c'est ajouter quelques lignes de TOML.

![Exuvia](docs/screenshot.png)

## Pourquoi

Un Mac de dev perd vite 30 à 100 Go en dépendances et en caches de build qu'on peut régénérer. Les nettoyeurs grand public ne les voient pas, et les outils de dev existants (`npkill`, `kondo`) sont en ligne de commande, ou alors payants et réservés au Mac.

## Ce que fait la v0.1

- Parcourt un dossier et reconnaît **28 types de Dépouilles de projet** et **17 caches globaux** (voir [`rules/`](rules/)).
- Une **Dépouille** n'est reconnue qu'avec son témoin : un `target/` sans `Cargo.toml` ou `pom.xml` à côté est ignoré, un `.venv/` sans `pyvenv.cfg` aussi.
- **Treemap** regroupée par écosystème ou par projet, avec la date de dernière activité du projet.
- **Présélection prudente** : seulement ce qui est régénérable *et* dans un projet inactif depuis 30 jours.
- **Corbeille par défaut**, suppression définitive en option. Avant de supprimer, le cœur Rust revérifie chaque chemin contre les recettes : l'interface ne peut pas lui faire effacer un dossier arbitraire.

## Plateformes

| Plateforme | État | Note |
|---|---|---|
| macOS | ✅ v0.1 | Pense à donner l'« Accès complet au disque » si tu scannes `~/Library` |
| Linux | ✅ v0.1 | Corbeille freedesktop |
| Android | 🧪 expérimental | Voir [ADR 0001](docs/adr/0001-tauri-v2-coeur-rust.md) : Android ne laisse voir que le stockage partagé, avec la permission « Accès à tous les fichiers », et n'a pas de corbeille |
| Windows | Probablement, non testé | Les recettes n'ont pas encore de chemins Windows |

## Lancer en local

Prérequis : [Rust](https://rustup.rs), Node 22+, pnpm, et les [prérequis Tauri](https://tauri.app/start/prerequisites/) de ton OS.

```bash
pnpm install
pnpm tauri dev            # l'app desktop
pnpm dev                  # juste l'interface, dans le navigateur, avec des données de démo
cargo test -p exuvia-core # les tests du moteur
```

Android : `pnpm tauri android init` puis `pnpm tauri android dev` (Android Studio et le NDK requis).

## Architecture

```
rules/                 Recettes en TOML : le meilleur endroit pour contribuer
crates/exuvia-core/    Le moteur, en Rust, sans Tauri : scan, tailles, nettoyage, tests
src-tauri/             La coquille Tauri v2 : expose le moteur à l'interface
src/                   L'interface React + d3-hierarchy (treemap)
docs/adr/              Les décisions d'architecture
```

## Contribuer

Les PR sont bienvenues, surtout pour de **nouvelles recettes**. Voir [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

MIT
