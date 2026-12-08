# Contribuer à Exuvia

Merci ! Trois façons d'aider, de la plus simple à la plus technique.

## 1. Ajouter une recette (5 minutes, sans Rust)

Ton outil préféré laisse des gigas quelque part et Exuvia ne le voit pas ? Ajoute une entrée dans [`rules/projects.toml`](rules/projects.toml) ou [`rules/caches.toml`](rules/caches.toml). Le format est décrit dans [`rules/README.md`](rules/README.md).

Avant d'ouvrir la PR :

```bash
cargo test -p exuvia-core
```

Le test `builtin_rules_parse` vérifie que le TOML est valide et que l'identifiant est unique.

## 2. Signaler un faux positif

Exuvia a proposé de supprimer quelque chose qui n'aurait pas dû l'être ? C'est le bug le plus grave possible : ouvre une issue avec le chemin, le contenu du dossier parent et la recette en cause.

## 3. Code

- Le moteur (`crates/exuvia-core`) ne dépend pas de Tauri. Toute la logique y vit, avec ses tests.
- `src-tauri` ne fait que relayer.
- `pnpm dev` lance l'interface dans un navigateur avec des données de démo (`src/mock.ts`).

Conventions : `cargo fmt`, `cargo clippy`, et `pnpm build` doit passer.
